// Plan ve tasarım bağı: takvimde planlanan içerik ile Post stüdyosundaki tasarım tek kayıtta buluşur.
// Bağlama kullanıcı isteğiyle yapılır; aynı fikirden gelenler öne alınır. Çift kayıtlar kendiliğinden silinmez, birleştirme önerilir.
import { SCRIPT_KINDS } from '../../public/js/rules.js';
import { badRequest, notFound, HttpError, newId, now, parseJson } from '../lib/http.js';

// Tasarımla hazırlanan türler (Reels senaryosu ve çekim işleri burada yer almaz)
const DESIGN_TYPES = ['post', 'carousel', 'story', 'reklam', 'grafik', 'linkedin', 'linkedin_belge', 'youtube'];
const OPEN = "c.status NOT IN ('tamamlandi', 'yayinlandi')";
// Görsel prompt bağlı içerik de tasarım bekler; yalnız senaryo ve video promptu tasarımın yerine geçer
const SCRIPT = `c.prompt_id IN (SELECT id FROM prompts WHERE kind IN (${SCRIPT_KINDS.map(k => `'${k}'`).join(', ')}))`;
const FREE = `c.post_id IS NULL AND c.reels_id IS NULL AND (c.prompt_id IS NULL OR NOT ${SCRIPT})`;
const STUB = 'Post stüdyosundan oluşturuldu.'; // stüdyodan "Takvime ekle" ile açılan kaydın notu
const norm = s => String(s || '').toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();

