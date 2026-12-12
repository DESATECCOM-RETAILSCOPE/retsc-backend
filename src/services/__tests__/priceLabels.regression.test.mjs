// Parte B (B4 + B11): armado de etiquetas y detección de promoción. Líneas sintéticas, sin BD ni Azure.
// Correr: node src/services/__tests__/priceLabels.regression.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { armarEtiquetas } = require(path.join(process.cwd(), 'src', 'utils', 'priceLabels.js'));

const PALABRAS = ['OFERTA', 'PROMO', 'PROMOCIÓN', 'AHORRE', 'AHORRO', 'ANTES', 'AHORA', 'DESCUENTO',
  'REBAJA', 'PRECIO ESPECIAL', 'LLEVE', 'GRATIS', '2X1', '3X2', '%'];
const OPC = { min: 100, max: 200000, monedaPais: 'CRC', etiquetaRadio: 4 };

// Imagen y helpers: las posiciones se dan en PÍXELES y se normalizan con el tamaño de la foto.
const mk = (W, H) => {
  const linea = (text, x, y, w, h) => ({ text, bbox: { left: x / W, top: y / H, width: w / W, height: h / H } });
  const caja = (detectionId, x, y, w, h, skuId = null) => ({ detectionId, skuId, bbox: { left: x / W, top: y / H, width: w / W, height: h / H } });
  const armar = (lines, { cajas = [], opc = OPC, palabras = PALABRAS } = {}) =>
    armarEtiquetas({ lines, width: W, height: H, cajas, palabrasClave: palabras }, opc);
  return { linea, caja, armar };
};
const { linea, caja, armar } = mk(2000, 2000);

const EAN = '7501031311309'; // verificador válido

test('etiqueta simple: descripción, EAN válido y precio → sin promoción', () => {
  const { etiquetas, sobrantes } = armar([
    linea('DESODORANTE ROLL ON', 100, 100, 300, 20),
    linea(EAN, 100, 130, 200, 20),
    linea('₡1.990', 100, 160, 100, 40),
  ]);
  assert.equal(etiquetas.length, 1);
  const e = etiquetas[0];
  assert.equal(e.precio, 1990);
  assert.equal(e.precio_anterior, null);
  assert.equal(e.moneda, 'CRC');
  assert.equal(e.en_promocion, false);
  assert.equal(e.texto_promocion, null);
  assert.equal(e.codigo_leido, EAN);
  assert.equal(e.texto_etiqueta, `DESODORANTE ROLL ON ${EAN} ₡1.990`);
  assert.equal(e.alturaLetra, 40);
  assert.deepEqual(e.indices, [0, 1, 2]);
  assert.deepEqual(sobrantes, []);
});

test('bbox de la etiqueta: unión de sus líneas, de 0 a 1', () => {
  const { etiquetas } = armar([linea('DESC', 100, 100, 300, 20), linea('₡1.990', 100, 160, 100, 40)]);
  const b = etiquetas[0].bbox;
  const esperado = [100 / 2000, 100 / 2000, 300 / 2000, 100 / 2000];
  [b.left, b.top, b.width, b.height].forEach((v, k) => assert.ok(Math.abs(v - esperado[k]) < 1e-9, `${k}: ${v}`));
});

test('código con verificador inválido → codigo_leido null', () => {
  const { etiquetas } = armar([linea('7501031311300', 100, 130, 200, 20), linea('₡1.990', 100, 160, 100, 40)]);
  assert.equal(etiquetas[0].codigo_leido, null);
});

test('"antes ₡2.500" y "ahora ₡1.990" del mismo tamaño → precio 1990, anterior 2500, promoción', () => {
  const { etiquetas } = armar([linea('antes ₡2.500', 100, 100, 150, 30), linea('ahora ₡1.990', 100, 140, 150, 30)]);
  assert.equal(etiquetas.length, 1);
  const e = etiquetas[0];
  assert.equal(e.precio, 1990);
  assert.equal(e.precio_anterior, 2500);
  assert.equal(e.en_promocion, true);
  assert.equal(e.texto_promocion, 'antes ₡2.500 ahora ₡1.990');
});

test('regla (a) sola, sin palabras clave: dos precios grandes distintos bastan', () => {
  const { etiquetas } = armar([linea('₡2.500', 100, 100, 100, 40), linea('₡1.990', 100, 150, 100, 40)], { palabras: [] });
  assert.equal(etiquetas[0].en_promocion, true);
  assert.equal(etiquetas[0].precio, 1990);
  assert.equal(etiquetas[0].precio_anterior, 2500);
});

