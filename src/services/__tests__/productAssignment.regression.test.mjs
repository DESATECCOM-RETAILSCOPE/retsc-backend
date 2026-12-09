// Parte B (B5): asignación de producto a cada etiqueta. Lógica pura, sin BD ni Azure.
// Correr: node src/services/__tests__/productAssignment.regression.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { asignarProductos } = require(path.join(process.cwd(), 'src', 'utils', 'productAssignment.js'));

const W = 2000;
const H = 2000;
const px = (x, y, w, h) => ({ left: x / W, top: y / H, width: w / W, height: h / H });
const etiqueta = (x, y, w, h, extra = {}) => ({ bbox: px(x, y, w, h), codigo_leido: null, ...extra });
const caja = (detectionId, skuId, x, y, w, h) => ({ detectionId, skuId, bbox: px(x, y, w, h) });
const asignar = (etiquetas, cajas = [], mapaEan = {}, opc) =>
  asignarProductos({ etiquetas, cajas, width: W, height: H, mapaEan }, opc);

// Etiqueta de 100 × 40 px en (500, 1000). Las cajitas de los tests terminan justo encima.
const ET = () => etiqueta(500, 1000, 100, 40);

// ── a. CODIGO ──
test('código válido presente en el mapa → CODIGO (sin cajita, revisar 0)', () => {
  const [r] = asignar([etiqueta(500, 1000, 100, 40, { codigo_leido: '7501031311309' })], [], { '7501031311309': 55 });
  assert.deepEqual(r, { sku_id: 55, detection_id: null, metodo: 'CODIGO', traslape: null, revisar: 0 });
});

test('catálogo con ceros a la izquierda (y mapa en Map) → igual se encuentra', () => {
  const mapa = new Map([['0099176370659', 77]]);
  const [r] = asignar([etiqueta(500, 1000, 100, 40, { codigo_leido: '99176370659' })], [], mapa);
  assert.equal(r.metodo, 'CODIGO');
  assert.equal(r.sku_id, 77);
  // y al revés: el código leído trae ceros y el catálogo no
  const [r2] = asignar([etiqueta(500, 1000, 100, 40, { codigo_leido: '0099176370659' })], [], { 99176370659: 78 });
  assert.equal(r2.sku_id, 78);
});

test('código que no está en el mapa → pasa a POSICION', () => {
  const [r] = asignar(
    [etiqueta(500, 1000, 100, 40, { codigo_leido: '7501031311309' })],
    [caja(1, 10, 500, 700, 100, 290)],
    { '1111111111116': 55 },
  );
  assert.equal(r.metodo, 'POSICION');
  assert.equal(r.sku_id, 10);
});

// ── b. POSICION ──
test('una cajita encima con 80 % de traslape → POSICION, revisar 0', () => {
  // etiqueta x 500–600; cajita x 520–680 → traslape 80 px de 100
  const [r] = asignar([ET()], [caja(3, 10, 520, 700, 160, 290)]);
  assert.deepEqual(r, { sku_id: 10, detection_id: 3, metodo: 'POSICION', traslape: 80, revisar: 0 });
});

test('traslape de 20 % → revisar 1', () => {
  const [r] = asignar([ET()], [caja(3, 10, 580, 700, 160, 290)]); // solape 500–600 ∩ 580–740 = 20
  assert.equal(r.traslape, 20);
  assert.equal(r.revisar, 1);
  assert.equal(r.sku_id, 10);
});

test('traslape de exactamente 30 % no se marca (el corte es < 30)', () => {
  const [r] = asignar([ET()], [caja(3, 10, 570, 700, 160, 290)]);
  assert.equal(r.traslape, 30);
  assert.equal(r.revisar, 0);
});

test('pack de 3 cajitas del mismo SKU → un solo producto; mayor traslape, y su cajita', () => {
  const [r] = asignar([ET()], [
    caja(1, 10, 480, 700, 60, 290),  // solape 40
    caja(2, 10, 540, 700, 60, 290),  // solape 60  ← la mayor
    caja(3, 10, 600, 700, 60, 290),  // solape 0 → ni es candidata
  ]);
  assert.equal(r.metodo, 'POSICION');
  assert.equal(r.sku_id, 10);
  assert.equal(r.detection_id, 2);
  assert.equal(r.traslape, 60);
  assert.equal(r.revisar, 0); // un solo producto: no hay "segundo" contra el cual dudar
});

