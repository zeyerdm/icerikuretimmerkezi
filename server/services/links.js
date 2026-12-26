// Kaynaklar: kullanıcının elindeki bağlantı listesi. Adresler ayrılır, tekrarlar bulunur, sayfa açılıyor mu bakılır,
// başlık ve yayın tarihi sayfadan okunur. Yapay zekâ yok; özet çıkarılmaz, takvime kayıt açılmaz.
// (Düzenli taranan siteler ayrıdır: services/sources.js)
import { newId, now, text, badRequest, notFound } from '../lib/http.js';
import { transaction } from '../db.js';
import { parseLinks, linkKey, pageInfo, urlDate, fileTitle, FILE_KINDS } from './linkInfo.js';

const MAX_TEXT = 60000;
export const MAX_PASTE = 100;
export const MAX_LINKS = 500; // marka başına
export const MAX_CHECK = 5; // tek istekte; ekran listeyi parça parça gönderir
export const LINK_STATES = { '': 'Kontrol edilmedi', calisiyor: 'Açılıyor', tasindi: 'Başka adrese gidiyor', yok: 'Sayfa yok', engelli: 'Site kontrole izin vermedi', ulasilamadi: 'Ulaşılamadı' };
const day = v => { const s = String(v || '').trim(); if (!s) return ''; if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !(Date.parse(s) > 0) || new Date(s).toISOString().slice(0, 10) !== s) throw badRequest('Tarih geçersiz.'); return s; };
const titleKey = s => { const w = String(s || '').toLocaleLowerCase('tr-TR').replace(/[^\p{L}\d]+/gu, ' ').trim(); return w.split(' ').length >= 4 ? w : ''; };

