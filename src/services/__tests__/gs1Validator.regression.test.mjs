// Parte B: el validador GS1 de precios es isValidGtin (src/utils/gtin.js): 8, 12, 13 y 14 dígitos. Sin BD.
// Correr: node src/services/__tests__/gs1Validator.regression.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { isValidGtin } = require(path.join(process.cwd(), 'src', 'utils', 'gtin.js'));

// Verificadores calculados (módulo 10, pesos 3-1 desde la derecha), no inventados.
const VALIDOS = [
  ['EAN8',   '96385074'],         // cuerpo 9638507 → 4
  ['UPC12',  '036000291452'],     // cuerpo 03600029145 → 2
  ['EAN13',  '7501031311309'],    // cuerpo 750103131130 → 9
  ['GTIN14', '10012345678902'],   // cuerpo 1001234567890 → 2 (ejemplo clásico de GS1)
  ['GTIN14', '17501031311306'],   // cuerpo 1750103131130 → 6
];
const cambiarUltimo = (c) => c.slice(0, -1) + ((Number(c.at(-1)) + 1) % 10);

for (const [tipo, code] of VALIDOS) {
  test(`isValidGtin acepta ${tipo} ${code}`, () => {
    assert.equal(isValidGtin(code), true);
  });
  test(`isValidGtin rechaza ${code} con el último dígito cambiado`, () => {
    assert.equal(isValidGtin(cambiarUltimo(code)), false);
  });
}

test('isValidGtin: largo o contenido inválido', () => {
  assert.equal(isValidGtin('123456789'), false);
  assert.equal(isValidGtin('123456789012345'), false);
  assert.equal(isValidGtin('abc'), false);
  assert.equal(isValidGtin(''), false);
  assert.equal(isValidGtin(null), false);
});
