// Yönetim merkezi verileri: içerik planı (takvim ve arşiv), görevler ve notlar.
// İçerikler her zaman bir markaya aittir; görev ve notlar markasız da olabilir.
// Bütün sorgular sahibe göre süzülür; başka kullanıcının ya da markanın kaydı görünmez.
import { badRequest, notFound, newId, now, text, oneOf, parseJson, HttpError } from '../lib/http.js';
import { markIdeaUsed } from './ideas.js';
import { designVersion, exportState, versionFrom, EXPORT_KINDS } from './designExports.js';
import { APPROVED, STAGES, isApproved, isDone, promptRole, stageOf } from '../../public/js/rules.js';
import { PURPOSES, PLATFORMS, platformOf } from './strategy.js';
import { createTaskDeps } from './taskDeps.js';
import { transaction } from '../db.js';

export const CONTENT_TYPES = {
  post: 'Instagram post',
  carousel: 'Carousel',
  story: 'Story',
  reels: 'Reels',
  reklam: 'Reklam',
  grafik: 'Bilgilendirici grafik',
  youtube: 'YouTube videosu',
  linkedin: 'LinkedIn yazısı',
  linkedin_belge: 'LinkedIn belgesi'
};

// Paylaşım sonucu alanları. Etkileşim oranı: (beğeni + yorum + 2×kaydetme + 3×paylaşım) / izlenme × 100
// (kaydetme ve paylaşım Instagram'da daha güçlü sinyal olduğu için ağırlıklı).
export const METRIC_FIELDS = { views: 'İzlenme / gösterim', reach: 'Erişim', likes: 'Beğeni', comments: 'Yorum', saves: 'Kaydetme', shares: 'Paylaşım', follows: 'Yeni takipçi' };
export function engagementRate(m) {
  if (!m || !m.views) return null;
  return Math.round(((m.likes || 0) + (m.comments || 0) + 2 * (m.saves || 0) + 3 * (m.shares || 0)) / m.views * 1000) / 10;
}
function cleanMetrics(v) {
  if (v == null || v === '') return '';
  if (typeof v !== 'object') throw badRequest('Paylaşım sonuçları geçersiz.');
  const out = {};
  for (const k of Object.keys(METRIC_FIELDS)) {
    if (v[k] === '' || v[k] == null) continue;
    const n = Number(v[k]);
    if (!Number.isFinite(n) || n < 0 || n > 1e10) throw badRequest(`${METRIC_FIELDS[k]} 0 ya da pozitif bir sayı olmalı.`);
    out[k] = Math.round(n);
  }
  if (!Object.keys(out).length) return '';
  out.at = now();
  return JSON.stringify(out);
}

