// Duyuru story şablonları (9:16): markanın yer aldığı bir haberi / blog yazısını (ör. üniversitenin "Lexonomi kampüsümüzdeydi"
// yazısı) hikâyede paylaşmak için. "Haberden story" akışı kimliği "hs-" ile başlayan kutuları haberden doldurur:
// hs-kicker (üst etiket), hs-org (kurum adı), hs-title (haber başlığı), hs-desc (kısa özet), hs-date (tarih), hs-cta (bağlantı çağrısı),
// hs-photo (haberin görseli). Önemli yazılar Instagram'ın üst (profil) ve alt (yanıt) şeritlerinden uzak tutulur.
let n = 0;
const id = () => `hs${(n++).toString(36)}`;
const W = 1080;
const H = 1920;
const M = 90;
const CW = W - 2 * M;

const NAVY = '#142d3a';
const TEAL = '#2b7a8a';
const GOLD = '#c4a879';
const PAPER = '#f7f6f2';
const INK2 = '#5f6d75';
const SERIF = 'DM Serif Display';
const SANS = 'Inter';

const T = (role, text, x, y, w, size, color, font, extra = {}) => Object.assign({ id: id(), type: 'text', role, text, x, y, w, size, color, font, weight: 700, align: 'left' }, extra);
const R = (x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'shape', shape: 'rect', x, y, w, h, color, radius: 0 }, extra);
const V = (svg, x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'vector', svg, x, y, w, h, color, recolor: true }, extra);
const PH = (x, y, w, h, extra = {}) => Object.assign({ id: 'hs-photo', type: 'image', imageRole: 'image', x, y, w, h, fit: 'cover' }, extra);
const LOGO = (x, y, w, h, extra = {}) => Object.assign({ id: id(), type: 'image', imageRole: 'logo', role: 'logo', x, y, w, h, align: 'left' }, extra);
const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const LINK = svg('<path d="M7 17L17 7M9 7h8v8"/>');
const QUOTE = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 18v-5c0-4 2-7 6-8l1 2c-2 1-3 2-3 4h3v7zm9 0v-5c0-4 2-7 6-8l1 2c-2 1-3 2-3 4h3v7z"/></svg>';

// 1) Basında biz · üstte haber fotoğrafı, altta koyu panel
function pressDark() {
  return { id: 'hazir-story-haber-koyu', name: 'Story · Basında biz (koyu)', kind: 'story', data: { format: '9:16', slides: [
    { bg: NAVY, bgRole: 'dark', layers: [
      PH(0, 0, W, 1120),
      R(0, 700, W, 440, NAVY, { fixed: true, gradient: { type: 'linear', angle: 90, stops: [{ c: NAVY, p: 0, a: 0, colorRole: 'dark' }, { c: NAVY, p: 100, a: 100, colorRole: 'dark' }] } }),
      R(M, 1060, 90, 6, GOLD, { colorRole: 'accent' }),
      T('topic', 'BİZDEN BAHSETTİLER', M, 1090, CW, 26, GOLD, SANS, { id: 'hs-kicker', weight: 700, letterSpacing: 6, upper: true, colorRole: 'accent', maxH: 36 }),
      T('text', 'Üniversite Adı', M, 1140, CW, 38, '#ffffff', SANS, { id: 'hs-org', weight: 700, fontRole: 'body', lineHeight: 1.25, maxH: 100 }),
      T('title', 'Haberin başlığı burada yer alır', M, 1260, CW, 64, '#ffffff', SERIF, { id: 'hs-title', weight: 400, fontRole: 'heading', lineHeight: 1.12, maxH: 300 }),
      T('text', '20 Kasım 2026', M, 1580, 500, 26, '#c9d2d6', SANS, { id: 'hs-date', weight: 600, letterSpacing: 3, upper: true, fontRole: 'body', maxH: 36 }),
      R(M, 1630, 560, 96, GOLD, { radius: 48, colorRole: 'accent' }),
      T('cta', 'Haberin tamamı bağlantıda', M + 40, 1662, 440, 30, NAVY, SANS, { id: 'hs-cta', weight: 700, fontRole: 'body', maxH: 40 }),
      V(LINK, M + 488, 1660, 38, 38, NAVY),
      LOGO(W - M - 220, 1636, 220, 86, { align: 'right' })
    ] }
  ] } };
}

