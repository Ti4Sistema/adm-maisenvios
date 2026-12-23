<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { api } from '../api/client';
import AppButton from '../components/AppButton.vue';
import AppDialog from '../components/AppDialog.vue';
import ErrorMessage from '../components/ErrorMessage.vue';
import PageHeader from '../components/PageHeader.vue';
import {
  cents,
  dateTime,
  environmentName,
  expectedLabel,
  groupLabel,
  OUTCOME_CLASS,
  runTitle,
  STATUS_LABEL,
  useCatalog,
} from '../prepost-tests/format';
import type { Catalog, Expected, Result, RunWithResults } from '../prepost-tests/types';

const props = defineProps<{ id: string }>();

interface Row {
  key: string;
  group: string;
  description: string;
  expected: Expected | null;
  byEnvironment: Record<string, Result>;
  // QA e produção deram resultados diferentes entre si.
  differs: boolean;
}

const catalog = ref<Catalog | null>(null);
const run = ref<RunWithResults | null>(null);
const error = ref('');
const filter = ref<'all' | 'fail' | 'differs' | 'no_reference' | 'error'>('all');
const group = ref('');
const term = ref('');
const expanded = ref<string | null>(null);
let timer: ReturnType<typeof setInterval> | undefined;

const references = ref<{ content: string; added: number; changed: number; unchanged: number } | null>(null);
const referencesEnvironment = ref('');
const referencesError = ref('');
const referencesDialog = ref<InstanceType<typeof AppDialog>>();
const copied = ref(false);

async function load() {
  try {
    catalog.value ??= await useCatalog();
    run.value = await api<RunWithResults>(`/prepost-tests/runs/${props.id}`);
    error.value = '';
  } catch (cause) {
    error.value = (cause as Error).message;
  }
}

const environments = computed(() => run.value?.environments ?? []);

function shown(result: Result | undefined) {
  if (!result) return '—';
  if (result.observed === null) return 'Não testado';
  return expectedLabel(result.observed);
}

const rows = computed<Row[]>(() => {
  const map = new Map<string, Row>();
  for (const result of run.value?.results ?? []) {
    let row = map.get(result.scenarioKey);
    if (!row) {
      row = {
        key: result.scenarioKey,
        group: result.groupKey,
        description: result.description,
        expected: result.expected,
        byEnvironment: {},
        differs: false,
      };
      map.set(result.scenarioKey, row);
    }
    row.byEnvironment[result.environment] = result;
  }
  for (const row of map.values()) {
    const values = Object.values(row.byEnvironment)
      .filter((result) => result.observed !== null)
      .map((result) => JSON.stringify([result.observed, result.recordedCents]));
    row.differs = new Set(values).size > 1;
  }
  return [...map.values()];
});

const groups = computed(() => [...new Set(rows.value.map((row) => row.group))]);

const visibleRows = computed(() => {
  const search = term.value.trim().toLowerCase();
  return rows.value.filter((row) => {
    if (group.value && row.group !== group.value) return false;
    if (search && !`${row.key} ${row.description}`.toLowerCase().includes(search)) return false;
    const outcomes = Object.values(row.byEnvironment).map((result) => result.outcome);
    if (filter.value === 'differs') return row.differs;
    if (filter.value !== 'all') return outcomes.includes(filter.value);
    return true;
  });
});

const differing = computed(() => rows.value.filter((row) => row.differs).length);

// Clientes de teste que não foram encontrados, ou cuja configuração não deu para ler.
const configErrors = computed(() =>
  Object.entries(run.value?.configs ?? {}).flatMap(([environment, byProfile]) =>
    Object.entries(byProfile)
      .filter(([, config]) => 'error' in config)
      .map(([profile, config]) => ({ environment, profile, message: String(config.error) })),
  ),
);

function configValue(value: unknown) {
  if (value === null || value === undefined || value === '') return 'vazio';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  return String(value);
}

const canGenerate = computed(
  () => run.value && run.value.status !== 'running' && !run.value.customerId && run.value.kind !== 'manual',
);

