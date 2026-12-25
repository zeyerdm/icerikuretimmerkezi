// Görsel kırpma: geometri ve tuval üstü çizim. Kırpma ayrı bir dosya üretmez; katmanda odak (focusX/Y) ve yakınlık (cropZ)
// olarak saklanır, bu yüzden asıl görsel bozulmaz ve kırpma her zaman yeniden açılıp değiştirilebilir.
export const MAX_CROP_ZOOM = 8;
export const clearCrop = l => { delete l.focusX; delete l.focusY; delete l.cropZ; return l; };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r5 = v => Math.round(v * 1e5) / 1e5;

// Aynalanmış görselin ekrandaki yeri kutunun ortasına göre ters döner
export const mirror = (l, r) => (l.flipX ? { ...r, x: 2 * l.x + l.w - r.x - r.w } : { ...r });

// Görsel sayfada "r" dikdörtgenindeyken "f" kutusunda görünen kısmı katmana yazar
export function applyCrop(l, f, r) {
  Object.assign(l, { x: Math.round(f.x), y: Math.round(f.y), w: Math.round(f.w), h: Math.round(f.h), fit: 'cover' });
  const m = mirror(l, r);
  const cover = Math.max(l.w / r.w, l.h / r.h); // kutuyu tam kaplayan ölçek, r'nin ölçeğine göre
  l.focusX = r5(clamp((l.x + l.w / 2 - m.x) / m.w, 0, 1));
  l.focusY = r5(clamp((l.y + l.h / 2 - m.y) / m.h, 0, 1));
  const z = r5(clamp(1 / cover, 1, MAX_CROP_ZOOM));
  if (z > 1.0005) l.cropZ = z; else delete l.cropZ;
  return l;
}

// Kutunun görselin içinde kalan kısmı (sığdırılmış görselde boş kenarlar atılır)
export function visiblePart(l, r) {
  const x = Math.max(l.x, r.x); const y = Math.max(l.y, r.y);
  return { x, y, w: Math.min(l.x + l.w, r.x + r.w) - x, h: Math.min(l.y + l.h, r.y + r.h) - y };
}

const MIN = 24;
export const cropHandles = f => ({ nw: [f.x, f.y], n: [f.x + f.w / 2, f.y], ne: [f.x + f.w, f.y], e: [f.x + f.w, f.y + f.h / 2], se: [f.x + f.w, f.y + f.h], s: [f.x + f.w / 2, f.y + f.h], sw: [f.x, f.y + f.h], w: [f.x, f.y + f.h / 2] });

// Çerçevenin tutamacı çekilir: görsel yerinde durur, çerçeve görselin dışına çıkamaz. ratio verilirse köşede oran korunur
export function dragFrame(f0, r, h, dx, dy, ratio = 0) {
  let x1 = f0.x; let y1 = f0.y; let x2 = f0.x + f0.w; let y2 = f0.y + f0.h;
  if (h.includes('w')) x1 = clamp(x1 + dx, r.x, x2 - MIN);
  if (h.includes('e')) x2 = clamp(x2 + dx, x1 + MIN, r.x + r.w);
  if (h.includes('n')) y1 = clamp(y1 + dy, r.y, y2 - MIN);
  if (h.includes('s')) y2 = clamp(y2 + dy, y1 + MIN, r.y + r.h);
  if (ratio) {
    let w = x2 - x1; let hh = y2 - y1;
    if (h.length === 1) return f0; // oran kilitliyken yalnız köşeler
    if (w / hh > ratio) w = hh * ratio; else hh = w / ratio;
    if (h.includes('w')) x1 = x2 - w; else x2 = x1 + w;
    if (h.includes('n')) y1 = y2 - hh; else y2 = y1 + hh;
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}
// Görsel çerçevenin altında kaydırılır; çerçevede boşluk kalmaz
export const panImage = (r0, f, dx, dy) => ({ ...r0, x: clamp(r0.x + dx, f.x + f.w - r0.w, f.x), y: clamp(r0.y + dy, f.y + f.h - r0.h, f.y) });
// Yakınlık: 1 = görsel çerçeveyi tam kaplar. Çerçevenin ortasındaki nokta sabit kalır
export const zoomOf = (r, f) => 1 / Math.max(f.w / r.w, f.h / r.h);
export function zoomImage(r, f, z) {
  const k = clamp(z, 1, MAX_CROP_ZOOM) / zoomOf(r, f);
  const cx = f.x + f.w / 2; const cy = f.y + f.h / 2;
  return panImage({ x: cx - (cx - r.x) * k, y: cy - (cy - r.y) * k, w: r.w * k, h: r.h * k }, f, 0, 0);
}
// Hazır oran: görselin içine sığan en büyük çerçeve, bugünkü çerçevenin ortasında
export function ratioFrame(f, r, ratio) {
  const area = Math.max(f.w, f.h * ratio);
  const w = Math.min(area, r.w, r.h * ratio); const h = w / ratio;
  return { x: clamp(f.x + f.w / 2 - w / 2, r.x, r.x + r.w - w), y: clamp(f.y + f.h / 2 - h / 2, r.y, r.y + r.h - h), w, h };
}

// Kırpma ekranı: görselin tamamı soluk, çerçevenin içi net; üçte bir çizgileri ve tutamaçlar
export function drawCrop(ctx, st, W, H, s) {
  const { f, r, img, flip } = st;
  const pic = () => { ctx.save(); if (flip) { ctx.translate(2 * r.x + r.w, 0); ctx.scale(-1, 1); } ctx.drawImage(img, r.x, r.y, r.w, r.h); ctx.restore(); };
  ctx.save();
  ctx.fillStyle = 'rgba(15, 20, 35, .6)'; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.4; pic(); ctx.globalAlpha = 1;
  ctx.save(); ctx.beginPath(); ctx.rect(f.x, f.y, f.w, f.h); ctx.clip(); pic(); ctx.restore();
  ctx.strokeStyle = 'rgba(255, 255, 255, .55)'; ctx.lineWidth = Math.max(1, s / 10); ctx.beginPath();
  for (const t of [1 / 3, 2 / 3]) { ctx.moveTo(f.x + f.w * t, f.y); ctx.lineTo(f.x + f.w * t, f.y + f.h); ctx.moveTo(f.x, f.y + f.h * t); ctx.lineTo(f.x + f.w, f.y + f.h * t); }
  ctx.stroke();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(2, s / 5); ctx.strokeRect(f.x, f.y, f.w, f.h);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#5b55e6'; ctx.lineWidth = Math.max(2, s / 7);
  for (const [k, [x, y]] of Object.entries(cropHandles(f))) { if (st.ratio && k.length === 1) continue; ctx.fillRect(x - s / 2, y - s / 2, s, s); ctx.strokeRect(x - s / 2, y - s / 2, s, s); }
  ctx.restore();
}