test('dos precios en una misma línea ("antes ₡2.500 ahora ₡1.990")', () => {
  const { etiquetas } = armar([linea('antes ₡2.500 ahora ₡1.990', 100, 100, 300, 30)]);
  assert.equal(etiquetas.length, 1);
  assert.equal(etiquetas[0].precio, 1990);
  assert.equal(etiquetas[0].precio_anterior, 2500);
  assert.equal(etiquetas[0].texto_promocion, 'antes ₡2.500 ahora ₡1.990');
});

test('precio grande ₡3.440 con "17308" chico debajo → 3440, sin promoción, 17308 en el texto', () => {
  const { etiquetas } = armar([linea('₡3.440', 100, 100, 120, 40), linea('17308', 100, 150, 60, 12)]);
  assert.equal(etiquetas.length, 1);
  const e = etiquetas[0];
  assert.equal(e.precio, 3440);
  assert.equal(e.precio_anterior, null);
  assert.equal(e.en_promocion, false);
  assert.match(e.texto_etiqueta, /17308/);
});

test('un segundo precio con letra más chica que ratioLetra no dispara la regla (a); con letra suficiente sí', () => {
  const chico = armar([linea('₡1.990', 100, 100, 100, 40), linea('₡2.500', 100, 150, 100, 20)]); // 20/40 = 0.5 < 0.6
  assert.equal(chico.etiquetas[0].en_promocion, false);
  assert.equal(chico.etiquetas[0].precio, 1990);
  const grande = armar([linea('₡1.990', 100, 100, 100, 40), linea('₡2.500', 100, 150, 100, 30)]); // 0.75
  assert.equal(grande.etiquetas[0].en_promocion, true);
  const ajustado = armar([linea('₡1.990', 100, 100, 100, 40), linea('₡2.500', 100, 150, 100, 20)],
    { opc: { ...OPC, ratioLetra: 0.5 } });
  assert.equal(ajustado.etiquetas[0].en_promocion, true); // ratioLetra es parámetro
});

test('precio grande con "₡25/100 ml" chico → sin promoción', () => {
  const { etiquetas } = armar([linea('₡3.440', 100, 100, 120, 40), linea('₡25/100 ml', 100, 150, 120, 12)]);
  assert.equal(etiquetas[0].en_promocion, false);
  assert.equal(etiquetas[0].precio, 3440);
  assert.match(etiquetas[0].texto_etiqueta, /₡25\/100 ml/);
});

test('"2X1" cerca del precio → promoción con texto_promocion "2X1"', () => {
  const { etiquetas } = armar([linea('₡1.990', 100, 100, 100, 40), linea('2X1', 100, 150, 50, 20)]);
  assert.equal(etiquetas[0].en_promocion, true);
  assert.equal(etiquetas[0].texto_promocion, '2X1');
  assert.equal(etiquetas[0].precio, 1990);
});

test('"AHORRE ₡500" → promoción, precio 500 y texto_promocion de esa línea', () => {
  const { etiquetas } = armar([linea('AHORRE ₡500', 100, 100, 150, 30)]);
  assert.equal(etiquetas[0].en_promocion, true);
  assert.equal(etiquetas[0].texto_promocion, 'AHORRE ₡500');
  assert.equal(etiquetas[0].precio, 500);
});

test('"PROMOCION" sin tilde y "promoción" con tilde → promoción (la lista trae PROMOCIÓN)', () => {
  for (const t of ['PROMOCION', 'promoción']) {
    const { etiquetas } = armar([linea('₡1.990', 100, 100, 100, 40), linea(t, 100, 150, 100, 20)]);
    assert.equal(etiquetas[0].en_promocion, true, t);
  }
});

test('palabra completa: "COMPROMOCIONES" u "OFERTAS" no disparan; "PRECIO  ESPECIAL" y "30%" sí', () => {
  const sin = (t) => armar([linea('₡1.990', 100, 100, 100, 40), linea(t, 100, 150, 100, 20)]).etiquetas[0].en_promocion;
  assert.equal(sin('COMPROMOCIONES'), false);
  assert.equal(sin('OFERTAS'), false);
  assert.equal(sin('PRECIO  ESPECIAL'), true);
  assert.equal(sin('30%'), true);
  assert.equal(sin('LLEVE 3X2'), true);
  assert.equal(sin('GRATIS'), true);
});

test('una línea con precio dentro de una cajita no forma etiqueta y queda en las sobrantes', () => {
  const { etiquetas, sobrantes } = armar(
    [linea('₡1.990', 150, 150, 100, 40)],
    { cajas: [caja(7, 100, 100, 400, 300, 55)] },
  );
  assert.deepEqual(etiquetas, []);
  assert.equal(sobrantes.length, 1);
  assert.equal(sobrantes[0].text, '₡1.990');
  assert.equal(sobrantes[0].detectionId, 7);
});