function openReferences() {
  referencesEnvironment.value = environments.value.includes('qa') ? 'qa' : environments.value[0];
  references.value = null;
  referencesError.value = '';
  copied.value = false;
  referencesDialog.value?.open();
}

async function generate() {
  referencesError.value = '';
  copied.value = false;
  try {
    references.value = await api(`/prepost-tests/runs/${props.id}/references`, {
      query: { environment: referencesEnvironment.value },
    });
  } catch (cause) {
    referencesError.value = (cause as Error).message;
  }
}

async function copy() {
  if (!references.value) return;
  await navigator.clipboard.writeText(references.value.content);
  copied.value = true;
}

const pretty = (value: unknown) => JSON.stringify(value, null, 2);

onMounted(async () => {
  await load();
  timer = setInterval(() => {
    if (run.value?.status === 'running') load();
  }, 2000);
});
onBeforeUnmount(() => clearInterval(timer));

const chip = 'inline-block rounded-full px-2 py-0.5 text-xs font-medium';
const selectClass =
  'rounded-md border border-line bg-white px-3 py-2 text-sm focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none';
</script>

<template>
  <PageHeader
    :title="run ? runTitle(run) : 'Execução'"
    :description="
      run
        ? `${run.environments.map((key) => environmentName(catalog, key)).join(' e ')} · ${dateTime.format(new Date(run.startedAt))} · ${run.startedBy?.name ?? (run.trigger === 'schedule' ? 'agendada' : '')}`
        : ''
    "
  >
    <div class="flex flex-wrap gap-2">
      <RouterLink
        to="/testes"
        class="inline-flex items-center rounded-lg border border-white/30 px-4 py-2 text-sm font-medium text-white hover:bg-white/10"
      >
        Voltar
      </RouterLink>
      <AppButton v-if="canGenerate" @click="openReferences">Gerar referências</AppButton>
    </div>
  </PageHeader>

  <ErrorMessage :message="error" class="mb-4" />

  <template v-if="run">
    <div class="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <div class="rounded-2xl border border-line/70 bg-white p-4 shadow-sm">
        <p class="text-xs text-muted">Situação</p>
        <p class="mt-1 text-lg font-semibold">{{ STATUS_LABEL[run.status] }}</p>
        <p v-if="run.status === 'running'" class="text-xs text-muted">
          {{ run.results.length }} de {{ run.total || '…' }}
        </p>
      </div>
      <div class="rounded-2xl border border-line/70 bg-white p-4 shadow-sm">
        <p class="text-xs text-muted">Diferentes da referência</p>
        <p class="mt-1 text-lg font-semibold" :class="{ 'text-danger': run.failed > 0 }">{{ run.failed }}</p>
      </div>
      <div class="rounded-2xl border border-line/70 bg-white p-4 shadow-sm">
        <p class="text-xs text-muted">Iguais à referência</p>
        <p class="mt-1 text-lg font-semibold">{{ run.passed }}</p>
      </div>
      <div class="rounded-2xl border border-line/70 bg-white p-4 shadow-sm">
        <p class="text-xs text-muted">Sem referência / não testados</p>
        <p class="mt-1 text-lg font-semibold">{{ run.noReference }} / {{ run.errors }}</p>
      </div>
      <div v-if="environments.length > 1" class="rounded-2xl border border-line/70 bg-white p-4 shadow-sm">
        <p class="text-xs text-muted">QA diferente de produção</p>
        <p class="mt-1 text-lg font-semibold" :class="{ 'text-danger': differing > 0 }">{{ differing }}</p>
      </div>
    </div>

    <ErrorMessage v-if="run.message" :message="run.message" class="mb-4" />

    <div v-if="configErrors.length" class="mb-4 rounded-2xl border border-danger/30 bg-white p-4 text-sm shadow-sm">
      <p class="font-semibold text-danger">Clientes que não puderam ser testados</p>
      <ul class="mt-1 list-disc pl-5 text-muted">
        <li v-for="item in configErrors" :key="`${item.environment}-${item.profile}`">
          {{ groupLabel(catalog, item.profile) }} ({{ environmentName(catalog, item.environment) }}): {{ item.message }}
        </li>
      </ul>
    </div>

    <div v-if="run.configChanges?.length" class="mb-4 rounded-2xl border border-brand/30 bg-white p-4 text-sm shadow-sm">
      <p class="font-semibold text-brand">O cadastro mudou desde a execução anterior</p>
      <p class="text-xs text-muted">Diferenças nesses perfis podem vir do cadastro, e não do código.</p>
      <ul class="mt-2 space-y-0.5">
        <li v-for="(change, index) in run.configChanges" :key="index">
          <span class="font-medium">{{ groupLabel(catalog, change.profile) }}</span>
          ({{ environmentName(catalog, change.environment) }}) ·
          {{ catalog?.configLabels[change.field] ?? change.field }}: {{ configValue(change.from) }} →
          {{ configValue(change.to) }}
        </li>
      </ul>
    </div>

    <div class="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border border-line/70 bg-white p-4 shadow-sm">
      <div>
        <label for="run-filter" class="mb-1 block text-sm font-medium">Mostrar</label>
        <select id="run-filter" v-model="filter" :class="selectClass">
          <option value="all">Todos os cenários</option>
          <option value="fail">Diferentes da referência</option>
          <option v-if="environments.length > 1" value="differs">QA diferente de produção</option>
          <option value="no_reference">Sem referência</option>
          <option value="error">Não testados</option>
        </select>
      </div>
      <div>
        <label for="run-group" class="mb-1 block text-sm font-medium">Perfil</label>
        <select id="run-group" v-model="group" :class="selectClass">
          <option value="">Todos</option>
          <option v-for="key in groups" :key="key" :value="key">{{ groupLabel(catalog, key) }}</option>
        </select>
      </div>
      <div class="min-w-48 flex-1">
        <label for="run-term" class="mb-1 block text-sm font-medium">Buscar</label>
        <input id="run-term" v-model="term" placeholder="serviço, trecho, chave…" :class="[selectClass, 'w-full']" />
      </div>
      <p class="text-sm text-muted">{{ visibleRows.length }} de {{ rows.length }} cenário(s)</p>
    </div>

    <div class="overflow-x-auto rounded-2xl border border-line/70 bg-white shadow-sm">
      <table class="w-full min-w-3xl text-left text-sm">
        <thead class="border-b border-line text-xs text-muted">
          <tr>
            <th class="px-4 py-3 font-medium">Cenário</th>
            <th class="px-4 py-3 font-medium">Referência</th>
            <th v-for="environment in environments" :key="environment" class="px-4 py-3 font-medium">
              {{ environmentName(catalog, environment) }}
            </th>
            <th class="px-4 py-3" />
          </tr>
        </thead>
        <tbody class="divide-y divide-line">
          <template v-for="row in visibleRows" :key="row.key">
            <tr :class="row.differs && 'bg-danger/5'">
              <td class="px-4 py-3">
                <span class="block text-xs font-medium text-muted">{{ groupLabel(catalog, row.group) }}</span>
                {{ row.description }}
                <span class="block font-mono text-[11px] text-muted">{{ row.key }}</span>
              </td>
              <td class="px-4 py-3 whitespace-nowrap">{{ expectedLabel(row.expected) }}</td>
              <td v-for="environment in environments" :key="environment" class="px-4 py-3 align-top whitespace-nowrap">
                <template v-if="row.byEnvironment[environment]">
                  <span class="block font-semibold">{{ shown(row.byEnvironment[environment]) }}</span>
                  <span
                    v-if="row.byEnvironment[environment].recordedCents !== null && run.kind === 'create'"
                    class="block text-xs text-muted"
                  >
                    cotado {{ cents(row.byEnvironment[environment].priceCents) }}
                  </span>
                  <span :class="[chip, OUTCOME_CLASS[row.byEnvironment[environment].outcome]]">
                    {{ catalog?.outcomes[row.byEnvironment[environment].outcome] }}
                  </span>
                </template>
                <span v-else class="text-muted">—</span>
              </td>
              <td class="px-4 py-3 text-right">
                <button
                  type="button"
                  class="text-sm font-medium text-brand hover:underline"
                  :aria-expanded="expanded === row.key"
                  @click="expanded = expanded === row.key ? null : row.key"
                >
                  {{ expanded === row.key ? 'Ocultar' : 'Detalhes' }}
                </button>
              </td>
            </tr>
            <tr v-if="expanded === row.key">
              <td :colspan="environments.length + 3" class="bg-surface px-4 py-3">
                <div class="grid gap-4" :class="environments.length > 1 && 'lg:grid-cols-2'">
                  <div v-for="(result, environment) in row.byEnvironment" :key="environment" class="min-w-0 space-y-1 text-sm">
                    <p class="font-semibold">{{ environmentName(catalog, String(environment)) }}</p>
                    <p v-if="result.message"><span class="font-medium">Mensagem:</span> {{ result.message }}</p>
                    <p v-if="result.deadlineDays !== null"><span class="font-medium">Prazo:</span> {{ result.deadlineDays }} dia(s)</p>
                    <p v-if="result.tag"><span class="font-medium">Etiqueta:</span> {{ result.tag }}</p>
                    <p><span class="font-medium">Conta:</span> {{ result.actor }} · {{ result.durationMs }} ms</p>
                    <details>
                      <summary class="cursor-pointer text-brand">Enviado</summary>
                      <pre class="mt-1 max-h-64 overflow-auto rounded bg-white p-2 text-xs">{{ pretty(result.request) }}</pre>
                    </details>
                    <details>
                      <summary class="cursor-pointer text-brand">Recebido</summary>
                      <pre class="mt-1 max-h-64 overflow-auto rounded bg-white p-2 text-xs">{{ pretty(result.response) }}</pre>
                    </details>
                  </div>
                </div>
              </td>
            </tr>
          </template>
          <tr v-if="!visibleRows.length">
            <td :colspan="environments.length + 3" class="px-4 py-8 text-center text-muted">
              {{ run.status === 'running' ? 'Aguardando os primeiros resultados…' : 'Nenhum cenário com esse filtro.' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </template>

  <AppDialog ref="referencesDialog" title="Gerar referências" wide>
    <div class="space-y-4">
      <p class="text-sm text-muted">
        Monta o conteúdo novo de <code>backend/src/prepost-tests/expected-prices.ts</code> com os resultados de um
        ambiente desta execução por cima das referências atuais. Só cole depois de conferir que as diferenças estão
        certas, numa tarefa própria deste projeto, separada de qualquer mudança no maisenvios.
      </p>
      <ErrorMessage :message="referencesError" />
      <div class="flex items-end gap-2">
        <div>
          <label for="references-environment" class="mb-1 block text-sm font-medium">Resultados de</label>
          <select id="references-environment" v-model="referencesEnvironment" :class="selectClass">
            <option v-for="environment in environments" :key="environment" :value="environment">
              {{ environmentName(catalog, environment) }}
            </option>
          </select>
        </div>
        <AppButton @click="generate">Gerar</AppButton>
      </div>
      <template v-if="references">
        <p class="text-sm">
          {{ references.added }} nova(s), {{ references.changed }} alterada(s), {{ references.unchanged }} igual(is).
        </p>
        <textarea
          readonly
          :value="references.content"
          class="h-72 w-full rounded-md border border-line bg-surface p-2 font-mono text-xs"
        />
      </template>
      <div class="flex justify-end gap-2">
        <AppButton variant="secondary" @click="referencesDialog?.close()">Fechar</AppButton>
        <AppButton v-if="references" @click="copy">{{ copied ? 'Copiado' : 'Copiar' }}</AppButton>
      </div>
    </div>
  </AppDialog>
</template>
