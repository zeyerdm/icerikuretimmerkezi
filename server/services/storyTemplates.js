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

const ANTON = 'Anton';
const PLAY = 'Playfair Display';
const HAND = 'Caveat';
const SUN = '#f2b880';
const INK = '#1f2a30';
const P = { colorRole: 'primary' }; const S0 = { colorRole: 'secondary:0' }; const S1 = { colorRole: 'secondary:1' }; const DARK = { colorRole: 'dark' }; const ACC = { colorRole: 'accent' };
const deco = (role, extra = {}) => ({ ...role, deco: true, ...extra });
const HEAD = { fontRole: 'heading' }; const BODY = { fontRole: 'body' };
const low = { vAlign: 'bottom' }; const mid = { vAlign: 'middle' };
// fresh: marka renkleri ve fotoğraf yerine çizim (sharedTemplates.theme, sceneArt.js)
const tpl = (tid, name, slide) => ({ id: tid, name, kind: 'story', data: { format: '9:16', fresh: true, tones: true, slides: [slide] } });
const fade = (y, h, stops, extra = {}) => R(0, y, W, h, INK, { ...DARK, fixed: true, locked: true, gradient: { type: 'linear', angle: 90, stops: stops.map(([p, a]) => ({ c: INK, p, a, colorRole: 'dark' })) }, ...extra });
// Logo varsa logo, yoksa markanın adı
// Koyu ya da renkli zeminde logo beyaz bir plakanın üstünde durur (koyu logo kaybolmasın)
const SIGN = (x, y, w, h, align, color, extra = {}) => [...(color === '#ffffff' ? [R(x, y, w, h, '#ffffff', { radius: 22, ifHas: 'logo' })] : []), LOGO(color === '#ffffff' ? x + 18 : x, color === '#ffffff' ? y + 10 : y, color === '#ffffff' ? w - 36 : w, color === '#ffffff' ? h - 20 : h, { align: color === '#ffffff' ? 'center' : align, optional: true }), T('text', '{{BRAND}}', x, y + Math.round(h / 2 - 22), w, 34, color, SANS, { weight: 700, align, fixed: true, ifMissing: 'logo', maxH: 46, ...mid, ...BODY, ...extra })];
// Hap düğme: yazı kutunun ortasında, uzunsa küçülür
const PILL = (x, y, w, h, color, role, text, extra = {}) => [R(x, y, w, h, color, { radius: h / 2, ...role }), T('cta', text, x + 40, y + 16, w - 80, 38, '#ffffff', SANS, { id: 'hs-cta', align: 'center', maxH: h - 32, lineHeight: 1.1, ...mid, ...BODY, ...extra })];
const BURST = `<svg viewBox="-100 -100 200 200">${Array.from({ length: 8 }, (_, i) => `<rect x="-13" y="-96" width="26" height="192" rx="13" transform="rotate(${i * 22.5})" fill="currentColor"/>`).join('')}</svg>`;
const RING = '<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="78" fill="none" stroke="currentColor" stroke-width="44"/></svg>';
const SHIELD = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 1.5 21 4.6V11c0 5.6-3.9 9.9-9 11.5C6.9 20.9 3 16.6 3 11V4.6z"/></svg>';

// 1) Basında biz · üstte görsel, sınırda renkli etiket, altta büyük haber başlığı
function pressDark() {
  return tpl('hazir-story-haber-koyu', 'Story · Basında biz (koyu)', { bg: NAVY, bgRole: 'dark', layers: [
    PH(0, 0, W, 960, { scene: 'tepe' }), V(RING, 760, 700, 460, 460, SUN, deco(S1)),
    R(M, 910, 600, 100, GOLD, { radius: 50, ...ACC }), T('topic', 'Bizden bahsettiler', M + 40, 926, 520, 36, '#ffffff', SANS, { id: 'hs-kicker', align: 'center', maxH: 68, ...mid, ...BODY }),
    T('title', 'Haberin başlığı burada yer alır', M, 1060, CW, 104, '#ffffff', SERIF, { id: 'hs-title', weight: 400, ...HEAD, lineHeight: 1.08, maxH: 350, ...low }),
    T('text', 'Üniversite Adı', M, 1438, CW, 46, GOLD, SANS, { id: 'hs-org', ...ACC, ...BODY, lineHeight: 1.15, maxH: 58 }), T('text', '20 Kasım 2026', M, 1502, CW, 32, '#d5dbe0', SANS, { id: 'hs-date', weight: 500, ...BODY, maxH: 44 }),
    ...PILL(M, 1590, 580, 110, '#ffffff', {}, 'Haberin tamamı bağlantıda'), ...SIGN(W - M - 280, 1600, 280, 90, 'right', '#ffffff')
  ] });
}