export function createLinkService({ db, brands, siteReader }) {
  const toLink = r => ({ id: r.id, url: r.url, site: r.site, title: r.title, titleFrom: r.title_from, date: r.date, dateFrom: r.date_from, kind: r.kind, state: r.state, stateLabel: LINK_STATES[r.state] || r.state, note: r.note, finalUrl: r.final_url, checkedAt: r.checked_at, createdAt: r.created_at });
  const row = (brandId, id) => { const r = db.prepare('SELECT * FROM brand_links WHERE id = ? AND brand_id = ?').get(String(id), brandId); if (!r) throw notFound('Bağlantı bulunamadı.'); return r; };

  // Tekrar: adresleri farklı ama aynı sayfaya gidenler kesin; yalnız başlığı aynı olanlar "olabilir". Hiçbiri kendiliğinden silinmez.
  function withTwins(rows) {
    const first = new Map(); const titles = new Map();
    return rows.map(r => {
      const keys = [r.key, r.final_key].filter(Boolean); const t = titleKey(r.title);
      const same = keys.map(k => first.get(k)).find(Boolean); const like = !same && t ? titles.get(t) : null;
      const root = same || r;
      keys.forEach(k => { if (!first.has(k)) first.set(k, root); });
      if (t && !titles.has(t)) titles.set(t, r);
      const twin = same || like;
      return { ...toLink(r), twin: twin ? { id: twin.id, url: twin.url, sure: Boolean(same) } : null };
    });
  }
  const list = brandId => ({ links: withTwins(db.prepare('SELECT * FROM brand_links WHERE brand_id = ? ORDER BY created_at, rowid').all(brands.get(brandId).id)), max: MAX_LINKS });

  async function checkOne(brandId, id) {
    const r = row(brandId, id); const p = { state: '', note: '', kind: r.kind, final: '', key: '', title: '', titleFrom: '', date: '', dateFrom: '', site: '' };
    try {
      const res = await siteReader.probe(r.url);
      const moved = linkKey(res.url) !== r.key;
      const home = moved && new URL(res.url).pathname.length <= 1 && new URL(r.url).pathname.length > 1;
      p.final = moved ? res.url : '';
      if (res.status === 404 || res.status === 410) { p.state = 'yok'; p.note = `Site "sayfa bulunamadı" dedi (${res.status}).`; }
      else if ([401, 403, 405, 406, 429, 451].includes(res.status)) { p.state = 'engelli'; p.note = `Site otomatik kontrole izin vermedi (${res.status}). Tarayıcıda açılabilir.`; }
      else if (res.status >= 400) { p.state = 'ulasilamadi'; p.note = `Site hata verdi (${res.status}). Geçici olabilir.`; }
      else if (home) { p.state = 'yok'; p.note = 'Site bu sayfa yerine ana sayfayı açıyor; yazı kaldırılmış olabilir.'; }
      else {
        p.state = moved ? 'tasindi' : 'calisiyor'; p.key = linkKey(res.url);
        const file = FILE_KINDS.find(([, mime, ext]) => mime.test(res.mime) || (/octet-stream/.test(res.mime) && ext.test(new URL(res.url).pathname)));
        p.kind = file ? file[0] : 'sayfa';
        if (file) { p.title = fileTitle(res.url, res.disposition); p.titleFrom = 'dosya'; }
        else if (res.html) {
          const info = pageInfo(res.html, res.url);
          Object.assign(p, { title: info.title, titleFrom: 'sayfa', date: info.date, dateFrom: 'sayfa', site: info.site });
          if (info.canonical) p.key = linkKey(info.canonical);
        }
      }
    } catch (err) { p.state = 'ulasilamadi'; p.note = err && err.status === 400 ? err.message : 'Siteye bağlanılamadı.'; }
    if (!p.date) { p.date = urlDate(r.url); p.dateFrom = 'adres'; }
    // Kontrol sürerken kayıt silinmiş ya da elle düzeltilmiş olabilir: güncel hâline bakılır, elle yazılan korunur
    const cur = db.prepare('SELECT * FROM brand_links WHERE id = ? AND brand_id = ?').get(r.id, brandId);
    if (!cur) return null;
    const keepTitle = cur.title_from === 'elle' || !p.title || (p.titleFrom === 'dosya' && cur.title_from === 'liste');
    const keepDate = cur.date_from === 'elle' || !p.date || (p.dateFrom === 'adres' && cur.date);
    db.prepare('UPDATE brand_links SET state = ?, note = ?, kind = ?, final_url = ?, final_key = ?, site = ?, title = ?, title_from = ?, date = ?, date_from = ?, checked_at = ? WHERE id = ?')
      .run(p.state, p.note, p.kind, p.final, p.key || cur.final_key, p.site || cur.site, keepTitle ? cur.title : p.title, keepTitle ? cur.title_from : p.titleFrom, keepDate ? cur.date : p.date, keepDate ? cur.date_from : p.dateFrom, now(), cur.id);
    return cur.id;
  }

  return {
    list,
    add(brandId, { text: input } = {}) {
      const b = brands.get(brandId);
      const found = parseLinks(text(input, { field: 'Bağlantılar', max: MAX_TEXT, required: true }));
      if (!found.length) throw badRequest('Bu metinde bağlantı bulamadım. Adresleri https:// ile başlayacak biçimde yapıştır.');
      const have = new Set(db.prepare('SELECT key, final_key FROM brand_links WHERE brand_id = ?').all(b.id).flatMap(r => [r.key, r.final_key]).filter(Boolean));
      const seen = new Set(); const fresh = []; let repeated = 0; let known = 0;
      for (const l of found) {
        if (seen.has(l.key)) { repeated++; continue; }
        seen.add(l.key);
        if (have.has(l.key)) known++; else fresh.push(l);
      }
      if (fresh.length > MAX_PASTE) throw badRequest(`Bir seferde en çok ${MAX_PASTE} yeni bağlantı eklenebilir; bu metinde ${fresh.length} tane var. Listeyi bölerek ekle.`);
      const total = db.prepare('SELECT COUNT(*) AS n FROM brand_links WHERE brand_id = ?').get(b.id).n;
      if (total + fresh.length > MAX_LINKS) throw badRequest(`Bir markada en çok ${MAX_LINKS} bağlantı tutulur; şu an ${total} tane var.`);
      const t = now(); const ids = [];
      const ins = db.prepare('INSERT INTO brand_links (id, brand_id, url, key, site, title, title_from, date, date_from, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      transaction(db, () => fresh.forEach(l => {
        const id = newId(); const inUrl = l.date ? '' : urlDate(l.url);
        ins.run(id, b.id, l.url, l.key, new URL(l.url).hostname.replace(/^www\./, ''), l.title, l.title ? 'liste' : '', l.date || inUrl, l.date ? 'liste' : inUrl ? 'adres' : '', t);
        ids.push(id);
      }));
      return { ids, added: ids.length, repeated, known, ...list(b.id) };
    },
    // Aynı siteye aynı anda birden çok istek gönderilmez; farklı siteler birlikte denetlenir
    async check(brandId, { ids } = {}) {
      const b = brands.get(brandId);
      if (!Array.isArray(ids) || !ids.length) throw badRequest('Kontrol edilecek bağlantı seçilmedi.');
      if (ids.length > MAX_CHECK) throw badRequest(`Tek istekte en çok ${MAX_CHECK} bağlantı kontrol edilir.`);
      const get = db.prepare('SELECT id, url FROM brand_links WHERE id = ? AND brand_id = ?');
      const hosts = new Map();
      for (const r of [...new Set(ids.map(String))].map(id => get.get(id, b.id)).filter(Boolean)) { const h = new URL(r.url).hostname; hosts.set(h, [...(hosts.get(h) || []), r.id]); }
      let checked = 0;
      await Promise.all([...hosts.values()].map(async group => { for (const id of group) if (await checkOne(b.id, id)) checked++; }));
      return { checked, ...list(b.id) };
    },
    update(brandId, id, body = {}) {
      const b = brands.get(brandId); const r = row(b.id, id);
      const title = body.title === undefined ? r.title : text(body.title, { field: 'Başlık', max: 200 });
      const date = body.date === undefined ? r.date : day(body.date);
      // Boşaltılan alan "elle" sayılmaz: sonraki kontrolde sayfadan yeniden okunur
      db.prepare('UPDATE brand_links SET title = ?, title_from = ?, date = ?, date_from = ? WHERE id = ?')
        .run(title, title === r.title ? r.title_from : title ? 'elle' : '', date, date === r.date ? r.date_from : date ? 'elle' : '', r.id);
      return list(b.id);
    },
    remove(brandId, id) { const b = brands.get(brandId); db.prepare('DELETE FROM brand_links WHERE id = ?').run(row(b.id, id).id); }
  };
}