// 2) Kampüs kartı · açık zemin, yuvarlak köşeli fotoğraf kartı, kurum adı büyük
function campusCard() {
  return { id: 'hazir-story-haber-kart', name: 'Story · Kampüs kartı (açık)', kind: 'story', data: { format: '9:16', slides: [
    { bg: PAPER, bgRole: 'bg:0', layers: [
      LOGO(M, 230, 230, 90),
      T('topic', 'BİZDEN BAHSETTİLER', M + 300, 262, CW - 300, 24, TEAL, SANS, { id: 'hs-kicker', weight: 700, letterSpacing: 5, upper: true, align: 'right', colorRole: 'secondary:0', maxH: 34 }),
      R(M, 350, CW, 2, NAVY, { colorRole: 'primary' }),
      T('title', 'Üniversite Adı', M, 400, CW, 66, NAVY, SERIF, { id: 'hs-org', weight: 400, colorRole: 'primary', fontRole: 'heading', lineHeight: 1.08, maxH: 220 }),
      R(M - 6, 654, CW + 12, 712, '#ffffff', { radius: 40, shadow: 30, shadowColor: '#142d3a22' }),
      PH(M + 18, 672, CW - 36, 676, { radius: 28 }),
      T('body', 'Haberin başlığı burada yer alır', M, 1410, CW, 44, NAVY, SANS, { id: 'hs-title', weight: 700, colorRole: 'primary', fontRole: 'body', lineHeight: 1.25, maxH: 170 }),
      T('text', '20 Kasım 2026', M, 1590, 500, 24, INK2, SANS, { id: 'hs-date', weight: 600, letterSpacing: 3, upper: true, fontRole: 'body', maxH: 34 }),
      R(M, 1640, 600, 90, TEAL, { radius: 45, colorRole: 'secondary:0' }),
      T('cta', 'Haberi okumak için dokun', M + 36, 1670, 480, 28, '#ffffff', SANS, { id: 'hs-cta', weight: 700, fontRole: 'body', maxH: 38 }),
      V(LINK, M + 532, 1666, 36, 36, '#ffffff')
    ] }
  ] } };
}

// 3) Alıntı · tam ekran fotoğraf, alttan koyulaşan geçiş, tırnak içinde başlık
function quoteFull() {
  return { id: 'hazir-story-haber-alinti', name: 'Story · Haberden alıntı (tam fotoğraf)', kind: 'story', data: { format: '9:16', slides: [
    { bg: NAVY, bgRole: 'dark', layers: [
      PH(0, 0, W, H),
      R(0, 640, W, 1280, NAVY, { fixed: true, gradient: { type: 'linear', angle: 90, stops: [{ c: NAVY, p: 0, a: 0, colorRole: 'dark' }, { c: NAVY, p: 45, a: 82, colorRole: 'dark' }, { c: NAVY, p: 100, a: 100, colorRole: 'dark' }] } }),
      R(M, 230, 300, 64, NAVY, { radius: 32, opacity: 70, colorRole: 'dark' }),
      T('topic', 'BİZDEN BAHSETTİLER', M, 250, 300, 22, '#ffffff', SANS, { id: 'hs-kicker', weight: 700, letterSpacing: 3, align: 'center', upper: true, maxH: 30 }),
      V(QUOTE, M, 1000, 100, 100, GOLD, { colorRole: 'accent' }),
      T('title', '“Haberin başlığı burada yer alır”', M, 1130, CW, 62, '#ffffff', SERIF, { id: 'hs-title', weight: 400, fontRole: 'heading', lineHeight: 1.15, maxH: 360 }),
      R(M, 1520, 80, 4, GOLD, { colorRole: 'accent' }),
      T('text', 'Üniversite Adı', M, 1550, CW, 32, '#ffffff', SANS, { id: 'hs-org', weight: 700, fontRole: 'body', maxH: 84 }),
      T('text', '20 Kasım 2026', M, 1600, 520, 24, '#c9d2d6', SANS, { id: 'hs-date', weight: 600, letterSpacing: 3, upper: true, fontRole: 'body', maxH: 34 }),
      T('cta', 'Haberin tamamı bağlantıda  ↗', M, 1660, 640, 28, GOLD, SANS, { id: 'hs-cta', weight: 700, colorRole: 'accent', fontRole: 'body', maxH: 38 }),
      LOGO(W - M - 200, 1640, 200, 80, { align: 'right' })
    ] }
  ] } };
}

export const STORY_TEMPLATES = [pressDark(), campusCard(), quoteFull()];
export const STORY_TEMPLATE_IDS = STORY_TEMPLATES.map(t => t.id);