// 2) Kampüs kartı · kurum adı üstte, eğik renkli yaprakların üstünde görsel, altta başlık
function campusCard() {
  return tpl('hazir-story-haber-kart', 'Story · Kampüs kartı (açık)', { bg: PAPER, bgRole: 'bg:0', layers: [
    V(RING, 720, -200, 620, 620, SUN, deco(S1, { opacity: 70 })), C(-240, 1420, 640, 640, TEAL, deco(P, { opacity: 18 })),
    T('topic', 'Bizden bahsettiler', M, 236, 620, 38, TEAL, SANS, { id: 'hs-kicker', ...P, ...BODY, maxH: 50 }),
    T('title', 'Üniversite Adı', M, 300, 820, 104, INK, SERIF, { id: 'hs-org', weight: 400, ...DARK, ...HEAD, lineHeight: 1.04, maxH: 260, ...mid }),
    R(M, 620, CW, 660, SUN, { radius: 48, rot: 4, ...deco(S1) }), R(M, 620, CW, 660, TEAL, { radius: 48, rot: -3, ...S0 }), PH(M, 620, CW, 660, { radius: 48, scene: 'yaprak' }),
    T('body', 'Haberin başlığı burada yer alır', M, 1350, CW, 62, INK, SANS, { id: 'hs-title', ...DARK, ...BODY, lineHeight: 1.18, maxH: 158, ...mid }),
    T('text', '20 Kasım 2026', M, 1522, CW, 32, INK2, SANS, { id: 'hs-date', weight: 500, ...BODY, maxH: 44 }),
    ...PILL(M, 1594, 560, 110, TEAL, P, 'Haberi okumak için dokun'), ...SIGN(W - M - 300, 1604, 300, 90, 'right', INK, DARK)
  ] });
}

// 3) Alıntı · yuvarlak görsel, dev tırnak, ortada söz
function quoteFull() {
  return tpl('hazir-story-haber-alinti', 'Story · Haberden alıntı (tam fotoğraf)', { bg: TEAL, bgRole: 'primary', layers: [
    C(120, 180, 840, 840, '#ffffff', { opacity: 12, locked: true }), C(200, 260, 680, 680, SUN, deco(S1)), PH(230, 290, 620, 620, { circle: true, scene: 'kemer' }),
    C(120, 720, 230, 230, NAVY, DARK), V(QUOTE, 168, 768, 134, 134, '#ffffff', { auto: 'dark' }),
    T('topic', 'Bizden bahsettiler', M, 990, CW, 36, '#ffffff', SANS, { id: 'hs-kicker', align: 'center', ...BODY, maxH: 50 }),
    T('title', '“Haberin başlığı burada yer alır”', M, 1050, CW, 96, '#ffffff', SERIF, { id: 'hs-title', weight: 400, align: 'center', ...HEAD, lineHeight: 1.08, maxH: 380, ...mid }),
    T('text', 'Üniversite Adı', M, 1452, CW, 42, '#ffffff', SANS, { id: 'hs-org', align: 'center', ...BODY, maxH: 56 }), T('text', '20 Kasım 2026', M, 1514, CW, 32, '#ffffff', SANS, { id: 'hs-date', weight: 500, align: 'center', ...BODY, maxH: 44 }),
    ...PILL(240, 1596, 600, 108, '#ffffff', {}, 'Haberin tamamı bağlantıda')
  ] });
}

