// Dışa aktarma kaydı ve sürüm izi: tasarımın hangi sayfası hangi hâliyle indirildi ya da Drive'a gönderildi, onaydan sonra değişti mi?
// Sürüm, tasarımın görünen içeriğinden hesaplanır: ad değiştirmek ya da açıklama yazmak yeni sürüm sayılmaz.
// Yapay zekâ kullanmaz, yayınlandı bilgisi üretmez. Onaylı içeriğin güncel hâli indirilince üretim tamamlanır (workspace.settle).
import { createHash } from 'node:crypto';
import { newId, now, parseJson, badRequest, notFound, oneOf } from '../lib/http.js';
import { cleanData } from './posts.js';

export const EXPORT_KINDS = { png: 'PNG indirildi', zip: 'ZIP indirildi', pdf: 'PDF indirildi', drive: "Drive'a gönderildi" };
// Görüntüyü değiştirmeyen katman bilgileri
const UNSEEN = ['id', 'locked', 'name', 'group', 'pin', 'field', 'fixed', 'assetId', 'elementId'];
const PAGE = /^\d{1,3}\/\d{1,3}:[0-9a-f]{16}$/;
const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 16);

// Her sayfa için "sıra/toplam:özet": sayfa eklenir, silinir ya da yer değiştirirse bütün set yeniden indirilmelidir
export function pageKeys(post) {
  let d = parseJson(post.data, {}) || {};
  try { d = cleanData(d, post.brand_id); } catch { /* eski kayıt temizlenemiyorsa ham hâli kullanılır */ }
  const slides = Array.isArray(d.slides) ? d.slides : [];
  return slides.map((s, i) => {
    const layers = (s.layers || []).filter(l => !l.hidden).map(l => Object.fromEntries(Object.entries(l).filter(([k]) => !UNSEEN.includes(k))));
    return `${i + 1}/${slides.length}:${hash(JSON.stringify([d.format, s.bg, s.bgImage || null, s.bgGradient || null, layers]))}`;
  });
}
export const versionFrom = keys => (keys.length ? hash(keys.join('|')) : '');
export function designVersion(db, postId) {
  const p = postId && db.prepare('SELECT brand_id, data FROM posts WHERE id = ?').get(postId);
  return p ? versionFrom(pageKeys(p)) : '';
}

// Tasarımın son hâli dışa aktarıldı mı (p: posts satırı)
export function exportState(db, p) {
  const keys = pageKeys(p);
  const rows = db.prepare('SELECT kind, pages, at FROM design_exports WHERE post_id = ? ORDER BY at DESC, rowid DESC').all(p.id);
  const seen = new Set(rows.flatMap(r => parseJson(r.pages, [])));
  const done = keys.filter(k => seen.has(k)).length;
  const last = rows[0] || null;
  return {
    keys, total: keys.length, exported: done,
    status: !last ? 'yok' : done === keys.length ? 'guncel' : done ? 'eksik' : 'eski',
    lastAt: last ? last.at : null, lastKind: last ? last.kind : null, lastLabel: last ? EXPORT_KINDS[last.kind] || last.kind : ''
  };
}

export function createDesignExports({ db, brands, workspace }) {
  const postRow = (brandId, id) => {
    const p = db.prepare('SELECT * FROM posts WHERE id = ? AND brand_id = ?').get(String(id), brands.get(brandId).id);
    if (!p) throw notFound('Tasarım bulunamadı.');
    return p;
  };
  const stateOf = p => exportState(db, p);
  return {
    state: (brandId, postId) => stateOf(postRow(brandId, postId)),
    // pages: dışa aktarma başlarken okunan sayfa anahtarları; verilmezse tasarımın kayıtlı hâlinin bütün sayfaları
    record(brandId, postId, { kind, pages } = {}) {
      const p = postRow(brandId, postId);
      if (p.archived === 2) throw badRequest('Şablon düzenlemesi dışa aktarma kaydına girmez.');
      const k = oneOf(kind, Object.keys(EXPORT_KINDS), 'Dışa aktarma türü');
      const list = pages === undefined ? pageKeys(p) : pages;
      if (!Array.isArray(list) || !list.length || list.length > 100 || list.some(x => !PAGE.test(String(x)))) throw badRequest('Dışa aktarılan sayfalar geçersiz.');
      db.prepare('INSERT INTO design_exports (id, post_id, brand_id, kind, pages, at) VALUES (?, ?, ?, ?, ?, ?)').run(newId(), p.id, p.brand_id, k, JSON.stringify([...new Set(list)]), now());
      db.prepare("UPDATE contents SET recheck = 1 WHERE post_id = ? AND status = 'tamamlandi'").run(p.id);
      workspace.settle();
      return stateOf(p);
    },
    // İçeriğin tasarımı: dışa aktarma durumu + onaylanan sürümle karşılaştırma (sürüm izi olmayan eski onaylarda bilinmez)
    forContent(contentId) {
      const c = workspace.getContent(contentId); // sahiplik denetimi burada
      const p = c.postId && db.prepare('SELECT * FROM posts WHERE id = ?').get(c.postId);
      if (!p) return { design: null };
      const s = stateOf(p);
      const approved = db.prepare('SELECT approved_version AS v FROM contents WHERE id = ?').get(c.id).v;
      return { design: Object.assign(s, { changedAfterApproval: Boolean(c.approved && approved && approved !== versionFrom(s.keys)) }) };
    }
  };
}
