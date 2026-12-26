// Post stüdyosu çizimi: aynı slayt verisinden hem editör önizlemesi hem PNG dışa aktarma.
// Metin kutuları genişliğe göre satırlara bölünür; görseller oranı korunarak kutuya sığdırılır.
import { loadFonts } from './ui.js';
import { qrMatrix, drawQr } from './qr.js';

const qrCache = new Map();
function qrOf(text) { if (!qrCache.has(text)) { try { qrCache.set(text, qrMatrix(text)); } catch { qrCache.set(text, null); } } return qrCache.get(text); }

const imageCache = new Map();
export function loadImage(src) {
  if (!imageCache.has(src)) {
    imageCache.set(src, new Promise(resolve => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    }));
  }
  return imageCache.get(src);
}

// Vektör öğe: tek renkli öğe "recolor" ise istenen renge boyanır; çizim boyutu SVG'ye yazılır (keskin kalsın)
export function vectorUrl(l) {
  let svg = String(l.svg || '');
  if (l.color) {
    svg = svg.replace(/currentColor/g, l.color);
    if (l.recolor) svg = svg.replace(/(fill|stroke)="#(?:000|000000|2D2A32|1b1f3b)"/gi, `$1="${l.color}"`);
  }
  const w = Math.max(8, Math.round(l.w)); const h = Math.max(8, Math.round(l.h));
  svg = svg.replace(/<svg\b([^>]*)>/, (m, a) => `<svg${a.replace(/\s(width|height)="[^"]*"/g, '')} width="${w}" height="${h}" preserveAspectRatio="${l.fit === 'stretch' ? 'none' : `xMidYMid ${l.fit === 'cover' ? 'slice' : 'meet'}`}">`);
  if (!/xmlns=/.test(svg)) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export async function prepareSlide(slide) {
  const fonts = [...new Set(slide.layers.filter(l => l.type === 'text').map(l => l.font))];
  await loadFonts(fonts);
  try { // Kullanılan bütün kalınlıklar beklenir; yoksa ilk çizim ve indirilen görsel yedek yazı tipiyle çıkar
    await Promise.all(fonts.flatMap(f => [...new Set([400, 700, ...slide.layers.filter(l => l.type === 'text' && l.font === f).map(l => l.weight || 700)])].map(w => document.fonts.load(`${w} 40px "${f}"`, 'AaZz ğüşıöç ĞÜŞİÖÇ 0123')))); } catch { /* yedek yazı tipi */ }
  await Promise.all([...slide.layers.filter(l => l.type === 'image').map(l => loadImage(l.src)), ...slide.layers.filter(l => l.type === 'vector').map(l => loadImage(vectorUrl(l))), slide.bgImage ? loadImage(slide.bgImage.src) : null]);
}

export function wrapLines(ctx, text, width) {
  const out = [];
  String(text || '').split('\n').forEach(par => {
    const words = par.split(/\s+/).filter(Boolean);
    let line = '';
    words.forEach(w => {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > width && line) { out.push(line); line = w; } else line = test;
    });
    out.push(line);
  });
  return out;
}

