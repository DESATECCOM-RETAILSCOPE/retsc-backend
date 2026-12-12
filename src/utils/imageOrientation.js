const sharp = require('sharp');

// Endereza una foto según su metadato EXIF de orientación y la devuelve como JPEG.
// Las coordenadas de las cajitas (Bbox_*, 0..1) y las del OCR de foto completa son relativas
// a ESTA imagen ya enderezada, no a los píxeles crudos. Criterio original de
// productIdentificationService.identifyDetections (ver el comentario ahí).
async function normalizeOrientation(buffer) {
  return sharp(buffer).rotate().jpeg().toBuffer();
}

module.exports = { normalizeOrientation };
