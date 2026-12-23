import '../testing/test-env';
import { strict as assert } from 'node:assert';
import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { AdministratorRole } from '../access/administrator-role.entity';
import { Administrator } from '../administrators/administrator.entity';
import { AppModule } from '../app.module';
import { hashPassword } from '../auth/password';
import { configureApp } from '../main';
import { resetDatabase } from '../testing/reset-database';
import { PROFILES } from './profiles';
import { MaisEnviosApi } from './maisenvios-api';
import { PrepostTestsService } from './prepost-tests.service';
import { creationScenarios, quoteScenarios } from './scenarios';

// Uma Mais Envios de mentira, com /qa e /prod, para os testes não chamarem a de verdade.
const PASSWORD = 'senha-das-contas';
const SECRET = 'senha-do-contrato-correios';
const customerIds = Object.fromEntries(PROFILES.map((profile) => [profile.customerName, `id-${profile.key}`]));

const fake = {
  insurance: 1,
  prodSedex: 30.5,
  recorded: 30.5,
  calls: [] as { env: string; method: string; path: string; search: string; user: string | null; body: any }[],
  deleted: [] as string[],
};

function reply(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': typeof body === 'string' ? 'text/html' : 'application/json' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : null;
  const url = new URL(req.url!, 'http://fake');
  const [, env, ...rest] = url.pathname.split('/');
  const path = `/${rest.join('/')}`;
  const user = req.headers.authorization?.replace('Bearer tok-', '') ?? null;
  fake.calls.push({ env, method: req.method!, path, search: decodeURIComponent(url.search), user, body });

  if (path === '/auth/login') {
    // Igual à Mais Envios: o texto que explica vem em `error`.
    const expected = body.username === 'fulano' ? 'senha-do-fulano' : PASSWORD;
    if (body.password !== expected) {
      return reply(res, 401, { message: 'error', error: 'Usuário e senha são inválidos!', statusCode: 401 });
    }
    return reply(res, 201, `tok-${body.username}`);
  }
  if (!user) return reply(res, 401, { message: 'Unauthorized' });

  if (req.method === 'GET' && path === '/customers') {
    const name = url.searchParams.get('name') ?? '';
    const records = Object.entries(customerIds)
      .filter(([customerName]) => customerName.includes(name.toUpperCase()))
      .map(([customerName, id]) => ({ id, name: customerName }));
    if (name.toUpperCase().includes('LOJA')) records.push({ id: 'real-1', name: 'LOJA REAL' });
    return reply(res, 200, { total: records.length, records });
  }
  if (req.method === 'GET' && path.startsWith('/customers/')) {
    return reply(res, 200, {
      id: path.split('/')[2],
      customerType: '1',
      insurance: fake.insurance,
      packagetable: { id: 't1', name: 'TABELA QA PRECO', courier: false },
      service: [{ code: '03220', customSpread: 0, customMalha: 0 }],
      cardpost: [{ principal: true, type: '1', value: 0, cardpost: { code: '0079505155', contract: { postofficepassword: SECRET } } }],
      contract: { postofficepassword: SECRET },
    });
  }
  if (req.method === 'POST' && path === '/price.deadline/deadlinePrice') {
    if (user === 'qapreco.base' && body.customer !== 'id-base') return reply(res, 403, { message: 'Sem acesso ao cliente' });
    const prices: Record<string, number> = { '03220': env === 'prod' ? fake.prodSedex : 30.5, '03298': 20.25 };
    const price = prices[body.service];
    return reply(res, 201, price
      ? { pricetable: price, available: true, deadlineDays: 3, message: 'SEDEX' }
      : { pricetable: 0, available: false, deadlineDays: 0, message: 'Serviço indisponível para o trecho' });
  }
  if (req.method === 'POST' && path === '/prepost') {
    if (body.customer === 'id-licenca') return reply(res, 400, { message: 'Licença não pode ter pré-postagem' });
    return reply(res, 201, [{ id: `pp-${fake.calls.length}`, tag: `QA${fake.calls.length}BR`, pricetable: fake.recorded }]);
  }
  if (req.method === 'GET' && path.startsWith('/prepost/tag/')) {
    const tag = path.split('/')[3];
    if (tag === 'NAOEXISTE1BR') return reply(res, 200, '');
    return reply(res, 200, {
      id: `pp-${tag}`,
      tag,
      pricetable: fake.recorded,
      serviceCode: '03220',
      cardpost: { contract: { postofficepassword: SECRET } },
    });
  }
  if (req.method === 'DELETE' && path.startsWith('/prepost/')) {
    fake.deleted.push(path.split('/')[2]);
    return reply(res, 200, { affected: 1 });
  }
  reply(res, 404, { message: `Rota falsa não existe: ${req.method} ${path}` });
}

