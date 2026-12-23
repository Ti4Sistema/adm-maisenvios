import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { TEST_ACCOUNTS } from './accounts';
import { customerConfig, configChanges } from './customer-config';
import { evaluate } from './outcome';
import { allPairs } from './pairwise';
import { PROFILES } from './profiles';
import { renderReferences } from './references';
import { allScenarios, creationScenarios, quotePayload, quoteScenarios } from './scenarios';

test('todos os pares de valores aparecem ao menos uma vez', () => {
  const dimensions = { a: [1, 2, 3], b: ['x', 'y'], c: ['p', 'q', 'r', 's'], d: ['u'] };
  const rows = allPairs(dimensions);
  const keys = Object.keys(dimensions) as (keyof typeof dimensions)[];
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      for (const a of dimensions[keys[i]]) {
        for (const b of dimensions[keys[j]]) {
          assert.ok(
            rows.some((row) => row[keys[i]] === a && row[keys[j]] === b),
            `faltou o par ${keys[i]}=${a} ${keys[j]}=${b}`,
          );
        }
      }
    }
  }
  // Bem menos que as 24 combinações completas, e no mínimo o produto das duas maiores.
  assert.ok(rows.length >= 12 && rows.length < 24, `${rows.length} linhas`);
  assert.deepEqual(allPairs(dimensions), rows, 'mesma entrada, mesmos cenários');
});

test('uma dimensão só vira uma linha por valor', () => {
  assert.deepEqual(allPairs({ a: [1, 2] }), [{ a: 1 }, { a: 2 }]);
  assert.deepEqual(allPairs({}), []);
});

test('as chaves dos cenários são únicas e o total cabe numa execução', () => {
  const scenarios = allScenarios();
  assert.equal(new Set(scenarios.map((item) => item.key)).size, scenarios.length);
  const quotes = quoteScenarios();
  assert.ok(quotes.length > 60 && quotes.length < 200, `${quotes.length} cotações`);
  assert.equal(creationScenarios().length, PROFILES.reduce((sum, profile) => sum + profile.creation.length, 0));
});

test('cada perfil tem a conta do seu cliente', () => {
  for (const profile of PROFILES) {
    assert.ok(TEST_ACCOUNTS.some((account) => account.profile === profile.key), profile.key);
  }
  const logins = TEST_ACCOUNTS.map((account) => account.login);
  assert.equal(new Set(logins).size, logins.length);
  assert.ok(logins.every((login) => /^qapreco\.[a-z]+$/.test(login)));
});

test('a cotação manda o peso em gramas e os adicionais', () => {
  const payload = quotePayload(
    { service: '03298', route: 'sp-rj', weight: 15000, package: 'rolo', declared: 200, extras: 'ar-mp' },
    'cliente-1',
  );
  assert.equal(payload.customer, 'cliente-1');
  assert.equal(payload.weidth, 15000);
  assert.equal(payload.format, '002');
  assert.equal(payload.diameter, 10);
  assert.equal(payload.source, '01310100');
  assert.equal(payload.destiny, '22021001');
  assert.equal(payload.warning, true);
  assert.equal(payload.ownhand, true);
  assert.equal(payload.valuedeclared, 200);
  assert.equal('customer' in quotePayload(quoteScenarios()[0].input, null), false);
});

test('o resultado é comparado com a referência', () => {
  assert.equal(evaluate(25.1, { status: 'price', cents: 2510 }), 'pass');
  assert.equal(evaluate(25.1, { status: 'price', cents: 2511 }), 'fail');
  assert.equal(evaluate(25.1, { status: 'unavailable', message: '' }), 'fail');
  assert.equal(evaluate(null, { status: 'price', cents: 100 }), 'no_reference');
  assert.equal(evaluate('unavailable', { status: 'unavailable', message: '' }), 'pass');
  assert.equal(evaluate('error', { status: 'error', message: 'recusado' }), 'pass');
  assert.equal(evaluate('error', { status: 'price', cents: 100 }), 'fail');
  // Rede ou login: não dá para dizer que mudou.
  assert.equal(evaluate(25.1, { status: 'failure', message: 'sem resposta' }), 'error');
  assert.equal(evaluate('error', { status: 'failure', message: 'sem resposta' }), 'error');
});

test('as referências novas entram por cima das atuais, em ordem', () => {
  const result = renderReferences({ 'b.novo': 12.3, 'a.mudou': 'unavailable', 'c.igual': 5 }, { 'a.mudou': 9, 'c.igual': 5 });
  assert.equal(result.added, 1);
  assert.equal(result.changed, 1);
  assert.equal(result.unchanged, 1);
  assert.match(result.content, /'a\.mudou': 'unavailable',\n {2}'b\.novo': 12\.30,\n {2}'c\.igual': 5\.00,/);
  assert.match(result.content, /export const EXPECTED: Record<string, Expected> =/);
});

test('a configuração do cliente não guarda dados do contrato', () => {
  const config = customerConfig({
    insurance: '2',
    packagetable: { id: 't', name: 'TABELA QA', courier: true },
    service: [{ code: '03220', customSpread: 0, customMalha: 40 }],
    cardpost: [{ principal: true, type: '1', cardpost: { code: '0079505155', contract: { postofficepassword: 'segredo' } } }],
    contract: { postofficepassword: 'segredo' },
  });
  assert.equal(JSON.stringify(config).includes('segredo'), false);
  assert.equal(config.insurance, 2);
  assert.equal(config.packageTableCourier, true);
  assert.equal(config.services, '03220 spread 0% malha 40%');
  assert.deepEqual(configChanges(config, { ...config, insurance: 1 }), [{ field: 'insurance', from: 2, to: 1 }]);
});
