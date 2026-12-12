// Parte B (B4 + B11) — Armado de etiquetas de precio y detección de promoción a partir de las
// líneas de OCR de la foto completa (runOcrWithLayout). Lógica pura: sin BD ni Azure.
//
// Reglas:
//  · TODAS las distancias se calculan en PÍXELES (bbox × width/height): la foto no es
//    cuadrada, y con coordenadas normalizadas 0.01 en x no es lo mismo que 0.01 en y.
//    La distancia entre dos líneas es la separación entre sus rectángulos (0 si se tocan o
//    se solapan), no entre centros: una descripción ancha sigue "pegada" a su precio.
//  · "Altura de letra" = alto en píxeles del bbox de la línea del precio.
//  · Regla 4 de B3: una línea cuyo CENTRO cae dentro de una cajita de producto es texto de
//    empaque: no puede ser precio ni entra a ninguna etiqueta; queda en las sobrantes.
//  · Cada línea con precio es candidata. Los precios a menos de radioPrecios alturas de letra
//    (la mayor de las dos líneas) forman una sola etiqueta; a cada etiqueta se suman las demás
//    líneas a menos de etiquetaRadio alturas de letra de su precio principal (si cae cerca de
//    dos etiquetas, va a la más cercana). Si no se pasa radioPrecios, vale lo mismo que
//    etiquetaRadio (el comportamiento del encargo).
//  · Precio principal = el de mayor altura de letra (B11); si empatan, el de menor valor.
//  · Promoción (basta una):
//      a. dos precios distintos entre los de altura >= ratioLetra × la del principal:
//         el mayor es precio_anterior, el menor es precio. Los precios más chicos (precio por
//         unidad, códigos que parecen precio) no cuentan y solo quedan en texto_etiqueta.
//         ratioLetra = 0.6 es NUESTRO, pendiente de confirmar con María (pregunta 2).
//         Tope al precio anterior: si el mayor es más de maxRatioAnterior (2) veces el menor, no
//         cuenta como precio anterior (suele ser un código que parece precio, p. ej. "17308") y
//         va solo a texto_etiqueta. Tope NUESTRO, pendiente de confirmar con María.
//         No aplica a la promoción por palabra clave.
//      b. el texto de la etiqueta contiene una palabra clave (sin importar mayúsculas ni
//         tildes; palabra completa, salvo "%" y las formas tipo 2X1 / 3X2, que van como texto).
//  · texto_promocion = las líneas de la etiqueta que dispararon la promoción (las de los dos
//    precios en (a), las que traen la palabra clave en (b)), de arriba hacia abajo.

const { leerPrecios } = require('./priceReader');
const { isValidGtin } = require('./gtin');

const RADIO_POR_DEFECTO = 4;
const RATIO_LETRA_POR_DEFECTO = 0.6;
const MAX_RATIO_ANTERIOR_POR_DEFECTO = 2;

const rect = (b, W, H) => ({ x0: b.left * W, y0: b.top * H, x1: (b.left + b.width) * W, y1: (b.top + b.height) * H });

// Separación en píxeles entre dos rectángulos (0 si se tocan o solapan).
function separacion(a, b) {
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1);
  const dy = Math.max(0, a.y0 - b.y1, b.y0 - a.y1);
  return Math.hypot(dx, dy);
}

const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase();
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Compila una palabra clave a un test sobre texto normalizado.
function compilarPalabra(palabra) {
  const p = normalizar(palabra).trim();
  if (!p) return () => false;
  if (p === '%' || /^\d+X\d+$/.test(p)) return (t) => t.includes(p); // se buscan como texto
  const re = new RegExp(`(?<![A-Z0-9])${escapar(p).replace(/\s+/g, '\\s+')}(?![A-Z0-9])`);
  return (t) => re.test(t);
}

function primerGtinValido(texto) {
  for (const m of texto.matchAll(/\d+/g)) {
    if ([8, 12, 13, 14].includes(m[0].length) && isValidGtin(m[0])) return m[0];
  }
  return null;
}

