// İş listeleri: markaya ait kalıcı yapılacaklar listeleri (ör. "SEO / GEO yapılacaklar").
// Her madde: öncelik grubu, sorun, yapılacak, roller (birden çok) + isteğe bağlı kişi, durum, not.
import { badRequest, notFound, newId, now, text, oneOf } from '../lib/http.js';
import { WORK_GROUPS, WORK_ROLES, WORK_STATUSES } from '../lib/workParse.js';
import { cleanShots, saveShot, deleteShotFiles, shotFile, shotOut, withShotText } from '../lib/shots.js';

const parseJson = (raw, fallback) => { try { return JSON.parse(raw); } catch { return fallback; } };

function cleanRoles(v) {
  if (v === undefined) return undefined;
  if (!Array.isArray(v)) throw badRequest('Roller liste olmalı.');
  return WORK_ROLES.filter(r => v.includes(r));
}

function toItem(r) {
  return {
    id: r.id, listId: r.list_id, grp: r.grp, problem: r.problem, action: r.action,
    roles: parseJson(r.roles, []), person: r.person, status: r.status, note: r.note,
    shots: cleanShots(parseJson(r.shots || '[]', [])).map(x => shotOut(x, `/api/brands/${r.brand_id}/work-items/${r.id}/shots/${x.id}`)),
    position: r.position, doneAt: r.done_at || null, createdAt: r.created_at, updatedAt: r.updated_at
  };
}

function counts(items) {
  const done = items.filter(i => i.status === 'tamamlandi').length;
  return {
    total: items.length, done,
    doing: items.filter(i => i.status === 'devam').length,
    openCritical: items.filter(i => i.grp === 'kritik' && i.status !== 'tamamlandi').length
  };
}

