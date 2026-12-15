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
const C = (x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'shape', shape: 'circle', x, y, w, h, color, radius: 0 }, extra);
const V = (svg, x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'vector', svg, x, y, w, h, color, recolor: true }, extra);
const PH = (x, y, w, h, extra = {}) => Object.assign({ id: 'hs-photo', type: 'image', imageRole: 'image', x, y, w, h, fit: 'cover' }, extra);
const LOGO = (x, y, w, h, extra = {}) => Object.assign({ id: id(), type: 'image', imageRole: 'logo', role: 'logo', x, y, w, h, align: 'left' }, extra);
const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const LINK = svg('<path d="M7 17L17 7M9 7h8v8"/>');
const QUOTE = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 18v-5c0-4 2-7 6-8l1 2c-2 1-3 2-3 4h3v7zm9 0v-5c0-4 2-7 6-8l1 2c-2 1-3 2-3 4h3v7z"/></svg>';

// 1) Basında biz · tam fotoğraf + yüzen koyu cam kart + yumuşak ışık katmanı
function pressDark() {
  return { id: 'hazir-story-haber-koyu', name: 'Story · Basında biz (koyu)', kind: 'story', data: { format: '9:16', slides: [
    { bg: NAVY, bgRole: 'dark', layers: [
      PH(0, 0, W, 1260),
      R(0, 740, W, 540, NAVY, { fixed: true, gradient: { type: 'linear', angle: 90, stops: [{ c: NAVY, p: 0, a: 0, colorRole: 'dark' }, { c: NAVY, p: 100, a: 100, colorRole: 'dark' }] } }),
      C(680, 1380, 560, 560, TEAL, { locked: true, opacity: 16, colorRole: 'secondary:0' }),
      C(-140, 1020, 420, 420, GOLD, { locked: true, opacity: 12, colorRole: 'accent' }),
      R(M - 20, 1020, CW + 40, 730, NAVY, { radius: 32, opacity: 92, colorRole: 'dark', strokeColor: GOLD, strokeW: 2, strokeColorRole: 'accent' }),
      R(M + 12, 1060, 90, 6, GOLD, { colorRole: 'accent' }),
      T('topic', 'BİZDEN BAHSETTİLER', M + 12, 1090, CW - 24, 26, GOLD, SANS, { id: 'hs-kicker', weight: 700, letterSpacing: 6, upper: true, colorRole: 'accent', maxH: 36 }),
      T('text', 'Üniversite Adı', M + 12, 1140, CW - 24, 38, '#ffffff', SANS, { id: 'hs-org', weight: 700, fontRole: 'body', lineHeight: 1.25, maxH: 100 }),
      T('title', 'Haberin başlığı burada yer alır', M + 12, 1260, CW - 24, 62, '#ffffff', SERIF, { id: 'hs-title', weight: 400, fontRole: 'heading', lineHeight: 1.12, maxH: 290 }),
      T('text', '20 Kasım 2026', M + 12, 1574, 500, 26, '#c9d2d6', SANS, { id: 'hs-date', weight: 600, letterSpacing: 3, upper: true, fontRole: 'body', maxH: 36 }),
      R(M + 12, 1628, 540, 92, GOLD, { radius: 46, colorRole: 'accent' }),
      T('cta', 'Haberin tamamı bağlantıda', M + 48, 1658, 430, 28, NAVY, SANS, { id: 'hs-cta', weight: 700, fontRole: 'body', maxH: 40 }),
      V(LINK, M + 492, 1656, 36, 36, NAVY),
      LOGO(W - M - 230, 1632, 210, 84, { align: 'right' })
    ] }
  ] } };
}

