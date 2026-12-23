import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, Not } from 'typeorm';
import { PERMISSIONS } from '../access/permissions';
import { AuditService } from '../audit/audit.service';
import { SessionAdministrator } from '../auth/session-administrator';
import { INTERNAL_LOGIN, TEST_ACCOUNTS, USER_TYPES } from './accounts';
import { CONFIG_LABELS, ConfigChange, configChanges, CustomerConfig, customerConfig } from './customer-config';
import { EXTRAS, PACKAGES, ROUTES, SERVICES } from './catalog';
import { ListRunsDto, ManualCheckDto, StartRunDto } from './dto/prepost-tests.dto';
import { Expected } from './expected-prices';
import {
  Environment,
  environmentOf,
  environments,
  MaisEnviosApi,
  effectiveLogin,
  MaisEnviosError,
  passwordFor,
  safeSearchTerm,
} from './maisenvios-api';
import { asExpected, evaluate, messageOf, Observed, OUTCOMES, toCents } from './outcome';
import { PrepostTestResult } from './prepost-test-result.entity';
import { PrepostTestRun, RunTrigger } from './prepost-test-run.entity';
import { PROFILES, profileOf } from './profiles';
import { renderReferences } from './references';
import {
  ACCESS_GROUP,
  allScenarios,
  createPayload,
  creationScenarios,
  findScenario,
  inputSlug,
  quotePayload,
  quoteScenarios,
  Scenario,
} from './scenarios';

// Grupo dos cenários da simulação de cliente real: os do perfil base, sem referência.
const CUSTOMER_GROUP = 'cliente';

type Target = { id: string } | { error: string };
type Targets = Record<string, Target>;

