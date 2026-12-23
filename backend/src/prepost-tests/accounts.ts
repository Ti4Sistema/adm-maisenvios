// Contas de teste no portal da Mais Envios. Todas seguem o mesmo padrão para
// serem recriadas com os mesmos nomes no banco isolado de QA, quando existir.
// A lista completa, com o que configurar em cada cliente, está em
// docs/contas-de-teste.md. As senhas ficam só no .env (MAISENVIOS_TEST_PASSWORD).

export const NAME_PREFIX = 'QA PRECO';
export const LOGIN_PREFIX = 'qapreco';

// Tipos de usuário do portal (UserTypeEnum no backend da Mais Envios).
export const USER_TYPES = {
  internal: 'Interno (Mais Envios)',
  customer: 'Cliente',
  partner: 'Licença',
  branch: 'Filial',
} as const;
export type UserType = keyof typeof USER_TYPES;

export interface TestAccount {
  login: string;
  name: string;
  userType: UserType;
  // Perfil de cliente ao qual o usuário pertence; o interno não tem.
  profile?: string;
  purpose: string;
}

export const login = (suffix: string) => `${LOGIN_PREFIX}.${suffix}`;

export const INTERNAL_LOGIN = login('interno');

export const TEST_ACCOUNTS: TestAccount[] = [
  {
    login: INTERNAL_LOGIN,
    name: `${NAME_PREFIX} INTERNO`,
    userType: 'internal',
    purpose: 'Faz as cotações em nome de qualquer cliente, inclusive na simulação de cliente real',
  },
  { login: login('base'), name: `${NAME_PREFIX} BASE`, userType: 'customer', profile: 'base', purpose: 'Admin do cliente base' },
  { login: login('seguro'), name: `${NAME_PREFIX} SEGURO`, userType: 'customer', profile: 'seguro', purpose: 'Admin do cliente com seguro máximo' },
  { login: login('malha'), name: `${NAME_PREFIX} MALHA`, userType: 'customer', profile: 'malha', purpose: 'Admin do cliente com malha' },
  {
    login: login('malhaservico'),
    name: `${NAME_PREFIX} MALHA SERVICO`,
    userType: 'customer',
    profile: 'malha_servico',
    purpose: 'Admin do cliente sem malha, com % de malha no serviço',
  },
  { login: login('avista'), name: `${NAME_PREFIX} A VISTA`, userType: 'customer', profile: 'a_vista', purpose: 'Admin do cliente com tabela à vista' },
  { login: login('filial'), name: `${NAME_PREFIX} FILIAL`, userType: 'branch', profile: 'filial', purpose: 'Usuário da filial (tipo Filial)' },
  {
    login: login('licenciado'),
    name: `${NAME_PREFIX} LICENCIADO`,
    userType: 'customer',
    profile: 'licenciado',
    purpose: 'Admin do cliente que pertence à licença',
  },
  { login: login('licenca'), name: `${NAME_PREFIX} LICENCA`, userType: 'partner', profile: 'licenca', purpose: 'Usuário da licença (tipo Licença)' },
  {
    login: login('cartaoservico'),
    name: `${NAME_PREFIX} CARTAO SERVICO`,
    userType: 'customer',
    profile: 'cartao_servico',
    purpose: 'Admin do cliente com cartão do tipo Serviço',
  },
];

export function accountOf(profile: string): TestAccount | undefined {
  return TEST_ACCOUNTS.find((account) => account.profile === profile);
}
