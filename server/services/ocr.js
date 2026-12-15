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
  async function close() {
    closed = true; clearTimeout(timer);
    const w = worker || (starting ? await starting.catch(() => null) : null);
    worker = null;
    if (w) await w.terminate().catch(() => {});
  }
  return { read, close };
}
