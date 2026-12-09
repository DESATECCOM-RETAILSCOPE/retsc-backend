// Parte B (B3): lector de precios. Sin BD ni Azure.
// Correr: node src/services/__tests__/priceReader.regression.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { leerPrecios } = require(path.join(process.cwd(), 'src', 'utils', 'priceReader.js'));

const OPC = { min: 100, max: 200000 };
const leer = (t, o = OPC) => leerPrecios(t, o);
const resumen = (t, o) => leer(t, o).map((p) => [p.valor, p.moneda]);

// ── los 8 casos de la tabla del encargo ──
test('"₡1.250" → 1250 CRC',    () => assert.deepEqual(resumen('₡1.250'), [[1250, 'CRC']]));
test('"1 250" → 1250 CRC',     () => assert.deepEqual(resumen('1 250'), [[1250, 'CRC']]));
test('"₡2,495.00" → 2495 CRC', () => assert.deepEqual(resumen('₡2,495.00'), [[2495, 'CRC']]));
test('"$3.99" → 3.99 USD',     () => assert.deepEqual(resumen('$3.99'), [[3.99, 'USD']]));
test('"400 ml" → ninguno',     () => assert.deepEqual(leer('400 ml'), []));
test('"48h" → ninguno',        () => assert.deepEqual(leer('48h'), []));
test('"2x1" → ninguno',        () => assert.deepEqual(leer('2x1'), []));
test('"35" → ninguno (bajo el mínimo)', () => assert.deepEqual(leer('35'), []));

// ── casos adicionales del encargo ──
test('"AHORRE ₡500" → 500', () => assert.deepEqual(resumen('AHORRE ₡500'), [[500, 'CRC']]));

test('dos precios en una línea, en orden', () => {
  assert.deepEqual(resumen('antes ₡2.500 ahora ₡1.990'), [[2500, 'CRC'], [1990, 'CRC']]);
});
test('posición: inicio/fin abarcan el símbolo y texto es el tramo original', () => {
  const linea = 'antes ₡2.500 ahora ₡1.990';
  const [a, b] = leer(linea);
  assert.deepEqual([a.texto, a.inicio, a.fin], ['₡2.500', 6, 12]);
  assert.equal(linea.slice(b.inicio, b.fin), '₡1.990');
  assert.ok(a.fin <= b.inicio);
});
test('"30%" → ninguno',  () => assert.deepEqual(leer('30%'), []));
test('"₡ 1.250" (espacio tras el símbolo) → 1250', () => assert.deepEqual(resumen('₡ 1.250'), [[1250, 'CRC']]));
test('"C1.250" → 1250 CRC', () => assert.deepEqual(resumen('C1.250'), [[1250, 'CRC']]));
test('"CREMA 400g" → ninguno', () => assert.deepEqual(leer('CREMA 400g'), []));

// ── bordes ──
test('unidades en mayúscula y con espacio no son precio', () => {
  for (const t of ['400 ML', '500GR', '1 KG', '12 oz', '24 HRS', '300 und', '300 un', '150 g']) {
    assert.deepEqual(leer(t), [], t);
  }
});
test('una palabra que empieza como unidad no anula el precio ("₡1.990 limitada")', () => {
  assert.deepEqual(resumen('₡1.990 limitada'), [[1990, 'CRC']]);
});
test('la C dentro de una palabra no es símbolo ("ABC1250": sin símbolo, texto sin la C)', () => {
  const [p] = leer('ABC1250');
  assert.equal(p.texto, '1250'); // número sin símbolo; la C de ABC no se come
  assert.equal(p.moneda, 'CRC');
});
test('miles con coma, punto y espacio; decimales de 1 o 2 dígitos', () => {
  assert.deepEqual(resumen('₡12,500'), [[12500, 'CRC']]);
  assert.deepEqual(resumen('₡1.250.000', { min: 100, max: 5e6 }), [[1250000, 'CRC']]);
  assert.deepEqual(resumen('₡12 500'), [[12500, 'CRC']]);
  assert.deepEqual(resumen('₡1.250,50'), [[1250.5, 'CRC']]);
  assert.deepEqual(resumen('₡150.5'), [[150.5, 'CRC']]);
});
test('símbolo ¢ y moneda del país por parámetro', () => {
  assert.deepEqual(resumen('¢990'), [[990, 'CRC']]);
  assert.deepEqual(resumen('990', { ...OPC, monedaPais: 'USD' }), [[990, 'USD']]);
});
test('rango: mínimo y máximo inclusivos; fuera de rango se descarta', () => {
  assert.equal(leer('₡100').length, 1);
  assert.equal(leer('₡99').length, 0);
  assert.equal(leer('₡200.000').length, 1);
  assert.equal(leer('₡200.001').length, 0);
});
test('el rango solo aplica a la moneda del país: $3.99 pasa aunque sea < min', () => {
  assert.deepEqual(resumen('$3.99'), [[3.99, 'USD']]);
  assert.deepEqual(resumen('$9999999'), [[9999999, 'USD']]);
});
test('"2x100" no deja el 100 como precio', () => assert.deepEqual(leer('2x100'), []));
test('número con demasiados decimales no se corta en otro ("1.2500")', () => assert.deepEqual(leer('1.2500'), []));
test('línea vacía / no texto', () => {
  assert.deepEqual(leer(''), []);
  assert.deepEqual(leer(null), []);
});
test('sin min/max lanza error (no acepta en silencio)', () => {
  assert.throws(() => leerPrecios('₡1.250'), TypeError);
});