export function createWorkListService({ db, uploadsDir = null }) {
  const listRow = (brandId, id) => db.prepare('SELECT * FROM work_lists WHERE id = ? AND brand_id = ?').get(id, brandId);
  const itemRow = (brandId, id) => db.prepare('SELECT * FROM work_items WHERE id = ? AND brand_id = ?').get(id, brandId);
  const itemsOf = listId => db.prepare('SELECT * FROM work_items WHERE list_id = ? ORDER BY position, created_at').all(listId).map(toItem);

  function toList(r, withItems) {
    const items = itemsOf(r.id);
    return { id: r.id, brandId: r.brand_id, title: r.title, notes: r.notes, createdAt: r.created_at, updatedAt: r.updated_at, counts: counts(items), ...(withItems ? { items } : {}) };
  }

  function list(brandId) {
    return db.prepare('SELECT * FROM work_lists WHERE brand_id = ? ORDER BY created_at').all(brandId).map(r => toList(r, false));
  }

  function get(brandId, id) {
    const r = listRow(brandId, id);
    if (!r) throw notFound('İş listesi bulunamadı.');
    return toList(r, true);
  }

  function create(brandId, body = {}) {
    const title = text(body.title, { field: 'Liste adı', max: 140, required: true });
    const id = newId();
    const ts = now();
    db.prepare('INSERT INTO work_lists (id, brand_id, title, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, brandId, title, text(body.notes, { field: 'Not', max: 20000 }), ts, ts);
    if (Array.isArray(body.items) && body.items.length) addItems(brandId, id, body.items);
    return get(brandId, id);
  }

  function update(brandId, id, body = {}) {
    const cur = listRow(brandId, id);
    if (!cur) throw notFound('İş listesi bulunamadı.');
    const title = body.title !== undefined ? text(body.title, { field: 'Liste adı', max: 140, required: true }) : cur.title;
    const notes = body.notes !== undefined ? text(body.notes, { field: 'Not', max: 20000 }) : cur.notes;
    db.prepare('UPDATE work_lists SET title = ?, notes = ?, updated_at = ? WHERE id = ?').run(title, notes, now(), id);
    return get(brandId, id);
  }

  const shotsOf = r => cleanShots(parseJson(r.shots || '[]', []));

  function remove(brandId, id) {
    if (!listRow(brandId, id)) throw notFound('İş listesi bulunamadı.');
    if (uploadsDir) for (const r of db.prepare('SELECT shots FROM work_items WHERE list_id = ?').all(id)) deleteShotFiles(uploadsDir, brandId, shotsOf(r));
    db.prepare('DELETE FROM work_lists WHERE id = ?').run(id);
  }

  function itemFields(body, cur) {
    const pick = (k, fn) => (body[k] !== undefined ? fn(body[k]) : cur[k]);
    const action = pick('action', v => text(v, { field: 'Yapılacak', max: 2000, required: true }));
    if (!action) throw badRequest('Yapılacak zorunlu.');
    const status = pick('status', v => oneOf(v, WORK_STATUSES, 'Durum'));
    return {
      grp: pick('grp', v => oneOf(v, WORK_GROUPS, 'Öncelik grubu')),
      problem: pick('problem', v => text(v, { field: 'Sorun', max: 1200 })),
      action,
      roles: body.roles !== undefined ? JSON.stringify(cleanRoles(body.roles)) : cur.roles,
      person: pick('person', v => text(v, { field: 'Kişi', max: 80 })),
      status,
      note: pick('note', v => text(v, { field: 'Not', max: 2000 })),
      done_at: status === 'tamamlandi' ? (cur.status === 'tamamlandi' && cur.done_at ? cur.done_at : now()) : null
    };
  }

  const EMPTY = { grp: 'genel', problem: '', action: undefined, roles: '[]', person: '', status: 'yapilacak', note: '', done_at: null };

  function addItems(brandId, listId, items) {
    if (!listRow(brandId, listId)) throw notFound('İş listesi bulunamadı.');
    if (!Array.isArray(items) || !items.length) throw badRequest('Eklenecek madde yok.');
    const existing = db.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(position), -1) AS p FROM work_items WHERE list_id = ?').get(listId);
    if (existing.n + items.length > 500) throw badRequest('Bir listede en fazla 500 madde olabilir.');
    const rows = items.map(b => itemFields(b || {}, EMPTY)); // önce hepsini doğrula: ya hepsi eklenir ya hiçbiri
    const ins = db.prepare(`INSERT INTO work_items (id, list_id, brand_id, grp, problem, action, roles, person, status, note, position, done_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const ts = now();
    const ids = [];
    db.exec('BEGIN');
    try {
      rows.forEach((f, i) => {
        const id = newId();
        ids.push(id);
        ins.run(id, listId, brandId, f.grp, f.problem, f.action, f.roles, f.person, f.status, f.note, existing.p + 1 + i, f.done_at, ts, ts);
      });
      db.prepare('UPDATE work_lists SET updated_at = ? WHERE id = ?').run(ts, listId);
      db.exec('COMMIT');
    } catch (err) { db.exec('ROLLBACK'); throw err; }
    return ids;
  }

  function updateItem(brandId, id, body = {}) {
    const cur = itemRow(brandId, id);
    if (!cur) throw notFound('Madde bulunamadı.');
    const f = itemFields(body, cur);
    const ts = now();
    db.prepare('UPDATE work_items SET grp = ?, problem = ?, action = ?, roles = ?, person = ?, status = ?, note = ?, done_at = ?, updated_at = ? WHERE id = ?')
      .run(f.grp, f.problem, f.action, f.roles, f.person, f.status, f.note, f.done_at, ts, id);
    db.prepare('UPDATE work_lists SET updated_at = ? WHERE id = ?').run(ts, cur.list_id);
    return toItem(itemRow(brandId, id));
  }

  function removeItem(brandId, id) {
    const cur = itemRow(brandId, id);
    if (!cur) throw notFound('Madde bulunamadı.');
    if (uploadsDir) deleteShotFiles(uploadsDir, brandId, shotsOf(cur));
    db.prepare('DELETE FROM work_items WHERE id = ?').run(id);
  }

  // Ekran görüntüleri
  function setShots(brandId, cur, shots) {
    const ts = now();
    db.prepare('UPDATE work_items SET shots = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(shots), ts, cur.id);
    db.prepare('UPDATE work_lists SET updated_at = ? WHERE id = ?').run(ts, cur.list_id);
    return toItem(itemRow(brandId, cur.id));
  }

  function addShot(brandId, id, buffer, name = '') {
    if (!uploadsDir) throw badRequest('Ekran görüntüsü bu kurulumda eklenemiyor.');
    const cur = itemRow(brandId, id);
    if (!cur) throw notFound('Madde bulunamadı.');
    const shots = shotsOf(cur);
    return setShots(brandId, cur, [...shots, saveShot(uploadsDir, brandId, buffer, shots, name)]);
  }

  function removeShot(brandId, id, shotId) {
    const cur = itemRow(brandId, id);
    if (!cur) throw notFound('Madde bulunamadı.');
    const shots = shotsOf(cur);
    const target = shots.find(x => x.id === shotId);
    if (!target) throw notFound('Ekran görüntüsü bulunamadı.');
    if (uploadsDir) deleteShotFiles(uploadsDir, brandId, [target]);
    return setShots(brandId, cur, shots.filter(x => x.id !== shotId));
  }

  function setShotText(brandId, id, shotId, text) {
    const cur = itemRow(brandId, id);
    if (!cur) throw notFound('Madde bulunamadı.');
    return setShots(brandId, cur, withShotText(shotsOf(cur), shotId, text));
  }

  function getShotFile(brandId, id, shotId) {
    const cur = itemRow(brandId, id);
    if (!cur || !uploadsDir) throw notFound('Madde bulunamadı.');
    return shotFile(uploadsDir, brandId, shotsOf(cur), shotId);
  }

  return { list, get, create, update, remove, addItems, updateItem, removeItem, addShot, removeShot, getShotFile, setShotText };
}