// Çokgen şekiller: köşe noktaları kutunun sol üstüne göre (döndürme katmanın kendi ayarıyla yapılır)
export const POLY = {
  triangle: l => [[l.w / 2, 0], [l.w, l.h], [0, l.h]],
  star: l => Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5; const k = i % 2 ? 0.42 : 1; return [l.w / 2 + Math.cos(a) * k * l.w / 2, l.h / 2 + Math.sin(a) * k * l.h / 2]; }),
  // Sağa bakan ok: gövde kutu yüksekliğinin üçte biri, baş kutunun sağ ucunda
  arrow: l => { const hd = Math.min(l.w * 0.5, l.h * 1.1); const t = l.h * 0.34; const m = l.h / 2; return [[0, m - t / 2], [l.w - hd, m - t / 2], [l.w - hd, 0], [l.w, m], [l.w - hd, l.h], [l.w - hd, m + t / 2], [0, m + t / 2]]; }
};
const fontOf = l => `${l.italic ? 'italic ' : ''}${l.weight || 700} ${l.size}px "${l.font}", system-ui, sans-serif`;
// *vurgulu* kelimeler: yıldızlar basılmaz, vurgu rengi verildiyse o renkte çizilir
const shown = l => (l.upper ? String(l.text || '').toLocaleUpperCase('tr') : String(l.text || ''));
const plain = t => String(t || '').replace(/\*/g, '');
const lh = l => (l.lineHeight > 0 ? l.lineHeight : 1.2);
// Yazı tipi + harf aralığı (tarayıcı destekliyorsa) birlikte ayarlanır; ölçüm de buna göre olur
function setFont(ctx, l) {
  ctx.font = fontOf(l);
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${l.letterSpacing || 0}px`;
}
// Dış çizgi önce, dolgu sonra (çizgi harfin dışında kalsın)
function textRun(ctx, l, t, x, y, color) {
  if (l.strokeW > 0) { ctx.save(); ctx.shadowColor = 'transparent'; ctx.lineJoin = 'round'; ctx.lineWidth = l.strokeW * 2; ctx.strokeStyle = l.strokeColor || '#000000'; ctx.strokeText(t, x, y); ctx.restore(); }
  ctx.fillStyle = color;
  ctx.fillText(t, x, y);
  // Altı / üstü çizili: çizgi yazının rengiyle, satırın gerçek genişliği kadar çizilir
  if (l.underline || l.strike) {
    const w = ctx.measureText(t).width; const th = Math.max(2, Math.round(l.size * 0.06));
    const x0 = ctx.textAlign === 'center' ? x - w / 2 : ctx.textAlign === 'right' ? x - w : x;
    ctx.save(); ctx.shadowColor = 'transparent';
    if (l.underline) ctx.fillRect(x0, y + l.size * 0.96, w, th);
    if (l.strike) ctx.fillRect(x0, y + l.size * 0.5, w, th);
    ctx.restore();
  }
}

// Parça biçimi: yazının seçilen bölümü (spans: [{ s, e, color, italic, bold, underline }]) ve *yıldızlı* vurgu.
// Her kelime, biçimi değişen yerlerden parçalara ayrılır; satır kırma ve ölçüm parçaların kendi yazı tipiyle yapılır.
const isRich = l => (Array.isArray(l.spans) && l.spans.length > 0) || Boolean(l.highlight && String(l.text || '').includes('*'));
const segLayer = (l, st) => (st && (st.italic || st.bold || st.underline) ? Object.assign({}, l, st.italic ? { italic: true } : {}, st.bold ? { weight: (l.weight || 700) >= 700 ? 900 : 700 } : {}, st.underline ? { underline: true } : {}) : l);
function richLines(ctx, l) {
  const raw = shown(l); const sp = Array.isArray(l.spans) ? l.spans : [];
  const words = []; let on = false; let cur = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\n') { cur = null; words.push({ br: true }); continue; }
    if (/\s/.test(ch)) { cur = null; continue; }
    if (ch === '*') { on = !on; continue; }
    let st = null;
    for (const x of sp) if (i >= x.s && i < x.e) st = st ? Object.assign({}, st, x) : x;
    const k = (st ? `${st.color || ''}|${st.italic ? 1 : 0}${st.bold ? 1 : 0}${st.underline ? 1 : 0}` : '') + (on ? 'h' : '');
    if (!cur) { cur = { segs: [], w: 0 }; words.push(cur); }
    const last = cur.segs[cur.segs.length - 1];
    if (last && last.k === k) last.t += ch; else cur.segs.push({ t: ch, k, st, hl: on });
  }
  setFont(ctx, l);
  const space = ctx.measureText(' ').width;
  const lines = [{ words: [], w: 0 }];
  for (const wd of words) {
    if (wd.br) { lines.push({ words: [], w: 0 }); continue; }
    wd.segs.forEach(sg => { sg.l = segLayer(l, sg.st); setFont(ctx, sg.l); sg.w = ctx.measureText(sg.t).width; wd.w += sg.w; });
    const ln = lines[lines.length - 1];
    if (ln.words.length && ln.w + space + wd.w > l.w) lines.push({ words: [wd], w: wd.w });
    else { ln.w += (ln.words.length ? space : 0) + wd.w; ln.words.push(wd); }
  }
  setFont(ctx, l);
  return { lines, space };
}
function drawRich(ctx, l, x0) {
  const { lines, space } = richLines(ctx, l);
  lines.forEach((ln, i) => {
    let x = l.align === 'center' ? x0 - ln.w / 2 : l.align === 'right' ? x0 - ln.w : x0;
    ln.words.forEach((wd, j) => {
      if (j) x += space;
      wd.segs.forEach(sg => { setFont(ctx, sg.l); textRun(ctx, sg.l, sg.t, x, l.y + i * l.size * lh(l), (sg.st && sg.st.color) || (sg.hl && l.highlight) || l.color); x += sg.w; });
    });
  });
  setFont(ctx, l);
}
// Satır sayısı: biçimli yazıda parçaların gerçek genişliğiyle, düz yazıda eskisi gibi
const lineCount = (ctx, l) => { if (Array.isArray(l.spans) && l.spans.length) return richLines(ctx, l).lines.length; setFont(ctx, l); return wrapLines(ctx, plain(shown(l)), l.w).length; };

// Şablon kutusu (maxH): uzun metin kutuya sığana kadar yazı küçültülür (okunurluk sınırına kadar)
// Tek kelime kutudan geniş mi (dar kutuda dev başlık): satıra bölünemeyen kelime için yazı küçülür
function wordTooWide(ctx, l, size) {
  setFont(ctx, Object.assign({}, l, { size }));
  const raw = String(l.text || '').replace(/\*/g, ''); const t = l.upper ? raw.toLocaleUpperCase('tr-TR') : raw;
  return t.split(/\s+/).some(w => ctx.measureText(w).width > l.w);
}
export function fitText(ctx, l) {
  if (l.type !== 'text' || !(l.maxH > 0)) return l;
  let size = l.size;
  // Okunurluk için en fazla %30 küçültülür; daha fazlası taşma sayılır ve Kontrol panelinde kısaltma önerilir
  // (kutusuna hizalı dev başlıklar %40'a kadar inebilir: 200 px'lik yazı 80 px'te de rahat okunur)
  const min = Math.max(12, Math.round(l.size * (l.vAlign ? 0.4 : 0.7)));
  for (;;) {
    const n = lineCount(ctx, Object.assign({}, l, { size }));
    if ((n * size * lh(l) <= l.maxH && !(l.vAlign && wordTooWide(ctx, l, size))) || size <= min) break;
    size = Math.max(min, size - 2);
  }
  // Kutunun ortasına / tabanına oturan yazı: kısa metinde boşluk altta değil üstte kalır
  const free = l.vAlign ? Math.max(0, l.maxH - lineCount(ctx, Object.assign({}, l, { size })) * size * lh(l)) : 0;
  if (!free) return size === l.size ? l : Object.assign({}, l, { size });
  return Object.assign({}, l, { size, y: l.y + Math.round(l.vAlign === 'middle' ? free / 2 : l.vAlign === 'top' ? 0 : free) });
}

// Yazının gerçek yüksekliği (sığdırma sonrası): taşma denetimi için
export function textMetrics(ctx, l) {
  const f = fitText(ctx, l);
  const lines = lineCount(ctx, f);
  return { size: f.size, lines, h: lines * f.size * lh(f), shrunk: f.size < l.size };
}

// Katmanın kapladığı alan (seçim ve sürükleme için)
export function layerBox(ctx, l) {
  if (l.type === 'text' && l.maxH > 0) { setFont(ctx, fitText(ctx, l)); return { x: l.x, y: l.y, w: l.w, h: l.maxH }; }
  if (l.type === 'text') {
    const n = lineCount(ctx, l);
    return { x: l.x, y: l.y, w: l.w, h: Math.max(l.size, n * l.size * lh(l)) };
  }
  if (l.type === 'qr') return { x: l.x, y: l.y, w: l.w, h: l.w };
  return { x: l.x, y: l.y, w: l.w, h: l.h };
}

const cropZ = l => (l.cropZ > 1 ? l.cropZ : 1);
// Görselin sayfada kapladığı dikdörtgen (kutunun dışına taşan, görünmeyen kısmı dahil); kırpma ekranı kullanır
export function imageRect(l) {
  const p = imageCache.get(l.src); const img = p && p.resolved;
  if (!img || !img.naturalWidth) return null;
  const cover = isCover(l);
  const k = (cover ? Math.max : Math.min)(l.w / img.naturalWidth, l.h / img.naturalHeight) * (cover ? cropZ(l) : 1);
  const w = img.naturalWidth * k; const h = img.naturalHeight * k;
  const cp = cover ? coverPos(l, w, h) : null;
  const x = cover ? cp.ix : l.align === 'left' ? l.x : l.align === 'right' ? l.x + l.w - w : l.x + (l.w - w) / 2;
  return { img, x: l.flipX ? 2 * l.x + l.w - x - w : x, y: cover ? cp.iy : l.y + (l.h - h) / 2, w, h };
}

// Seçili tek katmanın tutamaçları (köşeler; yazıda sağ/sol kenar da): editörde boyutlandırma için
export function handlesOf(ctx, l) {
  const b = layerBox(ctx, l);
  const P = 8;
  const pts = { nw: [b.x - P, b.y - P], ne: [b.x + b.w + P, b.y - P], sw: [b.x - P, b.y + b.h + P], se: [b.x + b.w + P, b.y + b.h + P] };
  if (l.type === 'text') { pts.w = [b.x - P, b.y + b.h / 2]; pts.e = [b.x + b.w + P, b.y + b.h / 2]; }
  else if (l.type !== 'qr') {
    if (b.w >= 110) { pts.n = [b.x + b.w / 2, b.y - P]; pts.s = [b.x + b.w / 2, b.y + b.h + P]; }
    if (b.h >= 110) { pts.w = [b.x - P, b.y + b.h / 2]; pts.e = [b.x + b.w + P, b.y + b.h / 2]; }
  }
  // Döndürme tutamacı: öğenin altında; altta yer yoksa üstünde
  const cv = ctx.canvas; const m = ctx.getTransform(); const bottom = (cv.height - m.f) / (m.d || 1);
  pts.rot = [b.x + b.w / 2, b.y + b.h + 74 > bottom ? b.y - 64 : b.y + b.h + 64];
  return pts;
}

// Gradyan dolgusu (kutu içinde): açı derece, 0 = soldan sağa
const stopCol = s => { if (s.a == null || s.a >= 100) return s.c; const n = parseInt(String(s.c).slice(1), 16); return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, s.a) / 100})`; };
export function gradientFill(ctx, g, x, y, w, h) {
  let gr;
  if (g.type === 'radial') gr = ctx.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, Math.hypot(w, h) / 2);
  else {
    const a = (g.angle || 0) * Math.PI / 180; const cx = x + w / 2; const cy = y + h / 2;
    const r = Math.abs(w / 2 * Math.cos(a)) + Math.abs(h / 2 * Math.sin(a));
    gr = ctx.createLinearGradient(cx - Math.cos(a) * r, cy - Math.sin(a) * r, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.stops.forEach(s => gr.addColorStop(Math.max(0, Math.min(1, s.p / 100)), stopCol(s)));
  return gr;
}
export const gradientCss = g => (g.type === 'radial' ? `radial-gradient(circle, ${g.stops.map(s => `${stopCol(s)} ${s.p}%`).join(', ')})` : `linear-gradient(${(g.angle || 0) + 90}deg, ${g.stops.map(s => `${stopCol(s)} ${s.p}%`).join(', ')})`);
// Galeri / şablon önizlemeleri için en uzun kenar sınırı (seri panoları tam çözünürlükte ana iş parçacığını kilitler)
export const THUMB = 1350;
// Önizleme kartı: görsel ve çizim, kart ekrana yaklaşınca yapılır (uzun galeride açılış ana iş parçacığını kilitlemez)
let thumbObserver = null;
const thumbJobs = new WeakMap();
export function drawThumb(canvas, slide, format) {
  if (!canvas || !slide) return;
  const run = () => resolveImages(slide).then(() => { if (canvas.isConnected) drawSlide(canvas, slide, format, { maxSide: THUMB, tileLines: true }); }).catch(() => {});
  if (typeof IntersectionObserver === 'undefined') { run(); return; }
  if (!thumbObserver) thumbObserver = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    thumbObserver.unobserve(e.target);
    const job = thumbJobs.get(e.target); thumbJobs.delete(e.target); if (job) job();
  }), { rootMargin: '400px 0px' });
  thumbJobs.set(canvas, run);
  thumbObserver.observe(canvas);
}

