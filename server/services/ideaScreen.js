// Kaynaklardan gelen başlıkların tokensiz ayıklanması. Yapay zekâ çağrılmaz; yalnız kelime ve benzerlik kuralları çalışır.
// Fikre dönüşen ya da elenen her başlık source_titles tablosunda hatırlanır: silinen ya da adı değişen fikir yeniden eklenmez.
import { newId, now, badRequest, notFound } from '../lib/http.js';
import { titleSimilarity } from './ideas.js';

const MAX_WORDS = 40;
const SIMILAR = 0.7;
const fold = s => String(s || '').toLocaleLowerCase('tr-TR').normalize('NFKD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const titleKey = s => fold(s).slice(0, 200);

// Türkçe ekler için baştan eşleşme: "kahve" → "kahveler"; "kitap" → "kitabı". Üç harfe kadar olanlar birebir aranır ("ai").
function wordHit(word, key) {
  if (key.length <= 3) return word === key;
  if (word.startsWith(key)) return true;
  const soft = { p: 'b', c: 'c', t: 'd', k: 'g' }[key.at(-1)];
  return Boolean(soft) && key.length >= 5 && word.startsWith(key.slice(0, -1) + soft);
}
export function mentions(text, phrase) {
  const words = fold(text).split(' ');
  const keys = fold(phrase).split(' ').filter(Boolean);
  return keys.length > 0 && words.some((_, i) => keys.every((k, j) => words[i + j] && wordHit(words[i + j], k)));
}

// null: fikir olabilir. Aksi hâlde { code, reason }
export function screenTitle({ title, summary = '' }, { topics = [], blocked = [], existing = [] } = {}) {
  const all = `${title} ${summary}`;
  const bad = blocked.find(w => mentions(all, w));
  if (bad) return { code: 'engel', reason: `İstemediğin kelime geçiyor: ${bad}` };
  if (topics.length && !topics.some(w => mentions(all, w))) return { code: 'konu', reason: 'Konu kelimelerinden hiçbiri geçmiyor' };
  const key = titleKey(title);
  // Kısa başlıklarda benzerlik puanı yanıltır; onlarda yalnız birebir aynılık aranır
  const long = s => fold(s).split(' ').filter(w => w.length > 2).length >= 3;
  const twin = existing.find(t => titleKey(t) === key || (long(t) && long(title) && titleSimilarity(t, title) >= SIMILAR));
  if (twin) return { code: 'benzer', reason: `Havuzda benzeri var: ${twin}` };
  return null;
}

function wordList(v, field) {
  if (!Array.isArray(v)) throw badRequest(`${field} bir liste olmalı.`);
  const seen = new Set(); const out = [];
  for (const raw of v) {
    const w = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const k = fold(w);
    if (!k || seen.has(k)) continue;
    seen.add(k); out.push(w);
  }
  if (out.length > MAX_WORDS) throw badRequest(`${field} en çok ${MAX_WORDS} kelime olabilir.`);
  return out;
}
const STOP = new Set(['ve', 'ile', 'icin', 'veya', 'olan', 'hizmet', 'hizmetleri', 'icerik', 'icerikleri', 'marka', 'sektoru', 'sektor', 'genel', 'diger', 'yeni']);

export function createIdeaScreen({ db, brands }) {
  const remember = db.prepare('INSERT OR IGNORE INTO source_titles (id, brand_id, source_id, title_key, title, url, summary, verdict, code, reason, idea_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const insIdea = db.prepare("INSERT INTO ideas (id, brand_id, title, description, category, format, favorite, source, review, created_at) VALUES (?, ?, ?, ?, 'guncel', 'post', 0, 'kaynak', 'bekliyor', ?)");

  // Bu özellikten önce gelen fikirler (çöptekiler dahil) hatırlananlara eklenir; sayımlara girmez (code: eski)
  function backfill() {
    const old = db.prepare("SELECT id, brand_id, title, created_at FROM ideas WHERE source = 'kaynak' AND id NOT IN (SELECT idea_id FROM source_titles WHERE idea_id IS NOT NULL)").all();
    for (const t of db.prepare("SELECT t.payload FROM trash t JOIN brands b ON b.id = t.brand_id WHERE t.kind = 'idea'").all()) {
      try { const { row } = JSON.parse(t.payload); if (row.source === 'kaynak') old.push(row); } catch { /* okunamayan çöp kaydı atlanır */ }
    }
    for (const r of old) remember.run(newId(), r.brand_id, null, titleKey(r.title), r.title, '', '', 'fikir', 'eski', '', r.id, r.created_at);
  }
  backfill();

  const rules = brandId => {
    const r = db.prepare('SELECT topics, blocked FROM idea_rules WHERE brand_id = ?').get(brandId);
    return r ? { topics: JSON.parse(r.topics), blocked: JSON.parse(r.blocked) } : { topics: [], blocked: [] };
  };
  const addIdea = (brandId, { title, summary, label }, t) => {
    const id = newId();
    insIdea.run(id, brandId, title.slice(0, 200), [summary, label ? `Kaynak: ${label}` : ''].filter(Boolean).join(' · ').slice(0, 1000), t);
    return id;
  };
  const suggestions = b => {
    const pillars = db.prepare('SELECT name FROM brand_pillars WHERE brand_id = ? ORDER BY sort').all(b.id).map(p => p.name);
    const words = `${b.sector || ''} ${pillars.join(' ')}`.split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3 && !STOP.has(fold(w))).map(w => w.toLocaleLowerCase('tr-TR'));
    return [...new Set(words)].slice(0, 12);
  };

  return {
    // Kaynağın sıradaki başlıklarını eler; uygun ilk başlık fikir olur (kaynak başına günde en çok bir)
    pick(src, candidates, t = now()) {
      const dayAgo = new Date(Date.now() - 864e5).toISOString();
      if (db.prepare("SELECT 1 FROM source_titles WHERE source_id = ? AND verdict = 'fikir' AND code = '' AND created_at >= ? LIMIT 1").get(src.id, dayAgo)) return 0;
      const known = new Set(db.prepare('SELECT title_key FROM source_titles WHERE brand_id = ?').all(src.brand_id).map(r => r.title_key));
      const existing = db.prepare('SELECT title FROM ideas WHERE brand_id = ?').all(src.brand_id).map(r => r.title);
      const { topics, blocked } = rules(src.brand_id);
      for (const it of candidates) {
        const key = titleKey(it.title);
        if (known.has(key)) continue;
        known.add(key);
        const no = screenTitle(it, { topics, blocked, existing });
        const ideaId = no ? null : addIdea(src.brand_id, { ...it, label: src.label }, t);
        remember.run(newId(), src.brand_id, src.id, key, it.title, it.url || '', it.summary || '', no ? 'elendi' : 'fikir', no ? no.code : '', no ? no.reason : '', ideaId, t);
        if (!no) return 1;
      }
      return 0;
    },

    get(brandId) {
      const b = brands.get(brandId);
      const rejected = db.prepare("SELECT t.id, t.title, t.url, t.reason, t.created_at, s.label FROM source_titles t LEFT JOIN brand_sources s ON s.id = t.source_id WHERE t.brand_id = ? AND t.verdict = 'elendi' ORDER BY t.created_at DESC, t.rowid DESC LIMIT 60").all(b.id)
        .map(r => ({ id: r.id, title: r.title, url: r.url, reason: r.reason, source: r.label || '', createdAt: r.created_at }));
      return {
        ...rules(b.id), suggestions: suggestions(b), rejected,
        rejectedCount: db.prepare("SELECT COUNT(*) AS n FROM source_titles WHERE brand_id = ? AND verdict = 'elendi'").get(b.id).n,
        pending: db.prepare("SELECT COUNT(*) AS n FROM ideas WHERE brand_id = ? AND review = 'bekliyor' AND archived = 0").get(b.id).n,
        sources: db.prepare('SELECT COUNT(*) AS n FROM brand_sources WHERE brand_id = ? AND enabled = 1').get(b.id).n
      };
    },

    // Kural değişince eski kuralla elenenler unutulur; sonraki taramada yeni kurala göre yeniden bakılır
    save(brandId, body = {}) {
      const b = brands.get(brandId);
      const topics = wordList(body.topics || [], 'Konu kelimeleri');
      const blocked = wordList(body.blocked || [], 'İstenmeyen kelimeler');
      db.prepare('INSERT INTO idea_rules (brand_id, topics, blocked, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(brand_id) DO UPDATE SET topics = excluded.topics, blocked = excluded.blocked, updated_at = excluded.updated_at')
        .run(b.id, JSON.stringify(topics), JSON.stringify(blocked), now());
      db.prepare("DELETE FROM source_titles WHERE brand_id = ? AND verdict = 'elendi' AND code IN ('konu', 'engel')").run(b.id);
      return this.get(b.id);
    },

    // Yanlış elenen başlık fikir olarak havuza girer
    restore(brandId, id) {
      const b = brands.get(brandId);
      const r = db.prepare("SELECT t.*, s.label FROM source_titles t LEFT JOIN brand_sources s ON s.id = t.source_id WHERE t.id = ? AND t.brand_id = ? AND t.verdict = 'elendi'").get(String(id), b.id);
      if (!r) throw notFound('Elenen başlık bulunamadı.');
      const ideaId = addIdea(b.id, r, now());
      db.prepare("UPDATE source_titles SET verdict = 'fikir', code = 'geri', reason = '', idea_id = ? WHERE id = ?").run(ideaId, r.id);
      return { ideaId };
    },

    // Ofisteki Fikirci: verilen andan beri gerçekten taranan kaynak, bulunan fikir ve elenen başlık
    report(since, scanning = new Set()) {
      const at = new Date(since || '');
      if (!since || Number.isNaN(at.getTime())) throw badRequest('Geçersiz başlangıç zamanı.');
      const from = at.toISOString();
      const list = brands.list().map(b => {
        const src = db.prepare("SELECT COUNT(*) AS total, SUM(last_fetched_at >= ?) AS seen, SUM(last_fetched_at >= ? AND last_error <> '') AS failed FROM brand_sources WHERE brand_id = ? AND enabled = 1").get(from, from, b.id);
        const n = db.prepare("SELECT SUM(verdict = 'fikir' AND code = '') AS found, SUM(verdict = 'elendi') AS rejected FROM source_titles WHERE brand_id = ? AND created_at >= ?").get(b.id, from);
        return { id: b.id, name: b.name, sources: src.total, scanned: src.seen || 0, failed: src.failed || 0, found: n.found || 0, rejected: n.rejected || 0 };
      });
      const sum = k => list.reduce((a, x) => a + x[k], 0);
      return { scanning: scanning.size > 0, sources: sum('sources'), scanned: sum('scanned'), failed: sum('failed'), found: sum('found'), rejected: sum('rejected'), brands: list.filter(x => x.found || x.rejected) };
    }
  };
}