export function createPlanLinks({ db, brands, workspace, trash }) {
  const ideaOf = p => { const i = parseJson(p.data, {}).idea; return (i && i.id) || null; };
  const postRow = (brandId, id) => {
    const r = db.prepare('SELECT * FROM posts WHERE id = ? AND brand_id = ? AND archived <> 2').get(String(id), brandId);
    if (!r) throw notFound('Tasarım bulunamadı.');
    if (r.kind === 'seri') throw badRequest('Seri panosu takvime bağlanmaz; önce "Böl ve paylaş" ile postlara böl.');
    return r;
  };
  const contentRow = (brandId, id) => {
    const c = workspace.getContent(id); // sahiplik denetimi burada
    if (c.brandId !== brandId) throw notFound('İçerik bulunamadı.');
    return db.prepare('SELECT * FROM contents WHERE id = ?').get(c.id);
  };
  const hasScript = c => Boolean(c.reels_id || db.prepare(`SELECT 1 FROM contents c WHERE c.id = ? AND ${SCRIPT}`).get(c.id));
  const isDone = c => c.status === 'tamamlandi' || c.status === 'yayinlandi';
  const log = (id, note, ref) => db.prepare("INSERT INTO content_events (id, content_id, at, kind, note, ref) VALUES (?, ?, ?, 'tasarim', ?, ?)").run(newId(), id, now(), String(note).slice(0, 300), ref);
  const same = (idea, title, c) => (idea && c.idea_id === idea ? 'fikir' : norm(title) && norm(title) === norm(c.title) ? 'baslik' : '');
  // Aynı işin iki kaydı mı: aynı fikir ya da aynı başlıkla stüdyodan açılmış kayıt (her hafta aynı adla planlanan işler sayılmaz)
  const twins = (plan, linked, p) => { const idea = linked.idea_id || ideaOf(p); return Boolean(idea && plan.idea_id === idea) || (linked.notes === STUB && norm(plan.title) === norm(p.title)); };
  const brief = (c, match = '') => ({ id: c.id, title: c.title, type: c.type, scheduledAt: c.scheduled_at, match });
  const atomic = fn => {
    db.exec('SAVEPOINT plan_link');
    try { const r = fn(); db.exec('RELEASE plan_link'); return r; } catch (err) { db.exec('ROLLBACK TO plan_link'); db.exec('RELEASE plan_link'); throw err; }
  };

  return {
    // Bir tasarımın bağlanabileceği planlar: aynı fikir, aynı başlık, sonra tarihi yakın olanlar
    plansFor(brandId, postId) {
      const b = brands.get(brandId);
      const p = postRow(b.id, postId);
      const idea = ideaOf(p);
      const rank = { fikir: 0, baslik: 1, '': 2 };
      const rows = db.prepare(`SELECT c.* FROM contents c WHERE c.brand_id = ? AND ${OPEN} AND ${FREE} AND c.type IN (${DESIGN_TYPES.map(() => '?').join(',')})
        ORDER BY c.scheduled_at IS NULL, c.scheduled_at`).all(b.id, ...DESIGN_TYPES);
      return rows.map(c => brief(c, same(idea, p.title, c))).sort((x, y) => rank[x.match] - rank[y.match]).slice(0, 50);
    },

    // Bir içeriğin bağlanabileceği tasarımlar ve varsa aynı işin ikinci kaydı
    forContent(contentId) {
      const c = workspace.getContent(contentId);
      const row = contentRow(c.brandId, c.id);
      const out = { designable: false, designs: [], duplicate: null };
      if (isDone(row)) return out;
      const posts = db.prepare("SELECT id, title, kind, data, updated_at FROM posts WHERE brand_id = ? AND archived = 0 AND kind <> 'seri' ORDER BY updated_at DESC").all(row.brand_id);
      const linked = db.prepare(`SELECT c.* FROM contents c WHERE c.brand_id = ? AND c.post_id IS NOT NULL`).all(row.brand_id);
      if (row.post_id) {
        const p = posts.find(x => x.id === row.post_id);
        if (!p) return out;
        const twin = db.prepare(`SELECT c.* FROM contents c WHERE c.brand_id = ? AND ${OPEN} AND ${FREE}`).all(row.brand_id).find(x => twins(x, row, p));
        if (twin) out.duplicate = { planId: twin.id, postId: p.id, plan: brief(twin), other: brief(row) };
        return out;
      }
      if (hasScript(row) || !DESIGN_TYPES.includes(row.type)) return out;
      out.designable = true;
      const used = new Set(linked.map(x => x.post_id));
      out.designs = posts.filter(p => !used.has(p.id)).map(p => ({ id: p.id, title: p.title, updatedAt: p.updated_at, match: same(ideaOf(p), p.title, row) }))
        .sort((x, y) => Number(!x.match) - Number(!y.match)).slice(0, 30);
      for (const x of linked) {
        if (isDone(x)) continue;
        const p = posts.find(y => y.id === x.post_id);
        if (p && twins(row, x, p)) { out.duplicate = { planId: row.id, postId: p.id, plan: brief(row), other: brief(x) }; break; }
      }
      return out;
    },

    // Tasarımı plana bağlar; planın başlığı ve tarihi korunur. merge: tasarımın öbür takvim kaydı plana katılıp çöp kutusuna gider
    link(brandId, postId, contentId, { merge = false } = {}) {
      const b = brands.get(brandId);
      const p = postRow(b.id, postId);
      const c = contentRow(b.id, contentId);
      if (c.post_id === p.id) return { content: workspace.getContent(c.id), trashId: null };
      if (isDone(c)) throw badRequest('Tamamlanmış içeriğe tasarım bağlanamaz.');
      if (c.post_id) throw new HttpError(409, 'CONFLICT', 'Bu içeriğe zaten başka bir tasarım bağlı.');
      if (hasScript(c)) throw badRequest('Bu içerik bir Reels senaryosuna bağlı.');
      const others = db.prepare('SELECT * FROM contents c WHERE c.post_id = ?').all(p.id);
      const open = others.filter(x => !isDone(x));
      if (others.length && !merge) throw new HttpError(409, 'CONFLICT', 'Bu tasarım takvimde başka bir içeriğe bağlı.');
      if (merge && (others.length !== 1 || open.length !== 1)) throw badRequest('Yalnız tamamlanmamış tek kayıt birleştirilebilir.');
      const o = merge ? open[0] : null;
      const data = parseJson(p.data, {});
      const tags = (Array.isArray(data.hashtags) ? data.hashtags : []).map(h => '#' + String(h).replace(/^#+/, '')).filter(h => h.length > 1).join(' ');
      return atomic(() => {
        const status = c.status !== 'taslak' ? c.status : o && o.status !== 'taslak' ? o.status : 'hazirlaniyor';
        const pick = k => c[k] || (o && o[k]) || '';
        const idea = c.idea_id || (o && o.idea_id) || (ideaOf(p) && db.prepare('SELECT id FROM ideas WHERE id = ? AND brand_id = ?').get(ideaOf(p), b.id) ? ideaOf(p) : null);
        // Yayın metni: önce planda yazılan, sonra öbür kayıttaki, sonra tasarımdaki
        db.prepare('UPDATE contents SET post_id = ?, prompt_id = ?, idea_id = ?, status = ?, caption = ?, hashtags = ?, first_comment = ?, checklist = ?, notes = ?, scheduled_at = ?, updated_at = ? WHERE id = ?')
          .run(p.id, c.prompt_id || (o && o.prompt_id) || null, idea, status, pick('caption') || String(data.caption || '').slice(0, 2200), pick('hashtags') || tags, pick('first_comment'), pick('checklist'),
            c.notes || (o && o.notes !== STUB && o.notes) || '', c.scheduled_at || (o && o.scheduled_at) || null, now(), c.id);
        log(c.id, o ? `Tasarım bağlandı, çift kayıt birleştirildi: ${o.title}` : `Tasarım bağlandı: ${p.title}`, p.id);
        const trashId = o ? trash.capture('content', o.id, () => workspace.deleteContent(o.id)) : null;
        return { content: workspace.getContent(c.id), trashId };
      });
    },

    unlink(brandId, postId, contentId) {
      const b = brands.get(brandId);
      const c = contentRow(b.id, contentId);
      if (c.post_id !== String(postId)) throw badRequest('Bu tasarım bu içeriğe bağlı değil.');
      if (isDone(c)) throw badRequest('Tamamlanmış içeriğin tasarım bağı kaldırılamaz.');
      return atomic(() => {
        db.prepare('UPDATE contents SET post_id = NULL, updated_at = ? WHERE id = ?').run(now(), c.id);
        log(c.id, 'Tasarım bağı kaldırıldı', c.post_id);
        return { content: workspace.getContent(c.id) };
      });
    }
  };
}