export function drawSlide(canvas, slide, format, { selectedId = null, handles = false, guides = [], showHidden = false, maxSide = 0, tile = null, tileLines = false, skipId = null } = {}) {
  const selSet = new Set([].concat(selectedId || [])); // tek katman ya da Ctrl+A ile çoklu seçim
  const outW = tile ? tile.w : format.w;
  const outH = tile ? tile.h : format.h;
  // Küçük önizleme: büyük panolar (seri 3240×4050) tam çözünürlükte çizilmez, en uzun kenar maxSide'a indirilir
  const k = maxSide ? Math.min(1, maxSide / Math.max(outW, outH)) : 1;
  canvas.width = Math.round(outW * k);
  canvas.height = Math.round(outH * k);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(k, 0, 0, k, tile ? -tile.col * tile.w * k : 0, tile ? -tile.row * tile.h * k : 0);
  ctx.clearRect(0, 0, format.w, format.h);
  ctx.fillStyle = slide.bgGradient ? gradientFill(ctx, slide.bgGradient, 0, 0, format.w, format.h) : (slide.bg || '#ffffff');
  ctx.fillRect(0, 0, format.w, format.h);
  // Zemin görseli: kapla (taşan kırpılır) ya da sığdır; üstüne isteğe bağlı karartma
  if (slide.bgImage) {
    const p = imageCache.get(slide.bgImage.src);
    const img = p && p.resolved;
    if (img) {
      const z = (slide.bgImage.zoom || 100) / 100;
      const k = (slide.bgImage.fit === 'contain' ? Math.min : Math.max)(format.w / img.naturalWidth, format.h / img.naturalHeight) * z;
      const w = img.naturalWidth * k;
      const h = img.naturalHeight * k;
      // Kaydırma: taşan kısım içinde yüzde olarak (−50 sol/üst, +50 sağ/alt)
      const ox = ((slide.bgImage.ox || 0) / 100) * Math.max(0, w - format.w) * 2;
      const oy = ((slide.bgImage.oy || 0) / 100) * Math.max(0, h - format.h) * 2;
      ctx.drawImage(img, (format.w - w) / 2 - ox / 2, (format.h - h) / 2 - oy / 2, w, h);
    }
    if (slide.bgImage.dim) { ctx.fillStyle = `rgba(0,0,0,${slide.bgImage.dim / 100})`; ctx.fillRect(0, 0, format.w, format.h); }
  }
  for (const l0 of slide.layers) {
    if ((l0.hidden && !showHidden) || l0._editing || (skipId && l0.id === skipId)) continue; // gizli ya da tuval üstünde düzenlenen katman çizilmez
    const l = fitText(ctx, l0);
    ctx.save();
    // Döndürme: katman kendi kutusunun merkezi etrafında döner
    if (l.rot) { const rb = layerBox(ctx, l); const cx = rb.x + rb.w / 2; const cy = rb.y + rb.h / 2; ctx.translate(cx, cy); ctx.rotate(l.rot * Math.PI / 180); ctx.translate(-cx, -cy); }
    ctx.globalAlpha = (l.opacity != null ? Math.max(0, Math.min(1, l.opacity / 100)) : 1) * (l0.hidden ? 0.25 : 1);
    if (l.shadow > 0) { ctx.shadowColor = l.shadowColor || 'rgba(0,0,0,0.45)'; ctx.shadowBlur = l.shadow; ctx.shadowOffsetX = l.shadowX != null ? l.shadowX : 0; ctx.shadowOffsetY = l.shadowY != null ? l.shadowY : Math.round(l.shadow / 3); }
    if (l.type === 'shape') {
      ctx.fillStyle = l.gradient ? gradientFill(ctx, l.gradient, l.x, l.y, l.w, l.h) : l.color;
      const r = Math.min(l.radius || 0, l.w / 2, l.h / 2);
      ctx.beginPath();
      if (l.shape === 'circle') ctx.ellipse(l.x + l.w / 2, l.y + l.h / 2, l.w / 2, l.h / 2, 0, 0, Math.PI * 2);
      else if (POLY[l.shape]) POLY[l.shape](l).forEach(([px, py], i) => (i ? ctx.lineTo(l.x + px, l.y + py) : ctx.moveTo(l.x + px, l.y + py)));
      else if (ctx.roundRect) ctx.roundRect(l.x, l.y, l.w, l.h, r);
      else ctx.rect(l.x, l.y, l.w, l.h);
      if (POLY[l.shape]) ctx.closePath();
      // Konuşma balonu kuyruğu: kutunun alt/üst kenarından maskota doğru küçük üçgen (bl, br, tl, tr)
      if ((!l.shape || l.shape === 'rect') && ['bl', 'br', 'tl', 'tr'].includes(l.tail)) {
        const t = Math.max(14, Math.min(64, Math.min(l.w, l.h) * 0.32));
        const right = l.tail[1] === 'r'; const top = l.tail[0] === 't';
        const bx = Math.max(l.x, Math.min(l.x + l.w - t, right ? l.x + l.w - r - t * 1.5 : l.x + r + t * 0.5));
        const by = top ? l.y : l.y + l.h;
        ctx.moveTo(bx, by); ctx.lineTo(bx + t, by); ctx.lineTo(right ? bx + t * 1.25 : bx - t * 0.25, by + (top ? -t * 0.85 : t * 0.85)); ctx.closePath();
      }
      ctx.fill();
      if (l.strokeW > 0) {
        ctx.save(); ctx.shadowColor = 'transparent';
        ctx.strokeStyle = l.strokeColor || '#1b1f3b'; ctx.lineWidth = l.strokeW;
        ctx.stroke(); ctx.restore();
      }
    } else if (l.type === 'vector') {
      const p = imageCache.get(vectorUrl(l));
      const img = p && p.resolved;
      if (img) { if (l.flipX) { ctx.translate(l.x * 2 + l.w, 0); ctx.scale(-1, 1); } ctx.drawImage(img, l.x, l.y, l.w, l.h); }
    } else if (l.type === 'qr') {
      const mx = qrOf(l.text || '');
      if (mx) drawQr(ctx, mx, l.x, l.y, l.w, l.color || '#000000', '#ffffff');
    } else if (l.type === 'image') {
      const p = imageCache.get(l.src);
      const img = p && p.resolved;
      if (img) {
        // Doldur (cover): kutu tamamen kaplanır, taşan kırpılır; yoksa oran korunarak sığdırılır
        const cover = l.fit === 'cover' || l.circle || l.radius > 0;
        const k = (cover ? Math.max : Math.min)(l.w / img.naturalWidth, l.h / img.naturalHeight) * (cover ? cropZ(l) : 1);
        const w = img.naturalWidth * k;
        const h = img.naturalHeight * k;
        const cp = cover ? coverPos(l, w, h) : null;
        const ix = cover ? cp.ix : l.align === 'left' ? l.x : l.align === 'right' ? l.x + l.w - w : l.x + (l.w - w) / 2;
        const iy = cover ? cp.iy : l.y + (l.h - h) / 2;
        const f = [];
        if (l.brightness != null && l.brightness !== 100) f.push(`brightness(${l.brightness}%)`);
        if (l.contrast != null && l.contrast !== 100) f.push(`contrast(${l.contrast}%)`);
        if (l.saturate != null && l.saturate !== 100) f.push(`saturate(${l.saturate}%)`);
        if (l.grayscale > 0) f.push(`grayscale(${l.grayscale}%)`);
        if (l.blur > 0) f.push(`blur(${l.blur}px)`);
        if (f.length && 'filter' in ctx) ctx.filter = f.join(' ');
        if (cover) {
          // Gölge kırpma maskesinin dışında kalsın diye önce şekil gölgeyle doldurulur
          const clip = () => { ctx.beginPath(); if (l.circle) ctx.ellipse(l.x + l.w / 2, l.y + l.h / 2, l.w / 2, l.h / 2, 0, 0, Math.PI * 2); else if (ctx.roundRect) ctx.roundRect(l.x, l.y, l.w, l.h, Math.min(l.radius || 0, l.w / 2, l.h / 2)); else ctx.rect(l.x, l.y, l.w, l.h); };
          if (l.shadow > 0) { ctx.save(); ctx.filter = 'none'; ctx.fillStyle = '#ffffff'; clip(); ctx.fill(); ctx.restore(); }
          ctx.shadowColor = 'transparent';
          clip(); ctx.clip();
        }
        if (l.flipX) { ctx.translate(l.x * 2 + l.w, 0); ctx.scale(-1, 1); }
        ctx.drawImage(img, ix, iy, w, h);
      }
    } else if (l.type === 'text') {
      // Arka kutu: yazının kapladığı alanın çevresine dolgulu renkli kutu
      if (l.bgColor) {
        const b = layerBox(ctx, l); const pad = l.bgPad != null ? l.bgPad : 20;
        ctx.save(); ctx.shadowColor = 'transparent'; ctx.fillStyle = l.bgColor; ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2, l.bgRadius || 0); else ctx.rect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
        ctx.fill(); ctx.restore();
      }
      setFont(ctx, l);
      ctx.textBaseline = 'top';
      ctx.textAlign = l.align || 'left';
      const x = l.align === 'center' ? l.x + l.w / 2 : l.align === 'right' ? l.x + l.w : l.x;
      if (isRich(l)) { ctx.textAlign = 'left'; drawRich(ctx, l, x); }
      else wrapLines(ctx, plain(shown(l)), l.w).forEach((line, i) => textRun(ctx, l, line, x, l.y + i * l.size * lh(l), l.color));
      ctx.textAlign = 'left';
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    }
    ctx.restore();
    if (selSet.has(l.id)) {
      const b = layerBox(ctx, l);
      ctx.save();
      if (l.rot) { const cx = b.x + b.w / 2; const cy = b.y + b.h / 2; ctx.translate(cx, cy); ctx.rotate(l.rot * Math.PI / 180); ctx.translate(-cx, -cy); }
      ctx.strokeStyle = '#5b55e6';
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 10]);
      ctx.strokeRect(b.x - 8, b.y - 8, b.w + 16, b.h + 16);
      if (handles && selSet.size === 1) {
        ctx.setLineDash([]);
        const s = Math.max(16, Math.round(outW / 60));
        for (const [k, [hx, hy]] of Object.entries(handlesOf(ctx, l))) { ctx.fillStyle = '#ffffff'; ctx.lineWidth = 3; if (k === 'rot') { ctx.beginPath(); ctx.arc(hx, hy, s * 0.7, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(hx, hy, s * 0.32, -2.4, 2); ctx.stroke(); continue; } ctx.fillRect(hx - s / 2, hy - s / 2, s, s); ctx.strokeRect(hx - s / 2, hy - s / 2, s, s); }
      }
      ctx.restore();
    }
  }
  // Seri panosu (yalnız düzenleyicide ve tüm pano açıkken): kesim çizgileri, profil ızgarasının 3:4 kırpımında görünmeyen kenarlar, kare numaraları
  if (handles && format.cols && !tile) drawSeriesGuides(ctx, format);
  else if (tileLines && format.cols && !tile) drawTileLines(ctx, format, 9);
  // Hizalama çizgileri (sürüklerken mıknatısın tuttuğu yer)
  if (guides.length) {
    ctx.save(); ctx.strokeStyle = '#ec4899'; ctx.lineWidth = 3; ctx.setLineDash([]);
    for (const g of guides) { ctx.beginPath(); if (g.x != null) { ctx.moveTo(g.x, 0); ctx.lineTo(g.x, format.h); } else { ctx.moveTo(0, g.y); ctx.lineTo(format.w, g.y); } ctx.stroke(); }
    ctx.restore();
  }
  return canvas;
}

