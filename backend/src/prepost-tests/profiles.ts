import { NAME_PREFIX } from './accounts';
import { DECLARED_VALUES, EXTRAS, PACKAGES, ROUTES, SERVICES, WEIGHTS } from './catalog';

// Perfis de cliente de teste. Cada um é um cliente no portal configurado como
// descrito em `setup` (detalhes em docs/contas-de-teste.md) e testa o que muda
// o preço nesse tipo de cliente. As dimensões viram cenários por pares
// (pairwise.ts): o perfil base varia tudo, os outros variam o que interessa a eles.

export interface ScenarioInput {
  service: string;
  route: string;
  weight: number;
  package: string;
  declared: number;
  extras: string;
}

export type ProfileDimensions = {
  service: readonly string[];
  route: readonly string[];
  weight: readonly number[];
  package: readonly string[];
  declared: readonly number[];
  extras: readonly string[];
};

export interface Profile {
  key: string;
  label: string;
  // Nome fantasia do cliente no portal; é por ele que o cliente é encontrado.
  customerName: string;
  description: string;
  setup: string[];
  dimensions: ProfileDimensions;
  // Pré-postagens criadas de verdade no QA (e no roteiro manual): poucas por perfil.
  creation: ScenarioInput[];
}

const ALL_SERVICES = Object.keys(SERVICES);
// Cenário padrão: SEDEX de SP para o Rio, 1 kg, caixa média, sem adicionais.
export const STANDARD_INPUT: ScenarioInput = {
  service: '03220',
  route: 'sp-rj',
  weight: 1000,
  package: 'caixa-media',
  declared: 0,
  extras: 'nenhum',
};
const only = (input: Partial<ScenarioInput>): ScenarioInput => ({ ...STANDARD_INPUT, ...input });

function dimensions(overrides: Partial<ProfileDimensions>): ProfileDimensions {
  return {
    service: ['03298', '03220'],
    route: ['sp-rj'],
    weight: [1000],
    package: ['caixa-media'],
    declared: [0],
    extras: ['nenhum'],
    ...overrides,
  };
}

const BASE_SETUP = [
  'Tabela de pacote QA PRECO TABELA (cópia da tabela padrão, usada só pelos clientes de teste)',
  'Serviços 03298, 03220, 04227, 03158 e 03140 sem spread e sem % de malha',
  'Seguro 1%, sem malha, WhatsApp desligado, sem webhooks',
  'Cartão de postagem do contrato padrão como principal',
  'Limite de crédito alto (as pré-postagens debitam e não estornam)',
];

