// Ekran görüntüsündeki yazıyı okuma (Tesseract.js, Apache-2.0): Türkçe + İngilizce, tamamen sunucuda ve çevrimdışı.
// Dil dosyaları npm paketlerinden (@tesseract.js-data/tur, /eng; LSTM "best_int") veri klasörüne bir kez kopyalanır; ağa çıkılmaz.
// İşler sırayla yürür (aynı anda tek okuma), işçi bir süre boş kalınca kapanır ve bellek geri verilir. Yapay zekâ yok.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const LANGS = ['tur', 'eng'];
const OCR_MIME = /^image\/(png|jpeg|webp)$/;
export const canOcr = mime => OCR_MIME.test(String(mime || ''));

// Okunan metin: satır sonları korunur, boş satırlar ve kenar boşlukları toplanır
export function cleanOcrText(t) {
  return String(t || '').replace(/\r/g, '').split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim())
    .join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 5000);
}

// Görselin piksel boyutunu başlıktan okur (PNG/JPEG/WebP)
function imageSize(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 30) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xc3) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
      const len = buf.readUInt16BE(i + 2);
      if (len < 2) break;
      i += 2 + len;
    }
  }
  return null;
}

export function createOcrService({ dataDir, idleMs = 60000 } = {}) {
  let worker = null; let starting = null; let timer = null; let chain = Promise.resolve(); let closed = false;
  const langDir = path.join(dataDir, 'ocr-lang');

  function prepareLangs() {
    fs.mkdirSync(langDir, { recursive: true });
    for (const l of LANGS) {
      const dst = path.join(langDir, `${l}.traineddata.gz`);
      if (fs.existsSync(dst)) continue;
      const pkg = path.dirname(require.resolve(`@tesseract.js-data/${l}/package.json`));
      fs.copyFileSync(path.join(pkg, '4.0.0_best_int', `${l}.traineddata.gz`), dst);
    }
  }
  async function getWorker() {
    if (worker) return worker;
    if (!starting) {
      starting = (async () => {
        prepareLangs();
        const { createWorker } = await import('tesseract.js');
        // OEM 1: yalnız LSTM (best_int dil dosyaları bununla çalışır)
        const w = await createWorker(LANGS, 1, { langPath: langDir, gzip: true, cacheMethod: 'none', logger: () => {}, errorHandler: () => {} });
        worker = w; return w;
      })().finally(() => { starting = null; });
    }
    return starting;
  }
  const idle = () => { clearTimeout(timer); timer = setTimeout(() => { const w = worker; worker = null; if (w) w.terminate().catch(() => {}); }, idleMs); if (timer.unref) timer.unref(); };

  // Görseldeki yazı: { text, confidence }
  function read(buffer) {
    if (closed) return Promise.reject(new Error('Yazı okuma kapalı.'));
    const job = chain.then(async () => {
      const w = await getWorker();
      try {
        const r = await w.recognize(buffer);
        const text = cleanOcrText(r && r.data && r.data.text);
        const confidence = Math.round(Number(r && r.data && r.data.confidence) || 0);
        // Güveni çok düşük okuma (fotoğraf, desen) metin sayılmaz
        return { text: confidence >= 35 ? text : '', confidence };
      } finally { idle(); }
    });
    chain = job.catch(() => {});
    return job;
  }
  // Görseldeki yazı satırlarının 0-1 oranlı konumları: [{ text, x, y, w, h }]
  function readBoxes(buffer) {
    if (closed) return Promise.reject(new Error('Yazı okuma kapalı.'));
    const dim = imageSize(buffer);
    if (!dim || !dim.w || !dim.h) return Promise.resolve([]);
    const job = chain.then(async () => {
      const w = await getWorker();
      try {
        const r = await w.recognize(buffer, {}, { blocks: true });
        const lines = [];
        for (const blk of (r && r.data && r.data.blocks) || []) {
          for (const par of blk.paragraphs || []) {
            for (const ln of par.lines || []) {
              const t = cleanOcrText(ln.text);
              const b = ln.bbox;
              if (!t || !b || Number(ln.confidence || 0) < 40) continue;
              lines.push({
                text: t.slice(0, 80),
                x: Number((b.x0 / dim.w).toFixed(3)),
                y: Number((b.y0 / dim.h).toFixed(3)),
                w: Number(((b.x1 - b.x0) / dim.w).toFixed(3)),
                h: Number(((b.y1 - b.y0) / dim.h).toFixed(3))
              });
            }
          }
        }
        return lines.slice(0, 12);
      } finally { idle(); }
    });
    chain = job.catch(() => {});
    return job;
  }
  async function close() {
    closed = true; clearTimeout(timer);
    const w = worker || (starting ? await starting.catch(() => null) : null);
    worker = null;
    if (w) await w.terminate().catch(() => {});
  }
  return { read, readBoxes, close };
}