test('texto de empaque dentro de una cajita no se mete a la etiqueta de al lado', () => {
  const { etiquetas, sobrantes } = armar(
    [linea('₡1.990', 100, 500, 100, 40), linea('DEO FRESCO 72h', 120, 450, 200, 30)],
    { cajas: [caja(1, 100, 100, 400, 380)] }, // la línea "DEO FRESCO" queda en y 450-480 dentro de la cajita
  );
  assert.equal(etiquetas.length, 1);
  assert.equal(etiquetas[0].texto_etiqueta, '₡1.990');
  assert.deepEqual(sobrantes.map((s) => s.text), ['DEO FRESCO 72h']);
});

test('dos etiquetas separadas → dos etiquetas (ordenadas de arriba-izquierda)', () => {
  const { etiquetas } = armar([
    linea('₡1.990', 100, 100, 100, 40), linea('DESC A', 100, 150, 100, 20),
    linea('₡3.440', 1200, 100, 100, 40), linea('DESC B', 1200, 150, 100, 20),
  ]);
  assert.equal(etiquetas.length, 2);
  assert.deepEqual(etiquetas.map((e) => e.precio), [1990, 3440]);
  assert.deepEqual(etiquetas.map((e) => e.indices), [[0, 1], [2, 3]]);
});

test('una línea entre dos etiquetas va a la más cercana', () => {
  // Precios de 40 px de alto: radio = 160 px. Etiquetas A (x 100-200) y B (x 380-480) quedan a 180 px: separadas.
  const base = [linea('₡1.990', 100, 100, 100, 40), linea('₡3.440', 380, 100, 100, 40)];
  const haciaA = armar([...base, linea('TEXTO', 230, 100, 60, 20)]).etiquetas;  // gap A=30, B=90
  assert.equal(haciaA.length, 2);
  assert.deepEqual(haciaA[0].indices, [0, 2]);
  assert.deepEqual(haciaA[1].indices, [1]);
  const haciaB = armar([...base, linea('TEXTO', 290, 100, 60, 20)]).etiquetas;  // gap A=90, B=30
  assert.deepEqual(haciaB[0].indices, [0]);
  assert.deepEqual(haciaB[1].indices, [2, 1]); // indices van de arriba-izquierda a abajo-derecha: TEXTO (x 290) antes que ₡3.440 (x 380)
});

test('línea lejos de toda etiqueta → sobrante', () => {
  const { etiquetas, sobrantes } = armar([linea('₡1.990', 100, 100, 100, 40), linea('LEJOS', 100, 900, 100, 20)]);
  assert.deepEqual(etiquetas[0].indices, [0]);
  assert.deepEqual(sobrantes.map((s) => [s.indice, s.detectionId]), [[1, null]]);
});

test('foto NO cuadrada: la distancia se mide en píxeles, no en coordenadas normalizadas', () => {
  // Foto 3000 x 1000. Precio de 20 px de alto (0.02 de H) → radio = 80 px.
  const f = mk(3000, 1000);
  const precio = f.linea('₡1.990', 1000, 500, 100, 20);
  // A 90 px a la derecha (0.03 de W): en px queda FUERA (90 > 80). Normalizado, 0.03 < 4×0.02 = 0.08 quedaría DENTRO.
  const lejosX = f.linea('A LA DERECHA', 1190, 500, 100, 20);
  // A 50 px abajo (0.05 de H): en px queda DENTRO (50 < 80).
  const cercaY = f.linea('ABAJO', 1000, 570, 100, 20);
  const { etiquetas, sobrantes } = f.armar([precio, lejosX, cercaY]);
  assert.deepEqual(etiquetas[0].indices, [0, 2]);
  assert.deepEqual(sobrantes.map((s) => s.text), ['A LA DERECHA']);
});

test('sin precios → sin etiquetas y todo sobrante', () => {
  const { etiquetas, sobrantes } = armar([linea('DESODORANTE', 100, 100, 100, 20), linea('72h', 100, 130, 40, 20)]);
  assert.deepEqual(etiquetas, []);
  assert.equal(sobrantes.length, 2);
});

test('líneas sin bbox se ignoran (sobrantes) y min/max son obligatorios', () => {
  const r = armar([{ text: '₡1.990', bbox: null }]);
  assert.deepEqual(r.etiquetas, []);
  assert.equal(r.sobrantes.length, 1);
  assert.throws(() => armarEtiquetas({ lines: [linea('₡1.990', 1, 1, 1, 1)], width: 10, height: 10 }, {}), TypeError);
});

