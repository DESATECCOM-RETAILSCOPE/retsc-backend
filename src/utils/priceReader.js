// Parte B (B3) — Lector de precios sobre una línea de texto. Lógica pura: sin BD ni Azure.
//
// OJO: las formas largas de unidad (gramos, litros, unidades, horas…) son una interpretación
// nuestra de la regla 2 del encargo, pendiente de validar. La lista del encargo es solo
// ml, l, g, gr, kg, oz, h, hrs, %, x, un, und.
//
// Una línea "tiene un precio" si hay un número con formato de precio que:
//   · no va seguido de una unidad (ml, l, g, gr, kg, oz, h, hrs, %, x, un, und),
//   · cae entre min y max (los límites llegan por parámetro; en producción vendrán de
//     RETSC_CONFIG PRECIO_MIN_CR / PRECIO_MAX_CR, este módulo no lee la BD).
// La regla "la línea no está dentro de una cajita de producto" NO va aquí: va en el armado
// de etiquetas.
//
// Moneda: si hay símbolo manda el símbolo (₡, ¢, ₩ y C = CRC); si no, la moneda del país.
// "$" es USD solo si el número trae exactamente 2 decimales ("$3.99"); si no ("$3.440", "$12")
// se toma en la moneda del país y se le aplica el rango.
// El OCR confunde "¢" con "$" y con "₩"; por eso "₩" cuenta como CRC y "$3.440" es 3440 CRC.
// PENDIENTE de confirmar con María.
// Separadores: tras el último punto/coma, 2 dígitos (o 1) = decimales; 3 dígitos = miles.
// El espacio entre grupos de 3 dígitos también es separador de miles.
// "C" solo es símbolo si va pegada al número y no forma parte de una palabra.
// Un número con una letra pegada antes (o letra + punto: "REF.1250") es un código, no un precio.

const NUMERO = String.raw`(?:\d{1,3}(?:[.,\s]\d{3})+|\d+)(?:[.,]\d{1,2})?`;

// símbolo opcional + número; el número no puede empezar a mitad de otro ni seguir con más dígitos.
const PRECIO_RE = new RegExp(
  String.raw`(?:(?<sym>[₡¢₩$])\s*|(?<![\p{L}\p{N}])(?<c>C)(?=\d))?(?<!\d[.,]?)(?<num>${NUMERO})(?![.,]?\d)`,
  'gu',
);

// Unidad que sigue al número. Palabra completa: el (?!\p{L}) evita que "GRATIS" cuente como "g"/"gr".
const UNIDAD_RE = new RegExp(
  String.raw`^\s*(?:ml|l|g|gr|kg|oz|hrs|h|%|x|un|und` +                       // regla 2 del encargo
  String.raw`|gramos?|kilos?|kilogramos?|litros?|mililitros?|onzas?|horas?` +  // formas largas (ver nota arriba)
  String.raw`|unidad(?:es)?|unid|unids|uds?)(?!\p{L})`,
  'iu',
);

// → { valor, decimales } (decimales = cuántos dígitos decimales trae el texto).
function parseNumero(texto) {
  const t = texto.replace(/\s/g, '');
  const m = /[.,](\d+)$/.exec(t);
  if (m && m[1].length !== 3) {
    // 1 o 2 dígitos tras el último separador: decimales.
    const entera = t.slice(0, m.index).replace(/[.,]/g, '');
    return { valor: Number(`${entera}.${m[1]}`), decimales: m[1].length };
  }
  return { valor: Number(t.replace(/[.,]/g, '')), decimales: 0 };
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

    // Letra pegada antes del número (ABC1250) o letra + punto (REF.1250): código, no precio.
    // Única excepción: la C usada como símbolo, que ya viene en m.groups.c. Con símbolo
    // explícito (₡, ¢, $) tampoco aplica, p. ej. "US$3.99".
    if (!m.groups.sym && !m.groups.c) {
      const numIni = fin - m.groups.num.length;
      if (/\p{L}\.?$/u.test(texto.slice(0, numIni))) continue;
    }

    const { valor, decimales } = parseNumero(m.groups.num);
    const simboloCRC = Boolean(m.groups.c) || (m.groups.sym && m.groups.sym !== '$');
    const moneda = (m.groups.sym === '$' && decimales === 2) ? 'USD' : simboloCRC ? 'CRC' : monedaPais;

    // Rango solo para la moneda del país (la config es por país, _CR).
    // PENDIENTE de confirmar con María si otras monedas llevan rango propio.
    if (moneda === monedaPais && (valor < min || valor > max)) continue;

    out.push({ valor, moneda, texto: m[0], inicio, fin });
  }
  return out;
}

module.exports = { leerPrecios };
