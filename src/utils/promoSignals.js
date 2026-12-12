// Parte B (B6) — Señales promocionales: líneas SOBRANTES (las que no quedaron en ninguna
// etiqueta de precio) que traen una palabra clave. Lógica pura: sin BD ni Azure.
//
//  · Dentro de una cajita → EMPAQUE_PROMOCIONAL (p. ej. "+50% GRATIS" impreso en el envase):
//    sku_id y detection_id de la cajita; marca = la del SKU según el mapa sku_id → marca.
//  · Fuera de cajitas → MATERIAL_POP (hablador, cenefa, cartel): marca = la primera marca del
//    catálogo que aparezca en el texto como palabra completa (sin mayúsculas ni tildes), o null.
// Las palabras clave se buscan con el mismo criterio que en las etiquetas (priceLabels).

const { compilarPalabra, normalizar } = require('./priceLabels');

const leer = (mapa, clave) => (mapa instanceof Map ? mapa.get(clave) : mapa?.[clave]) ?? null;
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function compilarMarca(marca) {
  const m = normalizar(marca).trim();
  if (!m) return () => false;
  const re = new RegExp(`(?<![A-Z0-9])${escapar(m).replace(/\s+/g, '\\s+')}(?![A-Z0-9])`);
  return (texto) => re.test(texto);
}

/**
 * @param {{sobrantes:{indice:number,text:string,bbox,detectionId:number|null}[],
 *          cajas:{detectionId,skuId,bbox}[], palabrasClave:string[],
 *          marcaPorSku:Map|object, marcasCatalogo:string[]}} entrada
 * @returns {{tipo:'EMPAQUE_PROMOCIONAL'|'MATERIAL_POP', texto:string, marca:string|null,
 *            sku_id:number|null, detection_id:number|null, bbox}[]}
 */
function detectarSenales({ sobrantes = [], cajas = [], palabrasClave = [], marcaPorSku = {}, marcasCatalogo = [] }) {
  const tests = palabrasClave.map(compilarPalabra);
  const marcas = marcasCatalogo.map((nombre) => ({ nombre, esta: compilarMarca(nombre) }));
  const cajaPorId = new Map(cajas.map((c) => [c.detectionId, c]));

  const senales = [];
  for (const s of sobrantes) {
    const texto = normalizar(s.text);
    if (!tests.some((f) => f(texto))) continue; // sin palabra clave: no es señal

    if (s.detectionId != null) {
      const caja = cajaPorId.get(s.detectionId);
      const skuId = caja?.skuId ?? null;
      senales.push({
        tipo: 'EMPAQUE_PROMOCIONAL', texto: s.text,
        marca: skuId != null ? leer(marcaPorSku, skuId) : null,
        sku_id: skuId, detection_id: s.detectionId, bbox: s.bbox,
      });
    } else {
      senales.push({
        tipo: 'MATERIAL_POP', texto: s.text,
        marca: marcas.find((m) => m.esta(texto))?.nombre ?? null,
        sku_id: null, detection_id: null, bbox: s.bbox,
      });
    }
  }
  return senales;
}

module.exports = { detectarSenales };
