// Web sitesinden marka bilgisi okuma: ana sayfa ve önemli alt sayfalar (hakkımızda, hizmetler, ürünler, menü, iletişim,
// SSS…) indirilir, görünen metin, başlık, açıklama, iletişim ve sosyal medya bağlantıları çıkarılır. Yapay zekâ çağırmaz;
// metin sonra kimlik taslağına, bilgi kartlarına ve ilk içerik fikirlerine dönüşür.
// Güvenlik: yalnız http(s); yerel ağ, localhost ve özel IP adreslerine istek gönderilmez (yönlendirmeler de denetlenir);
// sayfa başına süre ve boyut sınırı vardır.
import dns from 'node:dns/promises';
import net from 'node:net';
import { badRequest } from '../lib/http.js';
import { loadHtml, visibleText, metaOf, readable } from '../lib/html.js';
import { decodeHtml } from './linkInfo.js';

const PAGE_TIMEOUT_MS = 10000;
const MAX_BYTES = 1500000;
const MAX_PAGES = 6; // ana sayfa + 5 alt sayfa
const MAX_TEXT = 20000;
// Önemli alt sayfalar: adres ya da bağlantı metninde geçen kelimeler (öncelik sırasıyla)
const KEYS = [/hakk|about|kurumsal|biz-kimiz|kimdir|hikaye|story/i, /hizmet|service|cozum|çözüm|solution/i, /urun|ürün|product|menu|menü|koleksiyon|collection/i, /iletisim|iletişim|contact|adres|subeler|şubeler/i, /sss|faq|sik-sorulan|sıkça/i, /fiyat|price|pricing|paket/i, /blog|haber|news|makale/i];
const SOCIAL = { instagram: /instagram\.com\//i, facebook: /facebook\.com\//i, linkedin: /linkedin\.com\//i, youtube: /youtube\.com\/|youtu\.be\//i, tiktok: /tiktok\.com\//i, x: /(?:twitter|x)\.com\//i };

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ccedil: 'ç', Ccedil: 'Ç', ouml: 'ö', Ouml: 'Ö', uuml: 'ü', Uuml: 'Ü', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', copy: '©', reg: '®', trade: '™' };
export const decode = s => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
  return ENTITIES[e] != null ? ENTITIES[e] : m;
});

// Görünen metin: betik, stil ve gizli bloklar atılır; başlık ve paragraflar satır olur (cheerio)
export function pageText(html) { return visibleText(String(html || '')); }

