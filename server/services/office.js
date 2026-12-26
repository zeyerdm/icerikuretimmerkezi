// Dijital ofis: Fikirci, Yazar ve Tasarımcı'nın o anki durumu. Yalnız var olan kayıtlardan okunur (kaynak taraması,
// üretim kuyruğu, süren ve kayda geçen yapay zekâ işlemleri, içerikler); kendi kaydı yoktur, yapay zekâ çağırmaz.
import { doneSql } from './workspace.js';
import { NEEDS_DESIGN } from './insights.js';
import { SCRIPT_KINDS, WEEK_DAYS } from '../../public/js/rules.js';
import { badRequest } from '../lib/http.js';

const ROWS = 5; // kişi başına gösterilen eksik içerik
// Yapay zekâ işinin türü → işi yapan. Listede olmayan işler (denetim, karşılaştırma…) kimsenin durumunu değiştirmez.
const ROLE = { fikir: 'fikirci', kesif_analiz: 'fikirci', yazim: 'yazar', ceviri: 'yazar', linkedin_yazim: 'yazar', linkedin_revizyon: 'yazar', gorsel: 'tasarimci', video: 'tasarimci' };
const tasksOf = who => Object.keys(ROLE).filter(t => ROLE[t] === who);
const marks = list => list.map(() => '?').join(',');

export function createOfficeService({ db, ownerId, ai, settings, ideaScreen, sources }) {
  const mine = 'JOIN brands b ON b.id = c.brand_id WHERE b.owner_id = ?';
  // Bugünün son denemesi başarısızsa hata sürüyordur; sonraki başarılı iş ya da hata günlüğünü temizlemek kaldırır
  function aiError(who, from) {
    const cleared = settings.get('errors.clearedAt') || '';
    const list = tasksOf(who);
    const r = db.prepare(`SELECT ok, error, created_at FROM ai_usage WHERE task IN (${marks(list)}) AND created_at >= ? ORDER BY created_at DESC, rowid DESC LIMIT 1`).get(...list, from);
    return r && !r.ok && r.created_at > cleared ? r.error || 'İşlem tamamlanamadı.' : '';
  }
  // Toplu üretim kuyruğu: Reels planını Yazar, tasarımı Tasarımcı yapar
  function queue(type, from) {
    const r = db.prepare(`SELECT SUM(j.status = 'isleniyor') AS working, SUM(j.status IN ('bekliyor', 'yeniden')) AS waiting, SUM(j.status = 'durduruldu' AND j.error LIKE 'Yapay zekâ izni%') AS permit,
        SUM(j.status = 'hata' AND j.updated_at >= ?) AS failed, MAX(CASE WHEN j.status = 'hata' AND j.updated_at >= ? THEN j.brand_id END) AS failedBrand,
        MAX(CASE WHEN j.status != 'tamamlandi' THEN j.brand_id END) AS brandId
      FROM gen_jobs j JOIN brands b ON b.id = j.brand_id WHERE b.owner_id = ? AND (j.options LIKE '%"type":"reels"%') = ?`).get(from, from, ownerId, type === 'reels' ? 1 : 0);
    return { working: r.working || 0, waiting: r.waiting || 0, permit: r.permit || 0, failed: r.failed || 0, brandId: r.failedBrand || r.brandId || null };
  }
  const row = r => ({ id: r.id, title: r.title, brandName: r.brand, scheduledAt: r.scheduled_at });

  return {
    // since: kullanıcının gününün başlangıcı
    report(since, now = Date.now()) {
      const at = Date.parse(since || '');
      if (!at) throw badRequest('Geçersiz başlangıç zamanı.');
      const from = new Date(at).toISOString(); const t = new Date(now).toISOString(); const end = new Date(at + WEEK_DAYS * 864e5).toISOString();
      const busy = new Set(ai.running().map(x => ROLE[x]));
      // Video üretimi sağlayıcıda sürer; bir saattir sorulmayan iş sürüyor sayılmaz
      if (db.prepare("SELECT 1 FROM video_jobs v JOIN brands b ON b.id = v.brand_id WHERE b.owner_id = ? AND v.status = 'bekliyor' AND COALESCE(v.checked_at, v.created_at) >= ? LIMIT 1").get(ownerId, new Date(now - 36e5).toISOString())) busy.add('tasarimci');
      const scan = ideaScreen.report(since, sources.scanning);
      const pending = db.prepare("SELECT i.brand_id AS id, b.name, COUNT(*) AS n FROM ideas i JOIN brands b ON b.id = i.brand_id WHERE b.owner_id = ? AND i.archived = 0 AND i.review = 'bekliyor' GROUP BY i.brand_id ORDER BY n DESC").all(ownerId);
      const count = where => db.prepare(`SELECT COUNT(*) AS n FROM contents c ${mine} AND ${where}`).get(ownerId).n;
      // Önümüzdeki 7 günün bitmemiş içeriklerinden eksiği olanlar; saati geçen içerik marka tablosunda zaten görünür
      const missing = (where, args = []) => {
        const sql = `FROM contents c ${mine} AND NOT ${doneSql('c.')} AND c.status != 'tamamlandi' AND c.scheduled_at >= ? AND c.scheduled_at < ? AND ${where}`;
        const p = [ownerId, t, end, ...args];
        return { count: db.prepare(`SELECT COUNT(*) AS n ${sql}`).get(...p).n, items: db.prepare(`SELECT c.id, c.title, c.scheduled_at, b.name AS brand ${sql} ORDER BY c.scheduled_at, c.id LIMIT ${ROWS}`).all(...p).map(row) };
      };
      return {
        aiOff: ai.isOff(),
        fikirci: { ...scan, writing: busy.has('fikirci'), pending: pending.reduce((n, r) => n + r.n, 0), pendingBrands: pending.slice(0, 3), error: aiError('fikirci', from) },
        yazar: { writing: busy.has('yazar'), queue: queue('reels', from), error: aiError('yazar', from), approve: count("c.status = 'onay' AND c.post_id IS NULL"),
          missing: missing("c.caption = '' AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.id = c.post_id AND COALESCE(json_extract(p.data, '$.caption'), '') != '')") },
        tasarimci: { drawing: busy.has('tasarimci'), queue: queue('post', from), error: aiError('tasarimci', from), approve: count("c.status = 'onay' AND c.post_id IS NOT NULL"),
          download: count("c.status = 'tamamlandi' AND c.completed_at IS NULL AND c.post_id IS NOT NULL"),
          missing: missing(`c.type IN (${marks(NEEDS_DESIGN)}) AND c.post_id IS NULL AND c.reels_id IS NULL AND NOT EXISTS (SELECT 1 FROM prompts p WHERE p.id = c.prompt_id AND p.kind IN (${marks(SCRIPT_KINDS)}))`, [...NEEDS_DESIGN, ...SCRIPT_KINDS]) }
      };
    }
  };
}
