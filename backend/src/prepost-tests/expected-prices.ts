// Referências: o resultado considerado certo para cada cenário, pela chave do
// cenário. Um número é o preço em reais; 'unavailable' quer dizer que o serviço
// deve vir indisponível; 'error' quer dizer que a Mais Envios deve recusar.
//
// Este arquivo só muda numa tarefa própria deste projeto, nunca junto com uma
// mudança no maisenvios: é o que garante que o teste não foi ajustado para
// passar. Quando uma diferença de preço for conferida e estiver certa, gere o
// trecho novo em Testes › Execuções › Gerar referências e cole aqui.

export type Expected = number | 'unavailable' | 'error';

export const EXPECTED: Record<string, Expected> = {};