export const PROFILES: Profile[] = [
  {
    key: 'base',
    label: 'Cliente base',
    customerName: `${NAME_PREFIX} BASE`,
    description: 'Tabela de teste, seguro 1%, sem spread e sem malha. Varia serviço, trecho, peso, embalagem, valor declarado e adicionais.',
    setup: BASE_SETUP,
    dimensions: {
      service: ALL_SERVICES,
      route: Object.keys(ROUTES),
      weight: WEIGHTS,
      package: Object.keys(PACKAGES),
      declared: DECLARED_VALUES,
      extras: Object.keys(EXTRAS),
    },
    creation: [
      only({}),
      only({ service: '03298', route: 'sp-interior', declared: 200, extras: 'ar' }),
      only({ service: '04227', route: 'sp-local', weight: 300, package: 'envelope' }),
    ],
  },
  {
    key: 'seguro',
    label: 'Seguro máximo',
    customerName: `${NAME_PREFIX} SEGURO`,
    description: 'Seguro no teto permitido. Varia o valor declarado em torno do mínimo dos Correios.',
    setup: [...BASE_SETUP.slice(0, 2), 'Seguro no máximo permitido pelo parâmetro do portal, sem malha, WhatsApp desligado', ...BASE_SETUP.slice(3)],
    dimensions: dimensions({ declared: [0, 20, 26, 200, 1000, 5000] }),
    creation: [only({ declared: 1000 })],
  },
  {
    key: 'malha',
    label: 'Malha',
    customerName: `${NAME_PREFIX} MALHA`,
    description: 'Malha ligada em todas as unidades, com desconto padrão e % de malha por serviço. Varia o trecho.',
    setup: [
      ...BASE_SETUP.slice(0, 1),
      'Malha ligada, todas as unidades, desconto de malha 10%',
      '% de malha no serviço: 03298 5%, 03220 40%, demais sem %',
      'Seguro 1%, WhatsApp desligado, sem webhooks',
      ...BASE_SETUP.slice(3),
    ],
    dimensions: dimensions({ service: ['03298', '03220', '04227'], route: Object.keys(ROUTES), weight: [1000, 15000] }),
    creation: [only({ route: 'interior-sp' })],
  },
  {
    key: 'malha_servico',
    label: 'Sem malha, com % no serviço',
    customerName: `${NAME_PREFIX} MALHA SERVICO`,
    description: 'Malha desligada, mas com % de malha gravado no serviço. O desconto não deveria ser aplicado.',
    setup: [
      ...BASE_SETUP.slice(0, 1),
      'Serviços 03298, 03220, 04227, 03158 e 03140 sem spread; % de malha no serviço: 03298 5%, 03220 10%',
      'Malha desligada, seguro 1%, WhatsApp desligado, sem webhooks',
      ...BASE_SETUP.slice(3),
    ],
    dimensions: dimensions({ route: ['sp-rj', 'interior-sp', 'sp-local'] }),
    creation: [only({ route: 'interior-sp' })],
  },
  {
    key: 'a_vista',
    label: 'Tabela à vista',
    customerName: `${NAME_PREFIX} A VISTA`,
    description: 'Tabela de pacote com "usa valor Correios" ligado: o preço vem da API dos Correios.',
    setup: ['Tabela de pacote QA PRECO TABELA A VISTA, com a opção "usa valor Correios" ligada', ...BASE_SETUP.slice(1)],
    dimensions: dimensions({
      service: ALL_SERVICES,
      route: ['sp-rj', 'sp-am-interior'],
      weight: [1000, 15000],
      package: ['caixa-media', 'caixa-grande'],
      declared: [0, 200],
      extras: ['nenhum', 'ar'],
    }),
    creation: [only({})],
  },
  {
    key: 'filial',
    label: 'Filial',
    customerName: `${NAME_PREFIX} FILIAL`,
    description: 'Filial do cliente base com configuração própria (seguro de 1,5%), diferente da matriz.',
    setup: [
      'Tipo Filial, matriz QA PRECO BASE',
      ...BASE_SETUP.slice(0, 2),
      'Seguro 1,5%, sem malha, WhatsApp desligado, sem webhooks',
      ...BASE_SETUP.slice(3),
    ],
    dimensions: dimensions({ route: ['sp-rj', 'sp-interior'], declared: [0, 200] }),
    creation: [only({})],
  },
  {
    key: 'licenciado',
    label: 'Cliente de licença',
    customerName: `${NAME_PREFIX} LICENCIADO`,
    description: 'Cliente criado dentro da licença QA PRECO LICENCA.',
    setup: ['Cliente da licença QA PRECO LICENCA', ...BASE_SETUP],
    dimensions: dimensions({ route: ['sp-rj', 'sp-interior'], declared: [0, 200] }),
    creation: [only({})],
  },
  {
    key: 'licenca',
    label: 'Licença',
    customerName: `${NAME_PREFIX} LICENCA`,
    description: 'A própria licença. O portal não deixa licença ter pré-postagem: a criação deve ser recusada.',
    setup: ['Tipo Licença', ...BASE_SETUP],
    dimensions: dimensions({ service: ['03220'] }),
    creation: [only({})],
  },
  {
    key: 'cartao_servico',
    label: 'Cartão do tipo Serviço',
    customerName: `${NAME_PREFIX} CARTAO SERVICO`,
    description: 'Cartão principal do tipo Serviço, com valor percentual.',
    setup: [...BASE_SETUP.slice(0, 3), 'Cartão principal do tipo Serviço, valor 10%', ...BASE_SETUP.slice(4)],
    dimensions: dimensions({}),
    creation: [only({})],
  },
];

export function profileOf(key: string): Profile | undefined {
  return PROFILES.find((profile) => profile.key === key);
}
