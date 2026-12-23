// Toda permissão do sistema nasce aqui e é exigida com @RequirePermission.
export const PERMISSIONS = {
  ADMINISTRATORS_READ: 'administrators.read',
  ADMINISTRATORS_MANAGE: 'administrators.manage',
  AUDIT_READ: 'audit.read',
  REGISTRATIONS_READ: 'registrations.read',
  REGISTRATIONS_EDIT: 'registrations.edit',
  // Editar ou excluir um pré-cadastro que já foi aprovado.
  REGISTRATIONS_EDIT_APPROVED: 'registrations.edit_approved',
  REGISTRATIONS_APPROVE: 'registrations.approve',
  PREPOST_TESTS_READ: 'prepost_tests.read',
  // Rodar cotações na Mais Envios (QA e produção) e simular um cliente real.
  PREPOST_TESTS_RUN: 'prepost_tests.run',
  // Criar pré-postagens de verdade no QA: vão para os Correios e debitam o limite.
  PREPOST_TESTS_CREATE: 'prepost_tests.create',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
