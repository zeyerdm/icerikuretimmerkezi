// Haftalık marka kılavuzu ve toplantı çalışma alanı servisi:
// Gündem maddeleri (tik atılabilir), yapılacaklar, toplantı notları, haftalık özet, seçilebilir bölümler ve editlenen videolar.
import fs from 'node:fs';
import path from 'node:path';
import { badRequest, notFound, newId, now, text, oneOf } from '../lib/http.js';
import { cleanShots, saveShot, deleteShotFiles, copyShots, shotFile, shotOut, withShotText } from '../lib/shots.js';

export const GUIDE_SECTIONS = {
  weeklySummary: true,
  agenda: true,
  todos: true,
  notes: true,
  videos: true,
  posts: true,
  linkedin: true,
  worklists: false,
  identity: false,
  social: false,
  reels: false
};

export const MAX_GUIDE_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB

const VIDEO_SIGNATURES = [
  { mime: 'video/mp4', ext: 'mp4', test: b => b.length >= 12 && b.toString('ascii', 4, 8) === 'ftyp' },
  { mime: 'video/webm', ext: 'webm', test: b => b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 }
];

const IMAGE_SIGNATURES = [
  { mime: 'image/png', ext: 'png', test: b => b.length >= 8 && b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG' },
  { mime: 'image/jpeg', ext: 'jpg', test: b => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/webp', ext: 'webp', test: b => b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' }
];

function detectVideo(buffer) {
  return VIDEO_SIGNATURES.find(s => s.test(buffer)) || null;
}

// Videolar ve haftanın postları aynı "videos" sütununda (JSON) tutulur; kind: 'video' | 'post'.
// Her kayıt toplantıda alınan geri bildirimleri (feedback) ve kararı (decision) taşır.
export const MEDIA_DECISIONS = ['', 'onay', 'duzelt', 'paylasma'];
const kindOf = v => (v && v.kind === 'post' ? 'post' : 'video');

function cleanFeedback(list) {
  if (!Array.isArray(list)) return [];
  return list.map(f => {
    if (!f || typeof f !== 'object') return null;
    const t = text(typeof f.text === 'string' ? f.text.slice(0, 600) : '', { max: 600 });
    if (!t) return null;
    return { id: text(f.id, { max: 60 }) || newId(), text: t, who: text(typeof f.who === 'string' ? f.who.slice(0, 60) : '', { max: 60 }), createdAt: text(f.createdAt, { max: 40 }) || now() };
  }).filter(Boolean).slice(0, 60);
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

// shotsById: sunucudaki mevcut maddelerin ekran görüntüleri; istemci görsel listesini değiştiremez, yalnız madde id'si eşleşirse korunur.
function cleanItems(list, kind, shotsById = new Map()) {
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
      // Önceki haftadan aktarılan madde işaretli kalır (toplantıda tek tıkla temizlenebilsin)
      if (item.carried === true) out.carried = true;
      const shots = shotsById.get(out.id);
      if (shots && shots.length) out.shots = shots;
      return out;
    })
    .filter(Boolean)
    .slice(0, 100);
}

// Güncellemede istemci yalnız başlık, not, karar ve geri bildirimleri değiştirebilir; dosya bilgisi sunucudakinden gelir.
// Yeni kayıt olarak yalnız Post stüdyosundaki bir tasarım (postId) eklenebilir; dosyalı kayıtlar yükleme ucundan gelir.
function mergeMedia(current, incoming, kind) {
  if (!Array.isArray(incoming)) throw badRequest('Liste bekleniyordu.');
  const byId = new Map(current.filter(v => kindOf(v) === kind).map(v => [v.id, v]));
  const out = [];
  for (const raw of incoming.slice(0, 60)) {
    if (!raw || typeof raw !== 'object') continue;
    const cur = byId.get(String(raw.id || ''));
    const base = cur || (kind === 'post' && typeof raw.postId === 'string' && raw.postId ? { id: newId(), kind: 'post', postId: text(raw.postId, { max: 60 }), createdAt: now() } : null);
    if (!base) continue;
    if (out.some(x => x.id === base.id)) continue;
    out.push({
      ...base,
      title: raw.title !== undefined ? (text(String(raw.title).slice(0, 140), { max: 140 }) || base.title || 'Adsız') : (base.title || 'Adsız'),
      note: raw.note !== undefined ? text(String(raw.note).slice(0, 500), { max: 500 }) : (base.note || ''),
      decision: raw.decision !== undefined ? oneOf(String(raw.decision), MEDIA_DECISIONS, 'Karar') : (base.decision || ''),
      feedback: raw.feedback !== undefined ? cleanFeedback(raw.feedback) : (base.feedback || [])
    });
  }
  return out;
}

