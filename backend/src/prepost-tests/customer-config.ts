// Fotografia da configuração do cliente que mexe no preço, tirada antes de cada
// execução. Comparada com a da execução anterior, separa "alguém mudou o
// cadastro" de "o código mudou". Só guarda campos escolhidos: a resposta de
// GET /customers/:id traz também o contrato dos Correios, com senha.

export type CustomerConfig = Record<string, string | number | boolean | null>;

export const CONFIG_LABELS: Record<string, string> = {
  customerType: 'Tipo de cliente',
  headoffice: 'Matriz',
  partner: 'Licença',
  packageTable: 'Tabela de pacote',
  packageTableCourier: 'Tabela usa valor Correios',
  reverseTable: 'Tabela de pacote reversa',
  insurance: 'Seguro (%)',
  maxInsurance: 'Seguro máximo do portal (%)',
  malha: 'Utiliza malha',
  malhaAllUnits: 'Malha em todas as unidades',
  malhaUnits: 'Unidades da malha',
  discountMalha: 'Desconto de malha (%)',
  services: 'Serviços (spread e malha)',
  cardposts: 'Cartões de postagem',
  limit: 'Limite de crédito',
  whatsapp: 'WhatsApp',
  calculatePricetable: 'Calcula valor de tabela',
};

type Raw = Record<string, any>;

const name = (value: Raw | null | undefined) => (value ? String(value.name ?? value.id ?? '') : null);
const numberOrNull = (value: unknown) => (value === null || value === undefined || value === '' ? null : Number(value));

export function customerConfig(raw: Raw): CustomerConfig {
  const services = (Array.isArray(raw.service) ? raw.service : [])
    .map((service: Raw) => `${service.code} spread ${Number(service.customSpread ?? 0)}% malha ${Number(service.customMalha ?? 0)}%`)
    .sort();
  const cardposts = (Array.isArray(raw.cardpost) ? raw.cardpost : [])
    .map(
      (item: Raw) =>
        `${item.cardpost?.code ?? '?'}${item.principal ? ' principal' : ''} tipo ${item.type ?? '?'}${item.value ? ` valor ${item.value}` : ''}`,
    )
    .sort();
  return {
    customerType: raw.customerType ?? null,
    headoffice: name(raw.headoffice),
    partner: name(raw.partner),
    packageTable: name(raw.packagetable),
    packageTableCourier: raw.packagetable ? Boolean(raw.packagetable.courier) : null,
    reverseTable: name(raw.packagetableReverse),
    insurance: numberOrNull(raw.insurance),
    maxInsurance: numberOrNull(raw.maxInsurance),
    malha: Boolean(raw.malha),
    malhaAllUnits: raw.malhaAllUnits ?? null,
    malhaUnits: Array.isArray(raw.malhaUnits) ? raw.malhaUnits.length : null,
    discountMalha: numberOrNull(raw.discount_malha),
    services: services.join(', ') || null,
    cardposts: cardposts.join(', ') || null,
    limit: numberOrNull(raw.limit),
    whatsapp: Boolean(raw.whatsapp),
    calculatePricetable: raw.calculatePricetable ?? null,
  };
}

export interface ConfigChange {
  environment: string;
  profile: string;
  field: string;
  from: unknown;
  to: unknown;
}

export function configChanges(previous: CustomerConfig, current: CustomerConfig) {
  return Object.keys(current)
    .filter((field) => JSON.stringify(previous[field] ?? null) !== JSON.stringify(current[field] ?? null))
    .map((field) => ({ field, from: previous[field] ?? null, to: current[field] ?? null }));
}
