// Ekran görüntüleri: haftalık kılavuz maddeleri ve iş listesi maddelerine eklenen görseller.
// Dosyalar markanın kılavuz klasöründe (uploads/brand-guides/<marka>/) durur; yedeğe ve marka silinince temizliğe dahildir.
import fs from 'node:fs';
import path from 'node:path';
import { badRequest, notFound, newId, now } from './http.js';

export const MAX_SHOT_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_SHOTS_PER_ITEM = 8;

const SIGS = [
  { mime: 'image/png', ext: 'png', test: b => b.length >= 8 && b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG' },
  { mime: 'image/jpeg', ext: 'jpg', test: b => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/webp', ext: 'webp', test: b => b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' }
];

export const shotDir = (uploadsDir, brandId) => path.join(uploadsDir, 'brand-guides', brandId);

// Veritabanındaki listeden yalnız geçerli kayıtlar geçer (istemci dosya adı belirleyemez)
export function cleanShots(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(s => s && typeof s === 'object' && /^[A-Za-z0-9-]{1,64}\.(png|jpg|webp)$/.test(String(s.file || '')))
    .map(s => ({ id: String(s.id), file: String(s.file), mime: String(s.mime || 'image/png'), size: Number(s.size) || 0, createdAt: String(s.createdAt || '') }))
    .slice(0, MAX_SHOTS_PER_ITEM);
}

export function saveShot(uploadsDir, brandId, buffer, current = []) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw badRequest('Boş görsel yüklenemez.');
  if (buffer.length > MAX_SHOT_BYTES) throw badRequest('Ekran görüntüsü en fazla 10 MB olabilir.');
  if (current.length >= MAX_SHOTS_PER_ITEM) throw badRequest(`Bir maddeye en fazla ${MAX_SHOTS_PER_ITEM} ekran görüntüsü eklenebilir.`);
  const sig = SIGS.find(s => s.test(buffer));
  if (!sig) throw badRequest('Yalnız PNG, JPG veya WebP görsel eklenebilir.');
  const id = newId();
  const file = `${id}.${sig.ext}`;
  const dir = shotDir(uploadsDir, brandId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), buffer);
  return { id, file, mime: sig.mime, size: buffer.length, createdAt: now() };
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
  if (!s) throw notFound('Ekran görüntüsü bulunamadı.');
  const p = path.join(shotDir(uploadsDir, brandId), path.basename(s.file));
  if (!fs.existsSync(p)) throw notFound('Ekran görüntüsü diskte bulunamadı.');
  return { path: p, mime: s.mime };
}

