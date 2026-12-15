// Madde ekleri: haftalık kılavuz maddeleri ve iş listesi maddelerine eklenen ekran görüntüleri ve dosyalar (PDF, Office, ZIP, metin).
// Dosyalar markanın kılavuz klasöründe (uploads/brand-guides/<marka>/) durur; yedeğe ve marka silinince temizliğe dahildir.
import fs from 'node:fs';
import path from 'node:path';
import { badRequest, notFound, newId, now } from './http.js';

export const MAX_SHOT_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_SHOTS_PER_ITEM = 12;

// Görseller imzayla tanınır. Belgeler imza + dosya adı uzantısıyla (Office dosyaları ZIP / OLE kabuğu taşır).
const isZip = b => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
const isOle = b => b.length >= 8 && b.readUInt32BE(0) === 0xd0cf11e0 && b.readUInt32BE(4) === 0xa1b11ae1;
// Düz metin: ilk 8 KB içinde NUL baytı yok ve geçerli UTF-8
const isText = b => { const h = b.subarray(0, 8192); if (h.includes(0)) return false; try { new TextDecoder('utf-8', { fatal: true }).decode(h.length < b.length ? h.subarray(0, h.length - 4) : h); return true; } catch { return false; } };
const SIGS = [
  { mime: 'image/png', ext: 'png', test: b => b.length >= 8 && b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG' },
  { mime: 'image/jpeg', ext: 'jpg', test: b => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/webp', ext: 'webp', test: b => b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  { mime: 'image/gif', ext: 'gif', test: b => b.length >= 6 && /^GIF8[79]a$/.test(b.toString('ascii', 0, 6)) },
  { mime: 'application/pdf', ext: 'pdf', test: b => b.length >= 5 && b.toString('ascii', 0, 5) === '%PDF-' }
];
const BY_NAME = [
  { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', test: isZip },
  { ext: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', test: isZip },
  { ext: 'pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', test: isZip },
  { ext: 'zip', mime: 'application/zip', test: isZip },
  { ext: 'doc', mime: 'application/msword', test: isOle },
  { ext: 'xls', mime: 'application/vnd.ms-excel', test: isOle },
  { ext: 'ppt', mime: 'application/vnd.ms-powerpoint', test: isOle },
  { ext: 'txt', mime: 'text/plain', test: isText },
  { ext: 'csv', mime: 'text/csv', test: isText }
];
export const SHOT_EXTS = ['png', 'jpg', 'webp', 'gif', 'pdf', ...BY_NAME.map(x => x.ext)];
const FILE_RE = new RegExp(`^[A-Za-z0-9-]{1,64}\\.(${SHOT_EXTS.join('|')})$`);
export const isImageMime = m => /^image\/(png|jpeg|webp|gif)$/.test(String(m || ''));

export const shotDir = (uploadsDir, brandId) => path.join(uploadsDir, 'brand-guides', brandId);

// Kullanıcının verdiği ad yalnız gösterim ve indirme adı içindir; diskteki ad sunucunun verdiği kimliktir
export const cleanName = v => String(v || '').normalize('NFC').replace(/[\u0000-\u001f\u007f/\\]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);

// Veritabanındaki listeden yalnız geçerli kayıtlar geçer (istemci dosya adı belirleyemez)
export function cleanShots(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(s => s && typeof s === 'object' && FILE_RE.test(String(s.file || '')))
    .map(s => ({ id: String(s.id), file: String(s.file), mime: String(s.mime || 'image/png'), size: Number(s.size) || 0, createdAt: String(s.createdAt || ''), ...(s.name ? { name: cleanName(s.name) } : {}),
      // Görseldeki yazı (Tesseract ile okunduysa): ocr = okundu, text boş olabilir
      ...(s.ocr ? { ocr: true, text: String(s.text || '').slice(0, 5000) } : {}) }))
    .slice(0, MAX_SHOTS_PER_ITEM);
}
// İstemciye giden biçim
export const shotOut = (s, url) => ({ id: s.id, mime: s.mime, url, name: s.name || '', size: s.size || 0, image: isImageMime(s.mime), ...(s.ocr ? { ocr: true, text: s.text || '' } : {}) });
// Okunan yazıyı listedeki ekin üstüne yazar
export const withShotText = (shots, shotId, text) => cleanShots(shots).map(x => (x.id === shotId ? { ...x, ocr: true, text: String(text || '').slice(0, 5000) } : x));

export function saveShot(uploadsDir, brandId, buffer, current = [], name = '') {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw badRequest('Boş dosya yüklenemez.');
  if (buffer.length > MAX_SHOT_BYTES) throw badRequest('Dosya en fazla 20 MB olabilir.');
  if (current.length >= MAX_SHOTS_PER_ITEM) throw badRequest(`Bir maddeye en fazla ${MAX_SHOTS_PER_ITEM} görsel / dosya eklenebilir.`);
  const nm = cleanName(name);
  const ext = (/\.([A-Za-z0-9]{1,5})$/.exec(nm) || [])[1]?.toLowerCase() || '';
  const sig = SIGS.find(s => s.test(buffer)) || BY_NAME.find(x => x.ext === ext && x.test(buffer));
  if (!sig) throw badRequest('Bu dosya türü eklenemiyor. Görsel (PNG, JPG, WebP, GIF), PDF, Word, Excel, PowerPoint, ZIP, TXT ya da CSV ekleyebilirsin.');
  const id = newId();
  const file = `${id}.${sig.ext}`;
  const dir = shotDir(uploadsDir, brandId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), buffer);
  return { id, file, mime: sig.mime, size: buffer.length, createdAt: now(), ...(nm ? { name: nm } : {}) };
}

export function deleteShotFiles(uploadsDir, brandId, shots) {
  for (const s of shots || []) {
    if (!s || !s.file) continue;
    try { fs.unlinkSync(path.join(shotDir(uploadsDir, brandId), path.basename(s.file))); } catch { /* yok */ }
  }
}

// Kopya: önceki haftadan aktarılan maddenin görselleri yeni adla çoğaltılır (eski kılavuz silinse de kalır)
export function copyShots(uploadsDir, brandId, shots) {
  const dir = shotDir(uploadsDir, brandId);
  const out = [];
  for (const s of cleanShots(shots)) {
    const id = newId();
    const file = `${id}.${path.extname(s.file).slice(1)}`;
    try { fs.copyFileSync(path.join(dir, path.basename(s.file)), path.join(dir, file)); out.push({ ...s, id, file }); } catch { /* dosya yoksa atlanır */ }
  }
  return out;
}

export function shotFile(uploadsDir, brandId, shots, shotId) {
  const s = cleanShots(shots).find(x => x.id === shotId);
  if (!s) throw notFound('Dosya bulunamadı.');
  const p = path.join(shotDir(uploadsDir, brandId), path.basename(s.file));
  if (!fs.existsSync(p)) throw notFound('Dosya diskte bulunamadı.');
  return { path: p, mime: s.mime, name: s.name || s.file };
}

