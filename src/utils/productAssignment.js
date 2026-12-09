// Parte B (B5) — Asigna el producto (SKU) a cada etiqueta de precio. Lógica pura: sin BD ni Azure.
//
// Para cada etiqueta, el primer método que funciona gana:
//
//  a. CODIGO   — codigo_leido existe en el mapa EAN → sku_id. Claves y búsqueda normalizadas con
//                stripZeros (el catálogo a veces guarda el EAN con ceros a la izquierda).
//                detection_id null, traslape null, revisar 0.
//  b. POSICION — la etiqueta va DEBAJO del producto. Una cajita es candidata si, en píxeles:
//                  · tiene skuId (no nulo),
//                  · su centro está más arriba que el centro de la etiqueta,
//                  · separación = (borde de arriba de la etiqueta) − (borde de abajo de la cajita)
//                    cumple  −1 × altoEtiqueta  <=  separación  <  posicionDistancia × altoEtiqueta
//                    (se acepta una separación negativa, hasta 1 alto de etiqueta, por si se tocan),
//                  · y se traslapa horizontalmente con la etiqueta (traslape > 0: una cajita que no
//                    queda sobre la etiqueta no es "el producto de encima").
//                traslape = ancho del traslape horizontal ÷ ancho de la etiqueta × 100 (0–100, 2 dec.).
//                Packs: las candidatas con el mismo skuId cuentan como UN producto, con su mayor
//                traslape. Se asigna el producto de mayor traslape; detection_id = la cajita de ese
//                producto con mayor traslape. revisar = 1 si ese traslape es < 30, o si el segundo
//                producto distinto queda a menos de 10 puntos.
//  c. NINGUNO  — sku_id, detection_id y traslape null; revisar 0.
//
// El traslape mínimo de 30, los 10 puntos y el traslape > 0 son criterios del encargo/nuestros:
// pendientes de confirmar con María.

const { stripZeros } = require('./gtin');

const REVISAR_TRASLAPE_MIN = 30;
const REVISAR_DIFERENCIA_MIN = 10;

// Acepta Map o objeto plano; devuelve Map con las claves normalizadas con stripZeros.
function normalizarMapaEan(mapa) {
  const entradas = mapa instanceof Map ? mapa.entries() : Object.entries(mapa ?? {});
  const out = new Map();
  for (const [ean, skuId] of entradas) {
    const k = stripZeros(ean);
    if (k && !out.has(k)) out.set(k, skuId);
  }
  return out;
}

const rect = (b, W, H) => ({ x0: b.left * W, y0: b.top * H, x1: (b.left + b.width) * W, y1: (b.top + b.height) * H });

/**
 * @param {{etiquetas:object[], cajas:{detectionId,skuId,bbox}[], width:number, height:number,
 *          mapaEan:Map|object}} entrada
 *   etiquetas: las de armarEtiquetas. cajas: bbox de 0 a 1. mapaEan: EAN → sku_id.
 * @param {{posicionDistancia?:number}} opciones  (3 por defecto; RETSC_CONFIG POSICION_DISTANCIA)
 * @returns {{sku_id:number|null, detection_id:number|null, metodo:'CODIGO'|'POSICION'|'NINGUNO',
 *            traslape:number|null, revisar:0|1}[]}  uno por etiqueta, en el mismo orden.
 */
function asignarProductos({ etiquetas = [], cajas = [], width, height, mapaEan }, { posicionDistancia = 3 } = {}) {
  if (!width || !height) throw new TypeError('asignarProductos: width y height son obligatorios');
  const ean = normalizarMapaEan(mapaEan);
  const cajasPx = cajas
    .filter((c) => c.skuId != null && c.bbox)
    .map((c) => ({ detectionId: c.detectionId, skuId: c.skuId, r: rect(c.bbox, width, height) }));

  return etiquetas.map((et) => {
    // a. CODIGO
    const clave = et.codigo_leido ? stripZeros(et.codigo_leido) : '';
    if (clave && ean.has(clave)) {
      return { sku_id: ean.get(clave), detection_id: null, metodo: 'CODIGO', traslape: null, revisar: 0 };
    }

    // b. POSICION
    const e = rect(et.bbox, width, height);
    const alto = e.y1 - e.y0;
    const ancho = e.x1 - e.x0;
    const centroE = (e.y0 + e.y1) / 2;

    const porSku = new Map(); // skuId → { traslape, detectionId } (la mejor cajita del SKU)
    for (const c of cajasPx) {
      if ((c.r.y0 + c.r.y1) / 2 >= centroE) continue;       // debe estar más arriba
      const separacion = e.y0 - c.r.y1;
      if (separacion >= posicionDistancia * alto || separacion < -alto) continue;
      const solape = Math.min(e.x1, c.r.x1) - Math.max(e.x0, c.r.x0);
      if (!(solape > 0) || !(ancho > 0)) continue;
      const traslape = Number(((solape / ancho) * 100).toFixed(2));
      const previo = porSku.get(c.skuId);
      if (!previo || traslape > previo.traslape) porSku.set(c.skuId, { skuId: c.skuId, traslape, detectionId: c.detectionId });
    }

    const productos = [...porSku.values()].sort((a, b) => b.traslape - a.traslape);
    if (productos.length) {
      const [mejor, segundo] = productos;
      const revisar = mejor.traslape < REVISAR_TRASLAPE_MIN
        || (segundo && mejor.traslape - segundo.traslape < REVISAR_DIFERENCIA_MIN) ? 1 : 0;
      return { sku_id: mejor.skuId, detection_id: mejor.detectionId, metodo: 'POSICION', traslape: mejor.traslape, revisar };
    }

    // c. NINGUNO
    return { sku_id: null, detection_id: null, metodo: 'NINGUNO', traslape: null, revisar: 0 };
  });
}

module.exports = { asignarProductos, normalizarMapaEan };
