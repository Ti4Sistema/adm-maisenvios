import { EXPECTED, Expected } from './expected-prices';

// Monta o conteúdo novo de expected-prices.ts: as referências atuais com os
// resultados escolhidos por cima. Quem decide colar é uma pessoa, numa tarefa
// própria deste projeto.

const HEADER = `// Referências: o resultado considerado certo para cada cenário, pela chave do
// cenário. Um número é o preço em reais; 'unavailable' quer dizer que o serviço
// deve vir indisponível; 'error' quer dizer que a Mais Envios deve recusar.
//
// Este arquivo só muda numa tarefa própria deste projeto, nunca junto com uma
// mudança no maisenvios: é o que garante que o teste não foi ajustado para
// passar. Quando uma diferença de preço for conferida e estiver certa, gere o
// trecho novo em Testes › Execuções › Gerar referências e cole aqui.

export type Expected = number | 'unavailable' | 'error';
`;

function literal(value: Expected) {
  return typeof value === 'number' ? value.toFixed(2) : `'${value}'`;
}

export function renderReferences(updates: Record<string, Expected>, current: Record<string, Expected> = EXPECTED) {
  const merged = { ...current, ...updates };
  const keys = Object.keys(merged).sort();
  let added = 0;
  let changed = 0;
  for (const [key, value] of Object.entries(updates)) {
    if (!(key in current)) added++;
    else if (current[key] !== value) changed++;
  }
  const body = keys.length
    ? `{\n${keys.map((key) => `  '${key}': ${literal(merged[key])},`).join('\n')}\n}`
    : '{}';
  return {
    content: `${HEADER}\nexport const EXPECTED: Record<string, Expected> = ${body};\n`,
    added,
    changed,
    unchanged: Object.keys(updates).length - added - changed,
  };
}
