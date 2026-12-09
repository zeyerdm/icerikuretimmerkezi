// Haftalık marka kılavuzu ve toplantı çalışma alanı servisi:
// Gündem maddeleri (tik atılabilir), yapılacaklar, toplantı notları, haftalık özet, seçilebilir bölümler ve editlenen videolar.
import fs from 'node:fs';
import path from 'node:path';
import { badRequest, notFound, newId, now, text, oneOf } from '../lib/http.js';

export const GUIDE_SECTIONS = {
  weeklySummary: true,
  agenda: true,
  todos: true,
  notes: true,
  videos: true,
  worklists: true,
  identity: false,
  social: false,
  reels: false
};

export const MAX_GUIDE_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB

const VIDEO_SIGNATURES = [
  { mime: 'video/mp4', ext: 'mp4', test: b => b.length >= 12 && b.toString('ascii', 4, 8) === 'ftyp' },
  { mime: 'video/webm', ext: 'webm', test: b => b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 }
];

function detectVideo(buffer) {
  return VIDEO_SIGNATURES.find(s => s.test(buffer)) || null;
}

const parseJson = (raw, fallback) => {
  try { return JSON.parse(raw); } catch { return fallback; }
};

function cleanSections(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  for (const [k, def] of Object.entries(GUIDE_SECTIONS)) {
    out[k] = src[k] === undefined ? def : Boolean(src[k]);
  }
  return out;
}

function cleanItems(list, kind) {
  if (!Array.isArray(list)) return [];
  return list
    .map(item => {
      if (!item || typeof item !== 'object') return null;
      const t = text(item.text, { max: 400 });
      if (!t) return null;
      const out = { id: text(item.id, { max: 60 }) || newId(), text: t, done: Boolean(item.done) };
      if (kind === 'agenda') out.note = text(item.note, { max: 600 });
      if (kind === 'todos') out.owner = text(item.owner, { max: 80 });
      // İş listesinden aktarılan maddenin kaynağı (tamamlanınca listedeki madde de güncellenir)
      const ref = text(item.ref, { max: 60 });
      if (ref) out.ref = ref;
      return out;
    })
    .filter(Boolean)
    .slice(0, 100);
}

function cleanVideosMeta(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map(v => {
      if (!v || typeof v !== 'object' || !v.id || !v.file) return null;
      return {
        id: String(v.id),
        title: text(v.title, { max: 140 }) || 'Video',
        file: path.basename(String(v.file)),
        mime: String(v.mime || 'video/mp4'),
        size: Number(v.size) || 0,
        note: text(v.note, { max: 500 }),
        createdAt: String(v.createdAt || now())
      };
    })
    .filter(Boolean);
}

