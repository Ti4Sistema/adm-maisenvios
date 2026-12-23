import type { Expected } from './expected-prices';

// O que a Mais Envios devolveu num cenário. "error" é uma recusa da Mais Envios
// (ex.: licença não pode ter pré-postagem); "failure" é quando não deu para
// saber (rede, login, erro interno da Mais Envios) e não vira referência.
export type Observed =
  | { status: 'price'; cents: number }
  | { status: 'unavailable'; message: string }
  | { status: 'error'; message: string }
  | { status: 'failure'; message: string };

export const OUTCOMES = {
  pass: 'Igual à referência',
  fail: 'Diferente da referência',
  no_reference: 'Sem referência',
  error: 'Não foi possível testar',
} as const;
export type Outcome = keyof typeof OUTCOMES;

export const toCents = (reais: number) => Math.round(reais * 100);

// Sem referência, o resultado só fica registrado para virar referência depois.
export function evaluate(expected: Expected | null, observed: Observed): Outcome {
  if (observed.status === 'failure') return 'error';
  if (expected === null) return 'no_reference';
  if (expected === 'error' || expected === 'unavailable') return observed.status === expected ? 'pass' : 'fail';
  return observed.status === 'price' && observed.cents === toCents(expected) ? 'pass' : 'fail';
}

// Valor no formato de expected-prices.ts; null quando não deu para testar.
export function asExpected(observed: Observed): Expected | null {
  if (observed.status === 'failure') return null;
  if (observed.status === 'price') return observed.cents / 100;
  return observed.status;
}

export function messageOf(observed: Observed): string | null {
  return observed.status === 'price' ? null : observed.message;
}