// 4) Anlar · tam ekran görsel, altta küçük harfli dev başlık ve kısa özet
function moments() {
  return tpl('hazir-story-haber-anlar', 'Story · Anlar (tam fotoğraf, küçük harf başlık)', { bg: INK, bgRole: 'dark', layers: [
    PH(0, 0, W, H, { scene: 'geo' }), fade(560, 1360, [[0, 0], [34, 88], [100, 100]]),
    T('text', 'basında biz', M, 940, CW, 40, GOLD, SANS, { id: 'hs-kicker', ...ACC, ...BODY, maxH: 54 }),
    T('title', 'bizden bahsettiler.', M, 1000, CW, 150, '#ffffff', 'Space Grotesk', { id: 'hs-title', weight: 700, ...HEAD, lineHeight: 0.98, maxH: 310, ...mid }),
    T('body', 'Kısa haber özeti burada yer alır; bir iki cümleyle ne olduğunu anlat.', M, 1330, 860, 40, '#e7e8e9', SANS, { id: 'hs-desc', weight: 400, ...BODY, lineHeight: 1.35, maxH: 170 }),
    R(M, 1528, CW, 3, '#ffffff', { opacity: 40 }),
    T('text', '/ Üniversite Adı /', M, 1556, 560, 36, '#ffffff', SANS, { id: 'hs-org', ...BODY, maxH: 50 }), T('num', '20 Kasım 2026', 670, 1556, 320, 34, '#ffffff', SANS, { id: 'hs-date', weight: 500, align: 'right', ...BODY, maxH: 48 }),
    T('cta', 'haberin tamamı bağlantıda ↗', M, 1636, 620, 36, GOLD, SANS, { id: 'hs-cta', ...ACC, ...BODY, maxH: 50 }), ...SIGN(710, 1620, 280, 80, 'right', '#ffffff')
  ] });
}

// 5) Kalkan rozet · ışınlı zeminin önünde büyük kalkan, kalın dar başlık
function shieldBadge() {
  const on = { auto: 'primary' };
  return tpl('hazir-story-haber-rozet', 'Story · Kalkan rozet (kampanya)', { bg: NAVY, bgRole: 'dark', layers: [
    PH(0, 0, W, H, { scene: 'geo' }), R(0, 0, W, H, NAVY, { opacity: 62, fixed: true, locked: true, ...DARK }),
    V(SHIELD, 30, 238, 1020, 1300, SUN, deco(S1, { fit: 'stretch' })), V(SHIELD, 70, 282, 940, 1210, TEAL, { ...P, fit: 'stretch' }),
    T('topic', 'Bizden bahsettiler', 220, 540, 640, 42, '#ffffff', SANS, { id: 'hs-kicker', align: 'center', ...on, ...BODY, maxH: 56 }),
    T('title', 'Haberin başlığı burada', 200, 620, 680, 136, '#ffffff', ANTON, { id: 'hs-title', weight: 400, align: 'center', upper: true, ...on, lineHeight: 1.16, maxH: 480, ...mid }),
    T('text', 'Üniversite Adı', 260, 1120, 560, 50, '#ffffff', SANS, { id: 'hs-org', align: 'center', ...on, ...BODY, lineHeight: 1.15, maxH: 116, ...mid }),
    T('text', '20 Kasım 2026', 340, 1250, 400, 34, '#ffffff', SANS, { id: 'hs-date', weight: 500, align: 'center', ...on, ...BODY, maxH: 46 }),
    ...PILL(190, 1530, 700, 116, '#ffffff', {}, 'Haberin tamamı bağlantıda'), ...SIGN(340, 1670, 400, 70, 'center', '#ffffff')
  ] });
}

// 6) Düşünce · üstte sakin dev başlık, altta kemerli pencerede görsel
function thoughts() {
  return tpl('hazir-story-haber-dusunce', 'Story · Düşünce (ince başlık, koyu ton)', { bg: TEAL, bgRole: 'secondary:0', layers: [
    C(610, 760, 760, 760, SUN, deco(S1)), PH(300, 850, 690, 700, { radius: 345, scene: 'yaprak' }),
    T('topic', 'Bizden bahsettiler', M, 240, CW, 38, SUN, SANS, { id: 'hs-kicker', ...S1, ...BODY, maxH: 52 }),
    T('title', 'Haberin başlığı burada yer alır', M, 310, CW, 132, '#ffffff', SERIF, { id: 'hs-title', weight: 400, ...HEAD, lineHeight: 1.04, maxH: 440, vAlign: 'top' }),
    T('text', 'Üniversite Adı', M, 1590, CW, 42, '#ffffff', SANS, { id: 'hs-org', ...BODY, maxH: 56, ...mid }), T('text', '20 Kasım 2026', M, 1652, 420, 32, '#ffffff', SANS, { id: 'hs-date', weight: 500, ...BODY, maxH: 44 }),
    T('cta', 'Haberin tamamı bağlantıda', 520, 1654, 470, 32, SUN, SANS, { id: 'hs-cta', align: 'right', ...S1, ...BODY, maxH: 44 }), ...SIGN(M, 1360, 190, 90, 'left', '#ffffff')
  ] });
}

