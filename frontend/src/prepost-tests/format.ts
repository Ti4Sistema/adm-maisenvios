import { ref } from 'vue';
import { api } from '../api/client';
import type { Catalog, Expected, Outcome, Run } from './types';

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function cents(value: number | null | undefined) {
  return value === null || value === undefined ? '—' : money.format(value / 100);
}

export function expectedLabel(value: Expected | null | undefined) {
  if (value === null || value === undefined) return '—';
  if (value === 'unavailable') return 'Indisponível';
  if (value === 'error') return 'Recusado';
  return money.format(value);
}

export const OUTCOME_CLASS: Record<Outcome, string> = {
  pass: 'bg-success/10 text-success',
  fail: 'bg-danger/10 text-danger',
  no_reference: 'bg-surface text-muted',
  error: 'bg-accent/15 text-accent-dark',
};

export const KIND_LABEL: Record<Run['kind'], string> = {
  quote: 'Cotação',
  create: 'Criação no QA',
  manual: 'Roteiro manual',
};

export const STATUS_LABEL: Record<Run['status'], string> = {
  running: 'Em andamento',
  finished: 'Concluída',
  failed: 'Falhou',
  interrupted: 'Interrompida',
};

export function runTitle(run: Run) {
  if (run.customerName || run.customerId) return `Simulação: ${run.customerName ?? run.customerId}`;
  return KIND_LABEL[run.kind];
}

// O catálogo (perfis, cenários, contas) não muda enquanto a API está no ar.
const catalog = ref<Catalog | null>(null);
let loading: Promise<Catalog> | null = null;

export async function useCatalog() {
  if (!catalog.value) {
    loading ??= api<Catalog>('/prepost-tests/catalog');
    try {
      catalog.value = await loading;
    } catch (error) {
      loading = null;
      throw error;
    }
  }
  return catalog.value;
}

export function environmentName(catalogValue: Catalog | null, key: string) {
  return catalogValue?.environments.find((item) => item.key === key)?.name ?? key;
}

export function groupLabel(catalogValue: Catalog | null, key: string) {
  if (key === 'acessos') return 'Acessos por tipo de usuário';
  if (key === 'cliente') return 'Cliente simulado';
  return catalogValue?.profiles.find((item) => item.key === key)?.label ?? key;
}
