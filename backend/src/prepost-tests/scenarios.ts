import { accountOf, INTERNAL_LOGIN } from './accounts';
import { EXTRAS, PACKAGES, ROUTES, SERVICES } from './catalog';
import { EXPECTED, Expected } from './expected-prices';
import { allPairs } from './pairwise';
import { PROFILES, ScenarioInput, STANDARD_INPUT } from './profiles';

export type ScenarioKind = 'quote' | 'create';

export interface Scenario {
  key: string;
  kind: ScenarioKind;
  // Perfil (ou "acessos") em que o cenário aparece na tela.
  group: string;
  // Perfil cujo cliente é cotado ou recebe a pré-postagem.
  profile: string;
  // Login da conta de teste que chama a API.
  actor: string;
  input: ScenarioInput;
  description: string;
  expected: Expected | null;
}

export const ACCESS_GROUP = 'acessos';

// Cotações feitas pelo usuário do próprio cliente (e não pelo interno) e
// tentativas de cotar para um cliente que não é dele. Se a cotação "para outro
// cliente" der certo, um usuário consegue ver a tabela de outro cliente.
const ACCESS_CHECKS = [
  { name: 'cliente-proprio', actor: 'base', profile: 'base', description: 'Usuário do cliente cota para o próprio cliente' },
  { name: 'cliente-outro', actor: 'base', profile: 'seguro', description: 'Usuário do cliente cota para outro cliente' },
  { name: 'filial-propria', actor: 'filial', profile: 'filial', description: 'Usuário da filial cota para a própria filial' },
  { name: 'filial-matriz', actor: 'filial', profile: 'base', description: 'Usuário da filial cota para a matriz' },
  { name: 'licenca-cliente', actor: 'licenca', profile: 'licenciado', description: 'Usuário da licença cota para um cliente dela' },
  { name: 'licenca-outro', actor: 'licenca', profile: 'base', description: 'Usuário da licença cota para um cliente de fora' },
];

export function inputSlug(input: ScenarioInput) {
  return [input.service, input.route, `${input.weight}g`, input.package, `vd${input.declared}`, input.extras].join('.');
}

export function describe(input: ScenarioInput) {
  const service = SERVICES[input.service] ? `${SERVICES[input.service]} (${input.service})` : input.service;
  const weight = input.weight >= 1000 ? `${input.weight / 1000} kg` : `${input.weight} g`;
  const declared = input.declared ? `VD R$ ${input.declared}` : 'sem VD';
  return [service, ROUTES[input.route]?.label, weight, PACKAGES[input.package]?.label, declared, EXTRAS[input.extras]?.label]
    .filter(Boolean)
    .join(' · ');
}

function scenario(key: string, kind: ScenarioKind, group: string, profile: string, actor: string, input: ScenarioInput, description?: string): Scenario {
  return { key, kind, group, profile, actor, input, description: description ?? describe(input), expected: EXPECTED[key] ?? null };
}

export function quoteScenarios(): Scenario[] {
  const list: Scenario[] = [];
  for (const profile of PROFILES) {
    for (const combination of allPairs(profile.dimensions)) {
      const input = combination as unknown as ScenarioInput;
      list.push(scenario(`${profile.key}.${inputSlug(input)}`, 'quote', profile.key, profile.key, INTERNAL_LOGIN, input));
    }
  }
  for (const check of ACCESS_CHECKS) {
    const actor = accountOf(check.actor)!.login;
    list.push(
      scenario(`${ACCESS_GROUP}.${check.name}`, 'quote', ACCESS_GROUP, check.profile, actor, STANDARD_INPUT, check.description),
    );
  }
  return list;
}

// As pré-postagens de verdade são feitas pelo usuário do próprio cliente, como no dia a dia.
export function creationScenarios(): Scenario[] {
  return PROFILES.flatMap((profile) =>
    profile.creation.map((input) =>
      scenario(`criacao.${profile.key}.${inputSlug(input)}`, 'create', profile.key, profile.key, accountOf(profile.key)!.login, input),
    ),
  );
}

export function allScenarios(): Scenario[] {
  return [...quoteScenarios(), ...creationScenarios()];
}

export function findScenario(key: string): Scenario | undefined {
  return allScenarios().find((item) => item.key === key);
}

// Corpo de POST /price.deadline/deadlinePrice (cotação de um serviço).
export function quotePayload(input: ScenarioInput, customerId: string | null) {
  const route = ROUTES[input.route];
  const pack = PACKAGES[input.package];
  const extras = EXTRAS[input.extras];
  return {
    ...(customerId ? { customer: customerId } : {}),
    service: input.service,
    source: route.from.zip,
    destiny: route.to.zip,
    destinyAddress: route.to.street,
    destinyNumber: route.to.number,
    destinyNeighborhood: route.to.district,
    destinyCity: route.to.city,
    destinyState: route.to.state,
    weidth: input.weight,
    length: pack.length,
    width: pack.width,
    height: pack.height,
    diameter: pack.diameter,
    format: pack.format,
    valuedeclared: input.declared,
    ownhand: extras.ownHand,
    warning: extras.ar,
    digital: extras.digital,
  };
}

// Corpo de POST /prepost. Destinatário sem telefone e sem e-mail para não
// cadastrar notificações; o pedido leva a chave do cenário para achar depois.
export function createPayload(input: ScenarioInput, customerId: string, reference: string) {
  const route = ROUTES[input.route];
  const pack = PACKAGES[input.package];
  const extras = EXTRAS[input.extras];
  const recipient = 'QA PRECO DESTINATARIO';
  return {
    sender: {
      contact: 'QA PRECO REMETENTE',
      cep: route.from.zip,
      address: route.from.street,
      neighborhood: route.from.district,
      city: route.from.city,
      state: route.from.state,
      number: route.from.number,
      extent: '',
    },
    delivery: {
      delivery: null,
      contact: recipient,
      department: null,
      name: recipient,
      branch: null,
      cep: route.to.zip,
      address: route.to.street,
      neighborhood: route.to.district,
      city: route.to.city,
      state: route.to.state,
      number: route.to.number,
      extent: '',
    },
    contact: { phone: '', mail: '', federalid: '', invoice: '', care: '', request: reference, note: 'Teste de preço (adm-maisenvios)' },
    object: {
      object: null,
      package: null,
      mdp: '',
      ar: extras.ar,
      ardigital: extras.digital,
      ownhand: extras.ownHand,
      weight: input.weight,
      quantity: 1,
      type: null,
    },
    complement: {
      height: pack.height,
      width: pack.width,
      length: pack.length,
      value: input.declared,
      total: null,
      diameter: pack.diameter,
      type: pack.format,
    },
    service: input.service,
    customer: customerId,
  };
}
