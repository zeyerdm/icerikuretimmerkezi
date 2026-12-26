// Görev bağımlılığı: bir görev bir ya da birkaç görevin bitmesini bekleyebilir. Beklediği görevlerden biri açıkken "bekliyor" sayılır.
// Bağ yalnız sırayı gösterir; görevin elle bitirilmesini engellemez. Halka (A → B → A) kurulamaz.
import { badRequest, notFound } from '../lib/http.js';

const MAX_AFTER = 50; // bir komutla eklenebilen en çok görev kadar

// taskId, afterId'yi beklerse halka oluşur mu?
export const makesCycle = (db, taskId, afterId) => Boolean(db.prepare(`WITH RECURSIVE up(id) AS (SELECT ? UNION SELECT d.after_id FROM task_deps d JOIN up ON d.task_id = up.id)
  SELECT 1 FROM up WHERE id = ? LIMIT 1`).get(afterId, taskId));

export function createTaskDeps(db, ownerId) {
  const SELECT = "SELECT d.task_id, p.id, p.title, p.status = 'tamamlandi' AS done FROM task_deps d JOIN tasks p ON p.id = d.after_id WHERE p.owner_id = ?";
  const group = rows => { const m = new Map(); for (const r of rows) { if (!m.has(r.task_id)) m.set(r.task_id, []); m.get(r.task_id).push({ id: r.id, title: r.title, done: Boolean(r.done) }); } return m; };
  return {
    all: () => group(db.prepare(`${SELECT} ORDER BY d.rowid`).all(ownerId)),
    of: id => group(db.prepare(`${SELECT} AND d.task_id = ? ORDER BY d.rowid`).all(ownerId, id)),
    // Yazmadan önce denetler; geçerli kimlik listesini döndürür
    check(ids, taskId = null) {
      if (!Array.isArray(ids)) throw badRequest('Önceki görevler geçersiz.');
      const list = [...new Set(ids.map(String))];
      if (list.length > MAX_AFTER) throw badRequest(`Bir görev en çok ${MAX_AFTER} görevi bekleyebilir.`);
      for (const id of list) {
        if (!db.prepare('SELECT 1 FROM tasks WHERE id = ? AND owner_id = ?').get(id, ownerId)) throw notFound('Beklenen görev bulunamadı.');
        if (taskId && makesCycle(db, taskId, id)) throw badRequest('Bu iki görev birbirini bekleyemez.');
      }
      return list;
    },
    set(taskId, ids) {
      db.prepare('DELETE FROM task_deps WHERE task_id = ?').run(taskId);
      const add = db.prepare('INSERT INTO task_deps (task_id, after_id) VALUES (?, ?)');
      ids.forEach(id => add.run(taskId, id));
    },
    // Bu görevi bekleyenler
    waiters: id => db.prepare('SELECT task_id FROM task_deps WHERE after_id = ? ORDER BY rowid').all(id).map(r => r.task_id)
  };
}
