<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { api } from '../api/client';
import { PERMISSIONS } from '../auth/permissions';
import { can } from '../auth/session';
import AppButton from '../components/AppButton.vue';
import AppDialog from '../components/AppDialog.vue';
import ErrorMessage from '../components/ErrorMessage.vue';
import PageHeader from '../components/PageHeader.vue';
import { dateTime, environmentName, groupLabel, runTitle, STATUS_LABEL, useCatalog } from '../prepost-tests/format';
import type { Catalog, CustomerOption, Run, RunWithResults } from '../prepost-tests/types';

const INTERNAL_LOGIN = 'qapreco.interno';

const router = useRouter();
const catalog = ref<Catalog | null>(null);
const runs = ref<Run[]>([]);
const error = ref('');
const loading = ref(false);
const dialog = ref<InstanceType<typeof AppDialog>>();
let timer: ReturnType<typeof setInterval> | undefined;

const canRun = computed(() => can(PERMISSIONS.PREPOST_TESTS_RUN));
const canCreate = computed(() => can(PERMISSIONS.PREPOST_TESTS_CREATE));
const groups = computed(() => [...(catalog.value?.profiles.map((item) => item.key) ?? []), 'acessos']);

const form = reactive({
  kind: 'quote' as 'quote' | 'create',
  environments: ['qa', 'production'] as string[],
  target: 'profiles' as 'profiles' | 'customer',
  profiles: [] as string[],
  deactivate: true,
  term: '',
});
const customer = ref<CustomerOption | null>(null);
const customers = ref<CustomerOption[]>([]);
const searching = ref(false);
const starting = ref(false);
const formError = ref('');

// Criar pré-postagem de verdade só no QA e só para os clientes de teste.
watch(
  () => form.kind,
  (kind) => {
    if (kind === 'create') {
      form.environments = ['qa'];
      form.target = 'profiles';
    }
  },
);

async function load() {
  error.value = '';
  loading.value = true;
  try {
    catalog.value = await useCatalog();
    runs.value = await api<Run[]>('/prepost-tests/runs');
  } catch (cause) {
    error.value = (cause as Error).message;
  } finally {
    loading.value = false;
  }
}

function openForm(target: 'profiles' | 'customer' = 'profiles') {
  form.kind = 'quote';
  form.environments = ['qa', 'production'];
  form.target = target;
  form.profiles = [...groups.value];
  form.deactivate = true;
  form.term = '';
  customer.value = null;
  customers.value = [];
  formError.value = '';
  dialog.value?.open();
}

async function search() {
  formError.value = '';
  searching.value = true;
  try {
    customers.value = await api<CustomerOption[]>('/prepost-tests/customers', {
      query: { environment: form.environments.includes('production') ? 'production' : 'qa', term: form.term },
    });
    if (!customers.value.length) formError.value = 'Nenhum cliente encontrado';
  } catch (cause) {
    formError.value = (cause as Error).message;
  } finally {
    searching.value = false;
  }
}

async function start() {
  formError.value = '';
  if (!form.environments.length) return (formError.value = 'Escolha ao menos um ambiente');
  if (form.target === 'customer' && !customer.value) return (formError.value = 'Escolha o cliente a simular');
  if (form.target === 'profiles' && !form.profiles.length) return (formError.value = 'Escolha ao menos um perfil');
  starting.value = true;
  try {
    const run = await api<RunWithResults>('/prepost-tests/runs', {
      method: 'POST',
      body: {
        kind: form.kind,
        environments: form.environments,
        ...(form.target === 'customer'
          ? { customerId: customer.value!.id, customerName: customer.value!.name }
          : { profiles: form.profiles.length === groups.value.length ? [] : form.profiles }),
        ...(form.kind === 'create' ? { deactivate: form.deactivate } : {}),
      },
    });
    dialog.value?.close();
    router.push(`/testes/execucoes/${run.id}`);
  } catch (cause) {
    formError.value = (cause as Error).message;
  } finally {
    starting.value = false;
  }
}

function progress(run: Run) {
  const done = run.passed + run.failed + run.noReference + run.errors;
  return run.total ? `${done} de ${run.total}` : 'preparando';
}

onMounted(async () => {
  await load();
  // Enquanto houver execução em andamento, a lista se atualiza sozinha.
  timer = setInterval(() => {
    if (runs.value.some((run) => run.status === 'running')) load();
  }, 3000);
});
onBeforeUnmount(() => clearInterval(timer));

