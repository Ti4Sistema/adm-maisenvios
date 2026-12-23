<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import ErrorMessage from '../components/ErrorMessage.vue';
import PageHeader from '../components/PageHeader.vue';
import { expectedLabel, groupLabel, useCatalog } from '../prepost-tests/format';
import type { Catalog, Scenario } from '../prepost-tests/types';

const catalog = ref<Catalog | null>(null);
const error = ref('');
const open = ref<string | null>(null);

const groups = computed(() => {
  const keys = [...(catalog.value?.profiles.map((item) => item.key) ?? []), 'acessos'];
  return keys.map((key) => {
    const scenarios = catalog.value?.scenarios.filter((item) => item.group === key) ?? [];
    return {
      key,
      profile: catalog.value?.profiles.find((item) => item.key === key) ?? null,
      quotes: scenarios.filter((item) => item.kind === 'quote'),
      creations: scenarios.filter((item) => item.kind === 'create'),
      withReference: scenarios.filter((item) => item.expected !== null).length,
      total: scenarios.length,
    };
  });
});

function kindLabel(scenario: Scenario) {
  return scenario.kind === 'create' ? 'Criação' : 'Cotação';
}

onMounted(async () => {
  try {
    catalog.value = await useCatalog();
  } catch (cause) {
    error.value = (cause as Error).message;
  }
});
</script>

<template>
  <PageHeader
    title="Cenários e contas de teste"
    description="O que cada perfil testa, como o cliente de teste deve estar configurado no portal e as referências em vigor."
  />

  <ErrorMessage :message="error" class="mb-4" />

  <template v-if="catalog">
    <section class="mb-6 rounded-2xl border border-line/70 bg-white p-4 shadow-sm">
      <h2 class="text-base font-semibold">Contas de teste no portal</h2>
      <p class="mt-1 text-sm text-muted">
        Todas usam a senha de <code>MAISENVIOS_TEST_PASSWORD</code> (no <code>.env</code> da API). A lista e a
        configuração de cada cliente estão em <code>docs/contas-de-teste.md</code>, para recriar com os mesmos nomes
        no banco isolado de QA.
      </p>
      <div class="mt-3 overflow-x-auto">
        <table class="w-full min-w-xl text-left text-sm">
          <thead class="border-b border-line text-xs text-muted">
            <tr>
              <th class="py-2 pr-4 font-medium">Login</th>
              <th class="py-2 pr-4 font-medium">Nome</th>
              <th class="py-2 pr-4 font-medium">Tipo de usuário</th>
              <th class="py-2 font-medium">Para quê</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line">
            <tr v-for="account in catalog.accounts" :key="account.login">
              <td class="py-2 pr-4 font-mono text-xs">{{ account.login }}</td>
              <td class="py-2 pr-4">{{ account.name }}</td>
              <td class="py-2 pr-4">{{ catalog.userTypes[account.userType] }}</td>
              <td class="py-2 text-muted">
                {{ account.purpose }}
                <span
                  v-if="account.userType === 'internal' && catalog.internalLogin !== account.login"
                  class="mt-0.5 block text-xs font-medium text-brand"
                >
                  Por enquanto as chamadas dela entram com {{ catalog.internalLogin }} (MAISENVIOS_INTERNAL_LOGIN)
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="mb-6 grid gap-3 sm:grid-cols-2">
      <div v-for="environment in catalog.environments" :key="environment.key" class="rounded-2xl border border-line/70 bg-white p-4 shadow-sm">
        <p class="font-semibold">{{ environment.name }}</p>
        <p class="truncate font-mono text-xs text-muted">{{ environment.url }}</p>
        <p class="mt-1 text-xs text-muted">
          {{ environment.allowsCreation ? 'Cotação e criação de pré-postagens de teste' : 'Só cotação' }}
        </p>
      </div>
    </section>

    <div class="space-y-3">
      <section v-for="group in groups" :key="group.key" class="rounded-2xl border border-line/70 bg-white shadow-sm">
        <button
          type="button"
          class="flex w-full flex-wrap items-start justify-between gap-2 p-4 text-left"
          :aria-expanded="open === group.key"
          @click="open = open === group.key ? null : group.key"
        >
          <span class="min-w-0">
            <span class="block font-semibold">{{ groupLabel(catalog, group.key) }}</span>
            <span v-if="group.profile" class="block text-xs text-muted">Cliente: {{ group.profile.customerName }}</span>
            <span class="mt-1 block text-sm text-muted">
              {{ group.profile?.description ?? 'Cotações feitas pelo usuário de cada tipo, para o próprio cliente e para clientes que não são dele.' }}
            </span>
          </span>
          <span class="shrink-0 text-xs text-muted">
            {{ group.quotes.length }} cotação(ões) · {{ group.creations.length }} criação(ões) · {{ group.withReference }} de
            {{ group.total }} com referência
          </span>
        </button>
        <div v-if="open === group.key" class="border-t border-line p-4">
          <template v-if="group.profile">
            <p class="text-sm font-medium">Configuração do cliente no portal</p>
            <ul class="mt-1 mb-4 list-disc pl-5 text-sm text-muted">
              <li v-for="item in group.profile.setup" :key="item">{{ item }}</li>
            </ul>
          </template>
          <div class="overflow-x-auto">
            <table class="w-full min-w-xl text-left text-sm">
              <thead class="border-b border-line text-xs text-muted">
                <tr>
                  <th class="py-2 pr-4 font-medium">Tipo</th>
                  <th class="py-2 pr-4 font-medium">Cenário</th>
                  <th class="py-2 pr-4 font-medium">Conta</th>
                  <th class="py-2 font-medium">Referência</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-line">
                <tr v-for="scenario in [...group.quotes, ...group.creations]" :key="scenario.key">
                  <td class="py-2 pr-4">{{ kindLabel(scenario) }}</td>
                  <td class="py-2 pr-4">
                    {{ scenario.description }}
                    <span class="block font-mono text-[11px] text-muted">{{ scenario.key }}</span>
                  </td>
                  <td class="py-2 pr-4 font-mono text-xs">{{ scenario.actor }}</td>
                  <td class="py-2 whitespace-nowrap">{{ expectedLabel(scenario.expected) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  </template>
</template>