// 7) Manşet · dev dar başlık, üç sütun künye, altta görsel
function nightSeason() {
  const col = (i, lab, tid, val) => { const x = M + i * 310; return [T('text', lab, x, 900, 280, 30, GOLD, SANS, { align: 'center', fixed: true, ...ACC, ...BODY, maxH: 40 }), T('text', val, x, 944, 280, 34, '#ffffff', SANS, { ...(tid ? { id: tid } : { fixed: true }), weight: 600, align: 'center', ...BODY, lineHeight: 1.15, maxH: 82 })]; };
  return tpl('hazir-story-haber-gece', 'Story · Manşet (koyu panel, sarı dev başlık)', { bg: NAVY, bgRole: 'dark', layers: [
    PH(0, 1080, W, 840, { scene: 'tepe' }), R(0, 1064, W, 16, GOLD, ACC),
    T('topic', 'Basında', M, 240, CW, 42, '#ffffff', SANS, { id: 'hs-kicker', align: 'center', ...BODY, maxH: 56 }),
    T('title', 'Haberin başlığı', 60, 310, 960, 200, GOLD, ANTON, { id: 'hs-title', weight: 400, align: 'center', upper: true, lineHeight: 1.14, ...ACC, maxH: 560, ...mid }),
    ...col(0, 'Kurum', 'hs-org', 'Üniversite Adı'), ...col(1, 'Tarih', 'hs-date', '20 Kasım 2026'), ...col(2, 'Marka', '', '{{BRAND}}'),
    ...PILL(190, 1580, 700, 116, '#ffffff', {}, 'Haberin tamamı bağlantıda')
  ] });
}

// 8) Vizyon · üstte açık zeminde ortalı başlık, altta geniş kemerde görsel
function scaleVision() {
  return tpl('hazir-story-haber-olcek', 'Story · Vizyon (açık zemin, alt fotoğraf)', { bg: '#ecebe7', bgRole: 'bg:0', layers: [
    ...SIGN(290, 226, 500, 80, 'center', INK, DARK), C(-40, 850, 1160, 1160, SUN, deco(S1)), PH(20, 910, 1040, 1010, { radius: 520, scene: 'tepe' }),
    T('topic', 'Bizden bahsettiler', M, 330, CW, 38, TEAL, SANS, { id: 'hs-kicker', align: 'center', ...P, ...BODY, maxH: 52 }),
    T('title', 'Haberin *başlığı* burada', M, 390, CW, 120, INK, 'Montserrat', { id: 'hs-title', weight: 800, align: 'center', lineHeight: 1.04, ...DARK, highlight: TEAL, highlightRole: 'primary', ...HEAD, maxH: 330, ...mid }),
    T('text', 'Üniversite Adı', M, 734, CW, 42, INK2, SANS, { id: 'hs-org', align: 'center', ...BODY, maxH: 56 }), T('text', '20 Kasım 2026', M, 794, CW, 32, INK2, SANS, { id: 'hs-date', weight: 500, align: 'center', ...BODY, maxH: 44 }),
    ...PILL(190, 1590, 700, 116, '#ffffff', {}, 'Haberin tamamı bağlantıda')
  ] });
}

// 9) Odak · sol üstte kalın başlık, sağ altta büyük yuvarlak görsel
function keepGoing() {
  return tpl('hazir-story-haber-devam', 'Story · Odak (koyu ton, sol üst başlık)', { bg: NAVY, bgRole: 'dark', layers: [
    C(230, 900, 1000, 1000, TEAL, deco(P)), PH(290, 960, 880, 880, { circle: true, scene: 'geo' }), V(BURST, 60, 1040, 280, 280, SUN, deco(S1)),
    R(M, 240, 14, 520, GOLD, ACC),
    T('topic', 'Bizden bahsettiler', M + 50, 236, 800, 38, GOLD, SANS, { id: 'hs-kicker', ...ACC, ...BODY, maxH: 52 }),
    T('title', 'Haberin başlığı burada', M + 50, 300, 850, 136, '#ffffff', SANS, { id: 'hs-title', weight: 800, ...HEAD, lineHeight: 1.02, maxH: 440 , ...mid }),
    T('text', 'Üniversite Adı', M + 50, 770, 850, 44, '#ffffff', SANS, { id: 'hs-org', ...BODY, maxH: 58 }), T('body', 'Kısa haber özeti burada yer alır.', M + 50, 836, 760, 36, '#c7ccd2', SANS, { id: 'hs-desc', weight: 400, lineHeight: 1.3, ...BODY, maxH: 100 }),
    ...PILL(M, 1590, 580, 110, '#ffffff', {}, 'Haberin tamamı bağlantıda'), T('text', '20 Kasım 2026', M + 50, 944, 280, 32, '#ffffff', SANS, { id: 'hs-date', weight: 600, auto: 'dark', ...BODY, maxH: 44 })
  ] });
}