const shotsMap = items => new Map(items.filter(x => x && x.id).map(x => [String(x.id), cleanShots(x.shots)]));
const allShots = items => items.flatMap(x => cleanShots(x && x.shots));
const withShotUrls = (r, items) => items.map(x => (x.shots && x.shots.length
  ? { ...x, shots: cleanShots(x.shots).map(s => shotOut(s, `/api/brands/${r.brand_id}/guides/${r.id}/items/${x.id}/shots/${s.id}`)) }
  : x));

function toGuide(r) {
  if (!r) return null;
  const media = parseJson(r.videos, []).map(v => ({
    ...v,
    kind: kindOf(v),
    decision: v.decision || '',
    feedback: Array.isArray(v.feedback) ? v.feedback : [],
    ...(v.file ? { url: `/api/brands/${r.brand_id}/guides/${r.id}/videos/${v.id}/file` } : {})
  }));
  const videos = media.filter(v => v.kind === 'video');
  const posts = media.filter(v => v.kind === 'post');
  return {
    id: r.id,
    brandId: r.brand_id,
    title: r.title,
    weekLabel: r.week_label || '',
    weekStart: r.week_start || '',
    weekEnd: r.week_end || '',
    sections: cleanSections(parseJson(r.sections, {})),
    agenda: withShotUrls(r, parseJson(r.agenda, [])),
    todos: withShotUrls(r, parseJson(r.todos, [])),
    notes: r.notes || '',
    doneSummary: r.done_summary || '',
    videos,
    posts,
    linkedinPosts: parseJson(r.linkedin_posts, []),
    sectionOrder: parseJson(r.section_order, []),
    customSections: parseJson(r.custom_sections, []),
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
    let sectionOrder = Array.isArray(body.sectionOrder) ? body.sectionOrder.map(x => text(x, { max: 80 })).filter(Boolean).slice(0, 40) : [];
    let customSections = Array.isArray(body.customSections) ? body.customSections.map(c => c && typeof c === 'object' ? { id: text(c.id, { max: 60 }) || newId(), title: text(c.title, { max: 140 }) || 'Özel bölüm', body: text(c.body, { max: 10000 }) } : null).filter(Boolean).slice(0, 30) : [];

    if (body.carryOverFromId) {
      const prev = row(brandId, String(body.carryOverFromId));
      if (prev) {
        const carry = x => {
          const out = { ...x, id: newId(), carried: true };
          delete out.shots;
          const shots = copyShots(uploadsDir, brandId, x.shots);
          if (shots.length) out.shots = shots;
          return out;
        };
        const prevAgenda = parseJson(prev.agenda, []).filter(x => !x.done).map(carry);
        const prevTodos = parseJson(prev.todos, []).filter(x => !x.done).map(carry);
        if (!agenda.length) agenda = prevAgenda;
        if (!todos.length) todos = prevTodos;
        if (!body.sections) sections = { ...cleanSections(parseJson(prev.sections, {})), identity: false, social: false, reels: false };
        if (!sectionOrder.length) sectionOrder = parseJson(prev.section_order, []).filter(k => !String(k).startsWith('custom:'));
      }
    }

    db.prepare(`
      INSERT INTO brand_guides (id, brand_id, title, week_label, week_start, week_end, sections, agenda, todos, notes, done_summary, videos, section_order, custom_sections, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      JSON.stringify(sectionOrder),
      JSON.stringify(customSections),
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
    const curAgenda = parseJson(cur.agenda, []);
    const curTodos = parseJson(cur.todos, []);
    const curShots = shotsMap([...curAgenda, ...curTodos]);
    const nextAgenda = body.agenda !== undefined ? cleanItems(body.agenda, 'agenda', curShots) : curAgenda;
    const nextTodos = body.todos !== undefined ? cleanItems(body.todos, 'todos', curShots) : curTodos;
    // Silinen maddelerin ekran görüntüleri diskten de kalkar
    const keptShots = new Set(allShots([...nextAgenda, ...nextTodos]).map(x => x.file));
    deleteShotFiles(uploadsDir, brandId, allShots([...curAgenda, ...curTodos]).filter(x => !keptShots.has(x.file)));
    const curMedia = parseJson(cur.videos, []);
    const curVideos = curMedia.filter(v => kindOf(v) === 'video');
    const curPosts = curMedia.filter(v => kindOf(v) === 'post');
    const nextV = body.videos !== undefined ? mergeMedia(curMedia, body.videos, 'video') : curVideos;
    const nextP = body.posts !== undefined ? mergeMedia(curMedia, body.posts, 'post') : curPosts;
    // Listeden çıkarılan dosyalı kayıtların dosyası da silinir
    const keep = new Set([...nextV, ...nextP].map(v => v.id));
    for (const v of curMedia) if (!keep.has(v.id) && v.file) { try { fs.unlinkSync(path.join(videoDir(brandId), path.basename(v.file))); } catch { /* yok */ } }
    const nextVideos = [...nextV, ...nextP];
    const cleanLi = arr => (Array.isArray(arr) ? arr : []).map(x => {
      if (!x || typeof x !== 'object') return null;
      const t = text(x.title, { max: 200 }) || 'LinkedIn paylaşımı';
      const bodyText = text(x.text, { max: 10000 });
      if (!bodyText && !t) return null;
      return {
        id: text(x.id, { max: 60 }) || newId(),
        contentId: text(x.contentId, { max: 80 }),
        title: t,
        text: bodyText,
        hashtags: Array.isArray(x.hashtags) ? x.hashtags.map(h => text(h, { max: 60 })).filter(Boolean).slice(0, 20) : [],
        statusLabel: text(x.statusLabel, { max: 60 }),
        scheduledAt: text(x.scheduledAt, { max: 40 }),
        addedAt: String(x.addedAt || now())
      };
    }).filter(Boolean).slice(0, 80);
    const nextLinkedin = body.linkedinPosts !== undefined ? JSON.stringify(cleanLi(body.linkedinPosts)) : cur.linkedin_posts;
    const nextOrder = body.sectionOrder !== undefined
      ? JSON.stringify((Array.isArray(body.sectionOrder) ? body.sectionOrder : []).map(x => text(x, { max: 80 })).filter(Boolean).slice(0, 40))
      : cur.section_order;
    const nextCustom = body.customSections !== undefined
      ? JSON.stringify((Array.isArray(body.customSections) ? body.customSections : []).map(c => (c && typeof c === 'object' ? { id: text(c.id, { max: 60 }) || newId(), title: text(c.title, { max: 140 }) || 'Özel bölüm', body: text(c.body, { max: 10000 }) } : null)).filter(Boolean).slice(0, 30))
      : cur.custom_sections;

    db.prepare(`
      UPDATE brand_guides
      SET title = ?, week_label = ?, week_start = ?, week_end = ?, sections = ?, agenda = ?, todos = ?, notes = ?, done_summary = ?, videos = ?, linkedin_posts = ?, section_order = ?, custom_sections = ?, status = ?, updated_at = ?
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
      nextLinkedin,
      nextOrder,
      nextCustom,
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
      if (!v.file) continue;
      try { fs.unlinkSync(path.join(videoDir(brandId), path.basename(v.file))); } catch { /* yok */ }
    }
    deleteShotFiles(uploadsDir, brandId, allShots([...parseJson(cur.agenda, []), ...parseJson(cur.todos, [])]));
    db.prepare('DELETE FROM brand_guides WHERE id = ? AND brand_id = ?').run(id, brandId);
    return { deleted: true };
  }

  function uploadVideo(brandId, id, { buffer, title, note, kind = 'video' }) {
    const isPost = kind === 'post';
    const cur = row(brandId, id);
    if (!cur) throw notFound('Kılavuz bulunamadı.');
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw badRequest('Boş video dosyası yüklenemez.');
    if (buffer.length > MAX_GUIDE_VIDEO_BYTES) throw badRequest('Dosya en fazla 100 MB olabilir.');
    const sig = isPost ? (IMAGE_SIGNATURES.find(x => x.test(buffer)) || detectVideo(buffer)) : detectVideo(buffer);
    if (!sig) throw badRequest(isPost ? 'Post için yalnız PNG, JPG, WebP görsel ya da MP4/WebM video yüklenebilir.' : 'Yalnız MP4, MOV veya WebM video dosyaları yüklenebilir.');

    const vid = newId();
    const file = `${vid}.${sig.ext}`;
    const dir = videoDir(brandId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, file), buffer);

    const videos = parseJson(cur.videos, []);
    videos.push({
      id: vid,
      kind: isPost ? 'post' : 'video',
      title: text(title, { max: 140 }) || (isPost ? `Post ${videos.filter(v => kindOf(v) === 'post').length + 1}` : `Video ${videos.filter(v => kindOf(v) === 'video').length + 1}`),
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
    if (target.file) try { fs.unlinkSync(path.join(videoDir(brandId), path.basename(target.file))); } catch { /* yok */ }
    const next = videos.filter(v => v.id !== videoId);
    db.prepare('UPDATE brand_guides SET videos = ?, updated_at = ? WHERE id = ? AND brand_id = ?')
      .run(JSON.stringify(next), now(), id, brandId);
    return get(brandId, id);
  }

  function getVideoFile(brandId, id, videoId) {
    const cur = row(brandId, id);
    if (!cur) throw notFound('Kılavuz bulunamadı.');
    const v = parseJson(cur.videos, []).find(x => x.id === videoId);
    if (!v || !v.file) throw notFound('Video bulunamadı.');
    const filePath = path.join(videoDir(brandId), path.basename(v.file));
    if (!fs.existsSync(filePath)) throw notFound('Video dosyası diskte bulunamadı.');
    return { path: filePath, mime: v.mime || 'video/mp4', size: fs.statSync(filePath).size, title: v.title };
  }

  // Gündem / yapılacak maddesine ekran görüntüsü
  function findItem(cur, itemId) {
    for (const key of ['agenda', 'todos']) {
      const items = parseJson(cur[key], []);
      const idx = items.findIndex(x => x && x.id === itemId);
      if (idx >= 0) return { key, items, idx };
    }
    throw notFound('Madde bulunamadı.');
  }
  function saveItems(brandId, id, key, items) {
    db.prepare(`UPDATE brand_guides SET ${key === 'agenda' ? 'agenda' : 'todos'} = ?, updated_at = ? WHERE id = ? AND brand_id = ?`)
      .run(JSON.stringify(items), now(), id, brandId);
    return get(brandId, id);
  }
  function addItemShot(brandId, id, itemId, buffer, name = '') {
    const cur = row(brandId, id);
    if (!cur) throw notFound('Kılavuz bulunamadı.');
    const { key, items, idx } = findItem(cur, itemId);
    const shots = cleanShots(items[idx].shots);
    items[idx] = { ...items[idx], shots: [...shots, saveShot(uploadsDir, brandId, buffer, shots, name)] };
    return saveItems(brandId, id, key, items);
  }
  function removeItemShot(brandId, id, itemId, shotId) {
    const cur = row(brandId, id);
    if (!cur) throw notFound('Kılavuz bulunamadı.');
    const { key, items, idx } = findItem(cur, itemId);
    const shots = cleanShots(items[idx].shots);
    const target = shots.find(x => x.id === shotId);
    if (!target) throw notFound('Ekran görüntüsü bulunamadı.');
    deleteShotFiles(uploadsDir, brandId, [target]);
    const rest = shots.filter(x => x.id !== shotId);
    const next = { ...items[idx], shots: rest };
    if (!rest.length) delete next.shots;
    items[idx] = next;
    return saveItems(brandId, id, key, items);
  }
  function setItemShotText(brandId, id, itemId, shotId, text) {
    const cur = row(brandId, id);
    if (!cur) throw notFound('Kılavuz bulunamadı.');
    const { key, items, idx } = findItem(cur, itemId);
    items[idx] = { ...items[idx], shots: withShotText(items[idx].shots, shotId, text) };
    return saveItems(brandId, id, key, items);
  }
  function getItemShotFile(brandId, id, itemId, shotId) {
    const cur = row(brandId, id);
    if (!cur) throw notFound('Kılavuz bulunamadı.');
    const { items, idx } = findItem(cur, itemId);
    return shotFile(uploadsDir, brandId, items[idx].shots, shotId);
  }

  function addLinkedinPost(brandId, id, body = {}) {
    const cur = row(brandId, id);
    if (!cur) throw notFound('Kılavuz bulunamadı.');
    const title = text(body.title, { max: 200 }) || 'LinkedIn paylaşımı';
    const bodyText = text(body.text, { max: 10000 });
    if (!bodyText && !title) throw badRequest('Paylaşım metni gerekli.');
    const contentId = text(body.contentId, { max: 80 });
    const hashtags = Array.isArray(body.hashtags) ? body.hashtags.map(x => text(x, { max: 60 })).filter(Boolean).slice(0, 20) : [];
    const entry = {
      id: newId(),
      contentId,
      title,
      text: bodyText,
      hashtags,
      statusLabel: text(body.statusLabel, { max: 60 }),
      scheduledAt: text(body.scheduledAt, { max: 40 }),
      addedAt: now()
    };
    const list = parseJson(cur.linkedin_posts, []);
    const idx = contentId ? list.findIndex(x => x.contentId === contentId) : -1;
    if (idx >= 0) list[idx] = { ...entry, id: list[idx].id };
    else list.unshift(entry);
    db.prepare('UPDATE brand_guides SET linkedin_posts = ?, updated_at = ? WHERE id = ? AND brand_id = ?')
      .run(JSON.stringify(list.slice(0, 80)), now(), id, brandId);
    return get(brandId, id);
  }

  function removeLinkedinPost(brandId, id, lid) {
    const cur = row(brandId, id);
    if (!cur) throw notFound('Kılavuz bulunamadı.');
    const list = parseJson(cur.linkedin_posts, []).filter(x => x.id !== lid && x.contentId !== lid);
    db.prepare('UPDATE brand_guides SET linkedin_posts = ?, updated_at = ? WHERE id = ? AND brand_id = ?')
      .run(JSON.stringify(list), now(), id, brandId);
    return get(brandId, id);
  }

  // Marka silinince kılavuz videoları da diskten kalkar (kayıtlar veritabanında CASCADE ile silinir)
  function removeBrandFiles(brandId) {
    try { fs.rmSync(videoDir(brandId), { recursive: true, force: true }); } catch { /* yok */ }
  }

  return { list, get, create, update, remove, uploadVideo, removeVideo, getVideoFile, removeBrandFiles, addItemShot, removeItemShot, getItemShotFile, setItemShotText, addLinkedinPost, removeLinkedinPost };
}
