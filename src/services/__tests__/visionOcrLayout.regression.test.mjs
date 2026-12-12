// Parte B (B2): OCR de foto completa con posiciones + guardado del JSON en el blob.
// Sin Azure ni blob reales: fetch y blobStorageService van mockeados.
// Correr: node src/services/__tests__/visionOcrLayout.regression.test.mjs
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const SVC = (p) => path.join(process.cwd(), 'src', 'services', p);
const sharp = require('sharp');

// blobStorageService mockeado ANTES de cargar photoOcrStorage.
const blobId = require.resolve(SVC('blobStorageService.js'));
const subidas = [];
require.cache[blobId] = {
  id: blobId, filename: blobId, loaded: true,
  exports: {
    uploadToContainer: async (a) => { subidas.push(a); return { url: `https://x/${a.containerName}/${a.blobPath}`, mode: 'azure' }; },
    parseAzureBlobUrl: (url) => {
      const parts = new URL(url).pathname.replace(/^\//, '').split('/');
      const containerName = parts.shift();
      return { containerName, blobPath: decodeURIComponent(parts.join('/')) };
    },
  },
};

const { runOcr, runOcrWithLayout } = require(SVC('visionOcrService.js'));
const { saveOcrJson, ocrBlobPath } = require(SVC('photoOcrStorage.js'));

// Respuesta de ejemplo de Image Analysis 4.0: imagen 1000x500, 2 bloques, 4 líneas.
const RESPUESTA = {
  modelVersion: '2024-02-01',
  metadata: { width: 1000, height: 500 },
  readResult: {
    blocks: [
      { lines: [
        { text: 'AHORRE ₡500',
          boundingPolygon: [{ x: 100, y: 50 }, { x: 300, y: 50 }, { x: 300, y: 100 }, { x: 100, y: 100 }],
          words: [{ text: 'AHORRE', confidence: 0.99 }, { text: '₡500', confidence: 0.95 }] },
        { text: 'DESODORANTE',
          boundingPolygon: [{ x: 100, y: 120 }, { x: 400, y: 120 }, { x: 400, y: 170 }, { x: 100, y: 170 }],
          words: [{ text: 'DESODORANTE', confidence: 0.98 }] },
      ] },
      { lines: [
        // Línea inclinada: el bbox es el rectángulo que encierra el polígono.
        { text: '₡1.990',
          boundingPolygon: [{ x: 600, y: 200 }, { x: 800, y: 220 }, { x: 790, y: 300 }, { x: 590, y: 280 }],
          words: [{ text: '₡1.990', confidence: 0.9 }] },
        { text: '400 ml',
          boundingPolygon: [{ x: 0, y: 450 }, { x: 100, y: 450 }, { x: 100, y: 500 }, { x: 0, y: 500 }],
          words: [{ text: '400', confidence: 0.97 }, { text: 'ml', confidence: 0.96 }] },
      ] },
    ],
  },
};

const fetchOriginal = globalThis.fetch;
const envOriginal = { e: process.env.AZURE_VISION_ENDPOINT, k: process.env.AZURE_VISION_KEY };
let llamadas;
beforeEach(() => {
  process.env.AZURE_VISION_ENDPOINT = 'https://vision.example.com/';
  process.env.AZURE_VISION_KEY = 'k';
  llamadas = [];
  subidas.length = 0;
});
afterEach(() => {
  globalThis.fetch = fetchOriginal;
  if (envOriginal.e === undefined) delete process.env.AZURE_VISION_ENDPOINT; else process.env.AZURE_VISION_ENDPOINT = envOriginal.e;
  if (envOriginal.k === undefined) delete process.env.AZURE_VISION_KEY; else process.env.AZURE_VISION_KEY = envOriginal.k;
});
const mockFetch = (status, body) => {
  globalThis.fetch = async (url, init) => {
    llamadas.push({ url, init });
    return { ok: status < 400, status, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) };
  };
};
const jpeg = (w, h, orientation) => {
  let s = sharp({ create: { width: w, height: h, channels: 3, background: '#888' } }).jpeg();
  if (orientation) s = s.withMetadata({ orientation });
  return s.toBuffer();
};

test('runOcrWithLayout: líneas, texto, orden y words', async () => {
  mockFetch(200, RESPUESTA);
  const r = await runOcrWithLayout(await jpeg(100, 50));
  assert.equal(r.lines.length, 4);
  assert.deepEqual(r.lines.map((l) => l.text), ['AHORRE ₡500', 'DESODORANTE', '₡1.990', '400 ml']);
  assert.deepEqual(r.lines[0].words, [{ text: 'AHORRE', confidence: 0.99 }, { text: '₡500', confidence: 0.95 }]);
  assert.equal(r.width, 1000);
  assert.equal(r.height, 500);
});