// 10) Kolaj · serif dev başlık, farklı boyda üç görsel
function collage() {
  return tpl('hazir-story-haber-kolaj', 'Story · Kolaj (serif başlık, üç fotoğraf)', { bg: PAPER, bgRole: 'bg:0', layers: [
    T('topic', 'Bizden bahsettiler', M, 236, 560, 38, TEAL, SANS, { id: 'hs-kicker', ...P, ...BODY, maxH: 52 }), ...SIGN(W - M - 320, 222, 320, 76, 'right', INK, DARK),
    T('title', 'Haberin başlığı burada yer alır', M, 310, CW, 124, INK, PLAY, { id: 'hs-title', weight: 700, lineHeight: 1.04, ...DARK, ...HEAD, maxH: 400, ...mid }),
    T('text', 'Üniversite Adı', M, 730, CW, 44, INK2, SANS, { id: 'hs-org', ...BODY, maxH: 58 }),
    V(RING, 760, 1330, 420, 420, SUN, deco(S1)),
    PH(M, 820, 430, 710, { radius: 215, scene: 'yaprak' }), PH(M + 460, 820, 440, 340, { id: 'hs-photo2', scene: 'tepe' }), PH(M + 460, 1190, 440, 340, { id: 'hs-photo3', radius: 170, scene: 'geo' }),
    T('text', '20 Kasım 2026', M, 1632, 300, 34, INK, SANS, { id: 'hs-date', weight: 600, ...DARK, ...BODY, maxH: 46 }), ...PILL(420, 1594, 570, 110, TEAL, P, 'Haberin tamamı bağlantıda')
  ] });
}

// 11) Ekip masası · altı yuvarlak portre, ortada el yazısı davet
function teamTable() {
  const seat = (i, x, y) => [
    C(x - 12, y - 12, 294, 294, SUN, deco(S1)), PH(x, y, 270, 270, { id: `ek-p${i}`, circle: true, scene: 'kisi' }),
    T('text', 'Ad Soyad', x - 25, y + 288, 320, 52, '#ffffff', HAND, { id: `ek-n${i}`, align: 'center', lineHeight: 1, maxH: 56 }), T('text', 'Görevi', x - 25, y + 342, 320, 36, '#ffffff', SANS, { id: `ek-r${i}`, weight: 400, align: 'center', ...BODY, maxH: 46 })
  ];
  const xs = [75, 405, 735];
  return tpl('hazir-story-duyuru-ekip', 'Story · Ekip masası (yuvarlak fotoğraflar)', { bg: TEAL, bgRole: 'primary', layers: [
    V(RING, -260, 1180, 760, 760, '#ffffff', { opacity: 10, locked: true }), V(BURST, 800, 180, 240, 240, SUN, deco(S1)),
    T('topic', '{{BRAND}} ekibi', M, 240, 700, 40, '#ffffff', SANS, { ...BODY, maxH: 54 }), T('title', 'Tanışalım', M, 300, 690, 170, '#ffffff', ANTON, { weight: 400, ...HEAD, lineHeight: 1.05, maxH: 200, ...mid }),
    ...xs.flatMap((x, i) => seat(i + 1, x, 580)), ...xs.flatMap((x, i) => seat(i + 4, x, 1060)),
    T('text', 'Yeni dönemde bu ekiple sahadayız', M, 1530, CW, 68, '#ffffff', HAND, { align: 'center', lineHeight: 1, maxH: 76, ...mid }), ...SIGN(290, 1640, 500, 90, 'center', '#ffffff')
  ] });
}

