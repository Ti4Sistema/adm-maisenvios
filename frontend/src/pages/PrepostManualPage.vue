<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { api } from '../api/client';
import { PERMISSIONS } from '../auth/permissions';
import { can } from '../auth/session';
import AppButton from '../components/AppButton.vue';
import ErrorMessage from '../components/ErrorMessage.vue';
import PageHeader from '../components/PageHeader.vue';
import { cents, dateTime, environmentName, expectedLabel, groupLabel, OUTCOME_CLASS, useCatalog } from '../prepost-tests/format';
import type { Catalog, Result, Run, RunWithResults, Scenario } from '../prepost-tests/types';

const catalog = ref<Catalog | null>(null);
const history = ref<Run[]>([]);
const error = ref('');
const environment = ref('qa');
const tags = reactive<Record<string, string>>({});
const checking = ref<string | null>(null);
const checks = reactive<Record<string, Result>>({});
const checkErrors = reactive<Record<string, string>>({});

const canRun = computed(() => can(PERMISSIONS.PREPOST_TESTS_RUN));
const scenarios = computed(() => catalog.value?.scenarios.filter((item) => item.kind === 'create') ?? []);

function customerOf(scenario: Scenario) {
  return catalog.value?.profiles.find((item) => item.key === scenario.profile)?.customerName ?? scenario.profile;
}

// O que preencher na tela de pré-postagem do portal.
function steps(scenario: Scenario) {
  if (!catalog.value) return [];
  const { input } = scenario;
  const route = catalog.value.routes[input.route];
  const pack = catalog.value.packages[input.package];
  const extras = catalog.value.extras[input.extras];
  const size =
    pack.format === '002'
      ? `comprimento ${pack.length} cm, diâmetro ${pack.diameter} cm`
      : `${pack.length} × ${pack.width} × ${pack.height} cm`;
  return [
    `Remetente: CEP ${route.from.zip}, ${route.from.street}, ${route.from.number} (${route.from.city}/${route.from.state})`,
    `Destinatário: QA PRECO DESTINATARIO, CEP ${route.to.zip}, ${route.to.street}, ${route.to.number} (${route.to.city}/${route.to.state}), sem telefone e sem e-mail`,
    `Objeto: ${input.weight} g, ${pack.label.split(' ')[0].toLowerCase()} ${size}`,
    `Valor declarado: ${input.declared ? `R$ ${input.declared}` : 'nenhum'} · ${extras.label}`,
    `Serviço: ${catalog.value.services[input.service] ?? ''} (${input.service})`,
  ];
}

async function loadHistory() {
  history.value = await api<Run[]>('/prepost-tests/runs', { query: { kind: 'manual' } });
}

async function check(scenario: Scenario) {
  checkErrors[scenario.key] = '';
  checking.value = scenario.key;
  try {
    const run = await api<RunWithResults>('/prepost-tests/manual-checks', {
      method: 'POST',
      body: { environment: environment.value, scenarioKey: scenario.key, tag: tags[scenario.key] ?? '' },
    });
    checks[scenario.key] = run.results[0];
    await loadHistory();
  } catch (cause) {
    checkErrors[scenario.key] = (cause as Error).message;
  } finally {
    checking.value = null;
  }
}

onMounted(async () => {
  try {
    catalog.value = await useCatalog();
    await loadHistory();
  } catch (cause) {
    error.value = (cause as Error).message;
  }
});

const chip = 'inline-block rounded-full px-2 py-0.5 text-xs font-medium';
</script>

