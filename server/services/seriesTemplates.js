// Seri / ızgara hazır şablonları: profilde yan yana gelen postların tek panosu (kare = 1080×1350).
// "Bağlı seri": her kare tek başına anlamlı; bir motif (yay, çizgi, leke) kare sınırlarından geçerek kareleri birleştirir.
// "Tutarlı seri": kareler birbirine değmez; aynı renk, yazı ve düzen tekrar eder.
// Rol işaretli (bgRole / colorRole / fontRole / {{BRAND}}): sharedTemplates.theme ile hedef markanın kimliğine çevrilir;
// rolsüz renkler şablonun kendi paletidir. Fotoğraf yerleri imageRole 'image' (markanın görseli yoksa "Görsel alanı").
// Panoya yayılan çizim katmanları kilitlidir (altlarındaki öğelere tıklanabilsin); Katmanlar panelinden açılır.
// Düzenleyicide "Böl ve paylaş" ile kare kare postlara bölünür (posts.split). Örnek metinler değiştirilmek içindir.
let n = 0;
const id = () => `sr${(n++).toString(36)}`;
const W = 1080; const H = 1350;
// k. karenin (1..9, soldan sağa, yukarıdan aşağı) sol üst köşesi
const at = k => [((k - 1) % 3) * W, Math.floor((k - 1) / 3) * H];
const T = (role, text, x, y, w, size, color, font, extra = {}) => Object.assign({ id: id(), type: 'text', role, text, x, y, w, size, color, font, weight: 700, align: 'left' }, extra);
const R = (x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'shape', shape: 'rect', x, y, w, h, color, radius: 0 }, extra);
const C = (x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'shape', shape: 'circle', x, y, w, h, color, radius: 0 }, extra);
const V = (svg, x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'vector', svg, x, y, w, h, color, recolor: true }, extra);
// Fotoğraf yeri: markanın görseli varsa o, yoksa gri "Görsel alanı" kutusu (köşe / daire korunur)
const PH = (x, y, w, h, extra = {}) => Object.assign({ id: id(), type: 'image', imageRole: 'image', x, y, w, h, fit: 'cover' }, extra);
const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${d}</svg>`;
// Panonun tamamına yayılan serbest çizim (lekeler, çizgiler): tek vektör katman, bölünürken her kareye kendi parçası düşer
const board = (paths, h, { fill = true, sw = 6 } = {}) => `<svg viewBox="0 0 3240 ${h}" width="3240" height="${h}">${paths.map(d => fill
  ? `<path d="${d}" fill="currentColor"/>` : `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</svg>`;
const IC = {
  scale: svg('<path d="M12 3v18M5 7h14M7 7l-3 7h6zM17 7l-3 7h6zM8 21h8"/>'),
  book: svg('<path d="M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4z"/><path d="M20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  doc: svg('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h4"/>'),
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  star: svg('<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.3l6.1-.7z"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  quote: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 18v-5c0-4 2-7 6-8l1 2c-2 1-3 2-3 4h3v7zm9 0v-5c0-4 2-7 6-8l1 2c-2 1-3 2-3 4h3v7z"/></svg>'
};
// İnce çerçeve (içi boş dikdörtgen): dört çizgi
const frame = (x, y, w, h, color, t = 4, extra = {}) => [R(x, y, w, t, color, extra), R(x, y + h - t, w, t, color, extra), R(x, y, t, h, color, extra), R(x + w - t, y, t, h, color, extra)];
// more: ek panolar (kaydırmalı post için). 1. pano kapaklar (giriş), sonrakiler her karenin devam sayfaları (gelişme, sonuç);
// "Böl ve paylaş" her kareyi bu sayfalarla birlikte kaydırmalı posta çevirir.
const tpl = (id0, name, format, bg, layers, bgRole = null, more = []) => ({ id: id0, name, kind: 'seri', data: { format, slides: [layers, ...more].map(ls => Object.assign({ bg, layers: ls }, bgRole ? { bgRole } : {})) } });
// Devam sayfaları: her kare için bir "gelişme" (üç madde) ve bir "sonuç" (kapanış cümlesi + çağrı) sayfası; kapakla aynı renk ve yazı
const story = (p, tiles) => {
  const tag = (x, t) => [T('text', '{{BRAND}}', x + 90, 96, 600, 26, p.accent, p.bodyFont, { weight: 700, letterSpacing: 6, upper: true, fontRole: 'body', colorRole: p.accentRole }),
    T('text', t, x + 590, 96, 400, 26, p.soft, p.bodyFont, { weight: 600, align: 'right', letterSpacing: 4, upper: true, fontRole: 'body' })];
  const mid = tiles.flatMap((c, i) => { const x = i * W; return [
    ...tag(x, 'Devamı'),
    T('text', c.kicker, x + 90, 220, 900, 26, p.accent, p.bodyFont, { weight: 700, letterSpacing: 5, upper: true, fontRole: 'body', colorRole: p.accentRole }),
    T('title', c.title, x + 90, 270, 900, 76, p.ink, p.headFont, { weight: p.headWeight, lineHeight: 1.06, fontRole: 'heading' }),
    ...c.points.flatMap(([t, d], j) => { const y = 540 + j * 210; return [
      T('text', '0' + (j + 1), x + 90, y, 150, 64, p.accent, p.headFont, { weight: p.headWeight, fontRole: 'heading', colorRole: p.accentRole }),
      T('text', t, x + 250, y, 740, 40, p.ink, p.bodyFont, { weight: 700, fontRole: 'body' }),
      T('body', d, x + 250, y + 60, 740, 30, p.soft, p.bodyFont, { weight: 500, lineHeight: 1.4, fontRole: 'body' }),
      R(x + 90, y + 170, 900, 2, p.accent, { colorRole: p.accentRole, opacity: 35 })]; }),
    T('text', 'Kaydır', x + 90, 1226, 200, 26, p.soft, p.bodyFont, { weight: 600, letterSpacing: 4, upper: true, fontRole: 'body' }),
    V(IC.arrow, x + 250, 1220, 38, 38, p.accent, { colorRole: p.accentRole })]; });
  const end = tiles.flatMap((c, i) => { const x = i * W; return [
    C(x + 400, 760, 680, 680, p.accent, { colorRole: p.accentRole, opacity: 16 }),
    ...tag(x, 'Sonuç'),
    V(IC.quote, x + 90, 250, 90, 90, p.accent, { colorRole: p.accentRole }),
    T('title', c.end, x + 90, 380, 900, 92, p.ink, p.headFont, { weight: p.headWeight, lineHeight: 1.06, fontRole: 'heading' }),
    T('body', c.endBody, x + 90, 740, 760, 34, p.soft, p.bodyFont, { weight: 500, lineHeight: 1.45, fontRole: 'body' }),
    R(x + 90, 920, 420, 88, p.accent, { radius: 44, colorRole: p.accentRole }),
    T('cta', c.cta, x + 90, 948, 420, 30, p.onAccent, p.bodyFont, { weight: 700, align: 'center', fontRole: 'body' }),
    T('text', 'markan.com', x + 90, 1230, 600, 24, p.soft, p.bodyFont, { weight: 600, letterSpacing: 4, fontRole: 'body' })]; });
  return [mid, end];
};

// 1) Lansman üçlüsü (Lexonomi lansman serisinden): Neden biz? · logo ve vaat · Biz kimiz? — altın ufuk yayı birleştirir
function launchTrio() {
  const NAVY = '#142d3a'; const DEEP = '#0f2330'; const GOLD = '#c4a879'; const CREAM = '#f7f6f2'; const MUTE = '#9fb3bd'; const LINE = '#22495a';
  const head = (t, x, y, w, size, color, extra = {}) => T('title', t, x, y, w, size, color, 'DM Serif Display', Object.assign({ weight: 400, fontRole: 'heading' }, extra));
  const small = (role, t, x, y, w, size, color, extra = {}) => T(role, t, x, y, w, size, color, 'Inter', Object.assign({ weight: 600, fontRole: 'body' }, extra));
  const row = (icon, label, y) => [R(2250, y, 84, 84, DEEP, { radius: 18, strokeW: 2, strokeColor: GOLD, strokeColorRole: 'secondary' }), V(icon, 2270, y + 20, 44, 44, GOLD, { colorRole: 'secondary' }),
    small('text', label, 2360, y + 24, 700, 34, CREAM, { weight: 500 })];
  return tpl('hazir-seri-lansman', 'Lansman üçlüsü · ufuk yayı', 'S1x3', NAVY, [
    C(560, 860, 2120, 2120, LINE), C(566, 866, 2108, 2108, NAVY, { colorRole: 'primary' }),
    C(720, 960, 1800, 1800, GOLD, { colorRole: 'secondary' }), C(726, 966, 1788, 1788, DEEP),
    R(0, 1180, 3240, 2, LINE),
    small('text', 'NEDEN {{BRAND}}?', 90, 110, 800, 26, GOLD, { weight: 700, letterSpacing: 8, upper: true, colorRole: 'secondary' }),
    head('Aradığın kalite', 90, 230, 900, 66, CREAM),
    head('daha yakın,\ndaha kolay', 90, 320, 900, 92, GOLD, { lineHeight: 1.02, colorRole: 'secondary' }),
    head('tek bir yerde.', 90, 520, 900, 66, CREAM),
    small('body', 'Özenle hazırlanır, güvenle ulaşır;\ngerisini bize bırak.', 90, 650, 640, 32, MUTE, { weight: 500, lineHeight: 1.4 }),
    R(90, 1040, 470, 84, DEEP, { radius: 42, strokeW: 2, strokeColor: GOLD, strokeColorRole: 'secondary' }),
    small('cta', 'Hemen keşfet', 90, 1066, 470, 30, CREAM, { align: 'center' }),
    small('text', '01 / 03', 90, 1240, 300, 24, MUTE, { letterSpacing: 4 }),
    T('text', '{{BRAND}}', 1080, 360, 1080, 108, CREAM, 'Inter', { weight: 400, align: 'center', letterSpacing: 22, upper: true, fontRole: 'body' }),
    small('subtitle', 'Sizin için özenle hazırlandı.\nÇok yakında buradayız.', 1170, 520, 900, 36, MUTE, { weight: 500, align: 'center', lineHeight: 1.4 }),
    R(1330, 690, 200, 2, GOLD, { colorRole: 'secondary' }), R(1710, 690, 200, 2, GOLD, { colorRole: 'secondary' }), V(IC.star, 1584, 654, 72, 72, GOLD, { colorRole: 'secondary' }),
    small('text', 'Yakında yayında', 1080, 1220, 1080, 30, GOLD, { weight: 700, align: 'center', letterSpacing: 6, colorRole: 'secondary' }),
    small('text', 'BİZ KİMİZ?', 2250, 110, 700, 26, GOLD, { weight: 700, letterSpacing: 8, colorRole: 'secondary' }),
    head('Kaliteyi ve güveni', 2250, 230, 900, 62, CREAM),
    head('bir araya getiren', 2250, 310, 900, 62, GOLD, { colorRole: 'secondary' }),
    head('yenilikçi bir marka.', 2250, 390, 900, 62, CREAM),
    ...row(IC.check, 'Binlerce mutlu müşteri', 560), ...row(IC.check, 'Özenle seçilmiş ürünler', 670),
    ...row(IC.check, 'Hızlı ve güvenli teslimat', 780), ...row(IC.check, 'Her zaman ulaşılabilir destek', 890),
    small('text', 'markan.com   ·   03 / 03', 2250, 1240, 900, 24, MUTE, { align: 'right', letterSpacing: 3 })
  ], 'primary');
}

// 2) Leke ve kemer (3×3, bağlı): organik lekeler kare sınırlarını aşar, kemerli fotoğraflar iki kareye yayılır,
// başlık çaprazda tekrar eder, dikey tarih ve her karede aynı köşede üç nokta imzası
function blobArch() {
  const CREAM = '#f5ede1'; const BLUE = '#b8ccd4'; const TAN = '#d4b38a'; const DARK = '#3a2a1f';
  const head = (t, x, y, w, size, extra = {}) => T('title', t, x, y, w, size, DARK, 'Poppins', Object.assign({ weight: 800, lineHeight: 1, fontRole: 'heading', colorRole: 'primary' }, extra));
  const body = (t, x, y, w, extra = {}) => T('body', t, x, y, w, 34, DARK, 'Poppins', Object.assign({ weight: 500, lineHeight: 1.45, fontRole: 'body' }, extra));
  const dots = k => { const [x, y] = at(k); return [0, 1, 2].map(i => C(x + 900 + i * 32, y + 70, 20, 20, DARK, { colorRole: 'primary' })); };
  const vert = (t, cx, cy, w, size, extra = {}) => T('text', t, cx - w / 2, cy - size * 0.6, w, size, DARK, 'Poppins', Object.assign({ weight: 800, rot: 90, align: 'center', letterSpacing: 6, fontRole: 'heading', colorRole: 'primary' }, extra));
  return tpl('hazir-seri-leke-kemer', 'Leke ve kemer · 3×3 bağlı', 'S3x3', CREAM, [
    V(board(['M 600 0 C 900 120 1300 80 1500 260 C 1700 440 1550 700 1300 760 C 1050 820 900 620 700 560 C 500 500 420 200 600 0 Z',
      'M 0 1700 C 250 1600 500 1750 560 2000 C 620 2250 420 2500 200 2520 C 80 2530 0 2480 0 2400 Z',
      'M 1900 2350 C 2200 2200 2600 2300 2700 2600 C 2800 2900 2600 3200 2300 3150 C 2000 3100 1700 2900 1750 2650 C 1780 2500 1820 2400 1900 2350 Z'], 4000), 0, 0, 3240, 4000, BLUE, { fit: 'stretch', locked: true }),
    V(board(['M 2300 0 L 3240 0 L 3240 900 C 3000 1000 2700 900 2600 700 C 2500 500 2250 350 2300 0 Z',
      'M 0 3100 C 300 2950 700 3050 800 3350 C 900 3650 700 3900 400 4000 L 0 4000 Z',
      'M 1950 1450 C 2150 1380 2350 1500 2330 1700 C 2310 1900 2100 1980 1960 1900 C 1820 1820 1800 1520 1950 1450 Z',
      'M 1500 3700 C 1700 3550 2000 3600 2100 3800 L 2150 4000 L 1450 4000 Z'], 4000), 0, 0, 3240, 4000, TAN, { fit: 'stretch', locked: true, colorRole: 'secondary' }),
    // Fotoğraflar (kemerli): 1–2, 5–6 ve 8–9 sınırından geçenler panoyu birleştirir
    PH(420, 230, 900, 640, { radius: 320 }), PH(2680, 800, 440, 440, { circle: true }), PH(90, 1870, 760, 700, { radius: 360 }),
    PH(1350, 1610, 1100, 700, { radius: 350 }), PH(300, 2790, 690, 600, { radius: 300 }), PH(1500, 3220, 1000, 640, { radius: 320 }),
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap(dots),
    // 1: başlık · 2: dikey tarih · 3: alıntı
    head('Sabah\nKahvesi', 90, 960, 900, 104), body('#kahvesever', 90, 1210, 600, { size: 28 }),
    body('Güne yavaş başla.', 1170, 1000, 600, { size: 40, weight: 700 }), vert('12.09.2026', 2020, 675, 760, 60),
    V(IC.quote, 2250, 190, 110, 110, DARK, { colorRole: 'primary' }), body('Bazen kahve kadar sert, bazen süt kadar yumuşak.', 2250, 340, 560),
    // 4: metin ve fotoğraf · 5: başlık · 6: dikey başlık
    body('Taze çekilmiş çekirdek, doğru sıcaklık ve biraz sabır.', 90, 1530, 820),
    head('Sabah Kahvesi', 1170, 2380, 900, 84),
    vert('Sabah Kahvesi', 3060, 2025, 1000, 110),
    // 7: dikey etiket ve başlık · 8: metin · 9: dikey tarih
    vert('#kahvesever', 160, 3090, 600, 30, { weight: 600, letterSpacing: 4, rot: -90 }), head('Sabah\nKahvesi', 90, 3480, 900, 96),
    body('Bazen kahve kadar sert, bazen süt kadar yumuşak.', 1170, 2880, 560),
    vert('12.09.2026', 3100, 3250, 760, 60), body('#kahvesever', 2250, 3930, 700, { size: 28 })
  ]);
}

// 3) Tek hat (3×3, bağlı): ince beyaz bir çizgi dokuz karenin hepsinden geçip gözü dolaştırır; büyük fotoğraflar
// iki kareye taşar; marka adı tam ortada (5. kare); tek renk ailesi, dikey yazılar, az metin
function singleLine() {
  const GREEN = '#6e8b74'; const LIGHT = '#eef3ef'; const WHITE = '#ffffff';
  const serif = (t, x, y, w, size, extra = {}) => T('text', t, x, y, w, size, WHITE, 'Playfair Display', Object.assign({ weight: 400, fontRole: 'heading' }, extra));
  const body = (t, x, y, w, extra = {}) => T('body', t, x, y, w, 36, WHITE, 'Outfit', Object.assign({ weight: 400, lineHeight: 1.45, align: 'center', fontRole: 'body' }, extra));
  const line = 'M 150 1240 L 150 820 Q 150 700 270 700 L 2500 700 Q 2620 700 2620 820 L 2620 1900 Q 2620 2020 2500 2020 L 980 2020 Q 860 2020 860 2140 L 860 3300 Q 860 3420 980 3420 L 2900 3420 Q 3020 3420 3020 3540 L 3020 3900';
  return tpl('hazir-seri-tek-hat', 'Tek hat · 3×3 bağlı', 'S3x3', GREEN, [
    PH(360, 0, 1500, 980), PH(60, 1910, 960, 700), PH(1700, 1650, 1100, 1000), PH(1300, 3200, 1800, 850),
    V(board([line], 4000, { fill: false, sw: 5 }), 0, 0, 3240, 4000, WHITE, { fit: 'stretch', locked: true }),
    serif('Sağlıklı Evler', 150 - 350, 500 - 30, 700, 54, { rot: -90, align: 'center' }),
    body('Antibakteriyel, tek katta tam örtücü boyalar.', 2250, 360, 900),
    body('Evini koruyan, duvarını güzelleştiren yenilikçi boyalar.', 90, 1500, 900),
    T('title', '{{BRAND}}', 1080, 1730, 1080, 170, WHITE, 'Outfit', { weight: 800, align: 'center', fontRole: 'heading' }),
    C(2860, 1460, 240, 240, LIGHT), serif('akıllı\nyaşam', 2860, 1520, 240, 44, { align: 'center', lineHeight: 1, color: GREEN, colorRole: 'primary' }),
    R(160, 2700 + 560, 580, 300, WHITE, { radius: 24 }),
    T('text', 'Hatırlatma', 160, 2700 + 600, 580, 30, '#1b1f3b', 'Outfit', { weight: 700, align: 'center' }),
    T('text', 'Evin, kişiliğinin aynasıdır.', 160, 2700 + 660, 580, 32, '#1b1f3b', 'Outfit', { weight: 400, align: 'center' }),
    R(160, 2700 + 760, 580, 2, '#d9dde3'), T('cta', 'Kabul et', 160, 2700 + 785, 580, 30, GREEN, 'Outfit', { weight: 700, align: 'center', colorRole: 'primary' }),
    T('text', 'MARKAN.COM', 90, 2700 + 1230, 900, 24, WHITE, 'Outfit', { weight: 600, align: 'center', letterSpacing: 6 }),
    serif('Premium kalite', 1240 - 350, 2700 + 700 - 30, 700, 54, { rot: -90, align: 'center' }),
    body('Su bazlı, renkleri uzun yıllar koruyan emaye.', 2250, 2700 + 140, 900)
  ], 'primary');
}

// 4) Bordo hukuk (2×3, tutarlı): fotoğraflı ve düz renkli kareler sırayla; yuvarlak köşeli alıntı kartları
function bordoLaw() {
  const BORDO = '#6b1520'; const BEIGE = '#d9c3a5'; const CREAM = '#f3ebe0'; const DARK = '#2a0b10';
  const head = (t, x, y, w, size, color, extra = {}) => T('title', t, x, y, w, size, color, 'Playfair Display', Object.assign({ weight: 700, lineHeight: 1.1, fontRole: 'heading' }, extra));
  const small = (t, x, y, w, color, extra = {}) => T('text', t, x, y, w, 24, color, 'Inter', Object.assign({ weight: 600, letterSpacing: 4, upper: true, fontRole: 'body' }, extra));
  const brand = (k, color, role) => { const [x, y] = at(k); return small('{{BRAND}}', x + 590, y + 80, 400, color, Object.assign({ align: 'right' }, role ? { colorRole: role } : {})); };
  const pill = (t, x, y, w, bg, color, bgRole) => [R(x, y, w, 76, bg, { radius: 38, colorRole: bgRole }), T('cta', t, x, y + 22, w, 28, color, 'Inter', { weight: 700, align: 'center', fontRole: 'body' })];
  return tpl('hazir-seri-bordo-hukuk', 'Kurumsal · 2×3 tutarlı', 'S2x3', BORDO, [
    // 1: fotoğraf + koyu örtü + başlık
    PH(0, 0, 1080, 1350), R(0, 0, 1080, 1350, DARK, { opacity: 55 }), small('Hakkımızda', 90, 80, 500, BEIGE, { colorRole: 'secondary' }), brand(1, CREAM),
    head('Daha iyisi için\nburadayız', 90, 980, 900, 72, CREAM),
    // 2: bej zemin, bordo alıntı kartı
    R(1080, 0, 1080, 1350, BEIGE, { colorRole: 'secondary' }), brand(2, BORDO, 'primary'),
    R(1230, 300, 780, 720, BORDO, { radius: 48, colorRole: 'primary' }), V(IC.quote, 1320, 380, 110, 110, BEIGE, { colorRole: 'secondary' }),
    head('Sizin için\nçalışıyoruz.', 1320, 540, 620, 64, CREAM), ...pill('Detaylı bilgi', 1320, 860, 300, BEIGE, BORDO, 'secondary'),
    // 3: bordo zemin, başlık + fotoğraf
    brand(3, CREAM), small('Kurumsal çözümler', 2250, 80, 500, BEIGE, { colorRole: 'secondary' }),
    head('İşinizi ileri taşıyan\nçözümler', 2250, 200, 900, 56, CREAM), PH(2340, 560, 720, 620, { radius: 36 }),
    // 4: bej zemin, ince çizgi, kart
    R(0, 1350, 1080, 1350, BEIGE, { colorRole: 'secondary' }), brand(4, BORDO, 'primary'),
    R(150, 1350 + 420, 780, 520, BORDO, { radius: 48, colorRole: 'primary' }), head('Net sözler,\nemin adımlar.', 230, 1350 + 540, 620, 64, CREAM), T('body', 'Her adımda yanınızdayız.', 230, 1350 + 780, 620, 30, BEIGE, 'Inter', { weight: 500, fontRole: 'body', colorRole: 'secondary' }),
    V(board(['M 90 1600 C 300 1500 500 1700 700 1600'], 2700, { fill: false, sw: 4 }), 0, 0, 3240, 2700, BORDO, { fit: 'stretch', locked: true, colorRole: 'primary' }),
    // 5: bordo zemin, büyük terazi
    brand(5, CREAM), head('Güvenle\nyanınızdayız', 1170, 1350 + 180, 900, 76, CREAM, { align: 'center' }),
    V(IC.star, 1380, 1350 + 520, 660, 660, BEIGE, { colorRole: 'secondary' }),
    // 6: fotoğraf + örtü + başlık
    PH(2160, 1350, 1080, 1350), R(2160, 1350, 1080, 1350, DARK, { opacity: 50 }), brand(6, CREAM),
    head('Fikri güce\ndönüştürün', 2250, 1350 + 980, 900, 72, CREAM)
  ], 'primary');
}

// 5) Avukatlık paketi (3×3, tutarlı): altta logolu sabit şerit, aynı ışıkla çekilmiş portreler, tekrar eden buton ve liste kartları
function lawPack() {
  const NAVY = '#141a2e'; const WINE = '#6e1423'; const WHITE = '#ffffff'; const MUTE = '#c9cdd8';
  const head = (t, x, y, w, size, extra = {}) => T('title', t, x, y, w, size, WHITE, 'Cormorant Garamond', Object.assign({ weight: 700, lineHeight: 1.05, fontRole: 'heading' }, extra));
  const body = (t, x, y, w, extra = {}) => T('body', t, x, y, w, 30, MUTE, 'Inter', Object.assign({ weight: 400, lineHeight: 1.45, fontRole: 'body' }, extra));
  const pill = (t, x, y, w) => [R(x, y, w, 72, WINE, { radius: 36, colorRole: 'accent' }), T('cta', t, x, y + 21, w, 28, WHITE, 'Inter', { weight: 700, align: 'center', fontRole: 'body' })];
  const cell = k => { const [x, y] = at(k); return [
    R(x, y + 1200, W, 150, '#000000', { opacity: 35 }), T('text', '{{BRAND}}', x + 90, y + 1255, 500, 30, WHITE, 'Inter', { weight: 700, fontRole: 'body' }),
    T('text', '@kullaniciadi', x + 490, y + 1258, 500, 26, MUTE, 'Inter', { weight: 500, align: 'right', fontRole: 'body' })]; };
  const list = (k, items) => { const [x, y] = at(k); return items.flatMap((t, i) => [R(x + 140, y + 560 + i * 130, 800, 96, WINE, { radius: 20, colorRole: 'accent' }), T('text', t, x + 140, y + 590 + i * 130, 800, 32, WHITE, 'Inter', { weight: 600, align: 'center', fontRole: 'body' })]); };
  const [x2, y2] = at(2); const [x3, y3] = at(3); const [x4, y4] = at(4); const [x5, y5] = at(5); const [x6, y6] = at(6); const [x7, y7] = at(7); const [x8, y8] = at(8); const [x9, y9] = at(9);
  return tpl('hazir-seri-avukat-paketi', 'Hizmet paketi · 3×3 tutarlı', 'S3x3', NAVY, [
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap(cell),
    PH(460, 150, 580, 1050), head('Desteğe mi\nihtiyacınız\nvar?', 90, 260, 420, 64), body('Uzman kadromuzla yanınızdayız.', 90, 720, 380), ...pill('Bize ulaşın', 90, 880, 340),
    head('Bunları biliyor muydunuz?', x2 + 90, y2 + 140, 900, 62, { align: 'center' }), PH(x2 + 90, y2 + 520, 900, 640, { radius: 24 }), body('Her süreçte doğru bilgi, doğru adım.', x2 + 90, y2 + 400, 900, { align: 'center' }),
    head('Hangi konularda\nyardımcı oluyoruz?', x3 + 90, y3 + 200, 900, 62, { align: 'center' }), ...list(3, ['Danışmanlık', 'Planlama', 'Uygulama', 'Destek']),
    PH(x4, y4, W, 1200), R(x4, y4 + 700, W, 500, NAVY, { opacity: 85, colorRole: 'dark' }), head('Güvenilir bir\nçözüm ortağı', x4 + 90, y4 + 800, 900, 72), body('Şeffaf süreç, açık iletişim.', x4 + 90, y4 + 1000, 900),
    head('Sık sorulan sorular', x5 + 90, y5 + 220, 900, 64, { align: 'center' }), ...list(5, ['Süreç ne kadar sürer?', 'Ücretlendirme nasıl?', 'İlk görüşme ücretli mi?', 'Nasıl başlarım?']),
    V(IC.quote, x6 + 90, y6 + 220, 120, 120, WHITE), head('Doğru sonuç, baştan doğru atılan adımla gelir.', x6 + 90, y6 + 400, 900, 64), V(IC.star, x6 + 700, y6 + 820, 300, 300, WHITE, { opacity: 40 }),
    head('Size özel\nçözüm', x7 + 90, y7 + 300, 460, 76), body('Yol haritasını birlikte çizelim.', x7 + 90, y7 + 520, 400), ...pill('Randevu al', x7 + 90, y7 + 700, 320), PH(x7 + 560, y7 + 260, 460, 940, { radius: 230 }),
    head('Kalite\nherkes için', x8 + 90, y8 + 140, 900, 72, { align: 'center' }), PH(x8 + 240, y8 + 420, 600, 780, { radius: 300 }),
    head('Hemen\nrandevu alın', x9 + 90, y9 + 240, 900, 80), body('Telefon: 0 (000) 000 00 00\nE-posta: iletisim@markan.com\nAdres: Şehir, Türkiye', x9 + 90, y9 + 520, 900), ...pill('Bize yazın', x9 + 90, y9 + 860, 340)
  ], 'dark');
}

// 6) Kampanya (3×3, tutarlı): üç kare tipi sırayla — renkli zeminde iri söz, fotoğraf + başlık, çerçeveli teklif.
// Renkli kareler çaprazda dizilir; her karede tek mesaj vardır
function campaign() {
  const CREAM = '#f6ece0'; const RED = '#e0352b'; const NAVY = '#1f4e5f'; const DARK = '#1b1f3b'; const WH = '#ffffff';
  const big = (t, x, y, w, size, color, extra = {}) => T('title', t, x, y, w, size, color, 'Bebas Neue', Object.assign({ weight: 400, lineHeight: 0.92, align: 'center', fontRole: 'heading' }, extra));
  const small = (t, x, y, w, color, extra = {}) => T('text', t, x, y, w, 30, color, 'DM Sans', Object.assign({ weight: 600, letterSpacing: 3, upper: true, align: 'center', fontRole: 'body' }, extra));
  const word = (k, t, sub) => { const [x, y] = at(k); return [R(x, y, W, H, RED, { colorRole: 'primary' }), ...frame(x + 50, y + 50, 980, 1250, WH, 3, { opacity: 45 }),
    small('{{BRAND}}', x + 90, y + 130, 900, WH), big(t, x + 90, y + 400, 900, 250, WH), small(sub, x + 90, y + 1130, 900, WH)]; };
  const photo = (k, t, sub) => { const [x, y] = at(k); return [small('{{BRAND}}', x + 90, y + 80, 900, DARK, { align: 'left' }), PH(x + 90, y + 160, 900, 800),
    big(t, x + 90, y + 1010, 900, 120, RED, { align: 'left', colorRole: 'primary' }), small(sub, x + 90, y + 1150, 900, DARK, { align: 'left' })]; };
  const offer = (k, t, sub, cta) => { const [x, y] = at(k); return [...frame(x + 50, y + 50, 980, 1250, RED, 3, { colorRole: 'primary' }), small('{{BRAND}}', x + 90, y + 130, 900, DARK),
    big(t, x + 90, y + 330, 900, 400, RED, { colorRole: 'primary' }), small(sub, x + 90, y + 760, 900, DARK, { size: 38 }),
    R(x + 330, y + 920, 420, 84, NAVY, { radius: 42, colorRole: 'secondary' }), small(cta, x + 330, y + 946, 420, WH, { letterSpacing: 2, size: 28 })]; };
  return tpl('hazir-seri-kampanya', 'Kampanya · 3×3 tutarlı', 'S3x3', CREAM, [
    ...word(1, 'YENİ\nSEZON', 'Koleksiyon yayında'), ...photo(2, 'YENİ GELENLER', 'İlkbahar / yaz koleksiyonu'), ...offer(3, '%50', 'varan indirim', 'Hemen incele'),
    ...photo(4, 'ÇOK SATANLAR', 'En sevilen ürünler'), ...word(5, 'SON\nFIRSAT', 'Yalnız bu hafta'), ...photo(6, 'SENİN İÇİN', 'Özenle seçtiklerimiz'),
    ...offer(7, '5 GÜN', 'kaldı, kaçırma', 'Hatırlat'), ...photo(8, 'YENİ RENKLER', 'Stoklar sınırlı'), ...word(9, 'ABONE\nOL', 'İlk sen haberdar ol')
  ]);
}

// 7) Editoryal (3×3, tutarlı): üstte tek satır sade yazı + iri el yazısı, altta fotoğraf; iki zemin rengi sırayla
function editorial() {
  const SKY = '#9fc3e3'; const BROWN = '#4a2c22'; const WHITE = '#ffffff'; const CARAMEL = '#c79a6b';
  const sans = (t, x, y, w, size, extra = {}) => T('text', t, x, y, w, size, WHITE, 'Inter', Object.assign({ weight: 700, lineHeight: 1.05, fontRole: 'body' }, extra));
  const script = (t, x, y, w, size, extra = {}) => T('title', t, x, y, w, size, CARAMEL, 'Great Vibes', Object.assign({ weight: 400, lineHeight: 0.9, colorRole: 'secondary' }, extra));
  const texts = [['Bundan bıktıysan', 'oku'], ['Zaman kazandıran', '5 yol'], ['Bunu hiç', 'duymadın'], ['İlhamım', 'nereden?'],
    ['Yapmaman gereken', '3 şey'], ['En büyük', 'hata'], ['Duruşun', 'güçtür'], ['Bu hafta', 'ne oldu?'], ['Kimsenin söylemediği', 'gerçek']];
  return tpl('hazir-seri-editoryal', 'Editoryal · 3×3 tutarlı', 'S3x3', SKY, texts.flatMap(([a, b], i) => {
    const [x, y] = at(i + 1); const dark = i % 2 === 1;
    return [R(x, y, W, H, dark ? BROWN : SKY, dark ? {} : { colorRole: 'primary' }), PH(x, y + 560, W, 790),
      sans('{{BRAND}}', x + 90, y + 80, 900, 24, { weight: 600, letterSpacing: 5, upper: true }),
      sans(a, x + 90, y + 190, 900, 60), script(b, x + 90, y + 280, 900, 180)];
  }), 'primary');
}

// 8) Cesur sarı (3×3, tutarlı): iri siyah yazılar, sarı / siyah / fotoğraflı kareler, sarı etiket kutuları
function boldYellow() {
  const Y = '#ffd400'; const B = '#111111'; const WH = '#ffffff';
  const big = (t, x, y, w, size, color, extra = {}) => T('title', t, x, y, w, size, color, 'Archivo Black', Object.assign({ weight: 400, lineHeight: 0.98, fontRole: 'heading' }, extra));
  const small = (t, x, y, w, color, extra = {}) => T('text', t, x, y, w, 26, color, 'Inter', Object.assign({ weight: 700, letterSpacing: 2, upper: true, fontRole: 'body' }, extra));
  const bg = (k, c, extra = {}) => { const [x, y] = at(k); return R(x, y, W, H, c, extra); };
  const mark = (k, c) => { const [x, y] = at(k); return small('{{BRAND}}', x + 90, y + 80, 600, c); };
  const [x2, y2] = at(2); const [x3, y3] = at(3); const [x4, y4] = at(4); const [x5, y5] = at(5); const [x6, y6] = at(6); const [x7, y7] = at(7); const [x8, y8] = at(8); const [x9, y9] = at(9);
  return tpl('hazir-seri-cesur-sari', 'Cesur bloklar · 3×3 tutarlı', 'S3x3', Y, [
    bg(1, Y, { colorRole: 'primary' }), mark(1, B), big('Fikirler\nnereden\ngelir?', 90, 640, 900, 140, B),
    bg(2, B), mark(2, Y), big('Nasıl\nçalışıyorsun?', x2 + 90, y2 + 170, 900, 96, Y, { colorRole: 'primary' }), PH(x2 + 90, y2 + 480, 900, 760),
    PH(x3, y3, W, H), big('Paylaşımların\niçin metin', x3 + 90, y3 + 1000, 900, 64, B, { bgColor: Y, bgColorRole: 'primary', bgPad: 22 }),
    bg(4, B), mark(4, Y), big('BU HAFTA\nNE İLHAM\nVERDİ?', x4 + 90, y4 + 460, 900, 130, Y, { align: 'center', colorRole: 'primary' }),
    bg(5, WH), mark(5, B), big('HER ŞEY\nKONTROL\nALTINDA', x5 + 90, y5 + 460, 900, 130, B, { align: 'center' }),
    PH(x6, y6, W, H), small('Bu ayın konuğu', x6 + 90, y6 + 80, 600, WH), big('Sahnede\nbiz varız', x6 + 90, y6 + 980, 900, 96, B, { bgColor: Y, bgColorRole: 'primary', bgPad: 22 }),
    PH(x7, y7, W, H), R(x7 + 260, y7 + 380, 560, 620, Y, { radius: 28, rot: -8, colorRole: 'primary' }), big('LİSTEDE\nYERİM\nVAR', x7 + 280, y7 + 500, 520, 100, B, { rot: -8, align: 'center' }),
    bg(8, Y, { colorRole: 'primary' }), mark(8, B), PH(x8 + 290, y8 + 220, 500, 500, { circle: true }), big('Yanlış şeye mi\nbakıyorsun?', x8 + 90, y8 + 820, 900, 84, B, { align: 'center' }),
    bg(9, Y, { colorRole: 'primary' }), mark(9, B), big('“Hayatımı\nfotoğraf\nçekerek\nkazanıyorum.”', x9 + 90, y9 + 300, 900, 116, B)
  ], 'primary');
}

// 9) Kolaj ajans (3×3, tutarlı): kâğıt zemin, siyah kutulu dar yazılar, kırmızı vurgu, kolaj fotoğraflar
function collage() {
  const PAPER = '#efeeea'; const B = '#141414'; const RED = '#e3311c'; const WH = '#ffffff';
  const box = (t, x, y, w, size, extra = {}) => T('title', t, x, y, w, size, WH, 'Anton', Object.assign({ weight: 400, lineHeight: 1.18, upper: true, bgColor: B, bgPad: 14, fontRole: 'heading' }, extra));
  const ink = (t, x, y, w, size, color, extra = {}) => T('title', t, x, y, w, size, color, 'Anton', Object.assign({ weight: 400, lineHeight: 1.02, upper: true, fontRole: 'heading' }, extra));
  const top = (k, c) => { const [x, y] = at(k); return [T('text', '{{BRAND}}', x + 90, y + 70, 500, 22, c, 'Inter', { weight: 700, upper: true, letterSpacing: 3, fontRole: 'body' }), T('text', '2026', x + 490, y + 70, 500, 22, c, 'Inter', { weight: 700, align: 'right', letterSpacing: 3, fontRole: 'body' })]; };
  const bg = (k, c) => { const [x, y] = at(k); return R(x, y, W, H, c); };
  const [x2, y2] = at(2); const [x3, y3] = at(3); const [x4, y4] = at(4); const [x5, y5] = at(5); const [x6, y6] = at(6); const [x7, y7] = at(7); const [x8, y8] = at(8); const [x9, y9] = at(9);
  return tpl('hazir-seri-kolaj', 'Kolaj ajans · 3×3 tutarlı', 'S3x3', PAPER, [
    bg(1, PAPER), ...top(1, B), PH(560, 140, 460, 760), ink('Markanı\nkurmanın\nzamanı', 90, 320, 440, 110, B), R(90, 1040, 380, 10, RED, { colorRole: 'primary' }), T('body', 'Strateji · içerik · tasarım', 90, 1090, 900, 30, B, 'Inter', { weight: 600, fontRole: 'body' }),
    bg(2, B), ...top(2, WH), ink('Yaratıcı\ninsanlar', x2 + 90, y2 + 160, 900, 130, WH), box('Cesur markalar için', x2 + 90, y2 + 480, 600, 48, { bgColor: RED, bgColorRole: 'primary' }), PH(x2 + 470, y2 + 620, 520, 640),
    bg(3, PAPER), ...top(3, B), PH(x3 + 90, y3 + 160, 600, 640), box('Tasarımcıya\nhediyeler', x3 + 380, y3 + 860, 600, 84),
    bg(4, PAPER), ...top(4, B), PH(x4 + 90, y4 + 520, 900, 720), box('Çalışma\nritmi', x4 + 90, y4 + 180, 600, 100), T('text', 'üret · dene · tekrarla', x4 + 520, y4 + 430, 470, 40, RED, 'Caveat', { weight: 700, colorRole: 'primary', rot: -6 }),
    bg(5, B), ...top(5, WH), C(x5 + 520, y5 + 760, 440, 440, RED, { colorRole: 'primary' }), ink('İşlevden\ngelen\ntasarım', x5 + 90, y5 + 260, 900, 150, WH),
    PH(x6, y6, W, H), ...top(6, WH), box('İyi yaşlanan\ntasarım', x6 + 90, y6 + 1000, 900, 84),
    bg(7, PAPER), ...top(7, B), ink('Umut\nveren\ninsanlar', x7 + 90, y7 + 200, 600, 140, B), PH(x7 + 560, y7 + 640, 430, 600),
    bg(8, PAPER), ...top(8, B), PH(x8 + 90, y8 + 160, 900, 600), ink('Fikrin bir\n*üst* seviyede', x8 + 90, y8 + 860, 900, 104, B, { highlight: RED, highlightRole: 'primary' }),
    bg(9, B), ...top(9, WH), ink('Sıradaki\nadımın', x9 + 90, y9 + 380, 900, 150, WH), V(IC.arrow, x9 + 760, y9 + 1000, 200, 200, RED, { colorRole: 'primary' })
  ]);
}

// 10) Gradyan ajans (3×3, tutarlı): üç kare tipi sırayla — gradyan zemin, açık zemin, tam fotoğraf; her karede tek başlık
function gradient() {
  const NAVY = '#0e1a3a'; const BLUE = '#2f55c9'; const ORANGE = '#ff6a2b'; const PEACH = '#f4e6dc'; const WH = '#ffffff';
  const head = (t, x, y, w, size, color, extra = {}) => T('title', t, x, y, w, size, color, 'Space Grotesk', Object.assign({ weight: 700, lineHeight: 1.02, upper: true, fontRole: 'heading' }, extra));
  const small = (t, x, y, w, color, extra = {}) => T('text', t, x, y, w, 24, color, 'Space Grotesk', Object.assign({ weight: 500, letterSpacing: 3, upper: true, fontRole: 'body' }, extra));
  const top = (k, c) => { const [x, y] = at(k); return small('{{BRAND}}', x + 90, y + 70, 900, c); };
  const grad = k => { const [x, y] = at(k); return [R(x, y, W, H, BLUE, { colorRole: 'primary', gradient: { type: 'linear', angle: 90, stops: [{ c: BLUE, p: 0, colorRole: 'primary' }, { c: NAVY, p: 100 }] } }), top(k, WH)]; };
  const light = k => { const [x, y] = at(k); return [R(x, y, W, H, PEACH), top(k, NAVY)]; };
  const shot = k => { const [x, y] = at(k); return [PH(x, y, W, H), R(x, y, W, H, NAVY, { opacity: 40 }), top(k, WH)]; };
  const pill = (t, x, y, bg, color) => [R(x, y, 340, 80, bg, { radius: 40 }), small(t, x, y + 28, 340, color, { align: 'center', weight: 700 })];
  const [x2, y2] = at(2); const [x3, y3] = at(3); const [x4, y4] = at(4); const [x5, y5] = at(5); const [x6, y6] = at(6); const [x7, y7] = at(7); const [x8, y8] = at(8); const [x9, y9] = at(9);
  return tpl('hazir-seri-gradyan', 'Gradyan ajans · 3×3 tutarlı', 'S3x3', NAVY, [
    ...grad(1), head('Pazarlamadan\nfazlası', 90, 180, 900, 104, WH), PH(240, 520, 600, 700, { radius: 300 }),
    ...light(2), head('Vizyonunu\nbüyüt', x2 + 90, y2 + 180, 900, 110, ORANGE, { colorRole: 'primary' }), PH(x2 + 90, y2 + 500, 900, 560, { radius: 24 }), small('Akıllı strateji, net sonuç', x2 + 90, y2 + 1130, 900, NAVY),
    ...shot(3), head('Yeni kapılar\naç.', x3 + 90, y3 + 940, 900, 110, WH),
    ...light(4), head('Paylaşmak\nyetmez', x4 + 90, y4 + 300, 900, 120, ORANGE, { colorRole: 'primary' }),
    T('body', 'Doğru kitleye, doğru mesajla ulaş.', x4 + 90, y4 + 620, 800, 38, NAVY, 'Space Grotesk', { weight: 500, lineHeight: 1.4, fontRole: 'body' }), ...pill('Hemen başla', x4 + 90, y4 + 800, NAVY, WH),
    ...grad(5), head('HEDEF', x5 + 90, y5 + 540, 900, 160, WH, { align: 'center', letterSpacing: 30 }), small('Net plan · ölçülebilir sonuç', x5 + 90, y5 + 760, 900, WH, { align: 'center' }),
    ...shot(6), head('Yeni nesil\ntrendler', x6 + 90, y6 + 940, 900, 110, WH),
    ...shot(7), head('Büyümene\nodaklan', x7 + 90, y7 + 940, 900, 110, WH),
    ...light(8), ...frame(x8 + 90, y8 + 380, 900, 600, ORANGE, 4, { colorRole: 'primary' }), head('Seçilmiş\nprojeler', x8 + 160, y8 + 540, 760, 120, ORANGE, { colorRole: 'primary' }), small('Son işlerimize göz at', x8 + 90, y8 + 1130, 900, NAVY),
    ...grad(9), head('Hamleni\nyap.', x9 + 90, y9 + 300, 900, 150, WH), ...pill('Bize yaz', x9 + 90, y9 + 700, WH, NAVY)
  ]);
}

// ---- Bağlı seriler: her kare tek başına okunur; profil ızgarasında yan yana gelince motif kareden kareye devam eder ----
// Renkler karşıtlık rolleriyle gelir: 'dark' markanın en koyu rengi, 'accent' onun üstünde en canlı rengi, 'light' en açık rengi.
// Her karede köşe imzası (üç nokta) ve marka etiketi; fotoğraf karenin büyük bölümünü kaplar, arkasında taşan renk lekesi durur.
const dots = (x, y, color, role) => [0, 1, 2].map(i => C(x + i * 26, y, 14, 14, color, role ? { colorRole: role } : {}));

// 11) Kurdele (1×3, bağlı): kalın bir kurdele üç kareyi boydan boya dolaşıp fotoğrafların üstünden geçer
function ribbonTrio() {
  const NAVY = '#12233f'; const GOLD = '#f2b63c'; const WHITE = '#ffffff'; const SOFT = '#d5dcea';
  const head = (t, x, y, w, size, extra = {}) => T('title', t, x, y, w, size, WHITE, 'Outfit', Object.assign({ weight: 800, lineHeight: 1.02, fontRole: 'heading' }, extra));
  const body = (t, x, y, w, extra = {}) => T('body', t, x, y, w, 32, SOFT, 'Inter', Object.assign({ weight: 500, lineHeight: 1.45, fontRole: 'body' }, extra));
  const tag = (k, t) => { const [x] = at(k); return [T('text', '{{BRAND}}', x + 90, 96, 600, 26, GOLD, 'Inter', { weight: 700, letterSpacing: 6, upper: true, fontRole: 'body', colorRole: 'accent' }),
    T('text', t, x + 620, 96, 280, 26, SOFT, 'Inter', { weight: 600, align: 'right', letterSpacing: 4, fontRole: 'body' }), ...dots(x + 920, 102, GOLD, 'accent')]; };
  // Kurdele: aynı eğrinin beş ince paralel çizgisi (kalın bant yerine zarif bir akış)
  const wave = dy => `M -80 ${1040 + dy} C 380 ${700 + dy} 700 ${1300 + dy} 1080 ${990 + dy} S 1700 ${500 + dy} 2160 ${780 + dy} S 2900 ${1240 + dy} 3320 ${680 + dy}`;
  const ribbon = [0, 26, 52, 78, 104].map(wave);
  return tpl('hazir-seri-kurdele', 'Kurdele · 1×3 bağlı', 'S1x3', NAVY, [
    // fotoğrafların arkasında taşan lekeler
    C(470, 520, 640, 640, GOLD, { colorRole: 'accent', opacity: 22 }), C(1230, 500, 780, 780, GOLD, { colorRole: 'accent', opacity: 22 }), R(2640, 110, 520, 640, GOLD, { radius: 60, colorRole: 'accent', opacity: 22 }),
    PH(560, 600, 430, 660, { radius: 215 }), PH(1300, 560, 640, 640, { circle: true }), PH(2690, 160, 450, 560, { radius: 44 }),
    V(board(ribbon, 1350, { fill: false, sw: 6 }), 0, 0, 3240, 1350, GOLD, { fit: 'stretch', locked: true, colorRole: 'accent' }),
    ...tag(1, '01 / 03'), head('Yeni bir\nhikâye\nbaşlıyor', 90, 200, 620, 100), body('Üç paylaşımda kim olduğumuzu\nve sana ne sunduğumuzu\nanlatıyoruz.', 90, 540, 440),
    ...tag(2, '02 / 03'), head('Neden biz?', 1170, 200, 900, 110), body('Özenle seçiyor, güvenle ulaştırıyoruz.', 1170, 340, 860),
    ...tag(3, '03 / 03'), head('Şimdi\ntanışalım', 2250, 200, 430, 78), body('Sorun mu var?\nBize yaz, hemen\ndönelim.', 2250, 400, 400),
    R(2250, 590, 340, 78, GOLD, { radius: 39, colorRole: 'accent' }), T('cta', 'Profili ziyaret et', 2250, 613, 340, 27, NAVY, 'Inter', { weight: 700, align: 'center', fontRole: 'body' })
  ], 'dark', story({ ink: WHITE, soft: SOFT, accent: GOLD, accentRole: 'accent', onAccent: NAVY, headFont: 'Outfit', bodyFont: 'Inter', headWeight: 800 }, [
    { kicker: 'Hikâyemiz', title: 'Nereden\nyola çıktık?', points: [['Bir ihtiyaçla başladı', 'Aradığımızı bulamayınca kendimiz yapmaya karar verdik.'], ['Küçük adımlarla büyüdü', 'Her geri bildirimi dinledik, her seferinde biraz daha iyisini yaptık.'], ['Bugün seninle', 'Aynı özeni şimdi sana ulaştırıyoruz.']],
      end: 'Hikâyenin\ndevamını\nbirlikte yazalım', endBody: 'Bizi takip et; yeni bölümleri ilk sen gör.', cta: 'Takip et' },
    { kicker: 'Farkımız', title: 'Neden bizi\nseçmelisin?', points: [['Özenle seçiyoruz', 'Her ürün, işini bilen ellerden geçerek sana ulaşır.'], ['Güvenle ulaştırıyoruz', 'Siparişin kapına gelene kadar her adımı takip ederiz.'], ['Her zaman yanındayız', 'Sorularını aynı gün içinde yanıtlarız.']],
      end: 'Kalite\nşansa\nbırakılmaz', endBody: 'Farkı ilk siparişinde kendin gör.', cta: 'Ürünleri incele' },
    { kicker: 'İletişim', title: 'Bize nasıl\nulaşırsın?', points: [['Mesaj at', 'Profilimizden yaz; en geç bir gün içinde dönüş yaparız.'], ['Sitemizi ziyaret et', 'Bütün ürünler ve ayrıntılar tek yerde.'], ['Mağazaya uğra', 'Yüz yüze tanışmayı her zaman tercih ederiz.']],
      end: 'Tanışmak\niçin tek\nmesaj yeter', endBody: 'Aklındaki soruyu şimdi yaz.', cta: 'Mesaj gönder' }
  ]));
}

// 12) Geçiş daireleri (1×3, bağlı): iki büyük fotoğraf dairesi kare sınırlarının tam üstünde durur; arkalarında kaymış
// renk daireleri var. Her karede yarım daire görünür, yan yana gelince tamamlanır
function bridgeCircles() {
  const CREAM = '#f4efe6'; const GREEN = '#2f4a2c'; const INK = '#1b1f3b'; const TAN = '#d9a441';
  const head = (t, x, y, w, size, extra = {}) => T('title', t, x, y, w, size, INK, 'Playfair Display', Object.assign({ weight: 700, lineHeight: 1.04, fontRole: 'heading' }, extra));
  const body = (t, x, y, w, extra = {}) => T('body', t, x, y, w, 40, INK, 'Inter', Object.assign({ weight: 500, lineHeight: 1.4, fontRole: 'body' }, extra));
  const brand = (k, right = false) => { const [x] = at(k); return [T('text', '{{BRAND}}', x + (right ? 390 : 90), 1236, 600, 24, GREEN, 'Inter', { weight: 700, letterSpacing: 6, upper: true, fontRole: 'body', colorRole: 'dark', align: right ? 'right' : 'left' })]; };
  const kicker = (t, x, y) => T('text', t, x, y, 700, 26, GREEN, 'Inter', { weight: 700, letterSpacing: 5, upper: true, fontRole: 'body', colorRole: 'dark' });
  return tpl('hazir-seri-gecis-daireleri', 'Geçiş daireleri · 1×3 bağlı', 'S1x3', CREAM, [
    C(-300, 900, 700, 700, TAN, { colorRole: 'accent', opacity: 60 }), C(2980, -320, 560, 560, TAN, { colorRole: 'accent', opacity: 60 }),
    // 1|2 sınırı: koyu daire + fotoğraf
    C(700, 560, 760, 760, GREEN, { colorRole: 'dark' }), PH(760, 620, 640, 640, { circle: true }),
    // 2|3 sınırı: vurgu dairesi + fotoğraf
    C(1790, 60, 760, 760, TAN, { colorRole: 'accent' }), PH(1850, 120, 640, 640, { circle: true }),
    R(0, 1200, 3240, 3, GREEN, { colorRole: 'dark', opacity: 30 }),
    ...brand(1), kicker('Yeni sezon', 90, 120), head('Doğadan\nsofrana', 90, 190, 640, 108), body('Her ürün özenle seçilip\nsana ulaşıyor.', 90, 450, 600),
    ...brand(2, true), kicker('Neden biz', 1170, 120), head('Kalite,\nher adımda', 1170, 190, 600, 84), body('Üretimden paketlemeye\nher aşamayı biz takip\nediyoruz.', 1500, 880, 580),
    ...brand(3), head('Bugün\ndene', 2600, 230, 560, 108), body('İlk siparişine özel fırsatlar\nprofilimizde.', 2250, 860, 800),
    R(2250, 1030, 440, 100, GREEN, { radius: 50, colorRole: 'dark' }), T('cta', 'Hemen incele  →', 2250, 1060, 440, 34, '#ffffff', 'Inter', { weight: 700, align: 'center', fontRole: 'body' })
  ], 'light', story({ ink: INK, soft: INK, accent: GREEN, accentRole: 'dark', onAccent: '#ffffff', headFont: 'Playfair Display', bodyFont: 'Inter', headWeight: 700 }, [
    { kicker: 'Kaynağımız', title: 'Doğadan\nnasıl geliyor?', points: [['Doğru yerden', 'Ürünlerimizi tanıdığımız üreticilerden alıyoruz.'], ['Doğru zamanda', 'Mevsiminde toplanır, bekletilmeden hazırlanır.'], ['Katkısız', 'İçinde ne varsa etiketinde o yazar.']],
      end: 'Sofrana\ngelen her şey\nözenle seçildi', endBody: 'Mevsimin ürünlerini profilimizde bulabilirsin.', cta: 'Ürünlere bak' },
    { kicker: 'Sürecimiz', title: 'Her adımda\nne yapıyoruz?', points: [['Seçiyoruz', 'Her partiyi tek tek kontrol ediyoruz.'], ['Hazırlıyoruz', 'Temiz ve denetlenen bir ortamda paketliyoruz.'], ['Ulaştırıyoruz', 'Tazeliğini koruyarak kapına getiriyoruz.']],
      end: 'Kalite,\ntesadüf\ndeğildir', endBody: 'Üretimden paketlemeye her aşama bizim kontrolümüzde.', cta: 'Süreci gör' },
    { kicker: 'İlk sipariş', title: 'Denemek\nçok kolay', points: [['Ürününü seç', 'Sana en uygun paketi profilimizden incele.'], ['Siparişini ver', 'Birkaç adımda tamamla; aynı gün hazırlayalım.'], ['Tadını çıkar', 'Beğenmezsen bize yaz, çözelim.']],
      end: 'İlk siparişine\nözel fırsat\nseni bekliyor', endBody: 'Ayrıntılar profilimizdeki bağlantıda.', cta: 'Hemen incele' }
  ]));
}

// 13) Ortak başlık (2×3, bağlı): üst sırada tek fotoğraf üç kareye yayılır, dev başlık kare başına bir kelimeyle okunur;
// alt sırada üç bilgi karesini dalgalı bir çizgi ve çizginin üstündeki fotoğraf daireleri birbirine bağlar
function sharedHeadline() {
  const NAVY = '#14213d'; const SKY = '#8ecae6'; const WHITE = '#ffffff'; const SOFT = '#d5dcea';
  const head = (t, x, y, w, size, extra = {}) => T('title', t, x, y, w, size, WHITE, 'Outfit', Object.assign({ weight: 800, lineHeight: 1.04, fontRole: 'heading' }, extra));
  const body = (t, x, y, w, extra = {}) => T('body', t, x, y, w, 32, SOFT, 'Inter', Object.assign({ weight: 500, lineHeight: 1.45, fontRole: 'body' }, extra));
  const cap = (k, t) => { const [x, y] = at(k); return [...dots(x + 90, y + 100, SKY, 'accent'), R(x + 90, y + 1150, 60, 4, SKY, { colorRole: 'accent' }), T('text', t, x + 90, y + 1180, 900, 34, WHITE, 'Inter', { weight: 700, fontRole: 'body' })]; };
  const card = (k, n, t, d) => { const [x, y] = at(k); return [
    T('text', n, x + 90, y + 120, 400, 170, SKY, 'Outfit', { weight: 800, fontRole: 'heading', colorRole: 'accent' }),
    head(t, x + 90, y + 340, 900, 84), body(d, x + 90, y + 560, 520),
    C(x + 560, y + 690, 460, 460, SKY, { colorRole: 'accent', opacity: 30 }), PH(x + 590, y + 720, 400, 400, { circle: true }),
    T('text', '{{BRAND}}', x + 90, y + 1236, 600, 24, SOFT, 'Inter', { weight: 700, letterSpacing: 6, upper: true, fontRole: 'body' })]; };
  const wave = 'M -60 2250 C 300 2080 700 2420 1080 2250 S 1800 2080 2160 2250 S 2900 2420 3300 2250';
  return tpl('hazir-seri-ortak-baslik', 'Ortak başlık · 2×3 bağlı', 'S2x3', NAVY, [
    PH(0, 0, 3240, 1350, { radius: 0 }), R(0, 0, 3240, 1350, NAVY, { opacity: 62, colorRole: 'dark' }),
    // Dev başlık kare başına bir kelime: tek karede de okunur, yan yana gelince cümle olur (yazı genişliği sınırı 2000)
    head('BİZİ', 0, 470, 1080, 250, { align: 'center', letterSpacing: 16 }), head('YAKINDAN', 1080, 510, 1080, 170, { align: 'center', letterSpacing: 10 }), head('TANIYIN', 2160, 505, 1080, 185, { align: 'center', letterSpacing: 12 }),
    R(0, 1346, 3240, 8, SKY, { colorRole: 'accent' }),
    ...cap(1, 'Ekibimiz'), ...cap(2, 'Hikâyemiz'), ...cap(3, 'Değerlerimiz'),
    V(board([wave], 2700, { fill: false, sw: 10 }), 0, 0, 3240, 2700, SKY, { fit: 'stretch', locked: true, colorRole: 'accent' }),
    ...card(4, '01', 'Özenle\nseçiyoruz', 'Her ürün, işini bilen\nellerden geçerek\nsana ulaşıyor.'),
    ...card(5, '02', 'Güvenle\nulaştırıyoruz', 'Siparişin kapına gelene\nkadar her adımı takip\nediyoruz.'),
    ...card(6, '03', 'Her zaman\nyanındayız', 'Sorularını yaz; aynı\ngün içinde\nyanıtlıyoruz.')
  ], 'dark');
}

export const SERIES_TEMPLATES = [ribbonTrio(), bridgeCircles(), sharedHeadline(), launchTrio(), blobArch(), singleLine(), bordoLaw(), lawPack(), campaign(), editorial(), boldYellow(), collage(), gradient()];