function toGuide(r) {
  if (!r) return null;
  const videos = parseJson(r.videos, []).map(v => ({
    ...v,
    url: `/api/brands/${r.brand_id}/guides/${r.id}/videos/${v.id}/file`
  }));
  return {
    id: r.id,
    brandId: r.brand_id,
    title: r.title,
    weekLabel: r.week_label || '',
    weekStart: r.week_start || '',
    weekEnd: r.week_end || '',
    sections: cleanSections(parseJson(r.sections, {})),
    agenda: parseJson(r.agenda, []),
    todos: parseJson(r.todos, []),
    notes: r.notes || '',
    doneSummary: r.done_summary || '',
    videos,
    status: r.status || 'aktif',
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

export function createBrandGuideService({ db, uploadsDir }) {
  const videoDir = brandId => path.join(uploadsDir, 'brand-guides', brandId);

  function row(brandId, id) {
    return db.prepare('SELECT * FROM brand_guides WHERE id = ? AND brand_id = ?').get(id, brandId);
  }

  function list(brandId) {
    return db.prepare('SELECT * FROM brand_guides WHERE brand_id = ? ORDER BY created_at DESC').all(brandId).map(toGuide);
  }

  function get(brandId, id) {
    const r = row(brandId, id);
    if (!r) throw notFound('Kılavuz bulunamadı.');
    return toGuide(r);
  }

  function create(brandId, body = {}) {
    const title = text(body.title, { max: 140 });
    if (!title) throw badRequest('Kılavuz başlığı gerekli.');
    const ts = now();
    const id = newId();

    let agenda = cleanItems(body.agenda, 'agenda');
    let todos = cleanItems(body.todos, 'todos');
    let sections = cleanSections(body.sections);

    // Önceki haftanın kılavuzundan tamamlanmayan gündem ve yapılacakları aktar
    if (body.carryOverFromId) {
      const prev = row(brandId, String(body.carryOverFromId));
      if (prev) {
        const prevAgenda = parseJson(prev.agenda, []).filter(x => !x.done).map(x => ({ ...x, id: newId() }));
        const prevTodos = parseJson(prev.todos, []).filter(x => !x.done).map(x => ({ ...x, id: newId() }));
        if (!agenda.length) agenda = prevAgenda;
        if (!todos.length) todos = prevTodos;
        if (!body.sections) sections = cleanSections(parseJson(prev.sections, {}));
      }
    }

    db.prepare(`
      INSERT INTO brand_guides (id, brand_id, title, week_label, week_start, week_end, sections, agenda, todos, notes, done_summary, videos, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, brandId, title,
      text(body.weekLabel, { max: 100 }),
      text(body.weekStart, { max: 20 }),
      text(body.weekEnd, { max: 20 }),
      JSON.stringify(sections),
      JSON.stringify(agenda),
      JSON.stringify(todos),
      text(body.notes, { max: 10000 }),
      text(body.doneSummary, { max: 6000 }),
      '[]',
      oneOf(body.status || 'aktif', ['aktif', 'tamamlandi'], 'Geçersiz durum.'),
      ts, ts
    );
    return get(brandId, id);
  }

  function update(brandId, id, body = {}) {
    const cur = row(brandId, id);
    if (!cur) throw notFound('Kılavuz bulunamadı.');

    const title = body.title !== undefined ? text(body.title, { max: 140 }) : cur.title;
    if (!title) throw badRequest('Kılavuz başlığı boş bırakılamaz.');

    const nextSections = body.sections !== undefined ? cleanSections(body.sections) : parseJson(cur.sections, GUIDE_SECTIONS);
    const nextAgenda = body.agenda !== undefined ? cleanItems(body.agenda, 'agenda') : parseJson(cur.agenda, []);
    const nextTodos = body.todos !== undefined ? cleanItems(body.todos, 'todos') : parseJson(cur.todos, []);
    const nextVideos = body.videos !== undefined ? cleanVideosMeta(body.videos) : parseJson(cur.videos, []);

    db.prepare(`
      UPDATE brand_guides
      SET title = ?, week_label = ?, week_start = ?, week_end = ?, sections = ?, agenda = ?, todos = ?, notes = ?, done_summary = ?, videos = ?, status = ?, updated_at = ?
      WHERE id = ? AND brand_id = ?
    `).run(
      title,
      body.weekLabel !== undefined ? text(body.weekLabel, { max: 100 }) : cur.week_label,
      body.weekStart !== undefined ? text(body.weekStart, { max: 20 }) : cur.week_start,
      body.weekEnd !== undefined ? text(body.weekEnd, { max: 20 }) : cur.week_end,
      JSON.stringify(nextSections),
      JSON.stringify(nextAgenda),
      JSON.stringify(nextTodos),
      body.notes !== undefined ? text(body.notes, { max: 10000 }) : cur.notes,
      body.doneSummary !== undefined ? text(body.doneSummary, { max: 6000 }) : cur.done_summary,
      JSON.stringify(nextVideos),
      body.status !== undefined ? oneOf(body.status, ['aktif', 'tamamlandi'], 'Geçersiz durum.') : cur.status,
      now(),
      id, brandId
    );
    return get(brandId, id);
  }

  function remove(brandId, id) {
    const cur = row(brandId, id);
    if (!cur) throw notFound('Kılavuz bulunamadı.');
    const videos = parseJson(cur.videos, []);
    for (const v of videos) {
      try { fs.unlinkSync(path.join(videoDir(brandId), path.basename(v.file))); } catch { /* yok */ }
    }
    db.prepare('DELETE FROM brand_guides WHERE id = ? AND brand_id = ?').run(id, brandId);
    return { deleted: true };
  }

  function uploadVideo(brandId, id, { buffer, title, note }) {
    const cur = row(brandId, id);
    if (!cur) throw notFound('Kılavuz bulunamadı.');
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw badRequest('Boş video dosyası yüklenemez.');
    if (buffer.length > MAX_GUIDE_VIDEO_BYTES) throw badRequest('Video dosyası en fazla 100 MB olabilir.');
    const sig = detectVideo(buffer);
    if (!sig) throw badRequest('Yalnız MP4, MOV veya WebM video dosyaları yüklenebilir.');

    const vid = newId();
    const file = `${vid}.${sig.ext}`;
    const dir = videoDir(brandId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, file), buffer);

    const videos = parseJson(cur.videos, []);
    videos.push({
      id: vid,
      title: text(title, { max: 140 }) || `Video ${videos.length + 1}`,
      file,
      mime: sig.mime,
      size: buffer.length,
      note: text(note, { max: 500 }),
      createdAt: now()
    });
    db.prepare('UPDATE brand_guides SET videos = ?, updated_at = ? WHERE id = ? AND brand_id = ?')
      .run(JSON.stringify(videos), now(), id, brandId);
    return get(brandId, id);
  }

  function removeVideo(brandId, id, videoId) {
    const cur = row(brandId, id);
    if (!cur) throw notFound('Kılavuz bulunamadı.');
    const videos = parseJson(cur.videos, []);
    const target = videos.find(v => v.id === videoId);
    if (!target) throw notFound('Video bulunamadı.');
    try { fs.unlinkSync(path.join(videoDir(brandId), path.basename(target.file))); } catch { /* yok */ }
    const next = videos.filter(v => v.id !== videoId);
    db.prepare('UPDATE brand_guides SET videos = ?, updated_at = ? WHERE id = ? AND brand_id = ?')
      .run(JSON.stringify(next), now(), id, brandId);
    return get(brandId, id);
  }

  function getVideoFile(brandId, id, videoId) {
    const cur = row(brandId, id);
    if (!cur) throw notFound('Kılavuz bulunamadı.');
    const v = parseJson(cur.videos, []).find(x => x.id === videoId);
    if (!v) throw notFound('Video bulunamadı.');
    const filePath = path.join(videoDir(brandId), path.basename(v.file));
    if (!fs.existsSync(filePath)) throw notFound('Video dosyası diskte bulunamadı.');
    return { path: filePath, mime: v.mime || 'video/mp4', size: fs.statSync(filePath).size, title: v.title };
  }

  // Marka silinince kılavuz videoları da diskten kalkar (kayıtlar veritabanında CASCADE ile silinir)
  function removeBrandFiles(brandId) {
    try { fs.rmSync(videoDir(brandId), { recursive: true, force: true }); } catch { /* yok */ }
  }

  return { list, get, create, update, remove, uploadVideo, removeVideo, getVideoFile, removeBrandFiles };
}
