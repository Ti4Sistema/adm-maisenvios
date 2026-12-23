// Valores usados para montar os cenários. As chaves entram na chave do cenário
// (e na referência gravada em expected-prices.ts): renomear uma chave faz o
// cenário perder a referência.

export const SERVICES: Record<string, string> = {
  '03298': 'PAC',
  '03220': 'SEDEX',
  '04227': 'Mini Envios',
  '03158': 'SEDEX 10',
  '03140': 'SEDEX 12',
};

export interface Address {
  zip: string;
  street: string;
  number: string;
  district: string;
  city: string;
  state: string;
}

export interface Route {
  label: string;
  from: Address;
  to: Address;
}

// Endereços conferidos no ViaCEP. A origem padrão é São Paulo capital; uma rota
// sai do interior para cobrir a malha e a faixa no sentido contrário.
const PAULISTA: Address = { zip: '01310100', street: 'Avenida Paulista', number: '1000', district: 'Bela Vista', city: 'São Paulo', state: 'SP' };
const FARIA_LIMA: Address = { zip: '04538133', street: 'Avenida Brigadeiro Faria Lima', number: '3477', district: 'Itaim Bibi', city: 'São Paulo', state: 'SP' };
const CAMPINAS: Address = { zip: '13010001', street: 'Avenida Doutor Moraes Salles', number: '100', district: 'Centro', city: 'Campinas', state: 'SP' };
const RIBEIRAO: Address = { zip: '14010060', street: 'Rua Saldanha Marinho', number: '100', district: 'Centro', city: 'Ribeirão Preto', state: 'SP' };
const RIO: Address = { zip: '22021001', street: 'Avenida Atlântica', number: '1702', district: 'Copacabana', city: 'Rio de Janeiro', state: 'RJ' };
const PELOTAS: Address = { zip: '96010000', street: 'Rua Félix Xavier da Cunha', number: '100', district: 'Centro', city: 'Pelotas', state: 'RS' };
const MANAUS: Address = { zip: '69005010', street: 'Rua Barão de São Domingos', number: '100', district: 'Centro', city: 'Manaus', state: 'AM' };
const PARINTINS: Address = { zip: '69151000', street: 'Avenida Amazonas', number: '100', district: 'Centro', city: 'Parintins', state: 'AM' };

export const ROUTES: Record<string, Route> = {
  'sp-local': { label: 'SP capital → SP capital', from: PAULISTA, to: FARIA_LIMA },
  'sp-interior': { label: 'SP capital → interior de SP', from: PAULISTA, to: RIBEIRAO },
  'interior-sp': { label: 'Interior de SP → SP capital', from: CAMPINAS, to: PAULISTA },
  'sp-rj': { label: 'SP capital → RJ capital', from: PAULISTA, to: RIO },
  'sp-rs-interior': { label: 'SP capital → interior do RS', from: PAULISTA, to: PELOTAS },
  'sp-am': { label: 'SP capital → AM capital', from: PAULISTA, to: MANAUS },
  'sp-am-interior': { label: 'SP capital → interior do AM', from: PAULISTA, to: PARINTINS },
};

// Faixas que mudam o cálculo: até 10 kg vem da tabela, acima soma o kg adicional
// e o preço para de subir em 30 kg.
export const WEIGHTS = [300, 1000, 10000, 15000, 30000, 31000] as const;

export interface Package {
  label: string;
  // 001 caixa, 002 rolo, 003 envelope.
  format: '001' | '002' | '003';
  length: number;
  width: number;
  height: number;
  diameter: number;
}

export const PACKAGES: Record<string, Package> = {
  envelope: { label: 'Envelope 24×16×1', format: '003', length: 24, width: 16, height: 1, diameter: 0 },
  'caixa-pequena': { label: 'Caixa mínima 16×11×2', format: '001', length: 16, width: 11, height: 2, diameter: 0 },
  'caixa-media': { label: 'Caixa 30×20×15', format: '001', length: 30, width: 20, height: 15, diameter: 0 },
  'caixa-grande': { label: 'Caixa 60×50×40 (cubagem alta)', format: '001', length: 60, width: 50, height: 40, diameter: 0 },
  'caixa-comprida': { label: 'Caixa 100×20×20 (lado comprido)', format: '001', length: 100, width: 20, height: 20, diameter: 0 },
  rolo: { label: 'Rolo 50 cm, diâmetro 10', format: '002', length: 50, width: 0, height: 0, diameter: 10 },
};

// 20 fica abaixo do mínimo dos Correios para o seguro; 5000 passa do máximo de alguns serviços.
export const DECLARED_VALUES = [0, 20, 200, 5000] as const;

export interface Extras {
  label: string;
  ar: boolean;
  ownHand: boolean;
  digital: boolean;
}

export const EXTRAS: Record<string, Extras> = {
  nenhum: { label: 'Sem adicionais', ar: false, ownHand: false, digital: false },
  ar: { label: 'AR', ar: true, ownHand: false, digital: false },
  mp: { label: 'Mão própria', ar: false, ownHand: true, digital: false },
  'ar-mp': { label: 'AR e mão própria', ar: true, ownHand: true, digital: false },
  digital: { label: 'AR digital', ar: false, ownHand: false, digital: true },
};