export function parsePage(html, baseUrl) {
  const $ = loadHtml(html);
  const title = $('title').first().text().replace(/\s+/g, ' ').trim();
  const links = [];
  $('a[href]').each((_, el) => {
    const href = String($(el).attr('href') || '').trim();
    if (!href) return;
    let url; try { url = new URL(href, baseUrl); } catch { return; }
    links.push({ url, text: $(el).text().replace(/\s+/g, ' ').trim().slice(0, 80), href });
  });
  return {
    title,
    description: metaOf($, /^(description|og:description)$/i),
    siteName: metaOf($, /^og:site_name$/i),
    themeColor: (metaOf($, /^theme-color$/i).match(/^#[0-9a-f]{6}$/i) || [''])[0].toLowerCase(),
    text: visibleText($),
    links
  };
}

// JSON-LD (schema.org) blokları: NewsArticle / BlogPosting / Article; @graph içindekiler de
function jsonLd($) {
  const out = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const v = JSON.parse(String($(el).text() || '').trim());
      const walk = x => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { out.push(x); if (x['@graph']) walk(x['@graph']); } };
      walk(v);
    } catch { /* bozuk blok atlanır */ }
  });
  return out;
}
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
const isoDay = v => { const t = Date.parse(String(v || '')); return Number.isFinite(t) ? new Date(t + 3 * 3600000).toISOString().slice(0, 10) : ''; };
// Başlıktaki " | Kurum Adı" / " - Kurum Adı" eki ayrılır
function splitTitle(t, site) {
  const m = String(t || '').match(/^(.{8,}?)\s+[|–—-]\s+([^|–—-]{2,80})$/);
  if (!m) return { title: t, org: '' };
  if (site && m[2].trim().toLowerCase() !== String(site).trim().toLowerCase() && !/üniversite|university|fakülte|enstitü|kolej|lise|okul|derne|vakf/i.test(m[2])) return { title: t, org: '' };
  return { title: m[1].trim(), org: m[2].trim() };
}
export function parseArticle(html, baseUrl) {
  const base = baseUrl instanceof URL ? baseUrl : new URL(String(baseUrl));
  const $ = loadHtml(html);
  const meta = re => metaOf($, re);
  const ld = jsonLd($);
  const art = ld.find(x => /Article|BlogPosting|NewsArticle|Report|Event/i.test([].concat(x['@type'] || []).join(' '))) || {};
  const orgLd = ld.find(x => /Organization|CollegeOrUniversity|EducationalOrganization/i.test([].concat(x['@type'] || []).join(' '))) || {};
  const pub = art.publisher && typeof art.publisher === 'object' ? art.publisher : orgLd;
  const h1 = $('h1').first().text();
  // Asıl metin: Readability menü, reklam ve alt bilgiyi ayırır; okunamazsa sayfanın görünen metni
  const rd = readable(html, base.href);
  const rawTitle = meta(/^(og:title|twitter:title)$/i) || art.headline || $('title').first().text() || h1 || (rd && rd.title) || '';
  const siteName = meta(/^(og:site_name|application-name)$/i) || (pub && pub.name) || (rd && rd.siteName) || '';
  const st = splitTitle(String(rawTitle).replace(/\s+/g, ' ').trim(), siteName);
  const abs = u => { try { const x = new URL(String(u || ''), base); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
  const ldImg = v => (typeof v === 'string' ? v : Array.isArray(v) ? ldImg(v[0]) : v && (v.url || v.contentUrl)) || '';
  const image = abs(meta(/^(og:image|og:image:secure_url|twitter:image|twitter:image:src)$/i) || ldImg(art.image));
  const logoLd = pub && pub.logo ? ldImg(pub.logo) : '';
  const icon = (() => {
    const pick = re => { let href = ''; $('link[rel][href]').each((_, el) => { const h = $(el).attr('href'); if (!href && re.test($(el).attr('rel')) && !/\.svg(\?|$)/i.test(h)) href = h; }); return href; };
    return pick(/apple-touch-icon/i) || pick(/^(shortcut )?icon$/i);
  })();
  const timeTag = $('time[datetime]').first().attr('datetime');
  const date = isoDay(meta(/^(article:published_time|og:published_time|date|pubdate|publishdate|dc\.date|datePublished)$/i) || art.datePublished || art.startDate || timeTag || (rd && rd.publishedTime));
  const text = rd ? rd.text : visibleText($);
  const description = meta(/^(og:description|description|twitter:description)$/i) || art.description || (rd && rd.excerpt) || '';
  // Kurum adı: site adı, başlık eki ya da alan adı (ör. itu.edu.tr → İTÜ yazılamaz; alan adı olduğu gibi kalır)
  const org = clip(siteName || st.org || (pub && pub.name) || base.hostname.replace(/^www\./, ''), 80);
  return {
    url: base.href, org, host: base.hostname.replace(/^www\./, ''),
    title: clip(st.title || h1, 200), description: clip(description, 400),
    date, image, logo: abs(logoLd || icon),
    text: clip(text, 1200)
  };
}

const privateV4 = ip => { const [a, b] = ip.split('.').map(Number); return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224; };
const privateIp = ip => (net.isIPv4(ip) ? privateV4(ip) : /^(::1?|f[cd]|fe[89ab]|::ffff:(?:0|10|127|169\.254|172\.(?:1[6-9]|2\d|3[01])|192\.168)\.)/i.test(ip) || /^::ffff:/i.test(ip) && privateV4(ip.slice(7)));

export function createSiteReader({ fetchImpl = fetch, lookup = (h) => dns.lookup(h, { all: true }), allowPrivate = false } = {}) {
  async function checkHost(url) {
    if (!/^https?:$/.test(url.protocol)) throw badRequest('Yalnız http ve https adresleri okunabilir.');
    if (allowPrivate) return;
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (/^localhost$|\.local$|\.internal$/i.test(host)) throw badRequest('Yerel ağ adresleri okunamaz.');
    const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host).catch(() => { throw badRequest(`"${host}" adresi bulunamadı. Adresi kontrol et.`); });
    if (!addrs.length || addrs.some(a => privateIp(a.address))) throw badRequest('Yerel ağ adresleri okunamaz.');
  }

  // Yönlendirmeler elle izlenir: her adımda adres yeniden denetlenir
  async function fetchPage(start) {
    let url = start;
    for (let hop = 0; hop < 4; hop++) {
      await checkHost(url);
      let res;
      try {
        res = await fetchImpl(url.href, { redirect: 'manual', signal: AbortSignal.timeout(PAGE_TIMEOUT_MS), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ZanvasBot/1.0)', Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'tr,en;q=0.8' } });
      } catch (err) {
        throw badRequest(err && err.name === 'TimeoutError' ? 'Site 10 saniye içinde yanıt vermedi.' : 'Siteye bağlanılamadı. Adresi kontrol et.');
      }
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { url = new URL(res.headers.get('location'), url); continue; }
      if (!res.ok) throw badRequest(`Site sayfayı vermedi (${res.status}).`);
      if (!/html|xml|text\/plain/i.test(res.headers.get('content-type') || 'text/html')) throw badRequest('Bu adres bir web sayfası değil.');
      const chunks = []; let size = 0;
      for await (const c of res.body) { size += c.length; if (size > MAX_BYTES) break; chunks.push(c); }
      return { url, html: Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8') };
    }
    throw badRequest('Site çok fazla yönlendirme yaptı.');
  }

  // Bağlantı kontrolü: HTTP hata kodu istisna değildir, sonuç olarak döner. Dosyaların içeriği indirilmez.
  async function probe(raw) {
    let url = new URL(String(raw));
    for (let hop = 0; hop < 6; hop++) {
      await checkHost(url);
      try {
        const res = await fetchImpl(url.href, { redirect: 'manual', signal: AbortSignal.timeout(PAGE_TIMEOUT_MS), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ZanvasBot/1.0)', Accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8', 'Accept-Language': 'tr,en;q=0.8' } });
        const drop = () => { if (res.body) res.body.cancel().catch(() => {}); };
        const type = String(res.headers.get('content-type') || 'text/html').toLowerCase();
        const next = res.status >= 300 && res.status < 400 && res.headers.get('location');
        if (next) { drop(); url = new URL(next, url); continue; }
        const out = { status: res.status, url: url.href, mime: type.split(';')[0].trim(), disposition: res.headers.get('content-disposition') || '', html: '' };
        if (!res.ok || !/html/.test(type)) { drop(); return out; }
        const chunks = []; let size = 0;
        for await (const c of res.body || []) { chunks.push(Buffer.from(c)); size += c.length; if (size > MAX_BYTES) break; }
        return { ...out, html: decodeHtml(Buffer.concat(chunks), type) };
      } catch (err) {
        throw badRequest(err && err.name === 'TimeoutError' ? 'Site 10 saniye içinde yanıt vermedi.' : 'Siteye bağlanılamadı.');
      }
    }
    throw badRequest('Site çok fazla yönlendirme yaptı.');
  }

  // Görsel indirme: adres her yönlendirmede denetlenir; yalnız JPEG / PNG / WebP, boyut sınırlı
  async function fetchImage(raw, max = 10 * 1024 * 1024) {
    let url = raw instanceof URL ? raw : new URL(String(raw));
    for (let hop = 0; hop < 4; hop++) {
      await checkHost(url);
      let res;
      try { res = await fetchImpl(url.href, { redirect: 'manual', signal: AbortSignal.timeout(PAGE_TIMEOUT_MS), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ZanvasBot/1.0)', Accept: 'image/webp,image/png,image/jpeg' } }); } catch { throw badRequest('Görsel indirilemedi.'); }
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { url = new URL(res.headers.get('location'), url); continue; }
      if (!res.ok) throw badRequest(`Site görseli vermedi (${res.status}).`);
      const mime = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw badRequest('Bu dosya desteklenen bir görsel değil.');
      const chunks = []; let size = 0;
      for await (const c of res.body) { size += c.length; if (size > max) throw badRequest('Görsel çok büyük.'); chunks.push(Buffer.from(c)); }
      return { buffer: Buffer.concat(chunks), mime };
    }
    throw badRequest('Site çok fazla yönlendirme yaptı.');
  }

  // Haber / blog yazısı: başlık, özet, kurum adı, kapak görseli ve yayın tarihi (Open Graph, JSON-LD, <time>). Yapay zekâ yok.
  async function article(raw) {
    const input = String(raw || '').trim();
    if (!input) throw badRequest('Haberin adresini yapıştır.');
    let start;
    try { start = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : 'https://' + input); } catch { throw badRequest('Geçerli bir adres yapıştır (ör. https://universite.edu.tr/haber/...).'); }
    const pg = await fetchPage(start);
    return parseArticle(pg.html, pg.url);
  }

  return {
    fetchImage,
    probe,
    article,
    // Sitenin görselleri: ana sayfa ve önemli alt sayfalardaki <img> ve paylaşım (og:image) görselleri. Simge, izleme
    // pikseli ve SVG alınmaz; adresler yinelenmez
    async images(raw) {
      const input = String(raw || '').trim();
      if (!input) throw badRequest('Web sitesi adresini yaz.');
      let start;
      try { start = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : 'https://' + input); } catch { throw badRequest('Geçerli bir web sitesi adresi yaz (ör. ornek.com).'); }
      const home = await fetchPage(start);
      const p0 = parsePage(home.html, home.url);
      const host = home.url.hostname.replace(/^www\./, '');
      const same = l => l.url.hostname.replace(/^www\./, '') === host && /^https?:$/.test(l.url.protocol) && !/\.(pdf|jpe?g|png|gif|webp|zip|mp4|docx?|xlsx?)$/i.test(l.url.pathname);
      const picked = []; const seenP = new Set([home.url.origin + home.url.pathname.replace(/\/$/, '')]);
      for (const re of KEYS) {
        const l = p0.links.find(x => same(x) && (re.test(decodeURIComponent(x.url.pathname)) || re.test(x.text)) && !seenP.has(x.url.origin + x.url.pathname.replace(/\/$/, '')));
        if (l) { seenP.add(l.url.origin + l.url.pathname.replace(/\/$/, '')); picked.push(l.url); }
        if (picked.length >= MAX_PAGES - 1) break;
      }
      const pages = [home, ...(await Promise.all(picked.map(u => fetchPage(u).catch(() => null)))).filter(Boolean)];
      const out = []; const seen = new Set();
      const add = (src, base, alt, w, h) => {
        if (!src || /^data:/i.test(src)) return;
        let u; try { u = new URL(String(src).trim(), base); } catch { return; }
        if (!/^https?:$/.test(u.protocol) || /\.(svg|gif|ico)(\?|$)/i.test(u.pathname)) return;
        if (/sprite|favicon|pixel|spacer|loader|placeholder|1x1|emoji|avatar-default/i.test(u.pathname)) return;
        if ((w && w < 200) || (h && h < 200)) return;
        const key = u.origin + u.pathname;
        if (seen.has(key)) return;
        seen.add(key); out.push({ url: u.href, alt: String(alt || '').replace(/\s+/g, ' ').trim().slice(0, 80) });
      };
      for (const pg of pages) {
        const $ = loadHtml(pg.html);
        $('meta').each((_, el) => { if (/^(og:image|twitter:image)(:src|:secure_url)?$/i.test($(el).attr('property') || $(el).attr('name') || '')) add($(el).attr('content'), pg.url, ''); });
        $('img').each((_, el) => {
          const a = k => String($(el).attr(k) || '');
          // srcset varsa en geniş sürüm; tembel yüklenen görsellerde data-src
          const set = a('srcset') || a('data-srcset');
          const best = set ? set.split(',').map(x => x.trim().split(/\s+/)).map(([u, d]) => ({ u, n: parseFloat(d) || 0 })).sort((x, y) => y.n - x.n)[0] : null;
          add((best && best.u) || a('data-src') || a('data-lazy-src') || a('src'), pg.url, a('alt'), Number(a('width')) || 0, Number(a('height')) || 0);
        });
        if (out.length >= 80) break;
      }
      return { url: home.url.href, pages: pages.length, items: out.slice(0, 80) };
    },
    async read(raw) {
      const input = String(raw || '').trim();
      if (!input) throw badRequest('Web sitesi adresini yaz.');
      let start;
      try { start = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : 'https://' + input); } catch { throw badRequest('Geçerli bir web sitesi adresi yaz (ör. ornek.com).'); }
      const home = await fetchPage(start);
      const p0 = parsePage(home.html, home.url);
      const host = home.url.hostname.replace(/^www\./, '');
      const same = l => l.url.hostname.replace(/^www\./, '') === host && /^https?:$/.test(l.url.protocol) && !/\.(pdf|jpe?g|png|gif|webp|zip|mp4|docx?|xlsx?)$/i.test(l.url.pathname);
      // Alt sayfalar: anahtar kelime sırasıyla, her gruptan en fazla bir sayfa
      const picked = []; const seen = new Set([home.url.origin + home.url.pathname.replace(/\/$/, '')]);
      for (const re of KEYS) {
        const l = p0.links.find(x => same(x) && (re.test(decodeURIComponent(x.url.pathname)) || re.test(x.text)) && !seen.has(x.url.origin + x.url.pathname.replace(/\/$/, '')));
        if (l) { seen.add(l.url.origin + l.url.pathname.replace(/\/$/, '')); picked.push(l.url); }
        if (picked.length >= MAX_PAGES - 1) break;
      }
      const pages = [{ url: home.url.href, title: p0.title, text: p0.text, links: p0.links }];
      const rest = await Promise.all(picked.map(u => fetchPage(u).then(r => { const p = parsePage(r.html, r.url); return { url: r.url.href, title: p.title, text: p.text, links: p.links }; }).catch(() => null)));
      for (const p of rest) if (p && p.text) pages.push(p);
      // İletişim ve sosyal medya: bütün sayfaların bağlantılarından ve metninden
      const allLinks = pages.flatMap(p => p.links);
      const allText = pages.map(p => p.text).join('\n');
      const emails = [...new Set([...allLinks.filter(l => /^mailto:/i.test(l.href)).map(l => l.href.slice(7).split('?')[0]), ...(allText.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || [])].map(e => e.toLowerCase()).filter(e => !/\.(png|jpe?g|webp|gif)$/.test(e)))].slice(0, 3);
      const phones = [...new Set(allLinks.filter(l => /^tel:/i.test(l.href)).map(l => l.href.slice(4).replace(/[^\d+]/g, '')).filter(x => x.length >= 7))].slice(0, 3);
      const socials = {};
      for (const l of allLinks) for (const [k, re] of Object.entries(SOCIAL)) if (!socials[k] && re.test(l.url.href) && !/\/(share|sharer|intent)/i.test(l.url.pathname)) socials[k] = l.url.href.split('?')[0];
      // Metin: her sayfa başlığıyla; toplam sınırı aşmayacak biçimde
      let text = [p0.siteName && `Site adı: ${p0.siteName}`, p0.description && `Site açıklaması: ${p0.description}`].filter(Boolean).join('\n');
      const per = Math.floor((MAX_TEXT - text.length) / pages.length);
      for (const p of pages) text += `\n\n=== ${p.title || p.url} (${p.url}) ===\n${p.text.slice(0, Math.max(per, 1500))}`;
      return {
        url: home.url.href, title: p0.title, siteName: p0.siteName, description: p0.description, themeColor: p0.themeColor,
        pages: pages.map(p => ({ url: p.url, title: p.title })),
        contacts: { emails, phones, socials },
        text: text.trim().slice(0, MAX_TEXT),
        ...( /<(?:rss|feed)\b/i.test(home.html) ? { rawXml: home.html } : {} )
      };
    },
    // Sektör kaynağı okuma: varsa RSS/Atom beslemesini otomatik bulur, yoksa ana sayfa HTML'ini döndürür
    async readSource(raw) {
      const input = String(raw || '').trim();
      if (!input) throw badRequest('Web sitesi adresini yaz.');
      let start;
      try { start = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : 'https://' + input); } catch { throw badRequest('Geçerli bir web sitesi adresi yaz (ör. ornek.com).'); }
      const home = await fetchPage(start);
      if (/<(?:rss|feed)\b/i.test(home.html)) {
        return { url: home.url.href, rawXml: home.html, html: '' };
      }
      // Sayfa içindeki <link rel="alternate" type="application/rss+xml|atom+xml"> etiketinden besleme bul
      const $h = loadHtml(home.html);
      const feeds = $h('link[href]').toArray().map(el => ({ type: String($h(el).attr('type') || ''), rel: String($h(el).attr('rel') || ''), href: String($h(el).attr('href') || '') }));
      for (const { type, rel, href } of feeds) {
        if (href && (/rss|atom/i.test(type) || (/alternate/i.test(rel) && /(rss|atom|feed)/i.test(href)))) {
          try {
            const feedUrl = new URL(href, home.url);
            const feedRes = await fetchPage(feedUrl);
            if (/<(?:rss|feed)\b/i.test(feedRes.html)) {
              return { url: home.url.href, feedUrl: feedRes.url.href, rawXml: feedRes.html, html: home.html };
            }
          } catch { /* besleme alınamazsa HTML ile devam et */ }
        }
      }
      return { url: home.url.href, html: home.html, text: pageText(home.html) };
    },
    // Tek bir makale/haber sayfasının ana metnini hızlıca okur (alt sayfa taraması yapmaz)
    async readArticle(raw) {
      const input = String(raw || '').trim();
      if (!input) throw badRequest('Adres yaz.');
      let start;
      try { start = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : 'https://' + input); } catch { throw badRequest('Geçerli bir adres yaz.'); }
      const page = await fetchPage(start);
      // Önce Readability (asıl metin); okunamazsa <article> / <main> bloğu, o da yoksa bütün sayfa
      const rd = readable(page.html, page.url.href);
      if (rd) return { url: page.url.href, title: parsePage(page.html, page.url).title || rd.title, text: rd.text.slice(0, 3500) };
      const $ = loadHtml(page.html);
      $('script,style,noscript,svg,template,iframe,canvas,form,nav,header,footer,aside').remove();
      const block = $('article').first().length ? $('article').first() : $('main').first().length ? $('main').first() : null;
      const bodyText = block ? visibleText(loadHtml(`<body>${block.html()}</body>`)) : visibleText($);
      const fallback = bodyText.length >= 120 ? bodyText : visibleText($);
      return { url: page.url.href, title: parsePage(page.html, page.url).title, text: fallback.slice(0, 3500) };
    }
  };
}