// İçerik türüne göre varsayılan yapılacaklar (kart ilk açıldığında); kullanıcı adım ekleyip silebilir
export const CHECKLIST_DEFAULTS = {
  reels: ['Senaryo', 'Çekim', 'Kurgu', 'Kapak', 'Açıklama'],
  post: ['Metin', 'Tasarım', 'Açıklama', 'Son kontrol'],
  carousel: ['Metin', 'Slayt tasarımı', 'Açıklama', 'Son kontrol'],
  story: ['Metin', 'Tasarım', 'Etkileşim (anket/soru)', 'Son kontrol'],
  reklam: ['Metin', 'Tasarım', 'Hedef kitle ve bütçe', 'Onay'],
  grafik: ['Bilgi ve kaynak', 'Tasarım', 'Açıklama', 'Son kontrol'],
  youtube: ['Senaryo', 'Çekim', 'Kurgu', 'Kapak', 'Başlık ve açıklama'],
  linkedin: ['Metin', 'Görsel (isteğe bağlı)', 'Son kontrol'],
  linkedin_belge: ['Metin', 'Sayfa tasarımı', 'PDF', 'Paylaşım metni']
};
const defaultChecklist = type => (CHECKLIST_DEFAULTS[type] || CHECKLIST_DEFAULTS.post).map(label => ({ label, done: false }));
function cleanChecklist(v) {
  if (!Array.isArray(v)) throw badRequest('Yapılacaklar listesi geçersiz.');
  return JSON.stringify(v.slice(0, 15).map(i => ({ label: String((i && i.label) || '').trim().slice(0, 60), done: Boolean(i && i.done) })).filter(i => i.label));
}
const cleanTags = v => (Array.isArray(v) ? v : String(v || '').split(/[\s,]+/)).map(h => String(h).trim().replace(/^#*/, '')).filter(Boolean).map(h => '#' + h.slice(0, 40)).slice(0, 30).join(' ');

// Taslak ve hazırlanıyor "bekleyen", tamamlandı ve yayınlandı "tamamlanan" sayılır
export const CONTENT_STATUSES = {
  taslak: 'Taslak',
  hazirlaniyor: 'Hazırlanıyor',
  onay: 'Onay bekliyor',
  tamamlandi: 'Tamamlandı',
  yayinlandi: 'Yayınlandı'
};
export const DONE_STATUSES = APPROVED;
// Üretimi bitmiş içerik: kural public/js/rules.js'teki isDone ile aynıdır (sorgularda kullanılır; takma ad verilebilir)
export const doneSql = (t = '') => `(${t}status = 'yayinlandi' OR (${t}status = 'tamamlandi' AND ${t}completed_at IS NOT NULL))`;
const rowStage = r => stageOf({ status: r.status, completedAt: r.completed_at, hasDesign: Boolean(r.post_id), reopened: r.done_by === 'degisti' });
export const statusText = r => STAGES[rowStage(r)] || CONTENT_STATUSES[r.status] || r.status;
// 8.11 Onay akışı: işlem → (gerekli durum, yeni durum). Yorum durumu değiştirmez.
export const REVIEW_ACTIONS = {
  gonder: { label: 'Onaya gönderildi', to: 'onay' },
  yorum: { label: 'Yorum', to: null, needsNote: true },
  onayla: { label: 'Onaylandı', from: 'onay', to: 'tamamlandi' },
  duzelt: { label: 'Düzeltme istendi', from: 'onay', to: 'hazirlaniyor', needsNote: true },
  // Onaydan sonra değişen tasarımın yeni hâli onaylanır; durum aynı kalır
  surum: { label: 'Tasarımın yeni sürümü onaylandı', to: null }
};

export const TASK_PRIORITIES = { dusuk: 'Düşük', orta: 'Orta', yuksek: 'Yüksek' };
export const TASK_STATUSES = { yapilacak: 'Yapılacak', devam: 'Devam ediyor', tamamlandi: 'Tamamlandı' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/;

function dateOrNull(value, field, re = DATE) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !re.test(value) || Number.isNaN(Date.parse(value))) throw badRequest(`${field} geçersiz.`);
  return value;
}

export function createWorkspaceService(db, ownerId, brands) {
  // Marka bu kullanıcıya ait mi? (değilse 404; varlığı sızdırılmaz)
  const ownBrand = brandId => brands.get(brandId);
  const brandInfo = row => ({ brandId: row.brand_id, brandName: row.brand_name || null, brandColor: row.brand_colors ? (parseJson(row.brand_colors, {}).primary || null) : null });

  const toContent = r => Object.assign({
    id: r.id, title: r.title, type: r.type, typeLabel: CONTENT_TYPES[r.type] || r.type,
    status: r.status, statusLabel: statusText(r), done: isDone(r.status, r.completed_at), approved: isApproved(r.status), stage: rowStage(r),
    scheduledAt: r.scheduled_at, notes: r.notes, ideaId: r.idea_id, reelsId: r.reels_id || null, promptId: r.prompt_kind ? r.prompt_id : null, promptKind: r.prompt_kind || '', promptRole: promptRole(r.prompt_kind), postId: r.post_id || null, completedAt: isDone(r.status, r.completed_at) ? r.completed_at : null,
    caption: r.caption || '', hashtags: r.hashtags ? r.hashtags.split(' ').filter(Boolean) : [], firstComment: r.first_comment || '',
    checklist: r.checklist ? parseJson(r.checklist, []) : defaultChecklist(r.type),
    pillarId: r.pillar_id || null, pillarName: r.pillar_name || null, purpose: r.purpose || '', purposeLabel: PURPOSES[r.purpose] || '', audience: r.audience || '',
    platform: platformOf(r.type, r.platform), platformLabel: PLATFORMS[platformOf(r.type, r.platform)], platformSet: Boolean(r.platform),
    metrics: r.metrics ? parseJson(r.metrics, null) : null, rate: r.metrics ? engagementRate(parseJson(r.metrics, null)) : null, hook: r.hook || '', theme: r.theme || '',
    publishedUrl: r.published_url || '',
    createdAt: r.created_at, updatedAt: r.updated_at
  }, brandInfo(r));

  // O2 · İçeriğin zaman çizelgesi: kendi olayları (content_events) + onay kayıtları + bağlı fikir, prompt, post, senaryo
  const logEvent = (contentId, kind, note = '', ref = null) =>
    db.prepare('INSERT INTO content_events (id, content_id, at, kind, note, ref) VALUES (?, ?, ?, ?, ?, ?)').run(newId(), contentId, now(), kind, String(note).slice(0, 300), ref);
  // Tasarımın onaylandığı sürüm: onaylı duruma ilk geçişte yazılır, geri alınınca silinir. Tasarım sonradan değişirse onay düşmez, yalnız belli olur
  const stampVersion = (id, approved) => {
    const r = db.prepare('SELECT post_id FROM contents WHERE id = ?').get(id);
    db.prepare('UPDATE contents SET approved_version = ? WHERE id = ?').run(approved ? designVersion(db, r.post_id) : '', id);
    db.prepare('UPDATE contents SET design_changed = 0 WHERE id = ?').run(id);
  };
  // Üretimin bitişi. Tasarımlı içerikte güncel sürümün indirilmesi, tasarımsızda "Üretim tamam" (produced) belirler; yayınlandı bilgisi her zaman yeter.
  const completion = (row, status, produced) => {
    if (!isApproved(status)) return { at: null, by: '' };
    const was = isDone(row.status, row.completed_at);
    const keep = { at: row.completed_at, by: row.done_by };
    if (status === 'yayinlandi') return was ? keep : { at: now(), by: 'yayin' };
    const post = row.post_id && db.prepare('SELECT * FROM posts WHERE id = ?').get(row.post_id);
    if (post) {
      if (was && row.done_by !== 'yayin') return keep;
      if (exportState(db, post).status === 'guncel') return { at: row.completed_at || now(), by: 'aktarma' };
      if (produced === true) throw badRequest('Tasarımın güncel hâli henüz indirilmedi. Bütün sayfalar indirilince içerik kendiliğinden tamamlanır.');
      return { at: null, by: row.done_by === 'degisti' ? 'degisti' : '' };
    }
    if (produced === false) return { at: null, by: '' };
    if (was || (produced === undefined && row.status === 'tamamlandi')) return keep;
    return { at: now(), by: 'elle' };
  };
  const cleanUrl = v => {
    const u = text(v, { field: 'Yayın bağlantısı', max: 500 });
    if (u && !/^https?:\/\/[^\s]+$/i.test(u)) throw badRequest('Yayın bağlantısı http(s):// ile başlamalı.');
    return u;
  };

  const deps = createTaskDeps(db, ownerId);
  // after: beklediği görevler; waiting: içlerinden biri hâlâ açık
  const toTask = (r, links = deps.of(r.id)) => Object.assign({
    id: r.id, title: r.title, description: r.description, dueDate: r.due_date,
    priority: r.priority, priorityLabel: TASK_PRIORITIES[r.priority] || r.priority,
    status: r.status, statusLabel: TASK_STATUSES[r.status] || r.status, done: r.status === 'tamamlandi',
    after: links.get(r.id) || [], waiting: r.status !== 'tamamlandi' && (links.get(r.id) || []).some(a => !a.done),
    completedAt: r.completed_at, createdAt: r.created_at, updatedAt: r.updated_at
  }, brandInfo(r));

  const toNote = r => Object.assign({
    id: r.id, title: r.title, body: r.body, category: r.category, pinned: Boolean(r.pinned),
    createdAt: r.created_at, updatedAt: r.updated_at
  }, brandInfo(r));

  const CONTENT_SELECT = `SELECT c.*, b.name AS brand_name, b.colors AS brand_colors, p.name AS pillar_name, pr.kind AS prompt_kind FROM contents c JOIN brands b ON b.id = c.brand_id LEFT JOIN brand_pillars p ON p.id = c.pillar_id LEFT JOIN prompts pr ON pr.id = c.prompt_id WHERE b.owner_id = ?`;
  const TASK_SELECT = `SELECT t.*, b.name AS brand_name, b.colors AS brand_colors FROM tasks t LEFT JOIN brands b ON b.id = t.brand_id WHERE t.owner_id = ?`;
  const NOTE_SELECT = `SELECT n.*, b.name AS brand_name, b.colors AS brand_colors FROM notes n LEFT JOIN brands b ON b.id = n.brand_id WHERE n.owner_id = ?`;

  const getContentRow = id => {
    settle();
    const row = db.prepare(CONTENT_SELECT + ' AND c.id = ?').get(ownerId, String(id));
    if (!row) throw notFound('İçerik bulunamadı.');
    return row;
  };
  const getTaskRow = id => {
    const row = db.prepare(TASK_SELECT + ' AND t.id = ?').get(ownerId, String(id));
    if (!row) throw notFound('Görev bulunamadı.');
    return row;
  };
  const getNoteRow = id => {
    const row = db.prepare(NOTE_SELECT + ' AND n.id = ?').get(ownerId, String(id));
    if (!row) throw notFound('Not bulunamadı.');
    return row;
  };

  // Strateji alanları (O3): sütun bu markanın olmalı; boş değerler "atanmadı" demektir
  const strategyFields = (brandId, body, row) => {
    const pick = (k, col, fn) => (k in body ? fn(body[k]) : (row[col] || (col === 'pillar_id' ? null : '')));
    return {
      pillar_id: pick('pillarId', 'pillar_id', v => {
        if (v == null || v === '') return null;
        const p = db.prepare('SELECT id FROM brand_pillars WHERE id = ? AND brand_id = ?').get(String(v), brandId);
        if (!p) throw badRequest('Seçilen içerik sütunu bu markaya ait değil.');
        return p.id;
      }),
      purpose: pick('purpose', 'purpose', v => (v == null || v === '' ? '' : oneOf(v, Object.keys(PURPOSES), 'Amaç'))),
      audience: pick('audience', 'audience', v => text(v, { field: 'Hedef kitle', max: 80 }) || ''),
      platform: pick('platform', 'platform', v => (v == null || v === '' ? '' : oneOf(v, Object.keys(PLATFORMS), 'Kanal')))
    };
  };

  const optionalBrand = value => (value == null || value === '' ? null : ownBrand(value).id);

  // Tasarımı değişen ya da indirilen onaylı içeriklerin durumunu bir kez yeniler (işaret yoksa bedeli yok denecek kadar azdır).
  // Onay düşmez; indirildikten sonra değişen tasarımda yalnız üretim yeniden açılır.
  function settle() {
    for (const r of db.prepare('SELECT * FROM contents WHERE recheck = 1').all()) {
      const post = r.status === 'tamamlandi' && r.post_id && db.prepare('SELECT * FROM posts WHERE id = ?').get(r.post_id);
      if (!post) { db.prepare('UPDATE contents SET recheck = 0, design_changed = 0 WHERE id = ?').run(r.id); continue; }
      const s = exportState(db, post);
      let at = r.completed_at; let by = r.done_by;
      if (s.status === 'guncel' && !at) { at = now(); by = 'aktarma'; }
      else if (s.status !== 'guncel' && at && by === 'aktarma') { at = null; by = 'degisti'; }
      const changed = r.approved_version && r.approved_version !== versionFrom(s.keys) ? 1 : 0;
      db.prepare('UPDATE contents SET recheck = 0, design_changed = ?, completed_at = ?, done_by = ? WHERE id = ?').run(changed, at, by, r.id);
      if (at && !r.completed_at) { logEvent(r.id, 'durum', 'Üretim tamamlandı: tasarımın güncel hâli indirildi'); brands.logActivity(r.brand_id, 'content.completed', `Üretim tamamlandı: ${r.title}`); }
      else if (!at && r.completed_at) logEvent(r.id, 'durum', 'Tasarım indirildikten sonra değişti; güncel hâli henüz indirilmedi');
    }
  }

  const service = {
    settle,
    // --- İçerik planı ---
    listContents({ brandId, from, to, status, type, unscheduled, open, purpose, pillarId, audience, platform, limit = 2000 } = {}) {
      settle();
      let sql = CONTENT_SELECT;
      const args = [ownerId];
      if (brandId) { sql += ' AND c.brand_id = ?'; args.push(ownBrand(brandId).id); }
      if (from) { sql += ' AND c.scheduled_at >= ?'; args.push(String(from)); }
      if (to) { sql += ' AND c.scheduled_at < ?'; args.push(String(to)); }
      if (unscheduled) sql += ' AND c.scheduled_at IS NULL';
      if (open) sql += ` AND NOT ${doneSql('c.')}`;
      if (status) { sql += ' AND c.status = ?'; args.push(oneOf(status, Object.keys(CONTENT_STATUSES), 'Durum')); }
      if (type) { sql += ' AND c.type = ?'; args.push(oneOf(type, Object.keys(CONTENT_TYPES), 'İçerik türü')); }
      if (purpose) { sql += ' AND c.purpose = ?'; args.push(oneOf(purpose, Object.keys(PURPOSES), 'Amaç')); }
      if (pillarId) { if (pillarId === 'yok') sql += ' AND c.pillar_id IS NULL'; else { sql += ' AND c.pillar_id = ?'; args.push(String(pillarId)); } }
      // limit null: sınırsız (8.9: Yönetim Merkezi sayımları 2.000'de kesilmesin)
      sql += ' ORDER BY COALESCE(c.scheduled_at, c.created_at) DESC, c.rowid DESC' + (limit == null ? '' : ' LIMIT ?');
      if (limit != null) args.push(limit);
      const list = db.prepare(sql).all(...args).map(toContent);
      const plat = platform ? oneOf(platform, Object.keys(PLATFORMS), 'Kanal') : null;
      // Kanal türden çıkarılabildiği ve kitle Türkçe büyük/küçük harfle yazılabildiği için bu iki süzgeç burada
      const aud = audience ? String(audience).slice(0, 80).trim().toLocaleLowerCase('tr') : null;
      return list.filter(c => (!plat || c.platform === plat) && (!aud || c.audience.toLocaleLowerCase('tr') === aud));
    },

    getContent(id) { return toContent(getContentRow(id)); },

    // O2 · İçerik projesi: ilk fikirden yayına zaman çizelgesi, yapay zekâ maliyeti ve süre (yalnız kayıtlardan)
    timeline(id) {
      const row = getContentRow(id);
      const ev = [];
      const add = (at, kind, title, note = '', link = null) => { if (at) ev.push({ at, kind, title, note, link }); };
      const base = `#/m/${row.brand_id}`;
      const KIND = { olusturuldu: 'Takvime eklendi', durum: 'Durum', tarih: 'Tarih', yayin: 'Yayın bağlantısı', performans: 'Performans', metin: 'Düzenleme', marka: 'Marka', tasarim: 'Tasarım' };
      for (const e of db.prepare('SELECT * FROM content_events WHERE content_id = ? ORDER BY at, rowid').all(row.id)) add(e.at, e.kind, KIND[e.kind] || e.kind, e.note);
      for (const r of db.prepare('SELECT * FROM content_reviews WHERE content_id = ? ORDER BY created_at, rowid').all(row.id)) add(r.created_at, 'onay', (REVIEW_ACTIONS[r.action] || {}).label || r.action, r.note);
      if (row.idea_id) { const i = db.prepare('SELECT title, created_at FROM ideas WHERE id = ?').get(row.idea_id); if (i) add(i.created_at, 'fikir', 'İlk fikir', i.title, `${base}/fikirler`); }
      if (row.prompt_id) {
        const p = db.prepare('SELECT title, created_at FROM prompts WHERE id = ?').get(row.prompt_id);
        if (p) {
          add(p.created_at, 'prompt', 'Prompt oluşturuldu', p.title, `${base}/prompt/${row.prompt_id}`);
          for (const v of db.prepare('SELECT note, created_at FROM prompt_versions WHERE prompt_id = ? ORDER BY created_at, rowid').all(row.prompt_id)) add(v.created_at, 'prompt', 'Prompt sürümü', v.note);
        }
      }
      if (row.post_id) { const p = db.prepare('SELECT title, created_at, updated_at FROM posts WHERE id = ?').get(row.post_id); if (p) { add(p.created_at, 'tasarim', 'Tasarım oluşturuldu', p.title, `${base}/post/${row.post_id}`); if (p.updated_at !== p.created_at) add(p.updated_at, 'tasarim', 'Tasarım son düzenleme'); } }
      if (row.post_id) for (const x of db.prepare('SELECT kind, pages, at FROM design_exports WHERE post_id = ? ORDER BY at, rowid').all(row.post_id)) add(x.at, 'aktarma', EXPORT_KINDS[x.kind] || x.kind, `${parseJson(x.pages, []).length} sayfa`);
      if (row.reels_id) {
        const r = db.prepare('SELECT title, created_at FROM reels WHERE id = ?').get(row.reels_id);
        if (r) {
          add(r.created_at, 'senaryo', 'Senaryo oluşturuldu', r.title, `${base}/reels/${row.reels_id}`);
          for (const v of db.prepare('SELECT note, created_at FROM reels_versions WHERE reels_id = ? ORDER BY created_at, rowid').all(row.reels_id)) add(v.created_at, 'senaryo', 'Senaryo sürümü', v.note);
        }
      }
      ev.sort((a, b) => String(a.at).localeCompare(String(b.at)));
      // Yapay zekâ: içerik için yapılanlar + bağlı post / prompt / senaryo için yapılanlar
      const refs = [row.post_id && `post:${row.post_id}`, row.prompt_id && `prompt:${row.prompt_id}`, row.reels_id && `reels:${row.reels_id}`].filter(Boolean);
      const where = `content_id = ?${refs.length ? ` OR ref IN (${refs.map(() => '?').join(',')})` : ''}`;
      const args = [row.id, ...refs];
      const tot = db.prepare(`SELECT COUNT(*) AS calls, COALESCE(SUM(cost_usd), 0) AS usd, COALESCE(SUM(input_tokens), 0) AS input, COALESCE(SUM(output_tokens), 0) AS output, COALESCE(SUM(ok = 0), 0) AS failed FROM ai_usage WHERE ${where}`).get(...args);
      const byModel = db.prepare(`SELECT provider, model, task, COUNT(*) AS calls, COALESCE(SUM(cost_usd), 0) AS usd FROM ai_usage WHERE ${where} GROUP BY provider, model, task ORDER BY usd DESC, calls DESC LIMIT 20`).all(...args);
      const end = row.completed_at || null;
      return {
        contentId: row.id, publishedUrl: row.published_url || '', events: ev,
        ai: { calls: tot.calls, failed: tot.failed, usd: Math.round(tot.usd * 10000) / 10000, inputTokens: tot.input, outputTokens: tot.output, byModel },
        revisions: ev.filter(e => e.kind === 'metin' || (e.kind === 'onay' && /düzelt/i.test(e.title)) || e.title === 'Prompt sürümü' || e.title === 'Senaryo sürümü').length,
        duration: { from: (ev[0] && ev[0].at) || row.created_at, to: end, days: end ? Math.max(0, Math.round((Date.parse(end) - Date.parse((ev[0] && ev[0].at) || row.created_at)) / 864e5)) : null }
      };
    },

    // 8.11 Onay geçmişi (eskiden yeniye)
    reviews(id) {
      const row = getContentRow(id);
      return db.prepare('SELECT * FROM content_reviews WHERE content_id = ? ORDER BY created_at, rowid').all(row.id)
        .map(r => ({ id: r.id, action: r.action, label: (REVIEW_ACTIONS[r.action] || {}).label || r.action, note: r.note, createdAt: r.created_at }));
    },
    // Onay işlemi. Tek kullanıcıda "kontrol listesi" olarak çalışır: yapılacaklar bitmeden onay verilmez (force ile verilir).
    review(id, { action, note = '', checklist, force = false } = {}) {
      const row = getContentRow(id);
      const a = REVIEW_ACTIONS[oneOf(action, Object.keys(REVIEW_ACTIONS), 'Onay işlemi')];
      const n = text(note, { field: 'Not', max: 1000 }) || '';
      if (a.needsNote && !n) throw badRequest(action === 'duzelt' ? 'Neyin düzeltilmesi gerektiğini yaz.' : 'Yorumu yaz.');
      if (a.from && row.status !== a.from) throw badRequest('Bu işlem yalnız "Onay bekliyor" durumundaki içerikte yapılır.');
      if (action === 'surum' && !(DONE_STATUSES.includes(row.status) && row.post_id)) throw badRequest('Bu işlem yalnız tasarımı olan tamamlanmış içerikte yapılır.');
      if (action === 'gonder' && row.status === 'onay') throw badRequest('İçerik zaten onay bekliyor.');
      if (checklist !== undefined) db.prepare('UPDATE contents SET checklist = ? WHERE id = ?').run(cleanChecklist(checklist), row.id);
      if (action === 'onayla' && !force) {
        const list = toContent(getContentRow(row.id)).checklist;
        const open = list.filter(i => !i.done);
        if (open.length) throw new HttpError(409, 'CHECKLIST_OPEN', `Yapılacaklarda ${open.length} adım açık: ${open.map(i => i.label).join(', ')}. Yine de onaylamak için "Yine de onayla"yı seç.`);
      }
      const t = now();
      if (a.to) {
        const ok = isApproved(a.to);
        const end = completion(row, a.to, ok ? false : undefined); // onay üretimi bitirmez; tasarım zaten indirildiyse biter
        db.prepare('UPDATE contents SET status = ?, completed_at = ?, done_by = ?, updated_at = ? WHERE id = ?').run(a.to, end.at, end.by, t, row.id);
        if (ok !== isApproved(row.status)) stampVersion(row.id, ok);
        if (end.at && !isDone(row.status, row.completed_at)) brands.logActivity(row.brand_id, 'content.completed', `Üretim tamamlandı: ${row.title}`);
      }
      if (action === 'surum') stampVersion(row.id, true);
      db.prepare('INSERT INTO content_reviews (id, content_id, action, note, created_at) VALUES (?, ?, ?, ?, ?)').run(newId(), row.id, action, n, t);
      if (action !== 'yorum') brands.logActivity(row.brand_id, 'content.review', `${a.label}: ${row.title}`);
      return { content: toContent(getContentRow(row.id)), reviews: this.reviews(row.id) };
    },

    createContent(body) {
      const brand = ownBrand(body.brandId);
      const status = body.status == null ? 'taslak' : oneOf(body.status, Object.keys(CONTENT_STATUSES), 'Durum');
      let ideaId = null;
      if (body.ideaId) {
        const idea = db.prepare('SELECT id FROM ideas WHERE id = ? AND brand_id = ?').get(String(body.ideaId), brand.id);
        if (!idea) throw badRequest('Bağlanmak istenen fikir bu markaya ait değil.');
        ideaId = idea.id;
      }
      const st = strategyFields(brand.id, body, {});
      const t = now();
      const row = {
        id: newId(), brand_id: brand.id, idea_id: ideaId,
        title: text(body.title, { field: 'Başlık', max: 200, required: true }),
        type: oneOf(body.type, Object.keys(CONTENT_TYPES), 'İçerik türü'),
        status, scheduled_at: dateOrNull(body.scheduledAt, 'Yayın tarihi', DATETIME),
        notes: text(body.notes, { field: 'Not', max: 2000 }),
        completed_at: isApproved(status) ? t : null, done_by: status === 'yayinlandi' ? 'yayin' : isApproved(status) ? 'elle' : '', created_at: t, updated_at: t
      };
      db.prepare(`INSERT INTO contents (id, brand_id, idea_id, title, type, status, scheduled_at, notes, completed_at, done_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(row.id, row.brand_id, row.idea_id, row.title, row.type, row.status, row.scheduled_at, row.notes, row.completed_at, row.done_by, row.created_at, row.updated_at);
      db.prepare('UPDATE contents SET pillar_id = ?, purpose = ?, audience = ?, platform = ? WHERE id = ?').run(st.pillar_id, st.purpose, st.audience, st.platform, row.id);
      if (body.caption || body.hashtags) {
        db.prepare('UPDATE contents SET caption = ?, hashtags = ? WHERE id = ?').run(text(body.caption, { field: 'Açıklama', max: 2200 }), cleanTags(body.hashtags), row.id);
      }
      // 10.6: takvime giren fikir kullanıldı sayılır (rastgele seçimlere girmez)
      if (ideaId) markIdeaUsed(db, brand.id, ideaId, 'takvim');
      logEvent(row.id, 'olusturuldu', `${CONTENT_TYPES[row.type]} planlandı`);
      brands.logActivity(brand.id, 'content.created', `${CONTENT_TYPES[row.type]} planlandı: ${row.title}`);
      return toContent(getContentRow(row.id));
    },

    updateContent(id, body) {
      const row = getContentRow(id);
      const next = {
        brand_id: 'brandId' in body ? ownBrand(body.brandId).id : row.brand_id,
        title: 'title' in body ? text(body.title, { field: 'Başlık', max: 200, required: true }) : row.title,
        type: 'type' in body ? oneOf(body.type, Object.keys(CONTENT_TYPES), 'İçerik türü') : row.type,
        status: 'status' in body ? oneOf(body.status, Object.keys(CONTENT_STATUSES), 'Durum') : row.status,
        scheduled_at: 'scheduledAt' in body ? dateOrNull(body.scheduledAt, 'Yayın tarihi', DATETIME) : row.scheduled_at,
        notes: 'notes' in body ? text(body.notes, { field: 'Not', max: 2000 }) : row.notes,
        metrics: 'metrics' in body ? cleanMetrics(body.metrics) : (row.metrics || ''),
        hook: 'hook' in body ? text(body.hook, { field: 'Giriş cümlesi', max: 300 }) : (row.hook || ''),
        theme: 'theme' in body ? text(body.theme, { field: 'Tema', max: 60 }) : (row.theme || ''),
        caption: 'caption' in body ? text(body.caption, { field: 'Açıklama', max: 2200 }) : (row.caption || ''),
        hashtags: 'hashtags' in body ? cleanTags(body.hashtags) : (row.hashtags || ''),
        first_comment: 'firstComment' in body ? text(body.firstComment, { field: 'İlk yorum', max: 2200 }) : (row.first_comment || ''),
        checklist: 'checklist' in body ? cleanChecklist(body.checklist) : (row.checklist || ''),
        published_url: 'publishedUrl' in body ? cleanUrl(body.publishedUrl) : (row.published_url || '')
      };
      // Sayılar değişmediyse giriş zamanı korunur
      if ('metrics' in body && next.metrics && row.metrics) {
        const a = parseJson(row.metrics, {}); const b2 = parseJson(next.metrics, {});
        if (Object.keys(METRIC_FIELDS).every(k => a[k] === b2[k])) next.metrics = row.metrics;
      }
      // Tamamlanma zamanı: üretim bitince yazılır, geri alınınca silinir. produced: "Üretim tamam" (tasarımsız içerik)
      const produced = 'produced' in body ? Boolean(body.produced) : undefined;
      if (produced === true && !isApproved(next.status)) throw badRequest('Önce içeriği onayla; üretimi ondan sonra tamamlanır.');
      const wasDone = isDone(row.status, row.completed_at);
      const end = completion(row, next.status, produced);
      next.completed_at = end.at;
      const nowDone = isDone(next.status, end.at);
      const wasApproved = isApproved(row.status); const approved = isApproved(next.status);
      if (next.brand_id !== row.brand_id) next.idea_id = null; else next.idea_id = row.idea_id;
      // Strateji alanları önce doğrulanır (hatalıysa hiçbir şey yazılmaz). Sütun markaya aittir: marka değiştiyse yalnız
      // yeni markanın sütunu atanabilir
      const st = ['pillarId', 'purpose', 'audience', 'platform'].some(k => k in body)
        ? strategyFields(next.brand_id, body, next.brand_id !== row.brand_id ? Object.assign({}, row, { pillar_id: null }) : row) : null;
      db.prepare(`UPDATE contents SET brand_id = ?, idea_id = ?, title = ?, type = ?, status = ?, scheduled_at = ?, notes = ?, completed_at = ?, metrics = ?, hook = ?, theme = ?,
        caption = ?, hashtags = ?, first_comment = ?, checklist = ?, published_url = ?, done_by = ?, updated_at = ? WHERE id = ?`)
        .run(next.brand_id, next.idea_id, next.title, next.type, next.status, next.scheduled_at, next.notes, next.completed_at, next.metrics, next.hook, next.theme,
          next.caption, next.hashtags, next.first_comment, next.checklist, next.published_url, end.by, now(), row.id);
      if (approved !== wasApproved) stampVersion(row.id, approved);
      // Zaman çizelgesi: yalnız gerçekten değişenler
      if (next.status !== row.status) logEvent(row.id, 'durum', `${CONTENT_STATUSES[row.status] || row.status} → ${CONTENT_STATUSES[next.status] || next.status}`);
      else if (nowDone !== wasDone) logEvent(row.id, 'durum', nowDone ? 'Üretim tamamlandı' : 'Üretim yeniden açıldı');
      if (next.scheduled_at !== row.scheduled_at) logEvent(row.id, 'tarih', next.scheduled_at ? `Yayın tarihi: ${next.scheduled_at}` : 'Tarih kaldırıldı');
      if (next.published_url !== (row.published_url || '')) logEvent(row.id, 'yayin', next.published_url || 'Yayın bağlantısı kaldırıldı');
      if (next.metrics && next.metrics !== row.metrics) logEvent(row.id, 'performans', 'Paylaşım sonucu girildi');
      if (next.caption !== (row.caption || '') || next.hashtags !== (row.hashtags || '') || next.first_comment !== (row.first_comment || '')) logEvent(row.id, 'metin', 'Yayın metni düzenlendi');
      if (next.brand_id !== row.brand_id) logEvent(row.id, 'marka', 'Marka değiştirildi');
      if (next.metrics && next.metrics !== row.metrics) brands.logActivity(next.brand_id, 'content.metrics', `Paylaşım sonucu girildi: ${next.title}`);
      // Marka değişince başka markanın senaryosuna/postuna bağlantı kalmaz
      if (next.brand_id !== row.brand_id) db.prepare("UPDATE contents SET reels_id = NULL, prompt_id = NULL, post_id = NULL, pillar_id = NULL, approved_version = '' WHERE id = ?").run(row.id);
      if (st) {
        db.prepare('UPDATE contents SET pillar_id = ?, purpose = ?, audience = ?, platform = ? WHERE id = ?').run(st.pillar_id, st.purpose, st.audience, st.platform, row.id);
      }
      if (!wasDone && nowDone) brands.logActivity(next.brand_id, 'content.completed', `${CONTENT_STATUSES[next.status]}: ${next.title}`);
      return toContent(getContentRow(row.id));
    },

    // Operasyon maliyeti (Aşama 06): marka başına ay özeti. Süre: oluşturmadan tamamlanmaya (gün). Revizyon: metin
    // düzenlemesi ve "düzeltme istendi". Yapay zekâ: markaya yazılan bütün çağrılar.
    // Tutar ayrımı: OpenRouter tutarı kendisi bildirir (gerçek); diğerleri token ve katalog fiyatından (tahmini).
    operations({ month, brandId = null } = {}) {
      const m = String(month || new Date().toISOString().slice(0, 7));
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw badRequest('Ay YYYY-AA biçiminde olmalı.');
      const list = brandId ? [ownBrand(brandId)] : brands.list().filter(b => !b.isDemo);
      const rows = list.map(b => {
        const done = db.prepare('SELECT created_at, completed_at FROM contents WHERE brand_id = ? AND substr(completed_at, 1, 7) = ?').all(b.id, m);
        const created = db.prepare('SELECT COUNT(*) AS n FROM contents WHERE brand_id = ? AND substr(created_at, 1, 7) = ?').get(b.id, m).n;
        const days = done.map(r => (Date.parse(r.completed_at) - Date.parse(r.created_at)) / 864e5).filter(x => x >= 0);
        const revisions = db.prepare("SELECT COUNT(*) AS n FROM content_events e JOIN contents c ON c.id = e.content_id WHERE c.brand_id = ? AND e.kind = 'metin' AND substr(e.at, 1, 7) = ?").get(b.id, m).n
          + db.prepare("SELECT COUNT(*) AS n FROM content_reviews r JOIN contents c ON c.id = r.content_id WHERE c.brand_id = ? AND r.action = 'duzelt' AND substr(r.created_at, 1, 7) = ?").get(b.id, m).n;
        const ai = db.prepare("SELECT COUNT(*) AS calls, COALESCE(SUM(cost_usd), 0) AS usd, COALESCE(SUM(CASE WHEN provider = 'openrouter' THEN cost_usd ELSE 0 END), 0) AS real FROM ai_usage WHERE brand_id = ? AND substr(created_at, 1, 7) = ?").get(b.id, m);
        const r4 = v => Math.round(v * 10000) / 10000;
        return { brandId: b.id, brandName: b.name, created, completed: done.length, avgDays: days.length ? Math.round(days.reduce((a, x) => a + x, 0) / days.length * 10) / 10 : null,
          revisions, aiCalls: ai.calls, aiUsd: r4(ai.usd), aiRealUsd: r4(ai.real), aiEstimatedUsd: r4(ai.usd - ai.real), usdPerContent: done.length ? r4(ai.usd / done.length) : null };
      });
      const sum = k => rows.reduce((a, r) => a + (r[k] || 0), 0);
      return { month: m, brands: rows, total: { created: sum('created'), completed: sum('completed'), revisions: sum('revisions'), aiCalls: sum('aiCalls'), aiUsd: Math.round(sum('aiUsd') * 10000) / 10000 } };
    },

    // "Ne işe yaradı": sonucu girilmiş içeriklerden özet (marka verilirse yalnızca o marka)
    performance({ brandId = null } = {}) {
      let sql = CONTENT_SELECT + " AND c.metrics <> ''";
      const args = [ownerId];
      if (brandId) { sql += ' AND c.brand_id = ?'; args.push(ownBrand(brandId).id); }
      const items = db.prepare(sql + ' ORDER BY c.scheduled_at DESC').all(...args).map(toContent).filter(c => c.metrics);
      const rated = items.filter(c => c.rate != null);
      const avg = list => (list.length ? Math.round(list.reduce((n, c) => n + c.rate, 0) / list.length * 10) / 10 : null);
      const group = key => {
        const m = new Map();
        rated.forEach(c => { const k = key(c); if (k == null || k === '') return; if (!m.has(k)) m.set(k, []); m.get(k).push(c); });
        return [...m.entries()].map(([k, list]) => ({ key: k, count: list.length, rate: avg(list) })).sort((a, b) => b.rate - a.rate);
      };
      const sum = k => items.reduce((n, c) => n + (c.metrics[k] || 0), 0);
      return {
        count: items.length,
        totals: Object.fromEntries(Object.keys(METRIC_FIELDS).map(k => [k, sum(k)])),
        averageRate: avg(rated),
        top: [...rated].sort((a, b) => b.rate - a.rate).slice(0, 5),
        bottom: rated.length > 5 ? [...rated].sort((a, b) => a.rate - b.rate).slice(0, 3) : [],
        byType: group(c => c.type).map(g => Object.assign(g, { label: CONTENT_TYPES[g.key] || g.key })),
        byTheme: group(c => c.theme),
        // Gün ve saat yerel saate göre arayüzde hesaplanır; burada ham yayın zamanları gönderilir
        times: rated.filter(c => c.scheduledAt).map(c => ({ at: c.scheduledAt, rate: c.rate })),
        hooks: [...rated].filter(c => c.hook).sort((a, b) => b.rate - a.rate).slice(0, 6).map(c => ({ hook: c.hook, rate: c.rate, title: c.title, type: c.typeLabel })),
        // Çok izlenip az etkileşim: izlenmesi ortancanın 1,5 katından fazla, etkileşim oranı ortalamanın yarısından az
        lowEngagement: (() => {
          const v = rated.map(c => c.metrics.views || c.metrics.reach || 0).sort((x, y) => x - y);
          if (v.length < 4) return [];
          const med = v[Math.floor(v.length / 2)]; const a0 = avg(rated);
          return rated.filter(c => (c.metrics.views || c.metrics.reach || 0) >= med * 1.5 && c.rate <= a0 / 2).slice(0, 5)
            .map(c => ({ title: c.title, type: c.typeLabel, views: c.metrics.views || c.metrics.reach || 0, rate: c.rate }));
        })(),
        // Türe göre kaydetme ve paylaşım oranı (100 izlenmede): Instagram'da en güçlü sinyaller
        saveShare: (() => {
          const m = new Map();
          items.forEach(c => { const base = c.metrics.views || c.metrics.reach; if (!base) return; const k = c.type; if (!m.has(k)) m.set(k, { base: 0, saves: 0, shares: 0, count: 0 }); const g = m.get(k); g.base += base; g.saves += c.metrics.saves || 0; g.shares += c.metrics.shares || 0; g.count++; });
          return [...m.entries()].map(([k, g]) => ({ key: k, label: CONTENT_TYPES[k] || k, count: g.count, saveRate: Math.round(g.saves / g.base * 1000) / 10, shareRate: Math.round(g.shares / g.base * 1000) / 10 })).sort((x, y) => (y.saveRate + y.shareRate) - (x.saveRate + x.shareRate));
        })(),
        // En çok takipçi getirenler
        follows: items.filter(c => c.metrics.follows).sort((x, y) => y.metrics.follows - x.metrics.follows).slice(0, 5).map(c => ({ title: c.title, type: c.typeLabel, follows: c.metrics.follows, views: c.metrics.views || c.metrics.reach || 0 }))
      };
    },

    deleteContent(id) {
      const row = getContentRow(id);
      db.prepare('DELETE FROM contents WHERE id = ?').run(row.id);
    },

    // --- Görevler ---
    listTasks({ brandId, status, open, limit } = {}) {
      let sql = TASK_SELECT;
      const args = [ownerId];
      if (brandId) { sql += ' AND t.brand_id = ?'; args.push(ownBrand(brandId).id); }
      if (status) { sql += ' AND t.status = ?'; args.push(oneOf(status, Object.keys(TASK_STATUSES), 'Durum')); }
      if (open) sql += " AND t.status != 'tamamlandi'";
      // Açık görevler önce; son tarihi yakın olan üstte. Aynı günde elle verilen sıra, yoksa öncelik geçerli
      sql += ` ORDER BY (t.status = 'tamamlandi'), CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END, t.due_date,
        CASE WHEN t.position IS NULL THEN 1 ELSE 0 END, t.position, CASE t.priority WHEN 'yuksek' THEN 0 WHEN 'orta' THEN 1 ELSE 2 END, t.created_at DESC, t.rowid DESC`;
      if (limit) { sql += ' LIMIT ?'; args.push(limit); }
      const links = deps.all();
      return db.prepare(sql).all(...args).map(r => toTask(r, links));
    },

    createTask(body) {
      const t = now();
      const after = body.after == null ? [] : deps.check(body.after);
      const status = body.status == null ? 'yapilacak' : oneOf(body.status, Object.keys(TASK_STATUSES), 'Durum');
      const row = {
        id: newId(), brand_id: optionalBrand(body.brandId),
        title: text(body.title, { field: 'Görev', max: 200, required: true }),
        description: text(body.description, { field: 'Açıklama', max: 2000 }),
        due_date: dateOrNull(body.dueDate, 'Son tarih'),
        priority: body.priority == null ? 'orta' : oneOf(body.priority, Object.keys(TASK_PRIORITIES), 'Öncelik'),
        status, completed_at: status === 'tamamlandi' ? t : null
      };
      db.prepare(`INSERT INTO tasks (id, owner_id, brand_id, title, description, due_date, priority, status, completed_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(row.id, ownerId, row.brand_id, row.title, row.description, row.due_date, row.priority, row.status, row.completed_at, t, t);
      if (after.length) deps.set(row.id, after);
      brands.logActivity(row.brand_id, 'task.created', `Görev eklendi: ${row.title}`);
      return toTask(getTaskRow(row.id));
    },

    updateTask(id, body) {
      const row = getTaskRow(id);
      const next = {
        brand_id: 'brandId' in body ? optionalBrand(body.brandId) : row.brand_id,
        title: 'title' in body ? text(body.title, { field: 'Görev', max: 200, required: true }) : row.title,
        description: 'description' in body ? text(body.description, { field: 'Açıklama', max: 2000 }) : row.description,
        due_date: 'dueDate' in body ? dateOrNull(body.dueDate, 'Son tarih') : row.due_date,
        priority: 'priority' in body ? oneOf(body.priority, Object.keys(TASK_PRIORITIES), 'Öncelik') : row.priority,
        status: 'status' in body ? oneOf(body.status, Object.keys(TASK_STATUSES), 'Durum') : row.status
      };
      const after = 'after' in body ? deps.check(body.after, row.id) : null;
      const wasDone = row.status === 'tamamlandi';
      const isDone = next.status === 'tamamlandi';
      next.completed_at = isDone ? (wasDone ? row.completed_at : now()) : null;
      db.prepare('UPDATE tasks SET brand_id = ?, title = ?, description = ?, due_date = ?, priority = ?, status = ?, completed_at = ?, position = ?, updated_at = ? WHERE id = ? AND owner_id = ?')
        .run(next.brand_id, next.title, next.description, next.due_date, next.priority, next.status, next.completed_at, next.due_date === row.due_date ? row.position : null, now(), row.id, ownerId);
      if (after) deps.set(row.id, after);
      if (!wasDone && isDone) brands.logActivity(next.brand_id, 'task.completed', `Görev tamamlandı: ${next.title}`);
      return toTask(getTaskRow(row.id));
    },

    // Bu görev bitince sırası gelenler: başka açık görev beklemeyenler
    readyAfter(id) {
      return deps.waiters(id).map(x => toTask(getTaskRow(x))).filter(t => !t.done && !t.waiting).map(t => ({ id: t.id, title: t.title }));
    },

    // Komutla açılan görevlerin bağları, hepsi eklendikten sonra kurulur
    linkTask(id, after) { const row = getTaskRow(id); deps.set(row.id, deps.check(after, row.id)); },

    // Aynı güne ait açık görevler arasında sıra: before ya da after ile verilen görevin yanına konur
    moveTask(id, { before, after } = {}) {
      const row = getTaskRow(id); const target = getTaskRow(before || after || '');
      if (row.id === target.id || row.status === 'tamamlandi' || target.status === 'tamamlandi') throw badRequest('Yalnız açık görevler sıralanır.');
      if (row.due_date !== target.due_date) throw badRequest('Sıra yalnız aynı günün görevleri arasında değişir; gün için son tarihi değiştir.');
      const day = this.listTasks({ open: true }).filter(t => t.dueDate === row.due_date && t.id !== row.id).map(t => t.id);
      day.splice(day.indexOf(target.id) + (before ? 0 : 1), 0, row.id);
      const set = db.prepare('UPDATE tasks SET position = ? WHERE id = ?');
      transaction(db, () => day.forEach((x, i) => set.run(i + 1, x)));
      return toTask(getTaskRow(row.id));
    },

    deleteTask(id) {
      const row = getTaskRow(id);
      db.prepare('DELETE FROM tasks WHERE id = ? AND owner_id = ?').run(row.id, ownerId);
    },

    // --- Notlar ---
    listNotes({ brandId, category, q, limit } = {}) {
      let sql = NOTE_SELECT;
      const args = [ownerId];
      if (brandId) { sql += ' AND n.brand_id = ?'; args.push(ownBrand(brandId).id); }
      if (category) { sql += ' AND n.category = ?'; args.push(String(category)); }
      if (q) { sql += ' AND (n.title LIKE ? OR n.body LIKE ?)'; const like = '%' + String(q).slice(0, 100) + '%'; args.push(like, like); }
      sql += ' ORDER BY n.pinned DESC, n.updated_at DESC';
      if (limit) { sql += ' LIMIT ?'; args.push(limit); }
      return db.prepare(sql).all(...args).map(toNote);
    },

    noteCategories() {
      return db.prepare("SELECT DISTINCT category FROM notes WHERE owner_id = ? AND category != '' ORDER BY category").all(ownerId).map(r => r.category);
    },

    createNote(body) {
      const t = now();
      const row = {
        id: newId(), brand_id: optionalBrand(body.brandId),
        title: text(body.title, { field: 'Başlık', max: 120 }),
        body: text(body.body, { field: 'Not', max: 5000, required: true }),
        category: text(body.category, { field: 'Kategori', max: 40 }),
        pinned: body.pinned ? 1 : 0
      };
      db.prepare('INSERT INTO notes (id, owner_id, brand_id, title, body, category, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(row.id, ownerId, row.brand_id, row.title, row.body, row.category, row.pinned, t, t);
      return toNote(getNoteRow(row.id));
    },

    updateNote(id, body) {
      const row = getNoteRow(id);
      const next = {
        brand_id: 'brandId' in body ? optionalBrand(body.brandId) : row.brand_id,
        title: 'title' in body ? text(body.title, { field: 'Başlık', max: 120 }) : row.title,
        body: 'body' in body ? text(body.body, { field: 'Not', max: 5000, required: true }) : row.body,
        category: 'category' in body ? text(body.category, { field: 'Kategori', max: 40 }) : row.category,
        pinned: 'pinned' in body ? (body.pinned ? 1 : 0) : row.pinned
      };
      db.prepare('UPDATE notes SET brand_id = ?, title = ?, body = ?, category = ?, pinned = ?, updated_at = ? WHERE id = ? AND owner_id = ?')
        .run(next.brand_id, next.title, next.body, next.category, next.pinned, now(), row.id, ownerId);
      return toNote(getNoteRow(row.id));
    },

    deleteNote(id) {
      const row = getNoteRow(id);
      db.prepare('DELETE FROM notes WHERE id = ? AND owner_id = ?').run(row.id, ownerId);
    }
  };
  return service;
}