// --- Kampüs duyuruları: kurumun ürünü açtığı üniversiteyi büyük adıyla duyuran story'ler ---
// 12) Kampüs gece · üstte görsel, dev üniversite adı, renkli düğme
function campusNight() {
  return tpl('hazir-story-kampus-gece', 'Story · Kampüste (gece fotoğrafı, dev ad)', { bg: NAVY, bgRole: 'dark', layers: [
    PH(0, 0, W, 1000, { scene: 'kemer' }), fade(560, 442, [[0, 0], [100, 100]]),
    R(290, 220, 500, 116, NAVY, { radius: 58, ...DARK, strokeW: 4, strokeColor: '#ffffff', ifMissing: 'logo' }), ...SIGN(330, 238, 420, 80, 'center', '#ffffff'),
    R(250, 900, 580, 100, GOLD, { radius: 50, ...ACC }), T('topic', 'Deneme erişimi', 290, 916, 500, 40, '#ffffff', SANS, { id: 'hs-kicker', align: 'center', ...BODY, maxH: 68, ...mid }),
    T('title', 'Örnek Üniversitesi', 60, 1040, W - 120, 146, '#ffffff', SANS, { id: 'hs-org', weight: 800, align: 'center', lineHeight: 1.02, ...HEAD, maxH: 320, ...mid }),
    T('body', 'Öğrenciler ve akademisyenler için deneme erişimine açıldı.', 110, 1380, W - 220, 46, '#d5dbe0', SANS, { id: 'hs-title', weight: 400, align: 'center', lineHeight: 1.3, ...BODY, maxH: 130, ...mid }),
    T('text', '20 Kasım 2026', M, 1524, CW, 32, '#d5dbe0', SANS, { id: 'hs-date', weight: 500, align: 'center', ...BODY, maxH: 44 }), ...PILL(140, 1590, 800, 120, TEAL, P, 'Erişim detaylarını incele ↗', { size: 44 })
  ] });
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

// 13) Kampüs açık · kitap ve terazi çizimi, serif dev üniversite adı
function campusLight() {
  return tpl('hazir-story-kampus-acik', 'Story · Kampüste (açık, kitap ve terazi)', { bg: '#f7f8f5', bgRole: 'bg:0', layers: [
    C(170, 200, 740, 740, SUN, deco(S1, { opacity: 55 })), V(WAVES, 400, 1500, 680, 420, TEAL, { locked: true, ...deco(S0), fit: 'stretch' }),
    ...SIGN(290, 226, 500, 90, 'center', INK, DARK), V(BOOK, 90, 500, 900, 432, TEAL, deco(P, { on: 'secondary:1' })), V(SCALE, 380, 340, 320, 296, INK, DARK),
    T('topic', '{{BRAND}} kampüslerde', M, 966, CW, 40, TEAL, SANS, { id: 'hs-kicker', align: 'center', ...P, ...BODY, maxH: 54 }),
    T('title', 'Örnek Üniversitesi', 50, 1030, W - 100, 160, INK, SERIF, { id: 'hs-org', weight: 400, align: 'center', lineHeight: 1.02, ...DARK, ...HEAD, maxH: 330, ...mid }),
    T('body', 'Öğrenciler ve akademisyenler için deneme erişimi başladı.', 130, 1376, W - 260, 46, INK2, SANS, { id: 'hs-title', weight: 400, align: 'center', lineHeight: 1.3, ...BODY, maxH: 130, ...mid }),
    T('text', '20 Kasım 2026', M, 1524, CW, 32, INK2, SANS, { id: 'hs-date', weight: 500, align: 'center', ...BODY, maxH: 44 }), ...PILL(240, 1590, 600, 116, TEAL, P, 'Erişim detayları ↗', { size: 44 })
  ] });
}

export const STORY_TEMPLATES = [pressDark(), campusCard(), quoteFull(), moments(), shieldBadge(), thoughts(), nightSeason(), scaleVision(), keepGoing(), collage(), teamTable(), campusNight(), campusLight()];
// "Haberden story" akışının doldurabildiği şablonlar (kurum, başlık ve tarih alanı olanlar; fotoğraf yeri isteğe bağlı)
const has = (t, id) => t.data.slides[0].layers.some(l => l.id === id);
export const NEWS_STORY_TEMPLATES = STORY_TEMPLATES.filter(t => has(t, 'hs-title') && has(t, 'hs-org') && has(t, 'hs-date'));
export const storyHasPhoto = id => { const t = STORY_TEMPLATES.find(x => x.id === id); return !!t && has(t, 'hs-photo'); };

export const STORY_TEMPLATE_IDS = NEWS_STORY_TEMPLATES.map(t => t.id);