// ── calibración: radioPrecios separado de etiquetaRadio y tope al precio anterior ──
const VECINAS = [
  linea('₡1.990', 100, 100, 100, 40), linea('DESC A', 100, 150, 100, 20),
  linea('₡3.440', 290, 100, 100, 40), linea('DESC B', 290, 150, 100, 20), // 90 px de separación
];

test('radioPrecios por defecto = etiquetaRadio (comportamiento del encargo): etiquetas vecinas se unen', () => {
  const { etiquetas } = armar(VECINAS); // 90 < 4 × 40
  assert.equal(etiquetas.length, 1);
  assert.equal(etiquetas[0].en_promocion, true); // falsa promoción por juntar dos etiquetas
});

test('radioPrecios chico: dos etiquetas vecinas → dos etiquetas, sin promoción, cada una con su descripción', () => {
  const { etiquetas } = armar(VECINAS, { opc: { ...OPC, etiquetaRadio: 2, radioPrecios: 1.5 } }); // 90 > 1.5 × 40
  assert.equal(etiquetas.length, 2);
  assert.deepEqual(etiquetas.map((e) => e.en_promocion), [false, false]);
  assert.deepEqual(etiquetas.map((e) => e.texto_etiqueta), ['₡1.990 DESC A', '₡3.440 DESC B']);
});

test('radioPrecios chico: antes/ahora apilados → una etiqueta con promoción', () => {
  const { etiquetas } = armar(
    [linea('antes ₡2.500', 100, 100, 150, 30), linea('ahora ₡1.990', 100, 140, 150, 30)], // 10 px < 1.5 × 30
    { opc: { ...OPC, etiquetaRadio: 2, radioPrecios: 1.5 } },
  );
  assert.equal(etiquetas.length, 1);
  assert.equal(etiquetas[0].en_promocion, true);
  assert.equal(etiquetas[0].precio, 1990);
  assert.equal(etiquetas[0].precio_anterior, 2500);
});

test('radioPrecios no cambia a qué etiqueta se suma el texto (eso lo manda etiquetaRadio)', () => {
  const { etiquetas } = armar(
    [linea('₡1.990', 100, 100, 100, 40), linea('DESC', 100, 260, 100, 20)], // 120 px de separación
    { opc: { ...OPC, etiquetaRadio: 4, radioPrecios: 1 } },
  );
  assert.deepEqual(etiquetas[0].indices, [0, 1]);
});

test('₡3.440 con "17308" del mismo tamaño → sin promoción por precios; con "Oferta" → promoción por palabra clave', () => {
  const base = [linea('₡3.440', 100, 100, 100, 20), linea('17308', 100, 125, 60, 20)]; // 17308 / 3440 ≈ 5 > 2
  const sin = armar(base).etiquetas[0];
  assert.equal(sin.en_promocion, false);
  assert.equal(sin.precio, 3440);
  assert.equal(sin.precio_anterior, null);
  assert.match(sin.texto_etiqueta, /17308/);

  const con = armar([...base, linea('Oferta', 100, 80, 60, 12)]).etiquetas[0];
  assert.equal(con.en_promocion, true);
  assert.equal(con.texto_promocion, 'Oferta');
  assert.equal(con.precio, 3440);
  assert.equal(con.precio_anterior, null); // el 17308 sigue sin ser precio anterior
});

test('tope al precio anterior: exactamente 2× vale, más de 2× no; maxRatioAnterior es parámetro', () => {
  const par = (a, b, opc = OPC) => armar([linea(`₡${a}`, 100, 100, 100, 30), linea(`₡${b}`, 100, 140, 100, 30)], { palabras: [], opc }).etiquetas[0];
  assert.equal(par('1.000', '2.000').precio_anterior, 2000);
  assert.equal(par('1.000', '2.000').en_promocion, true);
  const mas = par('1.000', '2.001');
  assert.equal(mas.en_promocion, false);
  assert.equal(mas.precio_anterior, null);
  assert.match(mas.texto_etiqueta, /2\.001/);
  assert.equal(par('1.000', '2.001', { ...OPC, maxRatioAnterior: 3 }).precio_anterior, 2001);
});

test('con tres precios grandes, el anterior es el mayor que cumple el tope', () => {
  const { etiquetas } = armar([
    linea('₡1.000', 100, 100, 100, 30), linea('₡1.800', 100, 140, 100, 30), linea('₡17.308', 100, 180, 100, 30),
  ], { palabras: [] });
  assert.equal(etiquetas[0].precio, 1000);
  assert.equal(etiquetas[0].precio_anterior, 1800);
  assert.match(etiquetas[0].texto_etiqueta, /17\.308/);
});
