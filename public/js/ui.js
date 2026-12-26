import { timed } from './notify.js';
// Arayüz yardımcıları: güvenli HTML, bildirimler, ikonlar, marka teması
import { sound } from './fx.js';
export function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function toast(message, type = 'info', ms = 3800) {
  const host = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'error' ? ' toast-error' : type === 'success' ? ' toast-success' : '');
  el.textContent = message;
  host.appendChild(el);
  if (type === 'error') sound('err'); else if (type === 'success') sound('ok');
  setTimeout(() => el.remove(), ms);
}

export function timeAgo(iso) {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'az önce';
  if (s < 3600) return Math.floor(s / 60) + ' dk önce';
  if (s < 86400) return Math.floor(s / 3600) + ' sa önce';
  if (s < 86400 * 7) return Math.floor(s / 86400) + ' gün önce';
  return new Date(iso).toLocaleDateString('tr-TR');
}

const PATHS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  brands: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  tasks: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  notes: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  chart: '<path d="M3 3v18h18"/><rect x="7" y="11" width="3" height="6" rx="1"/><rect x="12" y="7" width="3" height="10" rx="1"/><rect x="17" y="13" width="3" height="4" rx="1"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  idea: '<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4"/>',
  wand: '<path d="M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8 19 13M17.8 6.2 19 5M3 21l9-9M12.2 6.2 11 5"/>',
  palette: '<circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><path d="M12 2a10 10 0 1 0 0 20c1 0 1.5-.8 1.5-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.4-.7-.4-1.1 0-.9.8-1.7 1.7-1.7H16a6 6 0 0 0 6-6C22 6 17.5 2 12 2z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>',
  archive: '<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4"/>',
  identity: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.5 1.8-2 3-2s2.4.5 3 2M14 10h4M14 13h3"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  pin: '<path d="M12 17v5M9 3h6l-1 6 3 3H7l3-3z"/>',
  chevronLeft: '<path d="M15 18l-6-6 6-6"/>',
  chevronRight: '<path d="M9 18l6-6-6-6"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  shrink: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  clip: '<path d="M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chevronUp: '<path d="M6 15l6-6 6 6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.9 8.3 2 12 2 12s3.5 7 10 7c1.8 0 3.4-.5 4.8-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  group: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M11 7h4a2 2 0 0 1 2 2v4"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 3v4M17 5h4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  filter: '<path d="M4 5h16l-6.200 7.500V19l-3.600-2v-4.500z"/>',
  star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>'
};

