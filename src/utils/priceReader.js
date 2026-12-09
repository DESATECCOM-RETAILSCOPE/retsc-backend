// Parte B (B3) — Lector de precios sobre una línea de texto. Lógica pura: sin BD ni Azure.
//
// Una línea "tiene un precio" si hay un número con formato de precio que:
//   · no va seguido de una unidad (ml, l, g, gr, kg, oz, h, hrs, %, x, un, und),
//   · cae entre min y max (los límites llegan por parámetro; en producción vendrán de
//     RETSC_CONFIG PRECIO_MIN_CR / PRECIO_MAX_CR, este módulo no lee la BD).
// La regla "la línea no está dentro de una cajita de producto" NO va aquí: va en el armado
// de etiquetas.
//
// Moneda: si hay símbolo manda el símbolo ($ = USD; ₡, ¢ y C = CRC); si no, la moneda del país.
// Separadores: tras el último punto/coma, 2 dígitos (o 1) = decimales; 3 dígitos = miles.
// El espacio entre grupos de 3 dígitos también es separador de miles.
// "C" solo es símbolo si va pegada al número y no forma parte de una palabra.

const NUMERO = String.raw`(?:\d{1,3}(?:[.,\s]\d{3})+|\d+)(?:[.,]\d{1,2})?`;

// símbolo opcional + número; el número no puede empezar a mitad de otro ni seguir con más dígitos.
const PRECIO_RE = new RegExp(
  String.raw`(?:(?<sym>[₡¢$])\s*|(?<![\p{L}\p{N}])(?<c>C)(?=\d))?(?<!\d[.,]?)(?<num>${NUMERO})(?![.,]?\d)`,
  'gu',
);

const UNIDAD_RE = /^\s*(?:ml|l|g|gr|kg|oz|hrs|h|%|x|un|und)(?!\p{L})/iu;

function parseNumero(texto) {
  const t = texto.replace(/\s/g, '');
  const m = /[.,](\d+)$/.exec(t);
  if (m && m[1].length !== 3) {
    // 1 o 2 dígitos tras el último separador: decimales.
    const entera = t.slice(0, m.index).replace(/[.,]/g, '');
    return Number(`${entera}.${m[1]}`);
  }
  return Number(t.replace(/[.,]/g, ''));
}

/**
 * @param {string} linea
 * @param {{min:number, max:number, monedaPais?:string}} opciones
 *   monedaPais: moneda local, 'CRC' por defecto. Sin símbolo se asume esta moneda.
 * @returns {{valor:number, moneda:string, texto:string, inicio:number, fin:number}[]}
 *   Todos los precios de la línea, en orden. `inicio`/`fin` (fin exclusivo) abarcan el
 *   símbolo si lo hay, y `texto` es ese tramo tal cual aparece en la línea.
 */
function leerPrecios(linea, { min, max, monedaPais = 'CRC' } = {}) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    throw new TypeError('leerPrecios: min y max son obligatorios (números)');
  }
  const texto = String(linea ?? '');
  const out = [];

  for (const m of texto.matchAll(PRECIO_RE)) {
    const inicio = m.index;
    const fin = inicio + m[0].length;

    if (UNIDAD_RE.test(texto.slice(fin))) continue; // 400 ml, 48h, 30%, 2x1…
    // "2x100": el 100 es parte de una promo, no un precio.
    const numIni = fin - m.groups.num.length;
    if (/\d[xX]$/.test(texto.slice(0, numIni))) continue;

    const valor = parseNumero(m.groups.num);
    const tieneSimboloCRC = Boolean(m.groups.c) || (m.groups.sym && m.groups.sym !== '$');
    const moneda = m.groups.sym === '$' ? 'USD' : tieneSimboloCRC ? 'CRC' : monedaPais;

    // Rango solo para la moneda del país (la config es por país, _CR).
    // PENDIENTE de confirmar con María si otras monedas llevan rango propio.
    if (moneda === monedaPais && (valor < min || valor > max)) continue;

    out.push({ valor, moneda, texto: m[0], inicio, fin });
  }
  return out;
}

module.exports = { leerPrecios };