let fakeServer: Server;
let app: NestExpressApplication;
let dataSource: DataSource;
let baseUrl: string;
const sessions: Record<string, string> = {};

function send(method: string, path: string, cookie: string, body?: unknown) {
  return fetch(`${baseUrl}/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function json<T = any>(response: Response, status = 200): Promise<T> {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body as T;
}

async function createWithRole(role: string) {
  const email = `${role}@teste.com`;
  const password = `senha-do-${role}`;
  await dataSource.transaction(async (manager) => {
    const administrator = await manager.save(
      manager.create(Administrator, { name: role, email, passwordHash: await hashPassword(password) }),
    );
    await manager.save(manager.create(AdministratorRole, { administratorId: administrator.id, role }));
  });
  const response = await send('POST', '/auth/login', '', { email, password });
  sessions[role] = response.headers.getSetCookie()[0].split(';')[0];
}

async function runToEnd(body: unknown) {
  const started = await json(await send('POST', '/prepost-tests/runs', sessions.admin, body), 201);
  await app.get(PrepostTestsService).waitForIdle();
  return json(await send('GET', `/prepost-tests/runs/${started.id}`, sessions.admin));
}

before(async () => {
  fakeServer = createServer((req, res) => void handle(req, res));
  await new Promise<void>((resolve) => fakeServer.listen(0, '127.0.0.1', resolve));
  const fakeUrl = `http://127.0.0.1:${(fakeServer.address() as AddressInfo).port}`;
  process.env.MAISENVIOS_QA_URL = `${fakeUrl}/qa`;
  process.env.MAISENVIOS_PRODUCTION_URL = `${fakeUrl}/prod`;
  process.env.MAISENVIOS_TEST_PASSWORD = PASSWORD;
  process.env.PREPOST_TESTS_DELAY_MS = '0';
  process.env.PREPOST_TESTS_INTERVAL_HOURS = '0';
  // O .env local pode ter o usuário interno provisório: os testes não dependem dele.
  delete process.env.MAISENVIOS_INTERNAL_LOGIN;
  delete process.env.MAISENVIOS_INTERNAL_PASSWORD;

  app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false });
  configureApp(app);
  await app.listen(0);
  baseUrl = await app.getUrl();
  dataSource = app.get(DataSource);
  await resetDatabase(dataSource);
  for (const role of ['admin', 'editor', 'reader']) await createWithRole(role);
});

beforeEach(() => {
  fake.insurance = 1;
  fake.prodSedex = 30.5;
  fake.recorded = 30.5;
  fake.calls = [];
  fake.deleted = [];
});

after(async () => {
  await app.close();
  fakeServer.close();
});

test('só quem tem permissão vê e roda os testes', async () => {
  await json(await send('GET', '/prepost-tests/catalog', sessions.editor), 403);
  await json(await send('POST', '/prepost-tests/runs', sessions.reader, { kind: 'quote', environments: ['qa'] }), 403);
  const catalog = await json(await send('GET', '/prepost-tests/catalog', sessions.admin));
  assert.equal(catalog.passwordConfigured, true);
  assert.equal(catalog.profiles.length, PROFILES.length);
  assert.equal(catalog.scenarios.length, quoteScenarios().length + creationScenarios().length);
});

