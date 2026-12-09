// Parte B: validateGS1 (8/12/13/14) y no-regresión de validateGTIN (8/12/13). Sin BD.
// Correr: node src/services/__tests__/gs1Validator.regression.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { validateGTIN, validateGS1 } = require(path.join(process.cwd(), 'src', 'utils', 'gtinValidator.js'));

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
  test(`validateGS1 acepta ${tipo} ${code}`, () => {
    assert.deepEqual(validateGS1(code), { valid: true, type: tipo });
  });
  test(`validateGS1 rechaza ${code} con el último dígito cambiado`, () => {
    const r = validateGS1(cambiarUltimo(code));
    assert.equal(r.valid, false);
    assert.equal(r.type, tipo);
    assert.equal(r.reason, 'Dígito verificador inválido');
  });
}

test('validateGS1: largo o contenido inválido', () => {
  assert.equal(validateGS1('123456789').reason, 'Longitud inválida');
  assert.equal(validateGS1('123456789012345').reason, 'Longitud inválida');
  assert.equal(validateGS1('abc').reason, 'Código no numérico');
  assert.equal(validateGS1('').valid, false);
  assert.equal(validateGS1(null).valid, false);
});

// ── no-regresión: validateGTIN sigue sin aceptar 14 dígitos (la carga de productos lo usa) ──
test('validateGTIN NO acepta GTIN-14 (comportamiento intacto)', () => {
  assert.deepEqual(validateGTIN('10012345678902'), { valid: false, type: null, reason: 'Longitud inválida' });
});
test('validateGTIN sigue aceptando 8, 12 y 13', () => {
  for (const [tipo, code] of VALIDOS.filter(([t]) => t !== 'GTIN14')) {
    assert.deepEqual(validateGTIN(code), { valid: true, type: tipo });
    assert.equal(validateGTIN(cambiarUltimo(code)).valid, false);
  }
});
test('validateGS1 coincide con validateGTIN en todo lo que no es de 14 dígitos', () => {
  let n = 7;
  const rnd = () => (n = (n * 1103515245 + 12345) % 2147483648);
  for (let i = 0; i < 3000; i++) {
    const len = [8, 12, 13][i % 3];
    let c = '';
    for (let k = 0; k < len; k++) c += rnd() % 10;
    assert.deepEqual(validateGS1(c), validateGTIN(c), c);
  }
});
