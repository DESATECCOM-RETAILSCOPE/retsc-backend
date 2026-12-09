// OCR de un buffer de imagen vía Azure AI Vision — Image Analysis 4.0, feature "read".
// Réplica (reescrita, no copiada) del mismo llamado que usa Functions/src/lib/visionOcr.js
// (repo hermano, NO se toca) — mismo endpoint/api-version/feature, para que el texto
// extraído acá sea consistente con el que se usó para poblar retsc-sku-vectors.
//
// ⚠ ÚNICA diferencia deliberada con la Function: la Function manda `{ url: <blob firmado
// con SAS> }` porque ya tenía la URL del blob original y Vision no acepta blobs privados sin
// firmar. Acá el caller (scripts/run-ocr-embedding-validation.js) ya tiene el recorte como
// Buffer en memoria (descargado + cropeado con sharp) — se manda el buffer crudo
// (`Content-Type: application/octet-stream`), mismo patrón que ya usa customVisionService.js
// para subir imágenes a Custom Vision. Evita necesitar SAS-signing (que requeriría
// AzureWebJobsStorage, un patrón de acceso a blobs que este backend no usa) solo para este
// caso. El motor de OCR (Vision, misma versión/feature) es idéntico — el texto debería salir
// igual que si se le mandara una URL de la misma imagen.
//
// MANTENER SINCRONIZADO CON LA FUNCTION: mismo `api-version`/`features` — si cambian allá,
// replicar acá para que el texto siga siendo comparable.

const { normalizeOrientation } = require('../utils/imageOrientation');

function requireConfig() {
  const endpoint = process.env.AZURE_VISION_ENDPOINT;
  const key      = process.env.AZURE_VISION_KEY;
  if (!endpoint || !key) {
    throw new Error('Azure AI Vision no configurado — faltan AZURE_VISION_ENDPOINT/AZURE_VISION_KEY en .env.');
  }
  return { endpoint: endpoint.replace(/\/+$/, ''), key };
}

// Llamada HTTP compartida: manda el buffer a Image Analysis 4.0 (feature read) y devuelve el
// JSON de Azure sin tocar. Lanza con el status y un pedazo del cuerpo si Azure responde error.
async function callRead(buffer) {
  const { endpoint, key } = requireConfig();
  const url = `${endpoint}/computervision/imageanalysis:analyze?api-version=2024-02-01&features=read`;

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/octet-stream',
    },
    body: buffer,
  });

  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Azure Vision HTTP ${resp.status}: ${body.slice(0, 300)}`);
  }

  return resp.json();
}

// Extrae el texto legible de una imagen (recorte de cajita). Devuelve el texto plano (todas
// las líneas detectadas, unidas con espacios — mismo criterio que visionOcr.js de la
// Function) y las dimensiones reportadas por Vision para la imagen recibida.
// Lanza si Azure Vision falla — el caller decide cómo degradar (ver el script de validación,
// que registra el fallo por-anotación sin romper la corrida completa).
async function runOcr(buffer) {
  const data = await callRead(buffer);

  // Misma estructura que documenta visionOcr.js: readResult.blocks[].lines[].text —
  // un bloque por región de texto detectada, varias líneas cada uno. Se unen todas en un
  // solo string separado por espacios (no importa la posición/layout para la búsqueda).
  const blocks = data?.readResult?.blocks ?? [];
  const text = blocks
    .flatMap(b => b.lines?.map(l => l.text) ?? [])
    .join(' ')
    .trim();

  const width  = data?.metadata?.width  ?? 0;
  const height = data?.metadata?.height ?? 0;

  return { text, width, height };
}

const clamp01 = (n) => Math.min(1, Math.max(0, n));

// Rectángulo que encierra un boundingPolygon (píxeles, [{x,y},...]), normalizado de 0 a 1
// con el ancho/alto de la imagen — mismo formato que las cajitas (Bbox_*).
function polygonToBbox(polygon, width, height) {
  const xs = polygon.map(p => p.x);
  const ys = polygon.map(p => p.y);
  const left = clamp01(Math.min(...xs) / width);
  const top  = clamp01(Math.min(...ys) / height);
  const right  = clamp01(Math.max(...xs) / width);
  const bottom = clamp01(Math.max(...ys) / height);
  return { left, top, width: right - left, height: bottom - top };
}

// OCR de la FOTO COMPLETA conservando la posición de cada línea (a diferencia de runOcr, que
// junta todo en un texto y descarta las posiciones).
//
// Endereza la foto (EXIF) con el mismo criterio que productIdentificationService, así los
// bbox son relativos a la misma imagen enderezada que las cajitas de detección.
//
// Devuelve { width, height, lines, raw }:
//   · width/height: dimensiones de la imagen que vio Azure (metadata de la respuesta)
//   · lines[]: { text, bbox:{left,top,width,height} (0..1), polygon (píxeles, original),
//                words:[{text, confidence}] } en el orden de Azure (bloque por bloque)
//   · raw: la respuesta JSON completa de Azure, sin tocar (para guardarla en el blob)
// Lanza si Azure falla (status + pedazo del cuerpo, igual que runOcr) o si la respuesta no trae
// dimensiones; el caller decide cómo degradar.
async function runOcrWithLayout(buffer) {
  const straight = await normalizeOrientation(buffer);
  const raw = await callRead(straight);

  const width  = raw?.metadata?.width;
  const height = raw?.metadata?.height;
  if (!width || !height) {
    throw new Error('Azure Vision: la respuesta no trae metadata.width/height.');
  }

  const lines = (raw?.readResult?.blocks ?? [])
    .flatMap(b => b.lines ?? [])
    .map(l => {
      const polygon = l.boundingPolygon ?? [];
      return {
        text: l.text,
        bbox: polygon.length ? polygonToBbox(polygon, width, height) : null,
        polygon,
        words: (l.words ?? []).map(w => ({ text: w.text, confidence: w.confidence })),
      };
    });

  return { width, height, lines, raw };
}

module.exports = { runOcr, runOcrWithLayout };
