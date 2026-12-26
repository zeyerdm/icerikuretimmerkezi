// Günü kapatma: bugün yapılanlar, bitmiş olabilecek görevler, açık kalanlar ve yarının listesi. Yapay zekâ çağırmaz.
// Hiçbir göreve kendiliğinden karar verilmez: her satır için kullanıcı seçer, onaylayınca hepsi birlikte uygulanır.
// "Bitmiş olabilir" yalnız somut kayda dayanır: indirilen tasarım, biten ya da yayınlanan içerik, hazırlanan prompt.
import { createHash } from 'node:crypto';
import { badRequest, HttpError } from '../../lib/http.js';
import { isDone, isTaskLate, waitText } from '../../../public/js/rules.js';
import { exportState } from '../designExports.js';
import { fold, matchScore, addDays } from './parse.js';

export const DAY_ACTS = { bitti: 'bitti', yarin: 'yarına taşındı', birak: 'açık kaldı', tarih: 'başka güne alındı', iptal: 'çöp kutusuna gitti' };
const MAX_ROWS = 200;
// Her işte geçebilen sözcükler tek başına eşleşme sayılmaz
const COMMON = /^(?:post|postu|reels|story|carousel|tasarim|gorsel|icerik|prompt|video|kapak|metin|reklam|kopya|yeni|icin|ile|bir|marka)/;
const wordsOf = s => fold(String(s)).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !COMMON.test(w));
// Kaydın adındaki bütün ayırt edici sözcükler görev adında geçmeli
const sameJob = (recordTitle, taskTitle) => { const w = wordsOf(recordTitle); return (w.length > 1 || (w.length === 1 && w[0].length > 4)) && matchScore(w, taskTitle) === 1; };