test('pack: tres cajitas con solape se cuentan como un producto, no como tres', () => {
  const [r] = asignar([ET()], [
    caja(1, 10, 500, 700, 40, 290), caja(2, 10, 540, 700, 40, 290), caja(3, 10, 580, 700, 40, 290),
  ]);
  assert.equal(r.revisar, 0);
  assert.equal(r.traslape, 40);
});

test('dos productos distintos con 55 % y 50 % → gana el de 55 %, revisar 1', () => {
  const [r] = asignar([ET()], [
    caja(1, 10, 445, 700, 110, 290), // solape 500–555 = 55
    caja(2, 20, 550, 700, 100, 290), // solape 550–600 = 50
  ]);
  assert.equal(r.sku_id, 10);
  assert.equal(r.detection_id, 1);
  assert.equal(r.traslape, 55);
  assert.equal(r.revisar, 1);
});

test('dos productos distintos con diferencia >= 10 puntos → revisar 0', () => {
  const [r] = asignar([ET()], [
    caja(1, 10, 440, 700, 160, 290), // solape 500–600 = 100... recortado a la etiqueta: 100 %
    caja(2, 20, 570, 700, 100, 290), // 30 %
  ]);
  assert.equal(r.sku_id, 10);
  assert.equal(r.revisar, 0);
});

test('cajita encima pero demasiado lejos → NINGUNO', () => {
  // etiqueta alto 40 → límite 3 × 40 = 120 px. Cajita que termina en y 800: separación 200.
  const [r] = asignar([ET()], [caja(1, 10, 500, 500, 100, 300)]);
  assert.deepEqual(r, { sku_id: null, detection_id: null, metodo: 'NINGUNO', traslape: null, revisar: 0 });
});

test('la separación se mide en alturas de etiqueta: justo bajo el límite sí, justo en el límite no', () => {
  // límite = 120 px. Cajita termina en y = 1000 − 119 → entra; en y = 1000 − 120 → no.
  assert.equal(asignar([ET()], [caja(1, 10, 500, 600, 100, 281)])[0].metodo, 'POSICION');
  assert.equal(asignar([ET()], [caja(1, 10, 500, 600, 100, 280)])[0].metodo, 'NINGUNO');
  // posicionDistancia es parámetro
  assert.equal(asignar([ET()], [caja(1, 10, 500, 600, 100, 280)], {}, { posicionDistancia: 4 })[0].metodo, 'POSICION');
});

test('cajita que se toca/solapa un poco con la etiqueta (separación negativa) cuenta, hasta 1 alto', () => {
  // La cajita llega hasta y = 1030 (30 px dentro de la etiqueta); su centro sigue más arriba.
  assert.equal(asignar([ET()], [caja(1, 10, 500, 700, 100, 330)])[0].metodo, 'POSICION');
  // Se mete 40 px (= 1 alto) → separación −40: todavía cuenta. 41 px → ya no.
  assert.equal(asignar([ET()], [caja(1, 10, 500, 600, 100, 440)])[0].metodo, 'POSICION');
  assert.equal(asignar([ET()], [caja(1, 10, 500, 600, 100, 441)])[0].metodo, 'NINGUNO');
});

test('cajita DEBAJO de la etiqueta no cuenta', () => {
  const [r] = asignar([ET()], [caja(1, 10, 500, 1050, 100, 300)]);
  assert.equal(r.metodo, 'NINGUNO');
});

test('cajita sin skuId no cuenta (aunque esté perfecta)', () => {
  const [r] = asignar([ET()], [caja(1, null, 500, 700, 100, 290)]);
  assert.equal(r.metodo, 'NINGUNO');
  // y no le gana a una con SKU más lejos pero válida
  const [r2] = asignar([ET()], [caja(1, null, 500, 700, 100, 290), caja(2, 20, 560, 650, 100, 290)]);
  assert.equal(r2.sku_id, 20);
});

test('cajita encima sin traslape horizontal → no es "el producto de encima"', () => {
  assert.equal(asignar([ET()], [caja(1, 10, 700, 700, 100, 290)])[0].metodo, 'NINGUNO');
});

test('varias etiquetas: un resultado por etiqueta, en el mismo orden', () => {
  const r = asignar(
    [etiqueta(500, 1000, 100, 40), etiqueta(1500, 1000, 100, 40, { codigo_leido: '7501031311309' })],
    [caja(1, 10, 500, 700, 100, 290)],
    { '7501031311309': 99 },
  );
  assert.deepEqual(r.map((x) => [x.metodo, x.sku_id]), [['POSICION', 10], ['CODIGO', 99]]);
});

test('width/height son obligatorios', () => {
  assert.throws(() => asignarProductos({ etiquetas: [], cajas: [], mapaEan: {} }), TypeError);
});
