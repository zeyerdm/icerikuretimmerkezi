// HTML okuma yardımcıları: cheerio (MIT) ile etiket / öznitelik okuma, Mozilla Readability (Apache-2.0) ile bir haber ya da
// blog sayfasının asıl metnini menü, reklam ve alt bilgiden ayırma. Readability'nin istediği DOM linkedom (ISC) ile kurulur;
// betik çalıştırılmaz, ağa çıkılmaz.
import { load } from 'cheerio';
import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';

// Aşırı iç içe HTML, cheerio'nun kullandığı domutils 3'ü kilitleyebilir ya da yığını taşırabilir (cheerio henüz düzeltilmiş
// domutils 4 ile çalışmıyor). Tarayıcılar gibi 512 düzeyden derini atılır; gezinme özyinelemesizdir.
export const MAX_DEPTH = 512;
export function loadHtml(html) {
  const $ = load(String(html || ''));
  const stack = [[$.root()[0], 0]];
  while (stack.length) {
    const [node, depth] = stack.pop();
    if (!node.children) continue;
    if (depth >= MAX_DEPTH) {
      node.children.length = 0;
      continue;
    }
    for (const child of node.children) stack.push([child, depth + 1]);
  }
  return $;
}

const BLOCK = 'br,p,h1,h2,h3,h4,h5,h6,li,div,section,article,tr,header,footer,td,blockquote,figcaption,dd,dt';
// Görünen metin: betik, stil ve gizli bloklar atılır; başlık ve paragraflar satır olur, yinelenen satırlar düşer
export function visibleText($root) {
  const $ = typeof $root === 'string' ? loadHtml($root) : $root;
  const body = $('body').length ? $('body').first().clone() : $.root().clone();
  body.find('script,style,noscript,svg,template,iframe,canvas,form,head').remove();
  body.find(BLOCK).each((_, el) => { $(el).append('\n'); });
  const seen = new Set();
  return body.text().split('\n').map(l => l.replace(/\s+/g, ' ').trim())
    .filter(l => l.length > 1 && !seen.has(l) && seen.add(l)).join('\n');
}

// <meta name|property="..."> içeriği: ilk eşleşen ad
export function metaOf($, re) {
  let out = '';
  $('meta').each((_, el) => {
    if (out) return;
    const k = $(el).attr('name') || $(el).attr('property') || $(el).attr('itemprop') || '';
    if (re.test(k)) out = String($(el).attr('content') || '').trim();
  });
  return out;
}

// Asıl metin (Readability). Okunamazsa null; çağıran eski yönteme döner.
export function readable(html, url) {
  try {
    const { document } = parseHTML(String(html || ''));
    if (url) { try { Object.defineProperty(document, 'baseURI', { value: String(url) }); } catch { /* salt okunur */ } }
    const r = new Readability(document, { charThreshold: 200, keepClasses: false }).parse();
    if (!r) return null;
    const text = String(r.textContent || '').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
    if (text.length < 80) return null;
    return { title: String(r.title || '').trim(), text, excerpt: String(r.excerpt || '').replace(/\s+/g, ' ').trim(), byline: String(r.byline || '').trim(), siteName: String(r.siteName || '').trim(), publishedTime: String(r.publishedTime || '') };
  } catch { return null; }
}