const chip = 'rounded-full px-2 py-0.5 text-xs font-medium';
</script>

<template>
  <PageHeader
    title="Testes de pré-postagem"
    description="Cotações e pré-postagens de teste na Mais Envios, comparadas com as referências guardadas neste projeto."
  >
    <div v-if="canRun" class="flex flex-wrap gap-2">
      <AppButton variant="secondary" @click="openForm('customer')">Simular cliente</AppButton>
      <AppButton @click="openForm()">Nova execução</AppButton>
    </div>
  </PageHeader>

  <ErrorMessage :message="error" class="mb-4" />

  <div
    v-if="catalog && !catalog.passwordConfigured"
    class="mb-4 rounded-2xl border border-accent/40 bg-white p-4 text-sm shadow-sm"
  >
    <p class="font-semibold">Falta a senha das contas de teste</p>
    <p class="mt-1 text-muted">
      Defina <code>MAISENVIOS_TEST_PASSWORD</code> no <code>.env</code> da API. As contas estão em
      <RouterLink to="/testes/cenarios" class="text-brand hover:underline">Cenários</RouterLink>.
    </p>
  </div>

  <div
    v-if="catalog && catalog.internalLogin !== INTERNAL_LOGIN"
    class="mb-4 rounded-2xl border border-brand/30 bg-white p-4 text-sm shadow-sm"
  >
    <p class="font-semibold">As cotações estão entrando com o usuário {{ catalog.internalLogin }}</p>
    <p class="mt-1 text-muted">
      É provisório, até a conta <code>{{ INTERNAL_LOGIN }}</code> existir no portal. Depois de criá-la, apague
      <code>MAISENVIOS_INTERNAL_LOGIN</code> do <code>.env</code> da API. A criação no QA e os testes de acesso continuam
      precisando das contas de teste.
    </p>
  </div>

  <div class="overflow-x-auto rounded-2xl border border-line/70 bg-white shadow-sm">
    <table class="w-full min-w-2xl text-left text-sm">
      <thead class="border-b border-line text-xs text-muted">
        <tr>
          <th class="px-4 py-3 font-medium">Quando</th>
          <th class="px-4 py-3 font-medium">Execução</th>
          <th class="px-4 py-3 font-medium">Ambientes</th>
          <th class="px-4 py-3 font-medium">Quem</th>
          <th class="px-4 py-3 font-medium">Resultado</th>
          <th class="px-4 py-3" />
        </tr>
      </thead>
      <tbody class="divide-y divide-line">
        <tr v-for="run in runs" :key="run.id">
          <td class="px-4 py-3 whitespace-nowrap text-muted">{{ dateTime.format(new Date(run.startedAt)) }}</td>
          <td class="px-4 py-3">
            <span class="font-medium">{{ runTitle(run) }}</span>
            <span v-if="run.profiles.length" class="block text-xs text-muted">
              {{ run.profiles.map((key) => groupLabel(catalog, key)).join(', ') }}
            </span>
          </td>
          <td class="px-4 py-3">{{ run.environments.map((key) => environmentName(catalog, key)).join(' e ') }}</td>
          <td class="px-4 py-3">{{ run.startedBy?.name ?? (run.trigger === 'schedule' ? 'Agendada' : '—') }}</td>
          <td class="px-4 py-3">
            <span v-if="run.status === 'running'" class="text-muted">{{ STATUS_LABEL.running }}: {{ progress(run) }}</span>
            <span v-else-if="run.status !== 'finished'" class="text-danger">{{ STATUS_LABEL[run.status] }}</span>
            <span v-else class="flex flex-wrap gap-1">
              <span v-if="run.failed" :class="[chip, 'bg-danger/10 text-danger']">{{ run.failed }} diferente(s)</span>
              <span v-if="run.passed" :class="[chip, 'bg-success/10 text-success']">{{ run.passed }} igual(is)</span>
              <span v-if="run.noReference" :class="[chip, 'bg-surface text-muted']">{{ run.noReference }} sem referência</span>
              <span v-if="run.errors" :class="[chip, 'bg-accent/15 text-accent-dark']">{{ run.errors }} não testado(s)</span>
              <span v-if="run.configChanges?.length" :class="[chip, 'bg-brand/10 text-brand']">cadastro mudou</span>
            </span>
          </td>
          <td class="px-4 py-3 text-right">
            <RouterLink :to="`/testes/execucoes/${run.id}`" class="text-sm font-medium text-brand hover:underline">
              Abrir
            </RouterLink>
          </td>
        </tr>
        <tr v-if="!runs.length && !loading">
          <td colspan="6" class="px-4 py-8 text-center text-muted">Nenhuma execução ainda.</td>
        </tr>
      </tbody>
    </table>
  </div>

  <AppDialog ref="dialog" :title="form.target === 'customer' ? 'Simular cliente' : 'Nova execução'">
    <form class="space-y-4" @submit.prevent="start">
      <ErrorMessage :message="formError" />

      <fieldset v-if="form.target === 'profiles'">
        <legend class="mb-1 text-sm font-medium">Tipo</legend>
        <label class="flex items-center gap-2 py-1 text-sm">
          <input v-model="form.kind" type="radio" value="quote" />
          Cotação (não cria nada)
        </label>
        <label v-if="canCreate" class="flex items-center gap-2 py-1 text-sm">
          <input v-model="form.kind" type="radio" value="create" />
          Criar pré-postagens no QA
        </label>
      </fieldset>

      <p v-if="form.kind === 'create'" class="rounded-md bg-accent/10 px-3 py-2 text-xs text-ink">
        Cada pré-postagem é registrada nos Correios com o contrato do cliente de teste e debita o limite dele, sem
        estorno. Não poste os objetos.
      </p>

      <fieldset>
        <legend class="mb-1 text-sm font-medium">Ambientes</legend>
        <label v-for="environment in catalog?.environments" :key="environment.key" class="flex items-center gap-2 py-1 text-sm">
          <input
            v-model="form.environments"
            type="checkbox"
            :value="environment.key"
            :disabled="form.kind === 'create' && !environment.allowsCreation"
          />
          {{ environment.name }}
          <span class="truncate text-xs text-muted">{{ environment.url }}</span>
        </label>
      </fieldset>

      <fieldset v-if="form.target === 'profiles'">
        <legend class="mb-1 text-sm font-medium">Perfis</legend>
        <div class="grid gap-x-4 sm:grid-cols-2">
          <label v-for="key in groups" :key="key" class="flex items-center gap-2 py-1 text-sm">
            <input v-model="form.profiles" type="checkbox" :value="key" />
            {{ groupLabel(catalog, key) }}
          </label>
        </div>
      </fieldset>

      <div v-else class="space-y-2">
        <p class="text-xs text-muted">
          Cota os cenários do perfil base como se fosse o cliente escolhido. Só consulta preço: não cria pré-postagem e
          não vira referência.
        </p>
        <div class="flex items-end gap-2">
          <div class="min-w-0 flex-1">
            <label for="customer-term" class="mb-1 block text-sm font-medium">Cliente (nome ou CNPJ)</label>
            <input
              id="customer-term"
              v-model="form.term"
              class="w-full rounded-md border border-line bg-white px-3 py-2 text-sm focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none"
              @keydown.enter.prevent="search"
            />
          </div>
          <AppButton variant="secondary" :loading="searching" :disabled="form.term.trim().length < 3" @click="search">
            Buscar
          </AppButton>
        </div>
        <ul v-if="customers.length" class="max-h-48 divide-y divide-line overflow-y-auto rounded-md border border-line">
          <li v-for="option in customers" :key="option.id">
            <label class="flex cursor-pointer items-start gap-2 px-3 py-2 text-sm hover:bg-surface">
              <input v-model="customer" type="radio" :value="option" class="mt-1" />
              <span class="min-w-0">
                <span class="block font-medium">{{ option.name }}</span>
                <span class="block truncate text-xs text-muted">{{ option.companyName }} · {{ option.document }}</span>
              </span>
            </label>
          </li>
        </ul>
      </div>

      <label v-if="form.kind === 'create'" class="flex items-center gap-2 text-sm">
        <input v-model="form.deactivate" type="checkbox" />
        Inativar no portal depois de conferir
      </label>

      <div class="flex justify-end gap-2 pt-2">
        <AppButton variant="secondary" @click="dialog?.close()">Cancelar</AppButton>
        <AppButton type="submit" :loading="starting">Iniciar</AppButton>
      </div>
    </form>
  </AppDialog>
</template>