const errorText = (error: unknown) => (error as Error)?.message ?? String(error);
const normalize = (text: unknown) => String(text ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function observedFrom(error: unknown): Observed {
  const message = errorText(error);
  if (error instanceof MaisEnviosError && !error.inconclusive) return { status: 'error', message };
  return { status: 'failure', message };
}

// Resposta de POST /price.deadline/deadlinePrice.
function observeQuote(response: Record<string, unknown> | null): Observed {
  const price = Number(response?.pricetable);
  if (response?.available && price > 0) return { status: 'price', cents: toCents(price) };
  return { status: 'unavailable', message: String(response?.message || 'Serviço indisponível') };
}

// O que guardar da pré-postagem lida de volta (a resposta completa traz dados do contrato).
function prepostSummary(raw: Record<string, unknown> | null) {
  if (!raw) return null;
  const keys = [
    'id', 'tag', 'status', 'serviceCode', 'pricetable', 'arValue', 'mpValue', 'taxaDeclValue',
    'aditionalValue', 'declaredValue', 'deliveredAt', 'validateAt', 'active', 'source',
  ];
  return Object.fromEntries(keys.filter((key) => key in raw).map((key) => [key, raw[key]]));
}

const money = (cents: number) => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;

@Injectable()
export class PrepostTestsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PrepostTestsService.name);
  private runningId: string | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly api: MaisEnviosApi,
    private readonly audit: AuditService,
  ) {}

  private get delayMs() {
    return Number(process.env.PREPOST_TESTS_DELAY_MS ?? 300);
  }

  private get intervalHours() {
    return Number(process.env.PREPOST_TESTS_INTERVAL_HOURS ?? 0);
  }

  async onApplicationBootstrap() {
    // Uma execução que estava rodando quando a API parou não vai terminar.
    try {
      await this.dataSource.manager.update(
        PrepostTestRun,
        { status: 'running' },
        { status: 'interrupted', finishedAt: new Date(), message: 'A API foi reiniciada durante a execução' },
      );
    } catch (error) {
      this.logger.warn(`Não foi possível encerrar execuções antigas: ${errorText(error)}`);
    }
    if (this.intervalHours > 0) {
      this.timer = setInterval(() => this.runScheduled(), this.intervalHours * 60 * 60 * 1000);
    }
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async runScheduled() {
    if (this.runningId || !passwordFor(INTERNAL_LOGIN)) return;
    try {
      await this.startRun({ kind: 'quote', environments: environments().map((item) => item.key) }, null, 'schedule');
    } catch (error) {
      this.logger.warn(`Execução agendada não começou: ${errorText(error)}`);
    }
  }

  catalog() {
    return {
      environments: environments(),
      passwordConfigured: Boolean(passwordFor(INTERNAL_LOGIN)),
      // Diferente de qapreco.interno quando MAISENVIOS_INTERNAL_LOGIN está em uso.
      internalLogin: effectiveLogin(INTERNAL_LOGIN),
      intervalHours: this.intervalHours,
      userTypes: USER_TYPES,
      accounts: TEST_ACCOUNTS,
      profiles: PROFILES.map(({ key, label, customerName, description, setup }) => ({
        key,
        label,
        customerName,
        description,
        setup,
      })),
      outcomes: OUTCOMES,
      configLabels: CONFIG_LABELS,
      services: SERVICES,
      routes: ROUTES,
      packages: PACKAGES,
      extras: EXTRAS,
      scenarios: allScenarios().map(({ key, kind, group, profile, actor, description, input, expected }) => ({
        key,
        kind,
        group,
        profile,
        actor,
        description,
        input,
        expected,
      })),
    };
  }

  async listRuns({ kind }: ListRunsDto) {
    const runs = await this.dataSource.manager.find(PrepostTestRun, {
      where: kind ? { kind: kind as PrepostTestRun['kind'] } : {},
      relations: { startedBy: true },
      order: { startedAt: 'DESC' },
      take: 100,
    });
    return runs.map((run) => this.runView(run));
  }

  async getRun(id: string) {
    const run = await this.dataSource.manager.findOne(PrepostTestRun, { where: { id }, relations: { startedBy: true } });
    if (!run) throw new NotFoundException('Execução não encontrada');
    const results = await this.dataSource.manager.find(PrepostTestResult, {
      where: { runId: id },
      order: { createdAt: 'ASC' },
    });
    return { ...this.runView(run), results };
  }

  private runView(run: PrepostTestRun) {
    const { startedBy, ...rest } = run;
    return { ...rest, startedBy: startedBy ? { id: startedBy.id, name: startedBy.name } : null };
  }

  async searchCustomers(environmentKey: string, term: string) {
    const environment = this.environment(environmentKey);
    const search = safeSearchTerm(term);
    if (search.length < 3) throw new BadRequestException('Digite ao menos 3 letras ou números');
    this.requirePassword();
    try {
      const result = await this.api.call<{ records?: Record<string, unknown>[] }>(
        environment,
        INTERNAL_LOGIN,
        'GET',
        `/customers?name=${encodeURIComponent(search)}&records=20&page=1`,
      );
      return (result?.records ?? []).map((record) => ({
        id: String(record.id),
        name: String(record.name ?? ''),
        companyName: String(record.companyname ?? ''),
        document: String(record.federalid ?? ''),
      }));
    } catch (error) {
      throw new BadRequestException(`Busca de clientes no ${environment.name} falhou: ${errorText(error)}`);
    }
  }

  async startRun(dto: StartRunDto, actor: SessionAdministrator | null, trigger: RunTrigger = 'manual') {
    const list = [...new Set(dto.environments)].map((key) => this.environment(key));
    const profiles = [...new Set(dto.profiles ?? [])];
    const groups = [...PROFILES.map((profile) => profile.key), ACCESS_GROUP];
    for (const profile of profiles) {
      if (!groups.includes(profile)) throw new BadRequestException(`Perfil desconhecido: ${profile}`);
    }
    if (dto.kind === 'create') {
      if (!actor?.permissions.includes(PERMISSIONS.PREPOST_TESTS_CREATE)) {
        throw new ForbiddenException('Criar pré-postagens de verdade exige permissão própria');
      }
      const blocked = list.find((environment) => !environment.allowsCreation);
      if (blocked) throw new BadRequestException(`Pré-postagens de teste só são criadas no QA, não em ${blocked.name}`);
      if (dto.customerId) throw new BadRequestException('Cliente real só pode ser simulado em cotação, nunca em criação');
    }
    this.requirePassword();
    if (this.runningId) throw new ConflictException('Já existe uma execução em andamento. Aguarde terminar.');

    const run = await this.dataSource.manager.save(
      this.dataSource.manager.create(PrepostTestRun, {
        kind: dto.kind,
        environments: list.map((environment) => environment.key),
        profiles: dto.customerId ? [] : profiles,
        customerId: dto.customerId ?? null,
        customerName: dto.customerId ? (dto.customerName ?? null) : null,
        trigger,
        startedById: actor?.id ?? null,
        status: 'running',
      }),
    );
    this.runningId = run.id;
    await this.audit.record({
      action: 'prepost_tests.run',
      entity: 'prepost_test_run',
      entityId: run.id,
      metadata: {
        item: dto.kind === 'create' ? 'Criação no QA' : run.customerName ? `Simulação: ${run.customerName}` : 'Cotação',
        environments: run.environments.join(', '),
        trigger,
      },
    });
    void this.execute(run.id, dto.deactivate ?? true);
    return this.getRun(run.id);
  }

  async waitForIdle() {
    while (this.runningId) await pause(20);
  }

  private scenariosFor(run: PrepostTestRun): Scenario[] {
    if (run.customerId) {
      return quoteScenarios()
        .filter((scenario) => scenario.group === 'base')
        .map((scenario) => ({
          ...scenario,
          key: `${CUSTOMER_GROUP}.${inputSlug(scenario.input)}`,
          group: CUSTOMER_GROUP,
          profile: CUSTOMER_GROUP,
          expected: null,
        }));
    }
    const list = run.kind === 'create' ? creationScenarios() : quoteScenarios();
    return run.profiles.length ? list.filter((scenario) => run.profiles.includes(scenario.group)) : list;
  }

  private async execute(runId: string, deactivate: boolean) {
    const manager = this.dataSource.manager;
    const run = await manager.findOneByOrFail(PrepostTestRun, { id: runId });
    try {
      const scenarios = this.scenariosFor(run);
      const list = run.environments.map((key) => this.environment(key));
      const targets: Record<string, Targets> = {};
      const configs: NonNullable<PrepostTestRun['configs']> = {};
      const profiles = [...new Set(scenarios.map((scenario) => scenario.profile))];
      for (const environment of list) {
        targets[environment.key] = {};
        configs[environment.key] = {};
        for (const profile of profiles) {
          const { target, config } = await this.resolveCustomer(environment, profile, run);
          targets[environment.key][profile] = target;
          configs[environment.key][profile] = config;
        }
      }
      run.configs = configs;
      run.configChanges = await this.changesSince(run);
      run.total = scenarios.length * list.length;
      await manager.save(run);

      let count = 0;
      // Os ambientes ficam lado a lado em cada cenário: QA e Produção são cotados
      // com segundos de diferença, com a mesma configuração.
      for (const scenario of scenarios) {
        for (const environment of list) {
          const result = await this.runScenario(run, environment, scenario, targets[environment.key], deactivate);
          await manager.save(result);
          this.count(run, result);
          if (++count % 10 === 0) await manager.save(run);
          if (this.delayMs) await pause(this.delayMs);
        }
      }
      run.status = 'finished';
    } catch (error) {
      this.logger.error(`Execução ${runId} falhou: ${errorText(error)}`);
      run.status = 'failed';
      run.message = errorText(error);
    } finally {
      run.finishedAt = new Date();
      await manager.save(run).catch(() => undefined);
      this.runningId = null;
    }
  }

  private count(run: PrepostTestRun, result: PrepostTestResult) {
    if (result.outcome === 'pass') run.passed++;
    else if (result.outcome === 'fail') run.failed++;
    else if (result.outcome === 'no_reference') run.noReference++;
    else run.errors++;
  }

  // Acha o cliente de teste pelo nome fantasia (ou usa o cliente real simulado)
  // e fotografa a configuração dele.
  private async resolveCustomer(environment: Environment, profile: string, run: PrepostTestRun) {
    try {
      const id = profile === CUSTOMER_GROUP && run.customerId ? run.customerId : await this.findTestCustomer(environment, profile);
      const raw = await this.api.call<Record<string, unknown>>(environment, INTERNAL_LOGIN, 'GET', `/customers/${encodeURIComponent(id)}`);
      return { target: { id } as Target, config: customerConfig(raw ?? {}) as CustomerConfig | { error: string } };
    } catch (error) {
      const message = errorText(error);
      return { target: { error: message } as Target, config: { error: message } };
    }
  }

  private async findTestCustomer(environment: Environment, profileKey: string): Promise<string> {
    const profile = profileOf(profileKey);
    if (!profile) throw new Error(`Perfil desconhecido: ${profileKey}`);
    const result = await this.api.call<{ records?: { id: string; name: string }[] }>(
      environment,
      INTERNAL_LOGIN,
      'GET',
      `/customers?name=${encodeURIComponent(safeSearchTerm(profile.customerName))}&records=20&page=1`,
    );
    const matches = (result?.records ?? []).filter((record) => normalize(record.name) === normalize(profile.customerName));
    if (!matches.length) throw new Error(`Cliente de teste "${profile.customerName}" não encontrado no ${environment.name}`);
    if (matches.length > 1) throw new Error(`Há mais de um cliente "${profile.customerName}" no ${environment.name}`);
    return matches[0].id;
  }

  // Compara a configuração de cada cliente com a da última execução que o fotografou.
  private async changesSince(run: PrepostTestRun): Promise<ConfigChange[]> {
    const previous = await this.dataSource.manager.find(PrepostTestRun, {
      where: { id: Not(run.id), status: In(['finished', 'failed', 'interrupted']) },
      order: { startedAt: 'DESC' },
      take: 30,
    });
    const changes: ConfigChange[] = [];
    for (const [environment, byProfile] of Object.entries(run.configs ?? {})) {
      for (const [profile, config] of Object.entries(byProfile)) {
        if ('error' in config) continue;
        const before = previous
          .map((item) => item.configs?.[environment]?.[profile])
          .find((item): item is CustomerConfig => Boolean(item) && !('error' in item!));
        if (!before) continue;
        for (const change of configChanges(before, config)) changes.push({ environment, profile, ...change });
      }
    }
    return changes;
  }

  private async runScenario(
    run: PrepostTestRun,
    environment: Environment,
    scenario: Scenario,
    targets: Targets,
    deactivate: boolean,
  ): Promise<PrepostTestResult> {
    const started = Date.now();
    const result = this.dataSource.manager.create(PrepostTestResult, {
      runId: run.id,
      environment: environment.key,
      scenarioKey: scenario.key,
      groupKey: scenario.group,
      profileKey: scenario.profile,
      actor: effectiveLogin(scenario.actor),
      description: scenario.description,
      input: { ...scenario.input },
      expected: scenario.expected,
    });
    const target = targets[scenario.profile];
    if (!target || 'error' in target) {
      return this.finish(result, scenario.expected, { status: 'failure', message: target?.error ?? 'Cliente não encontrado' }, started);
    }
    result.customerId = target.id;

    // A cotação vem antes em todos os tipos: na criação, serve para comparar com o que foi gravado.
    const quoteActor = scenario.kind === 'create' ? INTERNAL_LOGIN : scenario.actor;
    const quoteRequest = quotePayload(scenario.input, target.id);
    let quote: Observed;
    try {
      const response = await this.api.call<Record<string, unknown>>(
        environment,
        quoteActor,
        'POST',
        '/price.deadline/deadlinePrice',
        quoteRequest,
      );
      result.response = response;
      quote = observeQuote(response);
      result.available = Boolean(response?.available);
      result.deadlineDays = Number.isFinite(Number(response?.deadlineDays)) ? Number(response?.deadlineDays) : null;
    } catch (error) {
      quote = observedFrom(error);
    }
    if (quote.status === 'price') result.priceCents = quote.cents;

    if (scenario.kind === 'quote') {
      result.request = quoteRequest;
      return this.finish(result, scenario.expected, quote, started);
    }

    const request = createPayload(scenario.input, target.id, `QAPRECO ${run.id.slice(0, 8)}`);
    result.request = request;
    const notes: string[] = [];
    let observed: Observed;
    try {
      const created = await this.api.call<unknown>(environment, scenario.actor, 'POST', '/prepost', request);
      const item = (Array.isArray(created) ? created[0] : created) as Record<string, unknown> | undefined;
      result.tag = item?.tag ? String(item.tag) : null;
      result.prepostId = item?.id ? String(item.id) : null;
      const stored = result.tag
        ? await this.readPrepost(environment, result.tag).catch((error) => {
            notes.push(`Não foi possível ler a pré-postagem: ${errorText(error)}`);
            return null;
          })
        : null;
      const recorded = Number((stored ?? item)?.pricetable);
      result.response = { quote: result.response ?? null, created: item ?? null, stored: prepostSummary(stored) };
      observed = Number.isFinite(recorded)
        ? { status: 'price', cents: toCents(recorded) }
        : { status: 'failure', message: 'A pré-postagem foi criada, mas o preço gravado não veio na resposta' };
      if (observed.status === 'price') result.recordedCents = observed.cents;
      if (deactivate && result.prepostId) {
        try {
          await this.api.call(environment, scenario.actor, 'DELETE', `/prepost/${encodeURIComponent(result.prepostId)}`);
          notes.push('Inativada no portal (continua registrada nos Correios, sem postagem)');
        } catch (error) {
          notes.push(`Não foi possível inativar: ${errorText(error)}`);
        }
      }
    } catch (error) {
      observed = observedFrom(error);
    }
    if (result.recordedCents !== null && result.priceCents !== null && result.recordedCents !== result.priceCents) {
      notes.unshift(`Gravado ${money(result.recordedCents)}, cotado ${money(result.priceCents)}`);
    }
    return this.finish(result, scenario.expected, observed, started, notes);
  }

  private readPrepost(environment: Environment, tag: string) {
    return this.api.call<Record<string, unknown> | null>(environment, INTERNAL_LOGIN, 'GET', `/prepost/tag/${encodeURIComponent(tag)}`);
  }

  private finish(
    result: PrepostTestResult,
    expected: Expected | null,
    observed: Observed,
    started: number,
    notes: string[] = [],
  ) {
    result.observed = asExpected(observed);
    result.outcome = evaluate(expected, observed);
    result.message = [messageOf(observed), ...notes].filter(Boolean).join(' · ') || null;
    result.durationMs = Date.now() - started;
    return result;
  }

  // Confere uma pré-postagem criada à mão no portal: lê o que foi gravado e
  // compara com a cotação do mesmo cenário e com a referência.
  async manualCheck(dto: ManualCheckDto, actor: SessionAdministrator) {
    const environment = this.environment(dto.environment);
    const scenario = findScenario(dto.scenarioKey);
    if (!scenario || scenario.kind !== 'create') throw new BadRequestException('Cenário do roteiro não encontrado');
    this.requirePassword();
    const manager = this.dataSource.manager;
    const run = await manager.save(
      manager.create(PrepostTestRun, {
        kind: 'manual',
        environments: [environment.key],
        profiles: [scenario.group],
        startedById: actor.id,
        status: 'running',
        total: 1,
      }),
    );
    await this.audit.record({
      action: 'prepost_tests.manual_check',
      entity: 'prepost_test_run',
      entityId: run.id,
      metadata: { item: dto.tag, environments: environment.name },
    });

    const started = Date.now();
    const { target, config } = await this.resolveCustomer(environment, scenario.profile, run);
    run.configs = { [environment.key]: { [scenario.profile]: config } };
    const result = manager.create(PrepostTestResult, {
      runId: run.id,
      environment: environment.key,
      scenarioKey: scenario.key,
      groupKey: scenario.group,
      profileKey: scenario.profile,
      actor: effectiveLogin(INTERNAL_LOGIN),
      description: scenario.description,
      input: { ...scenario.input },
      expected: scenario.expected,
      tag: dto.tag,
      request: { tag: dto.tag },
    });

    if ('error' in target) {
      this.finish(result, scenario.expected, { status: 'failure', message: target.error }, started);
    } else {
      result.customerId = target.id;
      const notes: string[] = [];
      let observed: Observed;
      try {
        const stored = await this.readPrepost(environment, dto.tag);
        if (!stored || !stored.id) throw new MaisEnviosError(0, `Pré-postagem ${dto.tag} não encontrada no ${environment.name}`);
        const summary = prepostSummary(stored)!;
        result.prepostId = String(stored.id);
        const recorded = Number(stored.pricetable);
        observed = Number.isFinite(recorded)
          ? { status: 'price', cents: toCents(recorded) }
          : { status: 'failure', message: 'A pré-postagem não tem preço gravado' };
        if (observed.status === 'price') result.recordedCents = observed.cents;
        if (summary.serviceCode && String(summary.serviceCode) !== scenario.input.service) {
          notes.push(`Serviço gravado ${summary.serviceCode}, cenário ${scenario.input.service}`);
        }
        let quote: Record<string, unknown> | null = null;
        try {
          quote = await this.api.call(environment, INTERNAL_LOGIN, 'POST', '/price.deadline/deadlinePrice', quotePayload(scenario.input, target.id));
          const quoted = observeQuote(quote);
          if (quoted.status === 'price') {
            result.priceCents = quoted.cents;
            if (result.recordedCents !== null && quoted.cents !== result.recordedCents) {
              notes.unshift(`Gravado ${money(result.recordedCents)}, cotado agora ${money(quoted.cents)}`);
            }
          }
        } catch (error) {
          notes.push(`Cotação para comparar falhou: ${errorText(error)}`);
        }
        result.response = { stored: summary, quote };
      } catch (error) {
        observed = observedFrom(error);
      }
      this.finish(result, scenario.expected, observed, started, notes);
    }

    await manager.save(result);
    this.count(run, result);
    run.status = 'finished';
    run.finishedAt = new Date();
    await manager.save(run);
    return this.getRun(run.id);
  }

  // Conteúdo novo de expected-prices.ts com os resultados de um ambiente da execução.
  async references(runId: string, environmentKey: string) {
    const environment = this.environment(environmentKey);
    const run = await this.dataSource.manager.findOneBy(PrepostTestRun, { id: runId });
    if (!run) throw new NotFoundException('Execução não encontrada');
    if (run.customerId) throw new BadRequestException('A simulação de um cliente real não vira referência');
    if (run.status === 'running') throw new BadRequestException('Aguarde a execução terminar');
    const results = await this.dataSource.manager.find(PrepostTestResult, {
      where: { runId, environment: environment.key },
    });
    const updates: Record<string, Expected> = {};
    for (const result of results) {
      if (result.observed !== null) updates[result.scenarioKey] = result.observed;
    }
    if (!Object.keys(updates).length) throw new BadRequestException(`Nenhum resultado do ${environment.name} pode virar referência`);
    return { environment: environment.key, ...renderReferences(updates) };
  }

  private environment(key: string): Environment {
    const environment = environmentOf(key);
    if (!environment) throw new BadRequestException(`Ambiente desconhecido: ${key}`);
    return environment;
  }

  private requirePassword() {
    if (!passwordFor(INTERNAL_LOGIN)) {
      throw new BadRequestException('Defina MAISENVIOS_TEST_PASSWORD no .env da API para chamar a Mais Envios');
    }
  }
}