export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`;
}

export function brandAvatar(brand, logoUrl, size = '') {
  const initial = esc((brand.name || '?').trim().charAt(0).toLocaleUpperCase('tr-TR'));
  // 11.7: logo varsa arkasına renk konmaz (şeffaf logo şeffaf görünür); yoksa baş harf marka renginde
  if (logoUrl) return `<div class="avatar avatar-logo ${size}"><img src="${esc(logoUrl)}" alt=""></div>`;
  const bg = brand.colors && brand.colors.primary ? ` style="background:${esc(brand.colors.primary)}"` : '';
  return `<div class="avatar ${size}"${bg}>${initial}</div>`;
}

// WCAG göreli parlaklık: açık renklerde yazı koyu, koyu renklerde beyaz olur
export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const DEFAULT_BRAND = '#5b55e6';

// Seçili markanın ana rengi kenar çubuğuna, düğmelere ve vurgulara uygulanır.
// --on-brand: marka rengi üzerindeki yazı rengi; --brand-ink: beyaz zemin üzerindeki marka rengi yazı (gerekirse koyulaştırılır)
// 8.17 Erişilebilirlik: yazı renkleri WCAG AA (4,5:1) kontrastı sağlayacak biçimde hesaplanır
export const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export function mixHex(a, b, t) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v * (1 - t) + y[i] * t).toString(16).padStart(2, '0')).join('');
}
// Marka rengini, açık marka zemini (%12 marka + beyaz) üzerinde 4,6:1 olana kadar koyulaştırır
export function brandInk(color) {
  const soft = mixHex('#ffffff', color, 0.12);
  for (let t = 0; t <= 0.9; t += 0.05) { const c = mixHex(color, '#000000', t); if (contrast(c, soft) >= 4.6) return c; }
  return '#1b1f3b';
}
export function applyBrandTheme(brand) {
  const raw = brand && brand.colors && brand.colors.primary;
  const color = /^#[0-9a-fA-F]{6}$/.test(raw || '') ? raw.toLowerCase() : DEFAULT_BRAND;
  const root = document.documentElement.style;
  root.setProperty('--brand', color);
  // Marka rengi üzerinde beyaz ya da koyu yazıdan hangisi daha okunaklıysa; kenar çubuğu geçişinin ikinci rengi
  // yazı koyuysa açılarak, açıksa koyulaşarak gider (iki uçta da yazı okunur kalsın)
  const onBrand = contrast('#ffffff', color) >= contrast('#1b1f3b', color) ? '#ffffff' : '#1b1f3b';
  root.setProperty('--on-brand', onBrand);
  root.setProperty('--brand-deep', onBrand === '#ffffff' ? mixHex(color, '#000000', 0.22) : mixHex(color, '#ffffff', 0.22));
  root.setProperty('--brand-ink', brandInk(color));
}

// Yüzde halkası (SVG)
// Yazı boyu halkanın çapıyla orantılıdır (app.css .ring): "%100" dahil her değer çizginin içinde kalır
export function ring(percent, size = 92) {
  const p = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  const r = 41;
  const c = 2 * Math.PI * r;
  return `<div class="ring ${p >= 100 ? 'done' : ''}" style="--ring:${size}px" role="img" aria-label="Yüzde ${p}">
    <svg viewBox="0 0 92 92" aria-hidden="true"><circle class="track" cx="46" cy="46" r="${r}" fill="none" stroke-width="8"/>
    ${p ? `<circle class="value" cx="46" cy="46" r="${r}" fill="none" stroke-width="8" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - p / 100)).toFixed(1)}"/>` : ''}</svg>
    <span class="num">%${p}</span></div>`;
}

// Son N günün her biri için sayım: zamanlar yerel saate göre günlere bölünür
export function bucketByDay(isoTimes, days = 14) {
  const out = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    out.push({ date: d, count: 0 });
  }
  isoTimes.forEach(t => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    const slot = out.find(o => o.date.getTime() === d.getTime());
    if (slot) slot.count++;
  });
  return out;
}

// Marka fontlarını Google Fonts'tan yükler (aynı font iki kez yüklenmez)
const loadedFonts = new Set();
// Yazı tipi stil dosyası yüklenince (ya da hata/3 sn sonra) çözülen söz döner; çizim önce bunu bekler
const fontSheets = new Map();
export function loadFonts(families) {
  families.filter(f => f && !loadedFonts.has(f)).forEach(f => {
    loadedFonts.add(f);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(f).replace(/%20/g, '+') + ':wght@400;600;700;800&display=swap';
    fontSheets.set(f, new Promise(resolve => { link.onload = link.onerror = resolve; setTimeout(resolve, 3000); }));
    document.head.appendChild(link);
  });
  return Promise.all(families.map(f => fontSheets.get(f)).filter(Boolean));
}

// Hata kutusu: sayfa yüklenemezse anlaşılır mesaj ve "Tekrar dene" (app.js bütün [data-retry] düğmelerini dinler)
export function errorBox(err, { retry = true } = {}) {
  return `<div class="card error-card" role="alert"><div class="empty-icon">${icon('alert')}</div><h4>Bir sorun oluştu</h4>
    <p class="small muted">${esc((err && err.message) || err)}</p>${retry ? '<button class="btn btn-sm mt-2" type="button" data-retry>Tekrar dene</button>' : ''}</div>`;
}

// Satır içi küçük hata (liste veya kart içinde)
export function errorNotice(err) {
  return `<div class="notice notice-error" role="alert"><div><strong>Bir sorun oluştu.</strong> ${esc((err && err.message) || err)}</div></div>`;
}

// --- Sayfa düzeni: her sayfada aynı başlık yapısı (başlık + açıklama solda, işlemler sağda) ---
export function pageHead({ title, desc = '', actions = '' }) {
  return `<header class="page-head"><div class="ph-text"><h1>${esc(title)}</h1>${desc ? `<p>${desc}</p>` : ''}</div>${actions ? `<div class="ph-actions">${actions}</div>` : ''}</header>`;
}

// Boş durum: ikon, başlık, açıklama ve isteğe bağlı tek işlem. compact: kart içindeki küçük listeler için
export function emptyState({ icon: iconName = 'inbox', title, text = '', action = '', compact = false, card = false }) {
  return `<div class="${card ? 'card ' : ''}empty${compact ? ' compact' : ''}"><div class="empty-icon">${icon(iconName)}</div><h4>${esc(title)}</h4>${text ? `<p>${text}</p>` : ''}${action}</div>`;
}

// Yükleniyor iskeleti: sayfa başlığı + kartlar (sayfanın son hâline benzer yerleşim, ekran zıplamaz)
export function skeletonPage({ cards = 3, height = 180, head = true } = {}) {
  return `<div class="sk-page" role="status" aria-busy="true" aria-label="Yükleniyor">${head ? '<div class="skeleton sk-head"></div>' : ''}
    <div class="sk-grid">${`<div class="skeleton" style="height:${height}px"></div>`.repeat(cards)}</div></div>`;
}

// Düğmede işlem sürerken yükleniyor durumu: çift tıklamayı engeller, bitince eski hâline döner
export async function busy(btn, fn) {
  if (!btn) return fn();
  if (btn.classList.contains('is-loading')) return undefined;
  btn.classList.add('is-loading');
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  // Uzun süren işlerde geçen süre düğmenin üstünde küçük bir sayaçla görünür
  const started = Date.now();
  let badge = null;
  const tick = setInterval(() => {
    const s = Math.floor((Date.now() - started) / 1000);
    if (s < 2 || !btn.isConnected) return;
    if (!badge) { badge = document.createElement('span'); badge.className = 'bt-time'; btn.appendChild(badge); }
    badge.textContent = s + ' sn';
  }, 500);
  const label = (btn.textContent || '').replace(/\d+ sn$/, '').trim().slice(0, 60) || 'İşlem';
  try { return await timed(label, fn); } finally {
    clearInterval(tick);
    if (badge) badge.remove();
    if (btn.isConnected) { btn.classList.remove('is-loading'); btn.disabled = false; btn.removeAttribute('aria-busy'); }
  }
}

// --- Tarih yardımcıları (yerel saat) ---
export const TR_MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
export const TR_DAYS_SHORT = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
export const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
// Haftanın başı pazartesi
export const startOfWeek = d => { const x = startOfDay(d); return addDays(x, -((x.getDay() + 6) % 7)); };
export const sameDay = (a, b) => startOfDay(a).getTime() === startOfDay(b).getTime();
export const dateKey = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
export const timeStr = d => { const x = new Date(d); return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
export const fmtDate = (d, opts = { day: 'numeric', month: 'long' }) => new Date(d).toLocaleDateString('tr-TR', opts);

// --- Pencere (modal) ---
// fields html'i bir <form> içine konur; onSubmit(FormData) hata fırlatırsa pencere açık kalır
export function openModal({ title, body, submitLabel = 'Kaydet', onSubmit, danger }) {
  const prev = document.activeElement;
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <form class="modal-form" novalidate>
        <div class="modal-head"><h3 id="modal-title">${esc(title)}</h3><button type="button" class="btn btn-ghost icon-btn btn-sm" data-close aria-label="Kapat">${icon('x')}</button></div>
        <div class="modal-body">${body}</div>
        <div class="modal-foot">
          ${danger ? `<button type="button" class="btn btn-danger" data-danger>${esc(danger.label)}</button>` : ''}
          <span style="flex:1"></span>
          <button type="button" class="btn" data-close>Vazgeç</button>
          <button type="submit" class="btn btn-primary">${esc(submitLabel)}</button>
        </div>
      </form>
    </div>`;
  document.body.appendChild(wrap);
  const form = wrap.querySelector('form');
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); if (prev && prev.focus) prev.focus(); };
  // Esc kapatır; Tab odağı pencerenin içinde tutar
  const onKey = e => {
    if (e.key === 'Escape') return close();
    if (e.key !== 'Tab') return;
    const items = [...wrap.querySelectorAll('button:not([disabled]), [href], input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled])')];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  wrap.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  if (danger) wrap.querySelector('[data-danger]').addEventListener('click', async e => {
    if (danger.confirm && !confirm(danger.confirm)) return;
    try { await busy(e.currentTarget, () => danger.onClick()); close(); } catch (err) { toast(err.message, 'error'); }
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    // Zorunlu alanlar pencere içinde gösterilir (bildirim yerine alanın altında)
    const missing = [...form.querySelectorAll('[required]')].filter(el => !String(el.value).trim());
    form.querySelectorAll('.field-error').forEach(el => el.remove());
    form.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
    if (missing.length) {
      missing.forEach(el => {
        el.setAttribute('aria-invalid', 'true');
        el.insertAdjacentHTML('afterend', '<span class="field-error">Bu alan zorunlu.</span>');
      });
      missing[0].focus();
      return;
    }
    try { await busy(form.querySelector('[type=submit]'), () => onSubmit(new FormData(form), form)); close(); } catch (err) { toast(err.message, 'error'); }
  });
  const first = form.querySelector('input:not([type=hidden]), textarea, select');
  if (first) first.focus();
  return { close, form };
}

