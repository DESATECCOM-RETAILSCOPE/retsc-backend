// B2 — guarda el JSON del OCR (respuesta cruda de Azure Vision) junto a la foto de visita, en
// el mismo contenedor y la misma carpeta de blob.
//
// Convención de nombre: el blob de la foto + ".ocr.json" (se agrega al nombre COMPLETO, con su
// extensión), p. ej.
//   Foto: DTC/Auto-Mercado/2026-08-18_visit-142/Desodorantes/1755500000-ab12cd34.jpg
//   OCR:  DTC/Auto-Mercado/2026-08-18_visit-142/Desodorantes/1755500000-ab12cd34.jpg.ocr.json
// Así la relación foto↔JSON es 1 a 1 aunque cambie la extensión, y basta con concatenar para
// encontrar el JSON de una foto.
//
// Sin conexión todavía: ningún flujo la llama. No toca la base.

const { uploadToContainer, parseAzureBlobUrl } = require('./blobStorageService');

const MOCK_PREFIX = '/blob-mock/';

// URL_blob (sin firmar; puede traer query de SAS, se ignora) → { containerName, blobPath }.
//   azure: https://<cuenta>.blob.core.windows.net/<container>/<blobPath>
//   mock:  /blob-mock/<container>/<blobPath>
function resolvePhotoBlob(photoUrl) {
  if (!photoUrl || typeof photoUrl !== 'string') {
    throw new Error('saveOcrJson: falta la URL de la foto.');
  }
  if (photoUrl.startsWith(MOCK_PREFIX)) {
    const [containerName, ...rest] = photoUrl.slice(MOCK_PREFIX.length).split('?')[0].split('/');
    return { containerName, blobPath: decodeURIComponent(rest.join('/')) };
  }
  return parseAzureBlobUrl(photoUrl);
}

const ocrBlobPath = (photoBlobPath) => `${photoBlobPath}.ocr.json`;

// @param photoUrl  URL_blob de la foto (tal como está en RETSC_EX_SHELFPHOTO)
// @param json      objeto (la respuesta cruda de Azure) — se serializa tal cual
// @returns { url, mode, containerName, blobPath }
async function saveOcrJson({ photoUrl, json }) {
  const { containerName, blobPath: photoPath } = resolvePhotoBlob(photoUrl);
  if (!containerName || !photoPath) {
    throw new Error(`saveOcrJson: no se pudo deducir contenedor/nombre de "${photoUrl}".`);
  }
  const blobPath = ocrBlobPath(photoPath);
  const { url, mode } = await uploadToContainer({
    containerName,
    blobPath,
    buffer: Buffer.from(JSON.stringify(json), 'utf8'),
    contentType: 'application/json',
  });
  return { url, mode, containerName, blobPath };
}

module.exports = { saveOcrJson, ocrBlobPath, resolvePhotoBlob };