test('a cotação em QA e produção mostra a diferença entre os ambientes e a mudança de cadastro', async () => {
  const first = await runToEnd({ kind: 'quote', environments: ['qa', 'production'], profiles: ['base', 'acessos'] });
  const scenarios = quoteScenarios().filter((item) => item.group === 'base' || item.group === 'acessos');
  assert.equal(first.status, 'finished', first.message);
  assert.equal(first.total, scenarios.length * 2);
  assert.equal(first.results.length, first.total);
  assert.equal(JSON.stringify(first.configs).includes(SECRET), false, 'não guarda a senha do contrato');

  const sedex = first.results.find((item: any) => item.scenarioKey.startsWith('base.03220.') && item.environment === 'qa');
  assert.equal(sedex.priceCents, 3050);
  assert.equal(sedex.outcome, 'no_reference');
  assert.equal(sedex.observed, 30.5);
  const mini = first.results.find((item: any) => item.scenarioKey.startsWith('base.04227.'));
  assert.equal(mini.observed, 'unavailable');
  // O usuário do cliente não consegue cotar para outro cliente (na Mais Envios falsa).
  const other = first.results.find((item: any) => item.scenarioKey === 'acessos.cliente-outro');
  assert.equal(other.actor, 'qapreco.base');
  assert.equal(other.observed, 'error');
  assert.ok(fake.calls.some((call) => call.user === 'qapreco.interno' && call.path === '/price.deadline/deadlinePrice'));

  fake.prodSedex = 31.9;
  fake.insurance = 2;
  const second = await runToEnd({ kind: 'quote', environments: ['qa', 'production'], profiles: ['base'] });
  const pairs = second.results.filter((item: any) => item.scenarioKey === sedex.scenarioKey);
  assert.deepEqual(Object.fromEntries(pairs.map((item: any) => [item.environment, item.priceCents])), { qa: 3050, production: 3190 });
  assert.ok(second.configChanges.some((change: any) => change.profile === 'base' && change.field === 'insurance' && change.to === 2));

  const references = await json(
    await send('GET', `/prepost-tests/runs/${second.id}/references?environment=production`, sessions.admin),
  );
  assert.ok(references.added > 0);
  assert.ok(references.content.includes(`'${sedex.scenarioKey}': 31.90,`));
});

test('a simulação de cliente real só cota e não vira referência', async () => {
  const found = await json(await send('GET', '/prepost-tests/customers?environment=production&term=loja%27--', sessions.admin));
  assert.deepEqual(found.map((item: any) => item.id), ['real-1']);
  const search = fake.calls.find((call) => call.path === '/customers')!;
  assert.equal(search.search.includes("'"), false, 'a aspa não chega à Mais Envios');

  await json(
    await send('POST', '/prepost-tests/runs', sessions.admin, { kind: 'create', environments: ['qa'], customerId: 'real-1' }),
    400,
  );
  const run = await runToEnd({ kind: 'quote', environments: ['production'], customerId: 'real-1', customerName: 'LOJA REAL' });
  assert.equal(run.status, 'finished', run.message);
  assert.ok(run.results.every((item: any) => item.customerId === 'real-1' && item.scenarioKey.startsWith('cliente.')));
  assert.ok(fake.calls.every((call) => call.method !== 'POST' || call.path !== '/prepost'));
  await json(await send('GET', `/prepost-tests/runs/${run.id}/references?environment=production`, sessions.admin), 400);
});

test('a criação só roda no QA, confere o preço gravado e inativa a pré-postagem', async () => {
  await json(
    await send('POST', '/prepost-tests/runs', sessions.admin, { kind: 'create', environments: ['production'] }),
    400,
  );
  fake.recorded = 29.9;
  const run = await runToEnd({ kind: 'create', environments: ['qa'], profiles: ['base', 'licenca'] });
  assert.equal(run.status, 'finished', run.message);
  const created = run.results.find((item: any) => item.scenarioKey === 'criacao.base.03220.sp-rj.1000g.caixa-media.vd0.nenhum');
  assert.equal(created.actor, 'qapreco.base');
  assert.equal(created.priceCents, 3050);
  assert.equal(created.recordedCents, 2990);
  assert.match(created.message, /Gravado R\$ 29,90, cotado R\$ 30,50/);
  assert.match(created.message, /Inativada no portal/);
  assert.equal(JSON.stringify(created.response).includes(SECRET), false);
  assert.ok(fake.deleted.includes(created.prepostId));
  const prepost = fake.calls.find((call) => call.path === '/prepost' && call.method === 'POST');
  assert.equal(prepost!.body.contact.phone, '', 'destinatário sem telefone');

  const licenca = run.results.find((item: any) => item.groupKey === 'licenca');
  assert.equal(licenca.observed, 'error');
  assert.match(licenca.message, /Licença não pode ter pré-postagem/);
});

