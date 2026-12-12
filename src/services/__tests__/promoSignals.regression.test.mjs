// Parte B (B6): señales promocionales sobre las líneas sobrantes. Lógica pura, sin BD ni Azure.
// Correr: node src/services/__tests__/promoSignals.regression.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { detectarSenales } = require(path.join(process.cwd(), 'src', 'utils', 'promoSignals.js'));

const PALABRAS = ['OFERTA', 'PROMO', 'PROMOCIÓN', 'AHORRE', 'AHORRO', 'ANTES', 'AHORA', 'DESCUENTO',
  'REBAJA', 'PRECIO ESPECIAL', 'LLEVE', 'GRATIS', '2X1', '3X2', '%'];
const MARCAS = ['DOVE', 'REXONA', 'NIVEA', 'AXE'];
const BBOX = { left: 0.1, top: 0.2, width: 0.05, height: 0.01 };
const CAJAS = [{ detectionId: 7, skuId: 501, bbox: { left: 0.05, top: 0.1, width: 0.2, height: 0.3 } },
  { detectionId: 8, skuId: null, bbox: { left: 0.5, top: 0.1, width: 0.2, height: 0.3 } }];
const MARCA_POR_SKU = { 501: 'DOVE' };
const sobrante = (text, detectionId = null, indice = 0) => ({ indice, text, bbox: BBOX, detectionId });
const senales = (sobrantes, extra = {}) =>
  detectarSenales({ sobrantes, cajas: CAJAS, palabrasClave: PALABRAS, marcaPorSku: MARCA_POR_SKU, marcasCatalogo: MARCAS, ...extra });

test('"+50% GRATIS" dentro de una cajita con SKU de DOVE → EMPAQUE_PROMOCIONAL, marca DOVE', () => {
  const [s] = senales([sobrante('+50% GRATIS', 7)]);
  assert.deepEqual(s, { tipo: 'EMPAQUE_PROMOCIONAL', texto: '+50% GRATIS', marca: 'DOVE', sku_id: 501, detection_id: 7, bbox: BBOX });
});

test('"2x1 en toda la línea REXONA" fuera de cajitas → MATERIAL_POP, marca REXONA', () => {
  const [s] = senales([sobrante('2x1 en toda la línea REXONA')]);
  assert.deepEqual(s, { tipo: 'MATERIAL_POP', texto: '2x1 en toda la línea REXONA', marca: 'REXONA', sku_id: null, detection_id: null, bbox: BBOX });
});

test('un hablador sin marca → MATERIAL_POP con marca null', () => {
  const [s] = senales([sobrante('OFERTA ESPECIAL SOLO HOY')]);
  assert.equal(s.tipo, 'MATERIAL_POP');
  assert.equal(s.marca, null);
});

test('una línea sin palabra clave no es señal', () => {
  assert.deepEqual(senales([sobrante('DESODORANTE AEROSOL 150 ML'), sobrante('72h', 7)]), []);
});

test('palabras clave sin mayúsculas ni tildes; palabra completa', () => {
  assert.equal(senales([sobrante('promocion del mes')]).length, 1);   // PROMOCIÓN sin tilde
  assert.equal(senales([sobrante('Descuento')]).length, 1);
  assert.equal(senales([sobrante('PROMOCIONAL')]).length, 0);         // no es palabra completa
});

test('marca del catálogo: palabra completa, sin mayúsculas ni tildes; gana la primera del catálogo', () => {
  assert.equal(senales([sobrante('oferta dove')])[0].marca, 'DOVE');
  assert.equal(senales([sobrante('OFERTA DOVEX')])[0].marca, null);
  assert.equal(senales([sobrante('OFERTA NIVEA Y DOVE')])[0].marca, 'DOVE'); // DOVE va antes que NIVEA en el catálogo
});

test('cajita sin SKU o SKU sin marca en el mapa → marca null (pero sigue siendo EMPAQUE_PROMOCIONAL)', () => {
  const sinSku = senales([sobrante('GRATIS', 8)])[0];
  assert.deepEqual([sinSku.tipo, sinSku.sku_id, sinSku.detection_id, sinSku.marca], ['EMPAQUE_PROMOCIONAL', null, 8, null]);
  const sinMarca = senales([sobrante('GRATIS', 7)], { marcaPorSku: new Map() })[0];
  assert.deepEqual([sinMarca.sku_id, sinMarca.marca], [501, null]);
});

test('acepta marcaPorSku como Map y devuelve varias señales en el orden de entrada', () => {
  const r = senales([sobrante('AHORRE 20%', 7, 0), sobrante('hola', null, 1), sobrante('LLEVE 3X2 AXE', null, 2)],
    { marcaPorSku: new Map([[501, 'DOVE']]) });
  assert.deepEqual(r.map((s) => [s.tipo, s.marca]), [['EMPAQUE_PROMOCIONAL', 'DOVE'], ['MATERIAL_POP', 'AXE']]);
});
