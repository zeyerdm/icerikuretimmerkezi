// Yönetim Merkezi'nin hafif verisi: bütün içerikler yerine yalnız ekranda gereken sayılar ve satırlar.
// Sayımı veritabanı yapar; içerik sayısı artsa da yanıt büyümez. Kurallar public/js/rules.js ile aynıdır.
import { CONTENT_TYPES, doneSql } from './workspace.js';
import { stageOf, isDone, weeklyGoal, planShort, WEEK_DAYS } from '../../public/js/rules.js';
import { badRequest } from '../lib/http.js';

const DAY = 86400000;
const JOBS = 5; // marka başına ilk açılışta görünen iş
const MORE = 200; // "daha göster" en çok bu kadar iş getirir
const TASKS = 50;

const LATE = `(NOT ${doneSql('c.')} AND c.scheduled_at IS NOT NULL AND c.scheduled_at < :now)`;
const WAIT = "(c.status = 'onay')";

export function createCenterService({ db, ownerId, brands, workspace }) {
  const jobRow = r => ({
    id: r.id, title: r.title, brandId: r.brand_id, type: r.type, typeLabel: CONTENT_TYPES[r.type] || r.type, status: r.status, scheduledAt: r.scheduled_at,
    done: isDone(r.status, r.completed_at), postId: r.post_id || null,
    stage: stageOf({ status: r.status, completedAt: r.completed_at, hasDesign: Boolean(r.post_id), reopened: r.done_by === 'degisti' })
  });

  // Kaç gün üst üste üretim yapıldı (içerik, fikir ya da tamamlama); bugün henüz yoksa dünden geriye sayılır
  function streak(at, tz) {
    const days = new Set(db.prepare(`SELECT date(c.created_at, :d) AS d FROM contents c JOIN brands b ON b.id = c.brand_id WHERE b.owner_id = :o
      UNION SELECT date(c.completed_at, :d) FROM contents c JOIN brands b ON b.id = c.brand_id WHERE b.owner_id = :o AND ${doneSql('c.')}
      UNION SELECT date(i.created_at, :d) FROM ideas i JOIN brands b ON b.id = i.brand_id WHERE b.owner_id = :o`).all({ o: ownerId, d: `${tz} minutes` }).map(r => r.d));
    const key = t => new Date(t + tz * 60000).toISOString().slice(0, 10);
    let t = at; let n = 0;
    if (!days.has(key(t))) t -= DAY;
    while (days.has(key(t))) { n++; t -= DAY; }
    return n;
  }

  // Markanın ilk işleri: gecikenler önce, sonra onay bekleyenler; "onay bekleyen" süzgeci için onların da ilk işleri.
  // Üç kısa sorgu da dizinden okur; marka başına içerik sayısı artsa da yavaşlamaz.
  const pick = where => `SELECT c.*, 0 AS late FROM contents c WHERE c.brand_id = :b AND ${where} ORDER BY c.scheduled_at, c.created_at, c.id LIMIT ${JOBS}`;
  const q = {
    late: db.prepare(pick(`${LATE}`)), lateWait: db.prepare(pick(`c.status = 'onay' AND c.scheduled_at < :now`)),
    wait: db.prepare(pick(`c.status = 'onay' AND (c.scheduled_at IS NULL OR c.scheduled_at >= :now)`))
  };
  function firstJobs(brandId, n, at) {
    const args = { b: brandId, now: at };
    const late = n.late ? q.late.all(args) : [];
    const lateWait = n.late > JOBS && n.wait ? q.lateWait.all(args).filter(r => !late.some(x => x.id === r.id)) : [];
    return [...late, ...lateWait, ...(n.wait ? q.wait.all(args) : [])].map(jobRow);
  }

  return {
    // week: haftanın, day: günün başlangıcı (kullanıcının yerel saatiyle); tz: UTC'den kaç dakika ileride
    overview({ week, day, tz = 0, now = Date.now() }) {
      const w = Date.parse(week); const today = Date.parse(day); const offset = Math.round(Number(tz));
      if (!(w > 0) || !(today > 0) || !(Math.abs(offset) <= 900)) throw badRequest('Hafta, gün ya da saat dilimi geçersiz.');
      workspace.settle();
      const iso = t => new Date(t).toISOString();
      const at = iso(now); const from = iso(w); const next = iso(w + 7 * DAY); const d0 = iso(today); const d7 = iso(today + WEEK_DAYS * DAY);
      const byBrand = new Map(db.prepare(`SELECT c.brand_id AS id, SUM(${LATE}) AS late, SUM(${WAIT}) AS wait, SUM(${LATE} OR ${WAIT}) AS total,
          SUM(c.scheduled_at >= :d0 AND c.scheduled_at < :d7) AS plan, SUM(c.created_at >= :d30) AS recent,
          SUM(c.scheduled_at >= :from AND c.scheduled_at < :next AND NOT ${doneSql('c.')}) AS pending,
          SUM(${doneSql('c.')}) AS done, SUM(c.status = 'yayinlandi') AS published,
          SUM(c.created_at >= :from AND c.created_at < :next) AS created, SUM(${doneSql('c.')} AND c.completed_at >= :from AND c.completed_at < :next) AS completed
        FROM contents c JOIN brands b ON b.id = c.brand_id WHERE b.owner_id = :o GROUP BY c.brand_id`).all({ o: ownerId, now: at, from, next, d0, d7, d30: iso(now - 30 * DAY) }).map(r => [r.id, r]));
      const sum = k => { let n = 0; byBrand.forEach(r => { n += r[k] || 0; }); return n; };
      const logos = new Map(db.prepare(`SELECT a.id, a.brand_id FROM assets a JOIN brands b ON b.id = a.brand_id WHERE b.owner_id = ? AND a.category = 'logo' ORDER BY a.created_at`).all(ownerId)
        .map(r => [r.brand_id, `/api/brands/${r.brand_id}/assets/${r.id}/file`]));
      const planned = new Map(db.prepare(`SELECT date(c.scheduled_at, :d) AS d, COUNT(*) AS n FROM contents c JOIN brands b ON b.id = c.brand_id
        WHERE b.owner_id = :o AND c.scheduled_at >= :from AND c.scheduled_at < :next GROUP BY d`).all({ o: ownerId, d: `${offset} minutes`, from, next }).map(r => [r.d, r.n]));
      const soon = { o: ownerId, a: iso(today), z: iso(today + 7 * DAY) };
      const ideas = db.prepare('SELECT COUNT(*) AS n, SUM(i.created_at >= :from AND i.created_at < :next) AS week FROM ideas i JOIN brands b ON b.id = i.brand_id WHERE b.owner_id = :o').get({ o: ownerId, from, next });
      const tasks = workspace.listTasks({ open: true, limit: TASKS });
      return {
        now: at,
        brands: brands.list().map(b => {
          const r = byBrand.get(b.id) || {};
          return { id: b.id, name: b.name, colors: { primary: b.colors.primary }, logoUrl: logos.get(b.id) || null, monthlyGoal: b.monthlyGoal || 0,
            // plan: önümüzdeki 7 günün (bugün dahil) içerikleri; gap: bu dönemin planı eksik
            plan: r.plan || 0, gap: planShort({ weekly: weeklyGoal(b.monthlyGoal), next7: r.plan || 0, recent30: r.recent || 0 }), late: r.late || 0, wait: r.wait || 0, total: r.total || 0, jobs: r.total ? firstJobs(b.id, r, at) : [] };
        }),
        week: {
          created: sum('created') + (ideas.week || 0), completed: sum('completed'), scheduledPending: sum('pending'),
          days: Array.from({ length: 7 }, (_, i) => planned.get(iso(w + i * DAY + offset * 60000).slice(0, 10)) || 0)
        },
        // Sıradaki yayınlar: bugünden başlayarak yedi günün ilk altı içeriği
        upcoming: db.prepare(`SELECT c.id, c.title, c.type, c.scheduled_at, b.name FROM contents c JOIN brands b ON b.id = c.brand_id
          WHERE b.owner_id = :o AND c.scheduled_at >= :a AND c.scheduled_at < :z ORDER BY c.scheduled_at, c.created_at, c.id LIMIT 6`).all(soon)
          .map(r => ({ id: r.id, title: r.title, typeLabel: CONTENT_TYPES[r.type] || r.type, scheduledAt: r.scheduled_at, brandName: r.name })),
        badges: { streak: streak(today, offset), done: sum('done'), published: sum('published'), ideas: ideas.n },
        tasks, taskCount: tasks.length < TASKS ? tasks.length : db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE owner_id = ? AND status != 'tamamlandi'").get(ownerId).n,
        notes: workspace.listNotes({ limit: 2 }),
        activity: brands.recentActivityAll(1)[0] || null
      };
    },

    // Bir markanın bekleyen işlerinin tamamı ("daha göster")
    jobs({ brandId, kind = '', now = Date.now() }) {
      const b = brands.get(brandId);
      workspace.settle();
      const where = { late: LATE, wait: WAIT, '': `(${LATE} OR ${WAIT})` }[kind];
      if (!where) throw badRequest('İş türü geçersiz.');
      return db.prepare(`SELECT c.*, ${LATE} AS late FROM contents c WHERE c.brand_id = :b AND ${where} ORDER BY late DESC, c.scheduled_at, c.created_at, c.id LIMIT ${MORE}`).all({ b: b.id, now: new Date(now).toISOString() }).map(jobRow);
    }
  };
}
