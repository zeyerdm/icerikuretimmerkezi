// Bağlantı bilgisi: yapıştırılan metinden adresleri ayırır, aynı adresi tanır, sayfanın başlığını ve yayın tarihini okur.
// Yapay zekâ yok, ağa çıkmaz. Emin olunmayan tarih boş bırakılır: "03/04/2025" gün mü ay mı belli olmadığı için okunmaz.
import { loadHtml, metaOf } from '../lib/html.js';

const clean = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : t; };

// --- Adres ---
const TRACK = /^(?:utm_\w+|fbclid|gclid|dclid|msclkid|yclid|igshid?|mc_[ce]id|_ga|_gl|ref_src|ref_url|si|spm|cmpid|_hs\w+|mkt_tok)$/i;
// Aynı sayfayı gösteren adresler aynı anahtara iner: http/https, www, sondaki /, #bölüm, izleme ekleri ve sıra farkı sayılmaz
export function linkKey(url) {
  const u = new URL(url);
  const q = [...u.searchParams].filter(([k]) => !TRACK.test(k)).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).sort().join('&');
  let path = u.pathname.replace(/\/{2,}/g, '/').replace(/\/(?:index|default)\.(?:html?|php|aspx?)$/i, '/').replace(/\/+$/, '');
  try { path = encodeURI(decodeURI(path)); } catch { /* bozuk kodlama olduğu gibi kalır */ }
  // Tek sayfalık uygulamalarda "#/yol" sayfanın kendisidir
  const hash = /^#!?\//.test(u.hash) ? u.hash : '';
  const port = u.port ? `:${u.port}` : '';
  return `${u.hostname.toLowerCase().replace(/^www\./, '')}${port}${path}${q ? `?${q}` : ''}${hash}`;
}
export function toUrl(raw) {
  const s = String(raw || '').trim();
  let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || !/\.[a-z0-9-]{2,}$|^\[|^localhost$/i.test(u.hostname)) return null;
  return u;
}