test('o roteiro manual confere uma pré-postagem pela etiqueta', async () => {
  const scenario = creationScenarios().find((item) => item.group === 'base')!;
  fake.recorded = 30.5;
  const run = await json(
    await send('POST', '/prepost-tests/manual-checks', sessions.admin, {
      environment: 'qa',
      scenarioKey: scenario.key,
      tag: ' qa123br ',
    }),
    201,
  );
  assert.equal(run.kind, 'manual');
  assert.equal(run.results[0].tag, 'QA123BR');
  assert.equal(run.results[0].recordedCents, 3050);
  assert.equal(run.results[0].priceCents, 3050);
  assert.equal(run.results[0].outcome, 'no_reference');

  const missing = await json(
    await send('POST', '/prepost-tests/manual-checks', sessions.admin, {
      environment: 'qa',
      scenarioKey: scenario.key,
      tag: 'NAOEXISTE1BR',
    }),
    201,
  );
  assert.equal(missing.results[0].outcome, 'error');
  assert.match(missing.results[0].message, /não encontrada/);
});

test('login recusado explica que a conta de teste precisa existir com a senha do .env', async () => {
  const api = app.get(MaisEnviosApi);
  api.forgetTokens();
  process.env.MAISENVIOS_TEST_PASSWORD = 'senha-pessoal-de-alguem';
  try {
    const response = await json(
      await send('GET', '/prepost-tests/customers?environment=production&term=loja', sessions.admin),
      400,
    );
    assert.match(response.message, /Login de qapreco\.interno no Produção recusado \(Usuário e senha são inválidos!\)/);
    assert.match(response.message, /docs\/contas-de-teste\.md/);
  } finally {
    process.env.MAISENVIOS_TEST_PASSWORD = PASSWORD;
    api.forgetTokens();
  }
});

test('enquanto qapreco.interno não existe, as chamadas dele podem entrar com outro usuário', async () => {
  const api = app.get(MaisEnviosApi);
  api.forgetTokens();
  process.env.MAISENVIOS_INTERNAL_LOGIN = 'fulano';
  process.env.MAISENVIOS_INTERNAL_PASSWORD = 'senha-do-fulano';
  try {
    const catalog = await json(await send('GET', '/prepost-tests/catalog', sessions.admin));
    assert.equal(catalog.internalLogin, 'fulano');
    const run = await runToEnd({ kind: 'quote', environments: ['qa'], customerId: 'real-1', customerName: 'LOJA REAL' });
    assert.equal(run.status, 'finished', run.message);
    assert.ok(run.results.every((item: any) => item.actor === 'fulano' && item.outcome === 'no_reference'));
    const logins = fake.calls.filter((call) => call.path === '/auth/login').map((call) => call.body.username);
    assert.deepEqual([...new Set(logins)], ['fulano']);

    api.forgetTokens();
    process.env.MAISENVIOS_INTERNAL_PASSWORD = 'senha-errada';
    const response = await json(await send('GET', '/prepost-tests/customers?environment=qa&term=loja', sessions.admin), 400);
    assert.match(response.message, /Login de fulano no QA recusado \(Usuário e senha são inválidos!\)\. Confira MAISENVIOS_INTERNAL_LOGIN/);
  } finally {
    delete process.env.MAISENVIOS_INTERNAL_LOGIN;
    delete process.env.MAISENVIOS_INTERNAL_PASSWORD;
    api.forgetTokens();
  }
});