// --- Grafikler (gerçek verilerle; boşsa açıklayıcı boş durum) ---
// Gruplu sütun grafiği: groups = [{ label, values: [n, n] }], series = [{ name, color }]
export function columnChart(groups, series, { height = 160, empty = 'Henüz veri yok.' } = {}) {
  const max = Math.max(0, ...groups.flatMap(g => g.values));
  if (!max) return `<div class="chart-empty" style="height:${height}px">${esc(empty)}</div>`;
  return `
    <div class="col-chart" style="height:${height}px">
      ${groups.map(g => `
        <div class="col-group" title="${esc(g.label)}: ${g.values.map((v, i) => `${series[i].name} ${v}`).join(', ')}">
          <div class="col-bars">${g.values.map((v, i) => `<i style="height:${v ? Math.max(4, Math.round((v / max) * 100)) : 0}%;background:${series[i].color}"><span>${v || ''}</span></i>`).join('')}</div>
          <div class="col-label">${esc(g.label)}</div>
        </div>`).join('')}
    </div>
    <div class="chart-legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
}

// Yatay çubuklar: items = [{ label, value, color, sub }]
export function hbarChart(items, { empty = 'Henüz veri yok.' } = {}) {
  const max = Math.max(0, ...items.map(i => i.value));
  if (!max) return `<div class="chart-empty">${esc(empty)}</div>`;
  return `<div class="hbars">${items.map(i => `
    <div class="hbar"><div class="hbar-top"><span>${esc(i.label)}</span><b>${i.value}</b></div>
      <div class="hbar-track"><i style="width:${Math.max(3, Math.round((i.value / max) * 100))}%;background:${i.color || 'var(--brand)'}"></i></div>
      ${i.sub ? `<div class="small muted">${esc(i.sub)}</div>` : ''}</div>`).join('')}</div>`;
}

// Halka grafik: segments = [{ label, value, color }]
export function donutChart(segments, { center = '', empty = 'Henüz veri yok.' } = {}) {
  const total = segments.reduce((n, s) => n + s.value, 0);
  if (!total) return `<div class="chart-empty">${esc(empty)}</div>`;
  const r = 40;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const arcs = segments.filter(s => s.value).map(s => {
    const len = (s.value / total) * c;
    const arc = `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${s.color}" stroke-width="16" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"/>`;
    offset += len;
    return arc;
  }).join('');
  return `<div class="donut-wrap">
    <div class="donut"><svg viewBox="0 0 100 100" role="img" aria-label="${esc(segments.map(s => s.label + ' ' + s.value).join(', '))}"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="16"/>${arcs}</svg><div class="donut-center"><span>${center || total}</span></div></div>
    <ul class="donut-legend">${segments.map(s => `<li><i style="background:${s.color}"></i><span>${esc(s.label)}</span><b>${s.value}</b></li>`).join('')}</ul></div>`;
}

export const SERIES_COLORS = ['#7d6bf0', '#ff8a65', '#12a48f', '#f6b93b', '#e5486b', '#4a90e2', '#9b7bd4', '#2bb3c0'];

// 11.6 Hazır seçenekler: bir yazı alanının altında tıklanınca alana eklenen öneri çipleri (alan "Diğer" gibi serbest kalır)
export function suggest(targetId, options = []) {
  if (!options || !options.length) return '';
  return `<div class="suggest" data-suggest-for="${esc(targetId)}" aria-label="Hazır seçenekler">${options.map(o => `<button type="button" class="chip chip-sm" data-suggest="${esc(o)}">+ ${esc(o)}</button>`).join('')}</div>`;
}
export function initSuggest() {
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-suggest]');
    if (!b) return;
    const box = b.closest('[data-suggest-for]');
    const el = box && document.getElementById(box.dataset.suggestFor);
    if (!el) return;
    const v = b.dataset.suggest;
    const sep = el.tagName === 'TEXTAREA' && /\n/.test(el.value) ? '\n' : ', ';
    const parts = el.value.split(/[,\n]/).map(x => x.trim()).filter(Boolean);
    if (parts.includes(v)) { b.classList.add('is-on'); return; }
    el.value = el.value.trim() ? el.value.replace(/[\s,]+$/, '') + sep + v : v;
    b.classList.add('is-on');
    const ev = new Event('input', { bubbles: true });
    ev.draftOk = true; // yarım kalan yazı koruması bunu da saklasın
    el.dispatchEvent(ev);
  });
}

// Kendi yazı tipiyle önizlemeli font seçici (yerel <select> Windows/Chrome'da Google Font göstermez)
let fpBound = false;
function ensureFontPickerEvents() {
  if (fpBound || typeof document === 'undefined') return;
  fpBound = true;
  const closeAll = (except = null) => {
    document.querySelectorAll('.fp-menu:not([hidden])').forEach(m => {
      const fp = m.closest('.fp');
      if (fp === except) return;
      m.hidden = true;
      const btn = fp && fp.querySelector('.fp-btn');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    });
  };
  document.addEventListener('click', e => {
    const opt = e.target.closest('.fp-opt');
    if (opt) {
      const fp = opt.closest('.fp');
      const val = opt.dataset.fpVal || '';
      const input = fp.querySelector('input[type="hidden"]');
      const label = fp.querySelector('.fp-val');
      const btn = fp.querySelector('.fp-btn');
      const menu = fp.querySelector('.fp-menu');
      fp.querySelectorAll('.fp-opt.is-sel').forEach(x => x.classList.remove('is-sel'));
      opt.classList.add('is-sel');
      if (label) {
        label.textContent = val || 'Seçilmedi';
        label.style.fontFamily = val ? `'${val}', sans-serif` : 'inherit';
      }
      if (menu) menu.hidden = true;
      if (btn) btn.setAttribute('aria-expanded', 'false');
      if (input) {
        input.value = val;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }
    const btn = e.target.closest('.fp-btn');
    if (btn) {
      const fp = btn.closest('.fp');
      const menu = fp && fp.querySelector('.fp-menu');
      if (!menu) return;
      const opening = menu.hidden;
      closeAll(fp);
      if (opening) {
        const list = String(fp.dataset.fpFonts || '').split('|').filter(Boolean);
        if (list.length) loadFonts(list);
        menu.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
        const sel = menu.querySelector('.fp-opt.is-sel');
        if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
      } else {
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
      }
      return;
    }
    if (!e.target.closest('.fp')) closeAll();
  });
}

export function fontPickerHtml({ id, value = '', fonts = [], allowEmpty = false, attr = '' } = {}) {
  ensureFontPickerEvents();
  if (value) loadFonts([value]);
  const list = [...new Set(fonts.filter(Boolean))];
  return `<div class="fp" data-fp data-fp-fonts="${esc(list.join('|'))}">
    <input type="hidden" ${attr} value="${esc(value)}">
    <button type="button" class="select fp-btn" id="${esc(id)}" aria-haspopup="listbox" aria-expanded="false">
      <span class="fp-val" style="font-family:${value ? `'${esc(value)}',sans-serif` : 'inherit'}">${esc(value || 'Seçilmedi')}</span>
    </button>
    <div class="fp-menu" role="listbox" hidden>
      ${allowEmpty ? `<button type="button" class="fp-opt ${!value ? 'is-sel' : ''}" data-fp-val="">Seçilmedi</button>` : ''}
      ${list.map(f => `<button type="button" class="fp-opt ${f === value ? 'is-sel' : ''}" data-fp-val="${esc(f)}" style="font-family:'${esc(f)}',sans-serif">${esc(f)}</button>`).join('')}
    </div>
  </div>`;
}