const FIND = /https?:\/\/[^\s<>"“”|]+|(?<![\w@./-])www\.[^\s<>"“”|]+|(?<![\w@./-])(?:[a-z0-9-]+\.)+(?:com|net|org|edu|gov|info|dev|app|blog|io|co|ai|tr|de|uk|eu|fr)(?:\/[^\s<>"“”|]*)?(?![\w@.-])/gi;
// Cümle sonu noktalaması ve açılmamış parantez adrese dahil değildir
function trimUrl(s) {
  let u = s;
  for (;;) {
    const c = u.at(-1);
    if (/[.,;:!?'’*_\]}]/.test(c || '')) u = u.slice(0, -1);
    else if (c === ')' && u.split(')').length > u.split('(').length) u = u.slice(0, -1);
    else return u;
  }
}

// Metindeki adresler. Satırda tek adres varsa kalan yazı başlık ve tarih için ipucudur: "Makale adı - 5 Ocak 2025 - https://…"
export function parseLinks(input) {
  const out = [];
  for (const line of String(input || '').normalize('NFC').split(/\r?\n/)) {
    const md = [];
    let rest = line.replace(/\[([^\]]{1,300})\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)\)/gi, (_, t, u) => { md.push({ raw: u, title: t }); return ' '; });
    const found = [];
    rest = rest.replace(FIND, m => { const u = trimUrl(m); found.push({ raw: u, title: '' }); return ` \u0000 ${m.slice(u.length)}`; });
    const all = [...md, ...found];
    if (found.length === 1 && !md.length) {
      const hint = rest.replace(/\u0000/g, ' ').replace(/\s+/g, ' ').trim();
      const d = textDate(hint);
      found[0].date = d.date;
      const t = (d.date ? `${hint.slice(0, d.at)} ${hint.slice(d.at + d.text.length)}` : hint).replace(/\(\s*\)|\[\s*\]/g, ' ').replace(/\s+/g, ' ').replace(/^(?:\d{1,3}[.)]\s+|[\s\-–—•*·|:,;.]+)+|[\s\-–—•*·|:,;(]+$/g, '').trim();
      if (/\p{L}{3}/u.test(t) && t.length <= 200) found[0].title = t;
    }
    for (const x of all) {
      const u = toUrl(x.raw);
      if (u && u.href.length <= 2000) out.push({ url: u.href, key: linkKey(u.href), title: clean(x.title, 200), date: x.date || '' });
    }
  }
  return out;
}

// --- Tarih ---
const MONTHS = { ocak: 1, şubat: 2, mart: 3, nisan: 4, mayıs: 5, haziran: 6, temmuz: 7, ağustos: 8, eylül: 9, ekim: 10, kasım: 11, aralık: 12, subat: 2, mayis: 5, agustos: 8, eylul: 9, kasim: 11, aralik: 12, january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12, jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MON = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const lower = s => String(s).toLocaleLowerCase('tr-TR');
const month = w => MONTHS[lower(w)] || MONTHS[String(w).toLowerCase()];
// Geçerli ve akla yatkın gün: 1990'dan yarına kadar (saat farkı için bir gün pay)
export function realDay(y, m, d, today = new Date()) {
  const t = Date.UTC(y, m - 1, d); const x = new Date(t);
  if (!(y >= 1990) || x.getUTCMonth() !== m - 1 || x.getUTCDate() !== d || t > today.getTime() + 864e5) return '';
  return x.toISOString().slice(0, 10);
}
const TEXT_DATES = [
  [new RegExp(`(?<![\\d.])(\\d{1,2})\\.?\\s+(${MON})\\.?,?\\s+((?:19|20)\\d\\d)(?!\\d)`, 'iu'), m => [m[3], month(m[2]), m[1]]],
  [new RegExp(`(?<!\\p{L})(${MON})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+((?:19|20)\\d\\d)(?!\\d)`, 'iu'), m => [m[3], month(m[1]), m[2]]],
  [/(?<![\d/-])((?:19|20)\d\d)-(\d{1,2})-(\d{1,2})(?!\d)/, m => [m[1], m[2], m[3]]],
  [/(?<![\d.])(\d{1,2})\.(\d{1,2})\.((?:19|20)\d\d)(?!\d|\.\d)/, m => [m[3], m[2], m[1]]],
  // Eğik çizgide gün/ay sırası ülkeye göre değişir; yalnız biri 12'den büyükse bellidir
  [/(?<![\d/])(\d{1,2})\/(\d{1,2})\/((?:19|20)\d\d)(?!\d)/, m => (Number(m[1]) > 12 || m[1] === m[2] ? [m[3], m[2], m[1]] : Number(m[2]) > 12 ? [m[3], m[1], m[2]] : null)]
];
export function textDate(s) {
  let best = null; const src = String(s || '').replace(/İ/g, 'i');
  for (const [re, fn] of TEXT_DATES) {
    const m = re.exec(src); const p = m && fn(m); const date = p && realDay(...p.map(Number));
    if (date && (!best || m.index < best.at)) best = { date, text: m[0], at: m.index };
  }
  return best || { date: '', text: '', at: -1 };
}
// Makine tarihi: ISO'da yayıncının kendi yerel günü alınır, saat dilimine çevrilmez
function metaDate(v) {
  const s = String(v || '').trim();
  const iso = /^(\d{4})-?(\d{2})-?(\d{2})(?!\d)/.exec(s);
  return iso ? realDay(Number(iso[1]), Number(iso[2]), Number(iso[3])) : textDate(s).date;
}
export function urlDate(url) {
  const m = /\/((?:19|20)\d\d)[/-](\d{1,2})[/-](\d{1,2})(?=[/_-]|$)/.exec(new URL(url).pathname);
  return m ? realDay(Number(m[1]), Number(m[2]), Number(m[3])) : '';
}

// --- Sayfa ---
const ARTICLE = /Article|BlogPosting|Report|WebPage/i;
function jsonLd($) {
  const out = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const walk = (x, depth) => { if (depth > 6) return; if (Array.isArray(x)) x.forEach(y => walk(y, depth + 1)); else if (x && typeof x === 'object') { out.push(x); walk(x['@graph'], depth + 1); walk(x.mainEntity, depth + 1); } };
    try { walk(JSON.parse(String($(el).text() || '').trim()), 0); } catch { /* bozuk blok atlanır */ }
  });
  const typed = out.filter(x => ARTICLE.test([].concat(x['@type'] || []).join(' ')));
  return typed.sort((a, b) => /WebPage/.test(a['@type']) - /WebPage/.test(b['@type']));
}
const LABELLED = new RegExp(`(?:yayın(?:lanma|lama|lanış)?(?: tarihi)?|yayımlan(?:ma|ış)(?: tarihi)?|eklenme(?: tarihi)?|tarih|published(?: on)?|posted(?: on)?|date)\\s*[:：]?\\s{0,3}([^\\n]{6,40})`, 'iu');
// Adın sonundaki " | Site adı" yalnız site adı biliniyorsa atılır; başlığın kendi tiresi korunur
function dropSite(title, names) {
  const m = /^(.{4,}?)\s+[|–—·»-]\s+([^|]{2,80})$/.exec(title);
  if (!m) return title;
  const norm = s => lower(s).replace(/[^\p{L}\d]/gu, '');
  const last = title.split(/\s+[|–—·»-]\s+/).at(-1);
  return names.some(n => n && norm(n) === norm(last)) ? title.slice(0, title.length - last.length).replace(/\s*[|–—·»-]\s*$/, '') : title;
}

export function pageInfo(html, url) {
  const $ = loadHtml(html);
  const meta = re => metaOf($, re);
  const ld = jsonLd($); const art = ld[0] || {};
  const host = new URL(url).hostname.replace(/^www\./, '');
  const site = clean(meta(/^(?:og:site_name|application-name)$/i), 80);
  const h1 = clean($('h1').first().text(), 200);
  const raw = clean(meta(/^og:title$/i) || (typeof art.headline === 'string' ? art.headline : '') || $('title').first().text() || h1 || meta(/^twitter:title$/i), 300);
  let title = clean(dropSite(raw, [site, host, host.split('.')[0]]), 200);
  // Başlık yalnız sitenin adıysa sayfanın kendi h1 başlığı daha açıklayıcıdır
  if (h1 && site && lower(title) === lower(site)) title = h1;

  let date = metaDate(meta(/^(?:article:published_time|og:published_time|og:article:published_time|datepublished|pubdate|publishdate|publish-date|parsely-pub-date|citation_publication_date|dcterms\.(?:issued|created)|dc\.date(?:\.issued)?|date)$/i));
  for (const x of ld) date ||= metaDate(x.datePublished);
  if (!date) $('[itemprop="datePublished"]').each((_, el) => { date ||= metaDate($(el).attr('datetime') || $(el).attr('content') || $(el).text()); });
  // Yan sütundaki başka haberlerin tarihi alınmasın: <time> yalnız sayfanın tek yazısının başında aranır
  if (!date) {
    const box = $('article').length === 1 ? $('article').first() : $('main').length && !$('article').length ? $('main').first() : null;
    const times = box ? box.find('time').toArray().filter(el => !$(el).closest('aside,footer,nav,[class*="comment" i],[class*="related" i]').length) : [];
    if (times.length) date = metaDate($(times[0]).attr('datetime') || $(times[0]).text());
  }
  if (!date) {
    const body = $('body').clone(); body.find('script,style,noscript,nav,footer,aside').remove(); body.find('p,div,li,span,time,h1,h2,h3,td,br').each((_, el) => { $(el).append('\n'); });
    const m = LABELLED.exec(body.text().slice(0, 6000).replace(/[^\S\n]+/g, ' ').replace(/\n+/g, ' '));
    if (m) { const d = textDate(m[1]); if (d.date && d.at < 14) date = d.date; }
  }
  let canonical = '';
  const href = $('link[rel="canonical"]').first().attr('href');
  // Kimi siteler her sayfada ana sayfayı gösterir; o durumda sayfanın kendi adresi geçerlidir
  if (href) { try { const c = new URL(href, url); if (/^https?:$/.test(c.protocol) && c.pathname.length > 1) canonical = c.href; } catch { /* bozuk adres atlanır */ } }
  return { title, date, site: site || host, canonical };
}

// Türkçe eski sayfalar windows-1254 olabilir: önce başlık bilgisi, sonra <meta charset>
export function decodeHtml(buffer, contentType = '') {
  const head = buffer.subarray(0, 2048).toString('latin1');
  const name = (/charset=["']?([\w-]+)/i.exec(contentType) || /<meta[^>]+charset=["']?([\w-]+)/i.exec(head) || [])[1] || 'utf-8';
  try { return new TextDecoder(name).decode(buffer); } catch { return buffer.toString('utf8'); }
}

export const FILE_KINDS = [['pdf', /application\/pdf/, /\.pdf$/i], ['belge', /officedocument|msword|ms-excel|ms-powerpoint|opendocument|rtf|csv/, /\.(?:docx?|xlsx?|pptx?|odt|ods|odp|rtf|csv)$/i], ['medya', /^(?:image|video|audio)\//, /\.(?:jpe?g|png|webp|gif|mp4|mov|mp3)$/i]];
export function fileTitle(url, disposition = '') {
  const star = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(disposition); const plain = /filename="?([^";]+)"?/i.exec(disposition);
  let name = (star && star[1]) || (plain && plain[1]) || new URL(url).pathname.split('/').pop() || '';
  try { name = decodeURIComponent(name); } catch { /* olduğu gibi */ }
  return clean(name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_+-]+/g, ' '), 200);
}