/**
 * @param {{lines:{text:string,bbox:{left,top,width,height}|null}[], width:number, height:number,
 *          cajas?:{detectionId,skuId,bbox}[], palabrasClave?:string[]}} entrada
 *   lines/width/height: lo que devuelve runOcrWithLayout. cajas: cajitas de producto (bbox 0..1).
 * @param {{min:number, max:number, monedaPais?:string, etiquetaRadio?:number, radioPrecios?:number,
 *          ratioLetra?:number, maxRatioAnterior?:number}} opciones
 *   etiquetaRadio: cuándo una línea de texto se suma a la etiqueta. radioPrecios: cuándo dos
 *   precios forman una sola etiqueta (por defecto = etiquetaRadio).
 * @returns {{
 *   etiquetas: {precio:number, precio_anterior:number|null, moneda:string, en_promocion:boolean,
 *               texto_promocion:string|null, texto_etiqueta:string, codigo_leido:string|null,
 *               bbox:{left,top,width,height}, alturaLetra:number, indices:number[]}[],
 *   sobrantes: {indice:number, text:string, bbox, detectionId:number|null}[] }}
 *   sobrantes: líneas que no quedaron en ninguna etiqueta; detectionId = cajita que la
 *   contiene (texto de empaque) o null.
 */
function armarEtiquetas({ lines = [], width, height, cajas = [], palabrasClave = [] }, opciones = {}) {
  const {
    min, max, monedaPais = 'CRC',
    etiquetaRadio = RADIO_POR_DEFECTO,
    ratioLetra = RATIO_LETRA_POR_DEFECTO,
    maxRatioAnterior = MAX_RATIO_ANTERIOR_POR_DEFECTO,
  } = opciones;
  const radioPrecios = opciones.radioPrecios ?? etiquetaRadio;
  if (!width || !height) throw new TypeError('armarEtiquetas: width y height son obligatorios');
  const opcPrecio = { min, max, monedaPais }; // leerPrecios valida min/max

  const cajasPx = cajas.map((c) => ({ id: c.detectionId ?? null, bbox: c.bbox }));
  const cajaDe = (b) => {
    const cx = b.left + b.width / 2;
    const cy = b.top + b.height / 2;
    const c = cajasPx.find(({ bbox }) => bbox && cx >= bbox.left && cx <= bbox.left + bbox.width
      && cy >= bbox.top && cy <= bbox.top + bbox.height);
    return c ? c.id : undefined; // undefined = fuera de toda cajita
  };

  // Geometría y precios por línea.
  const info = lines.map((l, i) => {
    if (!l.bbox) return { i, usable: false, cajaId: null, precios: [] };
    const cajaId = cajaDe(l.bbox);
    const usable = cajaId === undefined;
    return {
      i, usable, cajaId: cajaId ?? null,
      r: rect(l.bbox, width, height),
      h: l.bbox.height * height,
      precios: usable ? leerPrecios(l.text, opcPrecio) : [],
    };
  });

  // Etiquetas = grupos de líneas con precio cercanas entre sí (union-find).
  const conPrecio = info.filter((x) => x.precios.length);
  const padre = new Map(conPrecio.map((x) => [x.i, x.i]));
  const raiz = (i) => { while (padre.get(i) !== i) { padre.set(i, padre.get(padre.get(i))); i = padre.get(i); } return i; };
  for (let a = 0; a < conPrecio.length; a++) {
    for (let b = a + 1; b < conPrecio.length; b++) {
      const A = conPrecio[a]; const B = conPrecio[b];
      if (separacion(A.r, B.r) < radioPrecios * Math.max(A.h, B.h)) padre.set(raiz(A.i), raiz(B.i));
    }
  }
  const grupos = new Map();
  for (const x of conPrecio) {
    const r = raiz(x.i);
    if (!grupos.has(r)) grupos.set(r, []);
    grupos.get(r).push(x);
  }

  // Precio principal de cada grupo: mayor altura de letra; empate → menor valor.
  const cands = [...grupos.values()].map((miembros) => {
    const entradas = miembros.flatMap((m) => m.precios.map((p) => ({ ...p, linea: m.i, h: m.h })));
    const principal = entradas.reduce((best, e) => (e.h > best.h || (e.h === best.h && e.valor < best.valor) ? e : best));
    const lineaPrincipal = info[principal.linea];
    return { miembros: new Set(miembros.map((m) => m.i)), entradas, principal, lineaPrincipal };
  });

  // Líneas sin precio y fuera de cajitas → a la etiqueta más cercana dentro del radio.
  for (const x of info) {
    if (!x.usable || x.precios.length) continue;
    let mejor = null;
    for (const c of cands) {
      const d = separacion(x.r, c.lineaPrincipal.r);
      if (d < etiquetaRadio * c.principal.h && (!mejor || d < mejor.d)) mejor = { c, d };
    }
    if (mejor) mejor.c.miembros.add(x.i);
  }

  const tests = palabrasClave.map(compilarPalabra);
  const usadas = new Set();

  const etiquetas = cands.map(({ miembros, entradas, principal }) => {
    const indices = [...miembros].sort((a, b) => info[a].r.y0 - info[b].r.y0 || info[a].r.x0 - info[b].r.x0);
    indices.forEach((i) => usadas.add(i));
    const textoDe = (i) => lines[i].text;

    // (a) dos precios distintos entre los de letra grande
    const grandes = entradas.filter((e) => e.h >= ratioLetra * principal.h);
    const distintos = [...new Set(grandes.map((e) => e.valor))].sort((p, q) => p - q);
    let precio = principal;
    let anterior = null;
    const dispara = new Set();
    // El anterior es el mayor distinto que no pasa de maxRatioAnterior × el menor.
    const menor = distintos[0];
    const valorAnterior = [...distintos].reverse().find((v) => v > menor && v <= maxRatioAnterior * menor);
    if (valorAnterior !== undefined) {
      precio = grandes.find((e) => e.valor === menor);
      anterior = grandes.find((e) => e.valor === valorAnterior);
      dispara.add(precio.linea);
      dispara.add(anterior.linea);
    }
    // (b) palabra clave en el texto de la etiqueta
    const lineasConClave = indices.filter((i) => { const t = normalizar(textoDe(i)); return tests.some((f) => f(t)); });
    lineasConClave.forEach((i) => dispara.add(i));

    const enPromo = dispara.size > 0;
    const texto_promocion = enPromo ? indices.filter((i) => dispara.has(i)).map(textoDe).join(' ') : null;
    const texto_etiqueta = indices.map(textoDe).join(' ');

    const bs = indices.map((i) => lines[i].bbox);
    const left = Math.min(...bs.map((b) => b.left));
    const top = Math.min(...bs.map((b) => b.top));
    const right = Math.max(...bs.map((b) => b.left + b.width));
    const bottom = Math.max(...bs.map((b) => b.top + b.height));

    return {
      precio: precio.valor,
      precio_anterior: anterior ? anterior.valor : null,
      moneda: precio.moneda,
      en_promocion: enPromo,
      texto_promocion,
      texto_etiqueta,
      codigo_leido: primerGtinValido(texto_etiqueta),
      bbox: { left, top, width: right - left, height: bottom - top },
      alturaLetra: principal.h,
      indices,
    };
  }).sort((a, b) => a.bbox.top - b.bbox.top || a.bbox.left - b.bbox.left);

  const sobrantes = info.filter((x) => !usadas.has(x.i))
    .map((x) => ({ indice: x.i, text: lines[x.i].text, bbox: lines[x.i].bbox, detectionId: x.cajaId }));

  return { etiquetas, sobrantes };
}

// compilarPalabra/normalizar se exportan para que las señales promocionales (promoSignals.js)
// busquen palabras clave con exactamente el mismo criterio que las etiquetas.
module.exports = { armarEtiquetas, compilarPalabra, normalizar };