// Kare = 4:5 post; Instagram profil ızgarası her postun ortadaki 3:4 kısmını gösterir (her yandan ~%3 kırpılır)
// Kare sınırları: koyu gölgeli beyaz kesik çizgi (açık ve koyu zeminde görünür). Önizleme kartlarında da çizilir.
export function drawTileLines(ctx, format, lw = 5) {
  const W = format.w / format.cols; const H = format.h / format.rows;
  ctx.save();
  const lines = () => { for (let c = 1; c < format.cols; c++) { ctx.beginPath(); ctx.moveTo(c * W, 0); ctx.lineTo(c * W, format.h); ctx.stroke(); } for (let r = 1; r < format.rows; r++) { ctx.beginPath(); ctx.moveTo(0, r * H); ctx.lineTo(format.w, r * H); ctx.stroke(); } };
  ctx.setLineDash([]); ctx.strokeStyle = 'rgba(15, 20, 35, 0.45)'; ctx.lineWidth = lw * 2.2; lines();
  ctx.setLineDash([lw * 6, lw * 4]); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = lw; lines();
  ctx.restore();
}

export function drawSeriesGuides(ctx, format) {
  const W = format.w / format.cols; const H = format.h / format.rows;
  const crop = Math.round((W - H * 3 / 4) / 2);
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(20, 24, 40, 0.28)';
  for (let c = 0; c < format.cols; c++) { ctx.fillRect(c * W, 0, crop, format.h); ctx.fillRect((c + 1) * W - crop, 0, crop, format.h); }
  drawTileLines(ctx, format, 5);
  const s = Math.round(W / 14);
  ctx.font = `700 ${Math.round(s * 0.55)}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let r = 0; r < format.rows; r++) for (let c = 0; c < format.cols; c++) {
    const x = c * W + crop + 20 + s / 2; const y = r * H + 20 + s / 2;
    ctx.fillStyle = 'rgba(91, 85, 230, 0.92)'; ctx.beginPath(); ctx.arc(x, y, s / 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.fillText(String(r * format.cols + c + 1), x, y + 1);
  }
  ctx.restore();
}

// Görseller yüklendikten sonra eşzamanlı çizim için önbelleğe "resolved" yazılır
export async function resolveImages(slide) {
  await prepareSlide(slide);
  const srcs = [...slide.layers.filter(l => l.type === 'image').map(l => l.src), ...slide.layers.filter(l => l.type === 'vector').map(vectorUrl), ...(slide.bgImage ? [slide.bgImage.src] : [])];
  await Promise.all(srcs.map(async src => { const p = imageCache.get(src); if (p) p.resolved = await p; }));
  await Promise.all(slide.layers.filter(needsFocus).map(l => smartFocus(l)));
}

// Akıllı kırpma (smartcrop.js, MIT): kutuyu dolduran görselde ortası değil en ilgi çekici bölge (yüz, ten, kenar yoğunluğu,
// doygun renk) seçilir. Sonuç görsel + kutu oranı için önbelleğe alınır; elle odak (focusX/Y) verilmişse ya da
// "smartCrop: false" ise dokunulmaz.
const focusCache = new Map();
let smartcrop = null;
const isCover = l => l.fit === 'cover' || l.circle || l.radius > 0;
const focusKey = l => `${l.src}|${(l.w / l.h).toFixed(2)}`;
function needsFocus(l) { return l.type === 'image' && l.src && isCover(l) && l.focusX == null && l.smartCrop !== false && !focusCache.has(focusKey(l)); }
async function smartFocus(l) {
  const key = focusKey(l);
  const p = imageCache.get(l.src); const img = p && p.resolved;
  if (!img || !img.naturalWidth) return;
  // Kutu oranı görselle neredeyse aynıysa kırpılacak bir şey yok
  if (Math.abs(img.naturalWidth / img.naturalHeight - l.w / l.h) < 0.02) { focusCache.set(key, null); return; }
  try {
    if (!smartcrop) smartcrop = (await import(new URL('../vendor/smartcrop.js', import.meta.url).href)).default;
    const r = await smartcrop.crop(img, { width: Math.round(200 * l.w / l.h), height: 200, minScale: 1 });
    const c = r && r.topCrop;
    focusCache.set(key, c ? { x: (c.x + c.width / 2) / img.naturalWidth, y: (c.y + c.height / 2) / img.naturalHeight } : null);
  } catch { focusCache.set(key, null); }
}
// Kapak görselinin kutudaki konumu: odak noktası kutunun ortasına gelir, görsel kutunun dışına kaymaz
function coverPos(l, w, h) {
  const f = l.focusX != null ? { x: l.focusX, y: l.focusY != null ? l.focusY : 0.5 } : l.smartCrop === false ? null : focusCache.get(focusKey(l));
  if (!f) return { ix: l.x + (l.w - w) / 2, iy: l.y + (l.h - h) / 2 };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  return { ix: clamp(l.x + l.w / 2 - f.x * w, l.x + l.w - w, l.x), iy: clamp(l.y + l.h / 2 - f.y * h, l.y + l.h - h, l.y) };
}
export const pendingFocus = slide => slide.layers.some(needsFocus);
export const smartFocusOf = l => (l.focusX != null ? { x: l.focusX, y: l.focusY } : focusCache.get(focusKey(l)) || null);

export async function slideBlob(slide, format) {
  await resolveImages(slide);
  const c = drawSlide(document.createElement('canvas'), slide, format);
  return new Promise(resolve => c.toBlob(resolve, 'image/png'));
}

// Tıklanan noktadaki en üstteki katman
export function hitTest(canvas, slide, x, y) {
  const ctx = canvas.getContext('2d');
  for (let i = slide.layers.length - 1; i >= 0; i--) {
    if (slide.layers[i].hidden || slide.layers[i].locked) continue; // gizli ve kilitli katmana tıklanmaz (katmanlar panelinden seçilir)
    const b = layerBox(ctx, slide.layers[i]);
    if (x >= b.x - 10 && x <= b.x + b.w + 10 && y >= b.y - 10 && y <= b.y + b.h + 10) return slide.layers[i];
  }
  return null;
}