<template>
  <PageHeader
    title="Roteiro manual"
    description="Crie estas pré-postagens à mão no portal, entrando com a conta indicada, e informe a etiqueta para conferir o preço gravado. Não poste os objetos."
  />

  <ErrorMessage :message="error" class="mb-4" />

  <div v-if="catalog" class="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border border-line/70 bg-white p-4 shadow-sm">
    <div>
      <label for="manual-environment" class="mb-1 block text-sm font-medium">Onde a pré-postagem foi criada</label>
      <select
        id="manual-environment"
        v-model="environment"
        class="rounded-md border border-line bg-white px-3 py-2 text-sm focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none"
      >
        <option v-for="item in catalog.environments" :key="item.key" :value="item.key">{{ item.name }}</option>
      </select>
    </div>
    <p class="max-w-xl text-xs text-muted">
      A pré-postagem vai para os Correios com o contrato do cliente de teste e debita o limite dele. Depois de conferir,
      pode excluí-la no portal: isso só a inativa, não cancela nos Correios.
    </p>
  </div>

  <div class="space-y-3">
    <section
      v-for="scenario in scenarios"
      :key="scenario.key"
      class="grid gap-4 rounded-2xl border border-line/70 bg-white p-4 shadow-sm lg:grid-cols-[1fr_20rem]"
    >
      <div class="min-w-0">
        <p class="text-xs font-medium text-muted">{{ groupLabel(catalog, scenario.group) }}</p>
        <p class="font-semibold">{{ scenario.description }}</p>
        <p class="mt-1 text-sm">
          Entrar como <span class="font-mono">{{ scenario.actor }}</span> · cliente {{ customerOf(scenario) }}
        </p>
        <ol class="mt-2 list-decimal space-y-0.5 pl-5 text-sm text-muted">
          <li v-for="step in steps(scenario)" :key="step">{{ step }}</li>
        </ol>
        <p class="mt-2 text-sm">Referência: {{ expectedLabel(scenario.expected) }}</p>
      </div>

      <form v-if="canRun" class="space-y-2" @submit.prevent="check(scenario)">
        <label :for="`tag-${scenario.key}`" class="block text-sm font-medium">Etiqueta criada</label>
        <div class="flex gap-2">
          <input
            :id="`tag-${scenario.key}`"
            v-model="tags[scenario.key]"
            placeholder="QB908172635BR"
            class="min-w-0 flex-1 rounded-md border border-line bg-white px-3 py-2 font-mono text-sm uppercase focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none"
          />
          <AppButton type="submit" :loading="checking === scenario.key" :disabled="!(tags[scenario.key] ?? '').trim()">
            Conferir
          </AppButton>
        </div>
        <ErrorMessage :message="checkErrors[scenario.key] ?? ''" />
        <div v-if="checks[scenario.key]" class="space-y-1 rounded-md bg-surface p-3 text-sm">
          <span :class="[chip, OUTCOME_CLASS[checks[scenario.key].outcome]]">
            {{ catalog?.outcomes[checks[scenario.key].outcome] }}
          </span>
          <p>Gravado: <span class="font-semibold">{{ cents(checks[scenario.key].recordedCents) }}</span></p>
          <p>Cotado agora: {{ cents(checks[scenario.key].priceCents) }}</p>
          <p v-if="checks[scenario.key].message" class="text-xs text-muted">{{ checks[scenario.key].message }}</p>
        </div>
      </form>
    </section>
  </div>

  <section v-if="history.length" class="mt-6 rounded-2xl border border-line/70 bg-white p-4 shadow-sm">
    <h2 class="text-base font-semibold">Últimas conferências</h2>
    <ul class="mt-2 divide-y divide-line text-sm">
      <li v-for="run in history.slice(0, 20)" :key="run.id" class="flex flex-wrap items-center justify-between gap-2 py-2">
        <span>
          {{ dateTime.format(new Date(run.startedAt)) }} · {{ environmentName(catalog, run.environments[0]) }} ·
          {{ run.profiles.map((key) => groupLabel(catalog, key)).join(', ') }} · {{ run.startedBy?.name }}
        </span>
        <RouterLink :to="`/testes/execucoes/${run.id}`" class="font-medium text-brand hover:underline">Abrir</RouterLink>
      </li>
    </ul>
  </section>
</template>