test('runOcrWithLayout: bbox normalizado (cálculo a mano)', async () => {
  mockFetch(200, RESPUESTA);
  const r = await runOcrWithLayout(await jpeg(100, 50));
  // línea 1: x 100..300, y 50..100 sobre 1000x500 → left .1, top .1, w .2, h .1
  const cerca = (bbox, esperado) => {
    for (const k of ['left', 'top', 'width', 'height']) {
      assert.ok(Math.abs(bbox[k] - esperado[k]) < 1e-9, `${k}: ${bbox[k]} vs ${esperado[k]}`);
    }
  };
  cerca(r.lines[0].bbox, { left: 0.1, top: 0.1, width: 0.2, height: 0.1 });
  // línea inclinada: x 590..800, y 200..300 → left .59, top .4, w .21, h .2
  cerca(r.lines[2].bbox, { left: 0.59, top: 0.4, width: 0.21, height: 0.2 });
});

test('runOcrWithLayout: polygon original en píxeles y raw es la respuesta completa', async () => {
  mockFetch(200, RESPUESTA);
  const r = await runOcrWithLayout(await jpeg(100, 50));
  assert.deepEqual(r.lines[2].polygon, RESPUESTA.readResult.blocks[1].lines[0].boundingPolygon);
  assert.deepEqual(r.raw, RESPUESTA);
});

test('runOcrWithLayout: sin líneas → lines vacío', async () => {
  mockFetch(200, { metadata: { width: 10, height: 10 }, readResult: { blocks: [] } });
  const r = await runOcrWithLayout(await jpeg(10, 10));
  assert.deepEqual(r.lines, []);
});

test('runOcrWithLayout: error HTTP lanza con status y pedazo del cuerpo', async () => {
  mockFetch(429, 'Too many requests');
  await assert.rejects(async () => runOcrWithLayout(await jpeg(10, 10)), /Azure Vision HTTP 429: Too many requests/);
});

test('runOcrWithLayout: respuesta sin metadata lanza', async () => {
  mockFetch(200, { readResult: { blocks: [] } });
  await assert.rejects(async () => runOcrWithLayout(await jpeg(10, 10)), /metadata/);
});

test('runOcrWithLayout: manda a Azure la foto ENDEREZADA (EXIF orientación 6 → ancho y alto intercambiados)', async () => {
  const cruda = await jpeg(40, 20, 6);
  const metaCruda = await sharp(cruda).metadata();
  assert.equal(metaCruda.orientation, 6);
  assert.deepEqual([metaCruda.width, metaCruda.height], [40, 20]);

  mockFetch(200, RESPUESTA);
  await runOcrWithLayout(cruda);

  assert.equal(llamadas.length, 1);
  assert.match(llamadas[0].url, /^https:\/\/vision\.example\.com\/computervision\/imageanalysis:analyze\?api-version=2024-02-01&features=read$/);
  const enviada = await sharp(llamadas[0].init.body).metadata();
  assert.deepEqual([enviada.width, enviada.height], [20, 40]);
});

test('runOcr (existente) sigue igual: texto plano y dimensiones', async () => {
  mockFetch(200, RESPUESTA);
  const r = await runOcr(Buffer.from('x'));
  assert.deepEqual(r, { text: 'AHORRE ₡500 DESODORANTE ₡1.990 400 ml', width: 1000, height: 500 });
  assert.equal(llamadas[0].init.body.toString(), 'x'); // el recorte se manda tal cual, sin enderezar
});

test('runOcr (existente): error HTTP lanza igual', async () => {
  mockFetch(500, 'boom');
  await assert.rejects(() => runOcr(Buffer.from('x')), /Azure Vision HTTP 500: boom/);
});

// ── guardado del JSON en el blob ──
test('ocrBlobPath: agrega .ocr.json al nombre completo', () => {
  assert.equal(ocrBlobPath('a/b/foto.jpg'), 'a/b/foto.jpg.ocr.json');
});

test('saveOcrJson: mismo contenedor y carpeta que la foto (URL de Azure, con SAS)', async () => {
  const url = 'https://cuenta.blob.core.windows.net/enterprise-shelf-visits/DTC/Auto-Mercado/2026-08-18_visit-142/Desodorantes/1755-ab12.jpg?sv=1&sig=x';
  const r = await saveOcrJson({ photoUrl: url, json: RESPUESTA });
  assert.equal(subidas.length, 1);
  assert.equal(subidas[0].containerName, 'enterprise-shelf-visits');
  assert.equal(subidas[0].blobPath, 'DTC/Auto-Mercado/2026-08-18_visit-142/Desodorantes/1755-ab12.jpg.ocr.json');
  assert.equal(subidas[0].contentType, 'application/json');
  assert.deepEqual(JSON.parse(subidas[0].buffer.toString('utf8')), RESPUESTA);
  assert.equal(r.blobPath, subidas[0].blobPath);
});

test('saveOcrJson: URL del modo mock (/blob-mock/<container>/<ruta>)', async () => {
  await saveOcrJson({ photoUrl: '/blob-mock/enterprise-shelf-visits/DTC/x/foto.jpg', json: { a: 1 } });
  assert.equal(subidas[0].containerName, 'enterprise-shelf-visits');
  assert.equal(subidas[0].blobPath, 'DTC/x/foto.jpg.ocr.json');
});

test('saveOcrJson: sin URL lanza y no sube nada', async () => {
  await assert.rejects(() => saveOcrJson({ photoUrl: '', json: {} }), /falta la URL/);
  assert.equal(subidas.length, 0);
});