export function createDayClose({ db, ownerId, brands, workspace, trash, openTasks, startOf, localDay, dayText }) {
  const inRange = 'owner_id = ? AND';
  const between = (sql, from, to) => db.prepare(sql).all(ownerId, from, to);

  // Görevin adıyla eşleşen, görev açıldıktan sonra oluşmuş kayıt
  function evidence(t, records, today, tz) {
    if (!t.brandId) return null;
    const f = fold(t.title);
    const wants = /prompt/.test(f) ? 'prompt' : /paylas|yayinla/.test(f) ? 'yayin' : /tasar|gorsel|post|story|carousel|kapak|afis|indir/.test(f) ? 'tasarim' : 'icerik';
    const r = records.find(x => x.brandId === t.brandId && x.at > t.createdAt && (x.kind === wants || (x.kind === 'icerik' && wants === 'tasarim')) && sameJob(x.title, t.title) && (!x.check || x.check()));
    if (!r) return null;
    const time = new Date(Date.parse(r.at) + tz * 60000).toISOString().slice(11, 16).replace(':', '.');
    const day = localDay(r.at, tz);
    return `“${r.title}” ${r.what} (${day === today ? 'bugün' : dayText(day, today)} ${time})`;
  }
  function recordsSince(since) {
    const posts = db.prepare(`SELECT p.id, p.brand_id, p.title, p.data, MAX(e.at) AS at FROM design_exports e JOIN posts p ON p.id = e.post_id JOIN brands b ON b.id = p.brand_id WHERE b.owner_id = ? AND e.at >= ? GROUP BY p.id`).all(ownerId, since);
    const contents = db.prepare('SELECT c.brand_id, c.title, c.status, c.completed_at AS at FROM contents c JOIN brands b ON b.id = c.brand_id WHERE b.owner_id = ? AND c.completed_at >= ?').all(ownerId, since);
    const prompts = db.prepare('SELECT p.brand_id, p.title, p.created_at AS at FROM prompts p JOIN brands b ON b.id = p.brand_id WHERE b.owner_id = ? AND p.is_example = 0 AND p.created_at >= ?').all(ownerId, since);
    return [
      ...contents.filter(c => isDone(c.status, c.at)).flatMap(c => [{ kind: 'icerik', brandId: c.brand_id, title: c.title, at: c.at, what: 'içeriğinin üretimi tamamlandı' }, ...(c.status === 'yayinlandi' ? [{ kind: 'yayin', brandId: c.brand_id, title: c.title, at: c.at, what: 'içeriği yayınlandı' }] : [])]),
      // İndirildikten sonra değişen tasarım bitmiş sayılmaz; sürüm yalnız adı tutan tasarımda hesaplanır
      ...posts.map(p => ({ kind: 'tasarim', brandId: p.brand_id, title: p.title, at: p.at, what: 'tasarımının son hâli dışa aktarıldı', check: () => exportState(db, p).status === 'guncel' })),
      ...prompts.map(p => ({ kind: 'prompt', brandId: p.brand_id, title: p.title, at: p.at, what: 'promptu hazırlandı' }))
    ].sort((a, b) => b.at.localeCompare(a.at));
  }

  // Bugün yapılanlar, marka marka sayı olarak
  function doneToday(from, to) {
    const rows = [
      ['görev bitti', `SELECT brand_id AS id, COUNT(*) AS n FROM tasks WHERE ${inRange} completed_at >= ? AND completed_at < ? GROUP BY brand_id`],
      ['içerik onaylandı', `SELECT c.brand_id AS id, COUNT(DISTINCT c.id) AS n FROM content_reviews r JOIN contents c ON c.id = r.content_id JOIN brands b ON b.id = c.brand_id WHERE b.owner_id = ? AND r.action = 'onayla' AND r.created_at >= ? AND r.created_at < ? GROUP BY c.brand_id`],
      ['içerik tamamlandı', `SELECT c.brand_id AS id, COUNT(*) AS n FROM contents c JOIN brands b ON b.id = c.brand_id WHERE b.owner_id = ? AND c.completed_at >= ? AND c.completed_at < ? GROUP BY c.brand_id`],
      ['tasarım dışa aktarıldı', `SELECT e.brand_id AS id, COUNT(DISTINCT e.post_id) AS n FROM design_exports e JOIN brands b ON b.id = e.brand_id WHERE b.owner_id = ? AND e.at >= ? AND e.at < ? GROUP BY e.brand_id`],
      ['prompt hazırlandı', `SELECT p.brand_id AS id, COUNT(*) AS n FROM prompts p JOIN brands b ON b.id = p.brand_id WHERE b.owner_id = ? AND p.is_example = 0 AND p.created_at >= ? AND p.created_at < ? GROUP BY p.brand_id`]
    ].flatMap(([what, sql]) => between(sql, from, to).map(r => ({ id: r.id, text: `${r.n} ${what}` })));
    return [...brands.list().map(b => ({ id: b.id, brandId: b.id, brandName: b.name })), { id: null, brandId: null, brandName: 'Markasız' }]
      .map(({ id, ...b }) => ({ ...b, items: rows.filter(r => r.id === id).map(r => r.text) })).filter(b => b.items.length);
  }

  function read(today, tz) {
    workspace.settle(); // değişen tasarımların tamamlanma bilgisi önce güncellensin
    const tomorrow = addDays(today, 1); const all = openTasks(null);
    const oldest = all.reduce((a, t) => (t.createdAt < a ? t.createdAt : a), new Date().toISOString());
    const records = all.length ? recordsSince(oldest) : [];
    const found = all.map(t => ({ t, proof: evidence(t, records, today, tz) }))
      .filter(({ t, proof }) => proof || t.status === 'devam' || (t.dueDate && t.dueDate <= today));
    const rows = found.slice(0, MAX_ROWS)
      .map(({ t, proof }) => ({ id: t.id, title: t.title, brandId: t.brandId, brandName: t.brandName || null, dueDate: t.dueDate, late: isTaskLate(t, today), when: dayText(t.dueDate, today), waits: t.waiting ? waitText(t) : '', proof }));
    const token = createHash('sha256').update(JSON.stringify([today, rows.map(r => [r.id, r.title, r.dueDate, r.proof])])).digest('hex').slice(0, 24);
    return { today, tomorrow, rows, token, more: found.length - rows.length };
  }

  return {
    summary(today, tz) {
      const { rows, token, tomorrow, more } = read(today, tz);
      const listed = new Set(rows.map(r => r.id));
      const [from, to, end] = [today, tomorrow, addDays(today, 2)].map(d => startOf(d, tz));
      const last = db.prepare("SELECT done_at FROM coordinator_commands WHERE owner_id = ? AND status = 'bitti' AND done_at >= ? AND done_at < ? AND json_extract(result, '$.intent') = 'gun' ORDER BY done_at DESC LIMIT 1").get(ownerId, from, to);
      return {
        day: today, tomorrow, tomorrowText: dayText(tomorrow, today), token, closedAt: last ? last.done_at : null, done: doneToday(from, to), tasks: rows, more,
        next: [
          ...workspace.listContents({ from: to, to: end }).filter(c => c.status !== 'yayinlandi').sort((a, b) => String(a.scheduledAt).localeCompare(String(b.scheduledAt))).map(c => ({ kind: 'icerik', title: c.title, brandName: c.brandName, at: c.scheduledAt, note: c.statusLabel })),
          ...openTasks(null).filter(t => t.dueDate === tomorrow && !listed.has(t.id)).map(t => ({ kind: 'gorev', title: t.title, brandName: t.brandName || null }))
        ]
      };
    },

    // Seçimleri denetler ve uygular; geri alabilmek için eski hâlleri döndürür. Tek işlem (transaction) içinde çağrılır.
    apply(today, tz, { token, choices } = {}) {
      const { rows, token: now, tomorrow } = read(today, tz);
      if (token !== now) throw new HttpError(409, 'DAY_CHANGED', 'Görevler bu arada değişti. Güncel listeye bakıp yeniden onayla.');
      if (!choices || typeof choices !== 'object') throw badRequest('Seçimler geçersiz.');
      const left = rows.filter(r => !Object.hasOwn(choices, r.id) || !choices[r.id]).length;
      if (left) throw badRequest(`Önce kalan ${left} işe karar ver.`);
      const plan = rows.map(r => {
        const { act, date } = choices[r.id];
        if (!Object.hasOwn(DAY_ACTS, act)) throw badRequest('Seçim geçersiz.');
        if (act === 'tarih' && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !(Date.parse(date) > 0) || new Date(Date.parse(date)).toISOString().slice(0, 10) !== date || date < tomorrow)) throw badRequest(`${r.title}: yarın ya da sonrası için bir gün seç.`);
        return { r, act, date: act === 'yarin' ? tomorrow : date };
      });
      const old = new Map(openTasks(null).map(t => [t.id, t]));
      const changes = [];
      for (const { r, act, date } of plan) {
        const was = old.get(r.id); const base = { act, id: r.id, brandId: r.brandId, title: r.title };
        if (act === 'bitti') { const t = workspace.updateTask(r.id, { status: 'tamamlandi' }); changes.push({ ...base, status: was.status, completedAt: t.completedAt }); }
        else if (act === 'iptal') changes.push({ ...base, trashId: trash.capture('task', r.id, () => workspace.deleteTask(r.id)) });
        else if (act !== 'birak' && was.dueDate !== date) { workspace.updateTask(r.id, { dueDate: date }); changes.push({ ...base, dueDate: was.dueDate, date }); }
      }
      const parts = Object.entries(DAY_ACTS).map(([k, w]) => [plan.filter(x => x.act === k).length, w]).filter(([n]) => n).map(([n, w]) => `${n} görev ${w}`);
      return { changes, summary: `Gün kapatıldı${parts.length ? `: ${parts.join(', ')}` : ''}`, ready: [...new Map(changes.filter(c => c.act === 'bitti').flatMap(c => workspace.readyAfter(c.id)).map(x => [x.id, x.title])).values()] };
    },

    // Bir satırı eski hâline döndürür; kullanıcı sonradan değiştirdiyse dokunmaz
    revert(c, t) {
      if (c.act === 'iptal') { if (t || !c.trashId) return false; try { trash.restore(c.trashId); return true; } catch { return false; } }
      if (!t) return false;
      if (c.act === 'bitti') { if (t.status !== 'tamamlandi' || t.completed_at !== c.completedAt) return false; workspace.updateTask(t.id, { status: c.status }); return true; }
      if (t.due_date !== c.date) return false;
      workspace.updateTask(t.id, { dueDate: c.dueDate }); return true;
    }
  };
}