// 2) Kampüs kartı · yumuşak köşe dokuları, katmanlı yuvarlak kart çerçevesi
function campusCard() {
  return { id: 'hazir-story-haber-kart', name: 'Story · Kampüs kartı (açık)', kind: 'story', data: { format: '9:16', slides: [
    { bg: PAPER, bgRole: 'bg:0', layers: [
      C(740, -140, 520, 520, TEAL, { locked: true, opacity: 12, colorRole: 'secondary:0' }),
      C(-160, 1340, 540, 540, GOLD, { locked: true, opacity: 14, colorRole: 'accent' }),
      LOGO(M, 230, 230, 90),
      T('topic', 'BİZDEN BAHSETTİLER', M + 300, 262, CW - 300, 24, TEAL, SANS, { id: 'hs-kicker', weight: 700, letterSpacing: 5, upper: true, align: 'right', colorRole: 'secondary:0', maxH: 34 }),
      R(M, 350, CW, 2, NAVY, { colorRole: 'primary' }),
      T('title', 'Üniversite Adı', M, 400, CW, 66, NAVY, SERIF, { id: 'hs-org', weight: 400, colorRole: 'primary', fontRole: 'heading', lineHeight: 1.08, maxH: 220 }),
      R(M + 16, 676, CW, 688, TEAL, { radius: 40, opacity: 18, colorRole: 'secondary:0' }),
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

// 3) Alıntı · üstte çerçeveli editoryal fotoğraf, altta radyal ışıklı alıntı
function quoteFull() {
  return { id: 'hazir-story-haber-alinti', name: 'Story · Haberden alıntı (tam fotoğraf)', kind: 'story', data: { format: '9:16', slides: [
    { bg: NAVY, bgRole: 'dark', layers: [
      C(-180, 1200, 620, 620, TEAL, { locked: true, opacity: 18, colorRole: 'secondary:0' }),
      C(720, 160, 480, 480, GOLD, { locked: true, opacity: 14, colorRole: 'accent' }),
      PH(M, 240, CW, 720, { radius: 32 }),
      R(M + 24, 264, 290, 56, NAVY, { radius: 28, opacity: 82, colorRole: 'dark' }),
      T('topic', 'BİZDEN BAHSETTİLER', M + 24, 282, 290, 20, '#ffffff', SANS, { id: 'hs-kicker', weight: 700, letterSpacing: 3, align: 'center', upper: true, maxH: 28 }),
      V(QUOTE, M, 1000, 96, 96, GOLD, { colorRole: 'accent' }),
      T('title', '“Haberin başlığı burada yer alır”', M, 1126, CW, 62, '#ffffff', SERIF, { id: 'hs-title', weight: 400, fontRole: 'heading', lineHeight: 1.15, maxH: 360 }),
      R(M, 1516, 80, 4, GOLD, { colorRole: 'accent' }),
      T('text', 'Üniversite Adı', M, 1546, CW, 32, '#ffffff', SANS, { id: 'hs-org', weight: 700, fontRole: 'body', maxH: 84 }),
      T('text', '20 Kasım 2026', M, 1598, 520, 24, '#c9d2d6', SANS, { id: 'hs-date', weight: 600, letterSpacing: 3, upper: true, fontRole: 'body', maxH: 34 }),
      T('cta', 'Haberin tamamı bağlantıda  ↗', M, 1658, 640, 28, GOLD, SANS, { id: 'hs-cta', weight: 700, colorRole: 'accent', fontRole: 'body', maxH: 38 }),
      LOGO(W - M - 200, 1638, 200, 80, { align: 'right' })
    ] }
  ] } };
}

// --- Duyuru panoları: fotoğraf ağırlıklı, güçlü tipografili story düzenleri (editoryal dergi / kampanya afişi estetiği) ---
const ANTON = 'Anton';
const GROT = 'Space Grotesk';
const PLAY = 'Playfair Display';
const HAND = 'Caveat';
const fade = (y, h, c, stops, role = 'dark') => R(0, y, W, h, c, { fixed: true, gradient: { type: 'linear', angle: 90, stops: stops.map(([p, a]) => ({ c, p, a, colorRole: role })) } });
const SHIELD = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 1.5 21 4.6V11c0 5.6-3.9 9.9-9 11.5C6.9 20.9 3 16.6 3 11V4.6z"/></svg>';

// 4) Anlar · tam ekran fotoğraf, alt kısımda küçük harf büyük başlık, iki sütunlu künye
function moments() {
  const INK = '#0d0f10';
  return { id: 'hazir-story-haber-anlar', name: 'Story · Anlar (tam fotoğraf, küçük harf başlık)', kind: 'story', data: { format: '9:16', slides: [
    { bg: INK, bgRole: 'dark', layers: [
      PH(0, 0, W, H),
      fade(820, 1100, INK, [[0, 0], [35, 70], [100, 96]]),
      T('title', 'bizden bahsettiler.', M, 1060, 640, 104, '#ffffff', GROT, { id: 'hs-title', weight: 500, lineHeight: 0.98, letterSpacing: -2, fontRole: 'heading', maxH: 310 }),
      T('text', 'BASINDA BİZ', 760, 1080, 230, 22, '#ffffff', SANS, { id: 'hs-kicker', weight: 600, letterSpacing: 2, upper: true, lineHeight: 1.15, maxH: 60 }),
      T('text', '/ Üniversite Adı /', M, 1395, 640, 26, '#d4d6d8', SANS, { id: 'hs-org', weight: 400, letterSpacing: 1, fontRole: 'body', maxH: 70 }),
      T('body', 'Kısa haber özeti burada yer alır; bir iki cümleyle ne olduğunu anlat.', M, 1480, 400, 25, '#e7e8e9', SANS, { id: 'hs-desc', weight: 400, lineHeight: 1.45, fontRole: 'body', maxH: 220 }),
      T('num', '20 Kasım 2026', 560, 1480, 430, 50, '#ffffff', GROT, { id: 'hs-date', weight: 400, align: 'right', maxH: 120, lineHeight: 1.05 }),
      T('cta', 'haberin tamamı bağlantıda', 560, 1610, 430, 24, '#d4d6d8', SANS, { id: 'hs-cta', weight: 500, align: 'right', maxH: 34 }),
      T('text', 'arşiv · {{BRAND}}', 560, 1690, 430, 20, '#9da2a6', SANS, { weight: 500, align: 'right', fixed: true, maxH: 30 })
    ] }
  ] } };
}

// 5) Kalkan rozet · fotoğrafın üstünde yarı saydam büyük rozet, kalın sıkışık büyük harfler, beyaz etiket şerit
function shieldBadge() {
  return { id: 'hazir-story-haber-rozet', name: 'Story · Kalkan rozet (kampanya)', kind: 'story', data: { format: '9:16', slides: [
    { bg: NAVY, bgRole: 'dark', layers: [
      PH(0, 0, W, H),
      R(0, 0, W, H, NAVY, { opacity: 22, fixed: true, colorRole: 'dark' }),
      V(SHIELD, 0, 290, W, 1360, NAVY, { colorRole: 'primary', opacity: 82, fit: 'stretch' }),
      T('topic', 'BİZDEN BAHSETTİLER', 160, 470, 760, 30, '#ffffff', SANS, { id: 'hs-kicker', weight: 700, letterSpacing: 6, align: 'center', upper: true, maxH: 40 }),
      R(300, 530, 480, 3, '#ffffff', { opacity: 55, fixed: true }),
      T('title', 'Haberin başlığı burada', 150, 570, 780, 116, '#ffffff', ANTON, { id: 'hs-title', weight: 400, align: 'center', upper: true, lineHeight: 1.02, maxH: 500 }),
      R(300, 1105, 480, 3, '#ffffff', { opacity: 55, fixed: true }),
      T('text', 'ÜNİVERSİTE ADI', 160, 1135, 760, 54, '#ffffff', ANTON, { id: 'hs-org', weight: 400, align: 'center', upper: true, lineHeight: 1.08, maxH: 125 }),
      R(220, 1290, 640, 104, '#ffffff', { radius: 10 }),
      T('cta', 'Haberin tamamı bağlantıda', 240, 1322, 600, 36, NAVY, SANS, { id: 'hs-cta', weight: 800, align: 'center', upper: true, colorRole: 'primary', maxH: 46 }),
      T('text', '20 Kasım 2026', 160, 1430, 760, 26, '#ffffff', SANS, { id: 'hs-date', weight: 600, letterSpacing: 3, align: 'center', upper: true, maxH: 36 }),
      LOGO(440, 1660, 200, 76, { align: 'center' })
    ] }
  ] } };
}

// 6) Düşünce · koyu yeşil tonlu tam fotoğraf, ince büyük başlık üstte, daktilo havasında alt yazılar
function thoughts() {
  const G = '#10231b';
  return { id: 'hazir-story-haber-dusunce', name: 'Story · Düşünce (ince başlık, koyu ton)', kind: 'story', data: { format: '9:16', slides: [
    { bg: G, bgRole: 'dark', layers: [
      PH(0, 0, W, H),
      fade(0, H, G, [[0, 88], [38, 35], [70, 30], [100, 90]]),
      T('text', 'Üniversite Adı', 560, 236, 430, 22, '#cfdccf', GROT, { id: 'hs-org', weight: 400, align: 'right', lineHeight: 1.3, maxH: 60 }),
      T('title', 'Haberin başlığı burada yer alır', M, 320, 860, 108, '#eef3ec', SANS, { id: 'hs-title', weight: 300, lineHeight: 1.0, letterSpacing: -3, fontRole: 'heading', maxH: 560 }),
      T('topic', 'Bizden bahsettiler', M, 920, 860, 32, '#dfe8dc', GROT, { id: 'hs-kicker', weight: 400, letterSpacing: 3, maxH: 44 }),
      LOGO(M, 1530, 190, 70),
      T('cta', 'Haberin tamamı bağlantıda.', M, 1650, 600, 26, '#e3a64b', GROT, { id: 'hs-cta', weight: 500, letterSpacing: 1, colorRole: 'accent', maxH: 36 }),
      T('text', '20 Kasım 2026', 690, 1652, 300, 22, '#cfdccf', GROT, { id: 'hs-date', weight: 400, align: 'right', maxH: 32 })
    ] }
  ] } };
}

// 7) Gece sezonu · üstte koyu panel ve sarı dev başlık, sayı künyesi; altta fotoğraf
function nightSeason() {
  const D = '#0f1a14'; const Y = '#f2c230';
  return { id: 'hazir-story-haber-gece', name: 'Story · Manşet (koyu panel, sarı dev başlık)', kind: 'story', data: { format: '9:16', slides: [
    { bg: D, bgRole: 'dark', layers: [
      PH(0, 1010, W, 910),
      fade(1010, 160, D, [[0, 100], [100, 0]]),
      R(250, 296, 120, 3, Y, { colorRole: 'accent' }),
      R(710, 296, 120, 3, Y, { colorRole: 'accent' }),
      T('topic', 'BASINDA', 380, 280, 320, 28, Y, SANS, { id: 'hs-kicker', weight: 700, letterSpacing: 5, align: 'center', upper: true, colorRole: 'accent', maxH: 36 }),
      T('title', 'Haberin başlığı', 60, 350, 960, 150, Y, ANTON, { id: 'hs-title', weight: 400, align: 'center', upper: true, lineHeight: 0.95, colorRole: 'accent', maxH: 430 }),
      ...[['KURUM', 'hs-org', 'Üniversite Adı'], ['TARİH', 'hs-date', '20 Kasım 2026'], ['MARKA', '', '{{BRAND}}']].flatMap(([lab, id, val], i) => {
        const x = M + i * 310;
        return [T('text', lab, x, 812, 280, 18, '#8fa196', SANS, { weight: 700, letterSpacing: 3, align: 'center', fixed: true, maxH: 26 }),
          T('text', val, x, 842, 280, 22, '#e9eee9', SANS, Object.assign({ weight: 600, align: 'center', lineHeight: 1.25, maxH: 58 }, id ? { id } : { fixed: true }))];
      }),
      T('cta', 'Haberin tamamı bağlantıda', M, 930, CW, 24, '#c9d3cc', SANS, { id: 'hs-cta', weight: 500, align: 'center', maxH: 34 }),
      LOGO(M, 1650, 200, 76)
    ] }
  ] } };
}

// 8) Ölçek · açık zemin, ortada logo ve iki tonlu başlık, alt yarı tam genişlik fotoğraf
function scaleVision() {
  return { id: 'hazir-story-haber-olcek', name: 'Story · Vizyon (açık zemin, alt fotoğraf)', kind: 'story', data: { format: '9:16', slides: [
    { bg: '#ecebe7', bgRole: 'bg:0', layers: [
      LOGO(440, 226, 200, 72, { align: 'center' }),
      T('topic', 'BİZDEN BAHSETTİLER', M, 338, CW, 24, TEAL, SANS, { id: 'hs-kicker', weight: 700, letterSpacing: 6, align: 'center', upper: true, colorRole: 'secondary:0', maxH: 34 }),
      T('title', 'Haberin *başlığı* burada', M, 392, CW, 96, NAVY, 'Montserrat', { id: 'hs-title', weight: 800, align: 'center', lineHeight: 1.02, letterSpacing: -2, colorRole: 'primary', highlight: '#d9572b', highlightRole: 'accent', fontRole: 'heading', maxH: 300 }),
      T('text', 'ÜNİVERSİTE ADI', M, 728, CW, 26, INK2, SANS, { id: 'hs-org', weight: 700, letterSpacing: 4, align: 'center', upper: true, maxH: 70 }),
      T('text', '20 Kasım 2026', M, 812, CW, 22, INK2, SANS, { id: 'hs-date', weight: 500, letterSpacing: 2, align: 'center', maxH: 30 }),
      PH(0, 900, W, 1020),
      R(250, 1630, 580, 92, '#ffffff', { radius: 46 }),
      T('cta', 'Haberin tamamı bağlantıda', 270, 1660, 540, 28, NAVY, SANS, { id: 'hs-cta', weight: 700, align: 'center', colorRole: 'primary', maxH: 36 })
    ] }
  ] } };
}

// 9) Devam · koyu tonlu tam fotoğraf, sol üstte etiket ve kalın başlık, ince çizgi
function keepGoing() {
  const D = '#0b0f14';
  return { id: 'hazir-story-haber-devam', name: 'Story · Odak (koyu ton, sol üst başlık)', kind: 'story', data: { format: '9:16', slides: [
    { bg: D, bgRole: 'dark', layers: [
      PH(0, 0, W, H),
      fade(0, H, D, [[0, 92], [42, 55], [70, 25], [100, 75]]),
      T('topic', '# BİZDEN BAHSETTİLER', M, 240, CW, 20, '#c7ccd2', SANS, { id: 'hs-kicker', weight: 700, letterSpacing: 6, upper: true, maxH: 30 }),
      T('title', 'Haberin başlığı burada', M, 290, 800, 112, '#ffffff', SANS, { id: 'hs-title', weight: 700, lineHeight: 1.0, letterSpacing: -2, fontRole: 'heading', maxH: 360 }),
      T('text', 'Üniversite Adı', M, 680, 800, 34, '#d7dbe0', SANS, { id: 'hs-org', weight: 500, fontRole: 'body', lineHeight: 1.2, maxH: 84 }),
      T('body', 'Kısa haber özeti burada yer alır.', M, 780, 560, 22, '#a3abb4', SANS, { id: 'hs-desc', weight: 400, lineHeight: 1.45, fontRole: 'body', maxH: 100 }),
      R(M, 910, 90, 4, '#ffffff', { opacity: 85 }),
      T('text', '{{BRAND}}', M, 1606, 500, 24, '#ffffff', SANS, { weight: 800, letterSpacing: 5, upper: true, fixed: true, maxH: 34 }),
      T('text', '20 Kasım 2026', M, 1650, 500, 22, '#c7ccd2', SANS, { id: 'hs-date', weight: 500, maxH: 32 }),
      T('cta', 'Haberin tamamı bağlantıda ↗', 520, 1650, 470, 22, '#ffffff', SANS, { id: 'hs-cta', weight: 600, align: 'right', maxH: 32 })
    ] }
  ] } };
}

// 10) Kolaj · kâğıt zemin, serif dev başlık ve üç dikey fotoğraf şeridi (her şeride ayrı görsel)
function collage() {
  return { id: 'hazir-story-haber-kolaj', name: 'Story · Kolaj (serif başlık, üç fotoğraf)', kind: 'story', data: { format: '9:16', slides: [
    { bg: PAPER, bgRole: 'bg:0', layers: [
      T('topic', 'BİZDEN BAHSETTİLER', M, 232, 600, 22, TEAL, SANS, { id: 'hs-kicker', weight: 700, letterSpacing: 5, upper: true, colorRole: 'secondary:0', maxH: 32 }),
      LOGO(W - M - 180, 220, 180, 60, { align: 'right' }),
      T('title', 'Haberin başlığı burada yer alır', M, 290, CW, 94, '#111111', PLAY, { id: 'hs-title', weight: 700, lineHeight: 1.0, letterSpacing: -1, colorRole: 'primary', fontRole: 'heading', maxH: 400 }),
      T('text', 'Üniversite Adı', M, 712, CW, 30, INK2, SANS, { id: 'hs-org', weight: 600, fontRole: 'body', maxH: 76 }),
      PH(M, 820, 290, 740),
      PH(M + 305, 820, 290, 740, { id: 'hs-photo2' }),
      PH(M + 610, 820, 290, 740, { id: 'hs-photo3' }),
      T('text', '20 Kasım 2026', M, 1600, 420, 24, '#111111', SANS, { id: 'hs-date', weight: 600, letterSpacing: 2, upper: true, maxH: 34 }),
      T('cta', 'Haberin tamamı bağlantıda', 470, 1600, 470, 24, '#111111', SANS, { id: 'hs-cta', weight: 600, align: 'right', maxH: 34 }),
      V(LINK, W - M - 34, 1598, 34, 34, '#111111')
    ] }
  ] } };
}

// 11) Ekip masası · ortada dikey yazılı masa, iki yanda yuvarlak ekip fotoğrafları ve el yazısı isimler (her kişiye ayrı görsel)
function teamTable() {
  const BG = '#2f7c86';
  const seat = (x, y, i) => [
    PH(x, y, 210, 210, { id: `ek-p${i}`, circle: true }),
    T('text', 'Ad Soyad', x - 20, y + 220, 250, 44, '#ffffff', HAND, { id: `ek-n${i}`, weight: 700, align: 'center', maxH: 52 }),
    T('text', 'Görevi', x - 20, y + 268, 250, 28, '#d9eef0', HAND, { id: `ek-r${i}`, weight: 600, align: 'center', maxH: 36 })
  ];
  return { id: 'hazir-story-duyuru-ekip', name: 'Story · Ekip masası (yuvarlak fotoğraflar)', kind: 'story', data: { format: '9:16', slides: [
    { bg: BG, bgRole: 'secondary:0', layers: [
      T('topic', '{{BRAND}} · EKİBİMİZ', M, 236, CW, 24, '#ffffff', SANS, { weight: 700, letterSpacing: 6, align: 'center', upper: true, maxH: 34 }),
      R(345, 330, 390, 1250, '#eeeeec', { radius: 18, shadow: 40, shadowColor: '#00000040' }),
      T('title', 'EKİP', -85, 860, 1250, 230, BG, ANTON, { weight: 400, align: 'center', upper: true, rot: 90, colorRole: 'secondary:0', maxH: 250 }),
      ...seat(80, 360, 1), ...seat(80, 780, 2), ...seat(80, 1200, 3),
      ...seat(790, 360, 4), ...seat(790, 780, 5), ...seat(790, 1200, 6),
      T('text', 'Yeni dönemde bu ekiple sahadayız', M, 1630, CW, 48, '#ffffff', HAND, { weight: 700, align: 'center', maxH: 60 }),
      LOGO(440, 1700, 200, 60, { align: 'center' })
    ] }
  ] } };
}

// --- Kampüs duyuruları: kurumun ürünü açtığı üniversiteyi büyük adıyla duyuran story'ler ---
const CYAN = '#3fe0d2';

// 12) Kampüs gece · üstte gece kampüs fotoğrafı, ortada çerçeveli etiket, dev üniversite adı, açık turkuaz düğme
function campusNight() {
  const D = '#06101a';
  return { id: 'hazir-story-kampus-gece', name: 'Story · Kampüste (gece fotoğrafı, dev ad)', kind: 'story', data: { format: '9:16', slides: [
    { bg: D, bgRole: 'dark', layers: [
      PH(0, 0, W, 1120),
      fade(0, 470, D, [[0, 78], [55, 30], [100, 0]]),
      fade(560, 580, D, [[0, 0], [55, 82], [100, 100]]),
      LOGO(290, 70, 500, 130, { align: 'center' }),
      T('topic', 'KAMPÜSLERDE', M, 228, CW, 34, CYAN, SANS, { weight: 700, letterSpacing: 20, align: 'center', upper: true, fixed: true, maxH: 44 }),
      R(250, 858, 580, 86, D, { radius: 43, opacity: 85, strokeColor: CYAN, strokeW: 3 }),
      T('topic', 'DENEME ERİŞİMİ', 270, 882, 540, 32, CYAN, SANS, { id: 'hs-kicker', weight: 700, letterSpacing: 9, align: 'center', upper: true, maxH: 40 }),
      T('title', 'Örnek Üniversitesi', 60, 985, W - 120, 132, '#ffffff', SANS, { id: 'hs-org', weight: 800, align: 'center', lineHeight: 1.0, letterSpacing: -2, fontRole: 'heading', maxH: 300 }),
      T('body', 'Öğrenciler ve akademisyenler için deneme erişimine açıldı.', 110, 1325, W - 220, 44, '#c9d0d6', SANS, { id: 'hs-title', weight: 400, align: 'center', lineHeight: 1.3, fontRole: 'body', maxH: 180 }),
      R(140, 1545, 800, 140, '#7fd2dc', { radius: 70, colorRole: 'secondary:0' }),
      T('cta', 'Erişim detaylarını incele ↗', 170, 1594, 740, 44, '#0a1620', SANS, { id: 'hs-cta', weight: 800, align: 'center', fontRole: 'body', maxH: 54 }),
      T('text', '20 Kasım 2026', M, 1712, CW, 22, '#7d8a94', SANS, { id: 'hs-date', weight: 500, letterSpacing: 3, align: 'center', upper: true, maxH: 32 })
    ] }
  ] } };
}

// Açık kitap (yelpaze sayfalar + ağ noktaları) ve adalet terazisi; tek renkli, markanın rengine boyanır
const BOOK = (() => {
  const leaf = (ex, ey, bend) => {
    const one = x => `M200 188 Q${x((200 + ex) / 2 - 8)} ${ey - bend} ${x(ex)} ${ey} Q${x((200 + ex) / 2 + 20)} ${(188 + ey) / 2 + 40} 200 188Z`;
    return one(v => v) + ' ' + one(v => 400 - v);
  };
  const pages = [[4, 176, 6], [14, 146, 22], [30, 116, 30], [54, 90, 34], [84, 70, 34], [118, 58, 30]].map(([x, y, b]) => `<path d="${leaf(x, y, b)}" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-opacity=".55" stroke-width="1.2"/>`).join('');
  const dots = [[50, 150], [92, 128], [128, 146], [150, 112], [250, 112], [272, 146], [308, 128], [350, 150], [80, 168], [320, 168]];
  const net = `<path d="M50 150 92 128 128 146 150 112M250 112 272 146 308 128 350 150M92 128 80 168M308 128 320 168" stroke="currentColor" stroke-opacity=".5" stroke-width=".8" fill="none"/>`;
  return `<svg viewBox="0 0 400 200">${pages}${net}${dots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" fill="currentColor"/>`).join('')}<ellipse cx="200" cy="192" rx="150" ry="5" fill="currentColor" fill-opacity=".18"/></svg>`;
})();
const SCALE = '<svg viewBox="0 0 240 220" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><circle cx="120" cy="12" r="7" fill="currentColor"/><path d="M120 19v190M24 46Q72 30 120 34Q168 30 216 46"/><path d="M30 46 6 120M30 46l24 74M210 46l-24 74M210 46l24 74" stroke-width="1.4"/><path d="M0 120h60Q56 136 30 136T0 120zM180 120h60q-4 16-30 16t-30-16z" fill="currentColor" fill-opacity=".35"/><path d="M104 209h32" stroke-width="6"/></svg>';
const WAVES = '<svg viewBox="0 0 400 300" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M0 300C120 250 220 210 400 60"/><path d="M40 300C150 260 250 220 400 100" stroke-opacity=".7"/><path d="M90 300C190 268 280 236 400 140" stroke-opacity=".5"/><path d="M150 300C230 276 310 250 400 180" stroke-opacity=".35"/></svg>';

// 13) Kampüs açık · nane tonlu açık zemin, kitap ve terazi çizimi, serif dev üniversite adı, lacivert düğme
function campusLight() {
  const BG = '#f7f8f5';
  const MINT = '#5fd9c6';
  return { id: 'hazir-story-kampus-acik', name: 'Story · Kampüste (açık, kitap ve terazi)', kind: 'story', data: { format: '9:16', slides: [
    { bg: BG, bgRole: 'bg:0', layers: [
      C(-260, -200, 640, 640, MINT, { locked: true, opacity: 10, colorRole: 'secondary:0' }),
      C(760, 1500, 620, 620, MINT, { locked: true, opacity: 9, colorRole: 'secondary:0' }),
      V(WAVES, 540, 1560, 540, 360, MINT, { locked: true, opacity: 70, colorRole: 'secondary:0', fit: 'stretch' }),
      LOGO(290, 70, 500, 130, { align: 'center' }),
      V(BOOK, 40, 320, 1000, 480, MINT, { colorRole: 'secondary:0' }),
      V(SCALE, 390, 214, 300, 278, '#6f8f8c'),
      R(M, 846, 90, 2, NAVY, { colorRole: 'primary' }),
      T('topic', '{{BRAND}} KAMPÜSLERDE', 200, 830, 680, 30, NAVY, SANS, { id: 'hs-kicker', weight: 600, letterSpacing: 8, align: 'center', upper: true, colorRole: 'primary', maxH: 40 }),
      R(W - M - 90, 846, 90, 2, NAVY, { colorRole: 'primary' }),
      T('title', 'Örnek Üniversitesi', 50, 930, W - 100, 140, NAVY, SERIF, { id: 'hs-org', weight: 400, align: 'center', lineHeight: 1.0, colorRole: 'primary', fontRole: 'heading', maxH: 300 }),
      T('body', 'Öğrenciler ve akademisyenler için deneme erişimi başladı.', 130, 1335, W - 260, 42, NAVY, SANS, { id: 'hs-title', weight: 400, align: 'center', lineHeight: 1.3, colorRole: 'primary', fontRole: 'body', maxH: 170 }),
      R(262, 1540, 556, 108, NAVY, { radius: 54, colorRole: 'primary' }),
      T('cta', 'Erişim detayları ↗', 282, 1574, 516, 38, '#ffffff', SANS, { id: 'hs-cta', weight: 700, align: 'center', fontRole: 'body', maxH: 46 }),
      T('text', '20 Kasım 2026', M, 1690, CW, 22, INK2, SANS, { id: 'hs-date', weight: 500, letterSpacing: 3, align: 'center', upper: true, maxH: 32 })
    ] }
  ] } };
}

export const STORY_TEMPLATES = [pressDark(), campusCard(), quoteFull(), moments(), shieldBadge(), thoughts(), nightSeason(), scaleVision(), keepGoing(), collage(), teamTable(), campusNight(), campusLight()];
// "Haberden story" akışının doldurabildiği şablonlar (kurum, başlık ve tarih alanı olanlar; fotoğraf yeri isteğe bağlı)
const has = (t, id) => t.data.slides[0].layers.some(l => l.id === id);
export const NEWS_STORY_TEMPLATES = STORY_TEMPLATES.filter(t => has(t, 'hs-title') && has(t, 'hs-org') && has(t, 'hs-date'));
export const storyHasPhoto = id => { const t = STORY_TEMPLATES.find(x => x.id === id); return !!t && has(t, 'hs-photo'); };

export const STORY_TEMPLATE_IDS = NEWS_STORY_TEMPLATES.map(t => t.id);
