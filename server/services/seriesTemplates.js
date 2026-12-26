// Seri / ızgara hazır şablonları: profilde yan yana gelen postların tek panosu (kare = 1080×1350).
// "Bağlı seri": her kare tek başına anlamlı; bir motif (yay, çizgi, leke) kare sınırlarından geçerek kareleri birleştirir.
// "Tutarlı seri": kareler birbirine değmez; aynı renk, yazı ve düzen tekrar eder.
// Rol işaretli (bgRole / colorRole / fontRole / {{BRAND}}): sharedTemplates.theme ile hedef markanın kimliğine çevrilir;
// rolsüz renkler şablonun kendi paletidir. Fotoğraf yerleri imageRole 'image' (markanın görseli yoksa marka renginde çizim: sceneArt.js).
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
// Fotoğraf yeri: markanın görseli varsa o, yoksa marka renginde çizim (köşe / daire korunur)
const PH = (x, y, w, h, extra = {}) => Object.assign({ id: id(), type: 'image', imageRole: 'image', x, y, w, h, fit: 'cover' }, extra);
const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${d}</svg>`;
// Panonun tamamına yayılan serbest çizim (lekeler, çizgiler): tek vektör katman, bölünürken her kareye kendi parçası düşer
const board = (paths, h, { fill = true, sw = 6 } = {}) => `<svg viewBox="0 0 3240 ${h}" width="3240" height="${h}">${paths.map(d => fill
  ? `<path d="${d}" fill="currentColor"/>` : `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</svg>`;
const IC = {
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  quote: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 18v-5c0-4 2-7 6-8l1 2c-2 1-3 2-3 4h3v7zm9 0v-5c0-4 2-7 6-8l1 2c-2 1-3 2-3 4h3v7z"/></svg>'
};
// ---- Ortak renk, yazı ve kare parçaları ----
const PRIM = '#c8553d'; const SEC = '#2f5d62'; const SUN = '#f2b880'; const INK = '#1f2a30'; const PAPER = '#fdf6ee'; const WH = '#ffffff';
// Zemin adları: karenin rengi ve üstündeki yazının okunur rengi (auto) aynı rolden gelir
const TONE = { primary: PRIM, 'secondary:0': SEC, 'secondary:1': SUN, dark: INK, 'bg:0': PAPER, accent: SUN };
const as = role => ({ colorRole: role });
const deco = (role, extra = {}) => ({ colorRole: role, deco: true, ...extra });
const HEAD = { fontRole: 'heading' }; const BODY = { fontRole: 'body' };
// on: yazının üstünde durduğu zeminin rolü; h: yazı kutusunun boyu (uzun metin bu kutuya sığacak kadar küçülür)
const title = (on, t, x, y, w, h, size, font, extra = {}) => T('title', t, x, y, w, size, WH, font, { weight: 800, lineHeight: 1.04, maxH: h, vAlign: 'top', auto: on, ...HEAD, ...extra });
const text = (on, t, x, y, w, h, size = 42, extra = {}) => T('body', t, x, y, w, size, WH, 'Inter', { weight: 500, lineHeight: 1.35, maxH: h, vAlign: 'top', auto: on, ...BODY, ...extra });
const small = (on, t, x, y, w, extra = {}) => T('text', t, x, y, w, 34, WH, 'Inter', { weight: 700, maxH: 48, vAlign: 'middle', auto: on, ...BODY, ...extra });
const MID = { vAlign: 'middle' }; const LOW = { vAlign: 'bottom' }; const CEN = { align: 'center' };
const tile = (k, role, extra = {}) => { const [x, y] = at(k); return R(x, y, W, H, TONE[role], { ...as(role), fixed: true, ...extra }); };
const pill = (role, t, x, y, w = 420, h = 108, extra = {}) => [R(x, y, w, h, TONE[role], { radius: h / 2, ...as(role) }), T('cta', t, x + 36, y + 14, w - 72, 38, WH, 'Inter', { weight: 700, align: 'center', lineHeight: 1.1, maxH: h - 28, vAlign: 'middle', auto: role, ...BODY, ...extra })];
// Fotoğrafın altını yazı için koyulaştıran geçiş
const fade = (x, y, w, h) => R(x, y, w, h, INK, { ...as('dark'), fixed: true, gradient: { type: 'linear', angle: 90, stops: [[0, 0], [45, 86], [100, 100]].map(([p, a]) => ({ c: INK, p, a, colorRole: 'dark' })) } });
const RING = '<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="78" fill="none" stroke="currentColor" stroke-width="44"/></svg>';
const BURST = `<svg viewBox="-100 -100 200 200">${Array.from({ length: 8 }, (_, i) => `<rect x="-13" y="-96" width="26" height="192" rx="13" transform="rotate(${i * 22.5})" fill="currentColor"/>`).join('')}</svg>`;
const QUARTER = '<svg viewBox="0 0 100 100"><path fill="currentColor" d="M0 0h100A100 100 0 0 1 0 100z"/></svg>';
const SQUIG = '<svg viewBox="0 0 300 40"><path d="M8 28C40 4 62 4 92 22S150 40 180 20S246 4 292 22" fill="none" stroke="currentColor" stroke-width="11" stroke-linecap="round"/></svg>';
const dots = (k, role) => { const [x, y] = at(k); return [0, 1, 2].map(i => C(x + 900 + i * 32, y + 84, 20, 20, TONE[role], deco(role))); };

// more: ek panolar (kaydırmalı post için). 1. pano kapaklar (giriş), sonrakiler her karenin devam sayfaları (gelişme, sonuç);
// "Böl ve paylaş" her kareyi bu sayfalarla birlikte kaydırmalı posta çevirir. fresh: marka renkleri ve çizimler (sharedTemplates.theme)
const tpl = (id0, name, format, role, layers, more = []) => ({ id: id0, name, kind: 'seri', data: { format, fresh: true, tones: true, slides: [layers, ...more].map(ls => ({ bg: TONE[role], bgRole: role, layers: ls })) } });
// Devam sayfaları: her kare için bir "gelişme" (üç madde) ve bir "sonuç" (kapanış cümlesi + çağrı) sayfası; kapakla aynı renk ve yazı
const story = (on, tone, font, tiles) => {
  const top = (x, t) => [small(on, '{{BRAND}}', x + 90, 90, 560), small(on, t, x + 690, 90, 300, { align: 'right', weight: 600 })];
  const mid = tiles.flatMap((c, i) => { const x = i * W; return [
    ...top(x, 'Devamı'), title(on, c.title, x + 90, 190, 900, 230, 104, font),
    ...c.points.flatMap(([t, d], j) => { const y = 480 + j * 250; return [
      C(x + 90, y, 130, 130, TONE[tone], as(tone)), T('num', String(j + 1), x + 90, y + 20, 130, 72, WH, font, { weight: 800, align: 'center', maxH: 90, vAlign: 'middle', auto: tone, ...HEAD }),
      small(on, t, x + 260, y - 6, 730, { size: 48, maxH: 64 }), text(on, d, x + 260, y + 66, 730, 120, 38)]; }),
    small(on, 'Kaydır', x + 90, 1240, 160), V(IC.arrow, x + 240, 1236, 56, 56, WH, { auto: on })]; });
  const end = tiles.flatMap((c, i) => { const x = i * W; return [
    V(RING, x + 610, 860, 450, 450, TONE[tone], deco(tone)), ...top(x, 'Sonuç'),
    title(on, c.end, x + 90, 230, 900, 430, 132, font, MID), text(on, c.endBody, x + 90, 700, 820, 130, 44),
    ...pill(tone, c.cta, x + 90, 900, 480, 120), small(on, 'markan.com', x + 90, 1240, 420)]; });
  return [mid, end];
};

// ---- Bağlı seriler: her kare tek başına okunur; profilde yan yana gelince motif kareden kareye devam eder ----
// 1) Kurdele (1×3): kalın bir kurdele üç kareyi boydan boya dolaşıp fotoğrafların arkasından geçer
function ribbonTrio() {
  const wave = 'M -80 1210 C 380 760 700 1420 1080 1090 S 1700 660 2160 1010 S 2900 1330 3320 760';
  const top = (k, t) => { const [x] = at(k); return [small('dark', '{{BRAND}}', x + 90, 90, 600), small('dark', t, x + 740, 90, 250, { align: 'right' })]; };
  return tpl('hazir-seri-kurdele', 'Kurdele · 1×3 bağlı', 'S1x3', 'dark', [
    V(board([wave], 1350, { fill: false, sw: 170 }), 0, 0, 3240, 1350, PRIM, deco('primary', { fit: 'stretch', locked: true })),
    V(board([wave], 1350, { fill: false, sw: 40 }), 0, 0, 3240, 1350, SUN, deco('secondary:1', { on: 'primary', fit: 'stretch', locked: true })),
    PH(540, 740, 450, 530, { radius: 225, scene: 'yaprak' }), PH(1340, 720, 560, 560, { circle: true, scene: 'tepe' }), PH(2700, 720, 450, 540, { radius: 60, scene: 'kemer' }),
    ...top(1, '1 / 3'), title('dark', 'Yeni bir\nhikâye başlıyor', 90, 180, 900, 310, 142, 'Outfit'), text('dark', 'Üç paylaşımda kim olduğumuzu ve sana ne sunduğumuzu anlatıyoruz.', 90, 520, 860, 130, 44),
    ...top(2, '2 / 3'), title('dark', 'Neden\nbiz?', 1170, 180, 900, 310, 142, 'Outfit'), text('dark', 'Özenle seçiyor, güvenle ulaştırıyoruz.', 1170, 520, 860, 130, 44),
    ...top(3, '3 / 3'), title('dark', 'Şimdi\ntanışalım', 2250, 180, 900, 310, 142, 'Outfit'), text('dark', 'Sorun mu var? Bize yaz, hemen dönelim.', 2250, 520, 860, 130, 44),
    ...pill('bg:0', 'Bize yaz', 2250, 1150, 380)
  ], story('dark', 'primary', 'Outfit', [
    { title: 'Nereden\nyola çıktık?', points: [['Bir ihtiyaçla başladı', 'Aradığımızı bulamayınca kendimiz yapmaya karar verdik.'], ['Küçük adımlarla büyüdü', 'Her geri bildirimi dinledik, her seferinde daha iyisini yaptık.'], ['Bugün seninle', 'Aynı özeni şimdi sana ulaştırıyoruz.']],
      end: 'Hikâyenin devamını birlikte yazalım', endBody: 'Bizi takip et; yeni bölümleri ilk sen gör.', cta: 'Takip et' },
    { title: 'Neden bizi\nseçmelisin?', points: [['Özenle seçiyoruz', 'Her ürün, işini bilen ellerden geçerek sana ulaşır.'], ['Güvenle ulaştırıyoruz', 'Kapına gelene kadar her adımı takip ederiz.'], ['Hep yanındayız', 'Sorularını aynı gün içinde yanıtlarız.']],
      end: 'Kalite şansa bırakılmaz', endBody: 'Farkı ilk siparişinde kendin gör.', cta: 'Ürünleri incele' },
    { title: 'Bize nasıl\nulaşırsın?', points: [['Mesaj at', 'Profilimizden yaz; en geç bir gün içinde dönelim.'], ['Sitemizi ziyaret et', 'Bütün ürünler ve ayrıntılar tek yerde.'], ['Mağazaya uğra', 'Yüz yüze tanışmayı her zaman tercih ederiz.']],
      end: 'Tanışmak için tek mesaj yeter', endBody: 'Aklındaki soruyu şimdi yaz.', cta: 'Mesaj gönder' }
  ]));
}

// 2) Geçiş daireleri (1×3): iki büyük fotoğraf dairesi kare sınırlarının tam üstünde durur; yan yana gelince tamamlanır
function bridgeCircles() {
  const F = 'Playfair Display'; const g = 'bg:0'; const kick = (t, x, w) => small(g, t, x, 110, w, { color: PRIM, auto: undefined, ...as('primary') });
  return tpl('hazir-seri-gecis-daireleri', 'Geçiş daireleri · 1×3 bağlı', 'S1x3', g, [
    V(RING, -330, 960, 640, 640, SUN, deco('secondary:1')), V(QUARTER, 3240 - 300, 1050, 300, 300, PRIM, deco('primary', { rot: 180 })),
    C(690, 530, 780, 780, SEC, deco('secondary:0')), PH(740, 580, 680, 680, { circle: true, scene: 'yaprak' }),
    C(1770, 60, 780, 780, SUN, deco('secondary:1')), PH(1820, 110, 680, 680, { circle: true, scene: 'tepe' }),
    kick('Yeni sezon', 90, 700), title(g, 'Doğadan\nsofrana', 90, 180, 900, 320, 150, F), text(g, 'Her ürün özenle seçilip sana ulaşıyor.', 90, 580, 540, 260, 46),
    kick('Neden biz', 1170, 560), title(g, 'Kalite,\nher adımda', 1170, 180, 570, 320, 112, F), text(g, 'Üretimden paketlemeye her aşamayı biz takip ediyoruz.', 1530, 900, 540, 300, 46),
    kick('İlk sipariş', 2590, 560), title(g, 'Bugün\ndene', 2590, 180, 560, 330, 150, F), text(g, 'İlk siparişine özel fırsatlar profilimizde.', 2250, 890, 720, 140, 46), ...pill('primary', 'Hemen incele', 2250, 1080, 460, 120)
  ], story(g, 'primary', F, [
    { title: 'Doğadan nasıl\ngeliyor?', points: [['Doğru yerden', 'Ürünlerimizi tanıdığımız üreticilerden alıyoruz.'], ['Doğru zamanda', 'Mevsiminde toplanır, bekletilmeden hazırlanır.'], ['Katkısız', 'İçinde ne varsa etiketinde o yazar.']],
      end: 'Sofrana gelen her şey özenle seçildi', endBody: 'Mevsimin ürünlerini profilimizde bulabilirsin.', cta: 'Ürünlere bak' },
    { title: 'Her adımda\nne yapıyoruz?', points: [['Seçiyoruz', 'Her partiyi tek tek kontrol ediyoruz.'], ['Hazırlıyoruz', 'Temiz ve denetlenen bir ortamda paketliyoruz.'], ['Ulaştırıyoruz', 'Tazeliğini koruyarak kapına getiriyoruz.']],
      end: 'Kalite, tesadüf değildir', endBody: 'Üretimden paketlemeye her aşama bizim kontrolümüzde.', cta: 'Süreci gör' },
    { title: 'Denemek\nçok kolay', points: [['Ürününü seç', 'Sana en uygun paketi profilimizden incele.'], ['Siparişini ver', 'Birkaç adımda tamamla; aynı gün hazırlayalım.'], ['Tadını çıkar', 'Beğenmezsen bize yaz, çözelim.']],
      end: 'İlk siparişine özel fırsat seni bekliyor', endBody: 'Ayrıntılar profilimizdeki bağlantıda.', cta: 'Hemen incele' }
  ]));
}

// 3) Ortak başlık (2×3): üst sırada kare başına bir dev kelime ve üç kareye yayılan tek manzara; altta dalgayla bağlanan üç bilgi karesi
function sharedHeadline() {
  const F = 'Outfit'; const word = (k, t) => { const [x] = at(k); return title('dark', t, x + 60, 150, 960, 260, 230, F, { ...CEN, ...MID, lineHeight: 1 }); };
  const cap = (k, t) => { const [x] = at(k); return pill('bg:0', t, x + 300, 1170, 480, 104); };
  const card = (k, role, n, t, d, scene) => { const [x, y] = at(k); return [
    title(role, n, x + 90, y + 90, 400, 210, 200, F, { lineHeight: 1, role: 'num' }), title(role, t, x + 90, y + 320, 900, 250, 112, F), text(role, d, x + 90, y + 600, 900, 130, 46),
    C(x + 520, y + 770, 500, 500, WH, { opacity: 30 }), PH(x + 550, y + 800, 440, 440, { circle: true, scene }), small(role, '{{BRAND}}', x + 90, y + 1236, 420)]; };
  const wave = 'M -60 2350 C 200 2180 420 2180 640 2360 S 1100 2560 1400 2360 S 1900 2160 2300 2360 S 2900 2540 3300 2330';
  return tpl('hazir-seri-ortak-baslik', 'Ortak başlık · 2×3 bağlı', 'S2x3', 'dark', [
    word(1, 'BİZİ'), word(2, 'YAKINDAN'), word(3, 'TANIYIN'), PH(0, 480, 3240, 870, { radius: 0, scene: 'tepe' }), ...cap(1, 'Ekibimiz'), ...cap(2, 'Hikâyemiz'), ...cap(3, 'Değerlerimiz'),
    tile(4, 'primary'), tile(5, 'secondary:0'), tile(6, 'primary'), V(board([wave], 2700, { fill: false, sw: 26 }), 0, 0, 3240, 2700, SUN, deco('secondary:1', { on: 'primary', fit: 'stretch', locked: true })),
    ...card(4, 'primary', '1', 'Özenle\nseçiyoruz', 'Her ürün, işini bilen ellerden geçerek sana ulaşıyor.', 'yaprak'),
    ...card(5, 'secondary:0', '2', 'Güvenle\nulaştırıyoruz', 'Kapına gelene kadar her adımı takip ediyoruz.', 'kemer'),
    ...card(6, 'primary', '3', 'Her zaman\nyanındayız', 'Sorularını yaz; aynı gün içinde yanıtlıyoruz.', 'geo')
  ]);
}

// 4) Lansman üçlüsü (1×3): neden biz · marka ve vaat · biz kimiz; ortadan doğan güneş üç kareye yayılır
function launchTrio() {
  const F = 'DM Serif Display'; const p = 'primary'; const h = { weight: 400 };
  const row = (t, y) => [C(2250, y, 84, 84, SUN, deco('secondary:1', { on: p })), V(IC.check, 2268, y + 18, 48, 48, INK, { auto: 'secondary:1' }), small(p, t, 2364, y + 14, 780, { size: 42, maxH: 56, weight: 600 })];
  return tpl('hazir-seri-lansman', 'Lansman üçlüsü · ufuk yayı', 'S1x3', p, [
    C(470, 780, 2300, 2300, SEC, deco('secondary:0', { on: p })), C(720, 930, 1800, 1800, SUN, deco('secondary:1', { on: 'secondary:0' })), C(990, 1090, 1260, 1260, INK, as('dark')),
    small(p, 'Neden {{BRAND}}?', 90, 100, 860), title(p, 'Aradığın kalite daha yakın, daha kolay', 90, 180, 900, 440, 132, F, h), text(p, 'Özenle hazırlanır, güvenle ulaşır; gerisini bize bırak.', 90, 650, 760, 130, 44), ...pill('bg:0', 'Hemen keşfet', 90, 1150, 420),
    T('text', '{{BRAND}}', 1140, 200, 960, 170, WH, 'Inter', { weight: 800, align: 'center', upper: true, maxH: 230, lineHeight: 1.04, vAlign: 'middle', auto: p, ...HEAD }),
    text(p, 'Sizin için özenle hazırlandı. Çok yakında buradayız.', 1200, 470, 840, 140, 48, { ...CEN, role: 'subtitle' }), small('dark', 'Yakında yayında', 1320, 1220, 600, { ...CEN, size: 44, maxH: 60 }),
    small(p, 'Biz kimiz?', 2250, 100, 860), title(p, 'Kaliteyi ve güveni bir araya getiren marka', 2250, 180, 900, 330, 104, F, h),
    ...row('Binlerce mutlu müşteri', 560), ...row('Özenle seçilmiş ürünler', 670), ...row('Hızlı ve güvenli teslimat', 780), small(p, 'markan.com', 2790, 1230, 360, { align: 'right' })
  ]);
}

// 5) Leke ve kemer (3×3): organik lekeler ve kemerli fotoğraflar kare sınırlarını aşar, yazılar açık zeminde kalır
function blobArch() {
  const F = 'Poppins'; const g = 'bg:0'; const blob = (cx, cy, r) => `M ${cx - r} ${cy} C ${cx - r} ${cy - r * 0.8} ${cx - r * 0.3} ${cy - r * 1.1} ${cx + r * 0.2} ${cy - r * 0.9} S ${cx + r * 1.2} ${cy - r * 0.5} ${cx + r} ${cy + r * 0.2} S ${cx + r * 0.4} ${cy + r} ${cx - r * 0.2} ${cy + r * 0.85} S ${cx - r} ${cy + r * 0.6} ${cx - r} ${cy} Z`;
  const layer = (list, role) => V(board(list, 4050), 0, 0, 3240, 4050, TONE[role], deco(role, { fit: 'stretch', locked: true }));
  return tpl('hazir-seri-leke-kemer', 'Leke ve kemer · 3×3 bağlı', 'S3x3', g, [
    layer([blob(1060, 480, 520), blob(2120, 3620, 480)], 'secondary:1'), layer([blob(2880, 1290, 400), blob(520, 2720, 460)], 'primary'), layer([blob(1950, 2230, 470)], 'secondary:0'),
    PH(600, 220, 960, 600, { radius: 300, scene: 'tepe' }), PH(2560, 980, 580, 620, { radius: 290, scene: 'kemer' }), PH(210, 2230, 660, 900, { radius: 330, scene: 'yaprak' }), PH(1400, 1930, 1100, 600, { radius: 300, scene: 'geo' }), PH(1620, 3230, 1100, 600, { radius: 300, scene: 'tepe' }),
    ...[1, 2, 3, 4, 5, 8, 9].flatMap(k => dots(k, 'dark')),
    title(g, 'Yeni\nsezon', 90, 930, 900, 330, 160, F, MID), text(g, 'Güne yavaş başla; gerisi kendiliğinden gelir.', 1170, 1010, 900, 200, 56, MID),
    V(IC.quote, 2250, 130, 150, 150, PRIM, deco('primary')), title(g, 'Küçük bir mola, büyük bir fark.', 2250, 310, 900, 400, 104, F),
    title(g, 'Hikâyemiz', 90, 1470, 880, 160, 128, F, MID), text(g, 'Her adımda özen, her üründe biraz sabır.', 90, 1650, 860, 190, 50),
    title(g, 'Birlikte\nüretiyoruz', 1170, 1440, 860, 330, 136, F, MID), title(g, 'Seni\nbekliyoruz', 2560, 1890, 590, 300, 104, F), text(g, 'Kapımız her zaman açık.', 2560, 2220, 590, 200, 48),
    title(g, 'Yeni\nlezzetler', 90, 3420, 900, 330, 150, F, MID), text(g, 'Her hafta yeni bir öneri: kaydet, dene, paylaş.', 1170, 2880, 860, 230, 56, MID),
    title(g, 'Hafta sonu\nburadayız', 2250, 2830, 900, 270, 118, F), ...pill('dark', 'Yerini ayırt', 2720, 3890, 430)
  ]);
}

// 6) Tek hat (3×3): kesintisiz bir çizgi dokuz karenin hepsinden geçer; her karede bir durak vardır, marka tam ortadadır
function singleLine() {
  const F = 'Playfair Display'; const p = 'primary'; const h = { weight: 700 };
  const line = 'M -40 1285 L 3010 1285 Q 3140 1285 3140 1415 L 3140 2505 Q 3140 2635 3010 2635 L 230 2635 Q 100 2635 100 2765 L 100 3855 Q 100 3985 230 3985 L 3280 3985';
  const stop = (x, y) => C(x - 23, y - 23, 46, 46, SUN, as('secondary:1'));
  return tpl('hazir-seri-tek-hat', 'Tek hat · 3×3 bağlı', 'S3x3', p, [
    V(board([line], 4050, { fill: false, sw: 12 }), 0, 0, 3240, 4050, PAPER, deco('bg:0', { on: p, fit: 'stretch', locked: true })),
    ...[[540, 1285], [1620, 1285], [2700, 1285], [540, 2635], [1620, 2635], [3140, 1960], [100, 3300], [1620, 3985], [2700, 3985]].map(a => stop(...a)),
    PH(90, 100, 1980, 640, { radius: 60, scene: 'tepe' }), title(p, 'İyi evler, iyi başlar', 90, 800, 900, 380, 124, F, { ...h, ...MID }), text(p, 'Evini koruyan, duvarını güzelleştiren çözümler.', 1170, 830, 900, 320, 60, MID),
    title(p, 'Yaşayan renkler', 2250, 180, 900, 400, 160, F, h), text(p, 'Uzun yıllar ilk günkü gibi kalır.', 2250, 620, 860, 180, 52), ...pill('bg:0', 'Renkleri gör', 2250, 900, 430),
    title(p, 'Daha sağlıklı yaşam', 90, 1450, 900, 290, 118, F, { ...h, ...MID }), PH(90, 1790, 900, 730, { radius: 60, scene: 'yaprak' }),
    C(1220, 1560, 800, 800, SUN, deco('secondary:1', { on: p })), title('secondary:1', '{{BRAND}}', 1300, 1760, 640, 400, 150, F, { ...h, ...CEN, ...MID }),
    PH(2250, 1450, 760, 1090, { radius: 380, scene: 'kemer' }),
    title(p, 'Evin, kişiliğinin aynasıdır', 230, 2830, 760, 560, 132, F, h), text(p, 'Bu paylaşımı kaydet, seçerken yanında olsun.', 230, 3440, 760, 260, 50),
    PH(1170, 2820, 1980, 560, { radius: 60, scene: 'geo' }), title(p, 'Premium kalite', 1170, 3440, 900, 400, 140, F, { ...h, ...MID }), text(p, 'Sorularını yanıtlayalım.', 2250, 3470, 880, 150, 56), ...pill('bg:0', 'Bize ulaş', 2250, 3690, 430)
  ]);
}

// ---- Tutarlı seriler: kareler birbirine değmez; aynı renk, yazı ve düzen tekrar eder ----
// 7) Kurumsal (2×3): fotoğraflı ve düz renkli kareler sırayla
function bordoLaw() {
  const F = 'Playfair Display'; const h = { weight: 700, lineHeight: 1.08 };
  const mark = (k, on) => { const [x, y] = at(k); return small(on, '{{BRAND}}', x + 90, y + 90, 900); };
  const shot = (k, t, scene) => { const [x, y] = at(k); return [PH(x, y, W, H, { radius: 0, scene }), fade(x, y + 560, W, 790), title('dark', t, x + 90, y + 860, 900, 300, 120, F, { ...h, ...LOW }), small('dark', '{{BRAND}}', x + 90, y + 1210, 900)]; };
  return tpl('hazir-seri-bordo-hukuk', 'Kurumsal · 2×3 tutarlı', 'S2x3', 'primary', [
    ...shot(1, 'Daha iyisi için\nburadayız', 'tepe'),
    tile(2, 'secondary:1'), mark(2, 'secondary:1'), R(1170, 230, 900, 900, PRIM, { radius: 60, ...deco('primary', { on: 'secondary:1' }) }), V(IC.quote, 1260, 310, 150, 150, SUN, { auto: 'primary' }), title('primary', 'Sizin için çalışıyoruz', 1260, 490, 720, 390, 124, F, { ...h, ...MID }), ...pill('bg:0', 'Detaylı bilgi', 1260, 940, 420),
    tile(3, 'primary'), mark(3, 'primary'), title('primary', 'İşinizi ileri\ntaşıyan çözümler', 2250, 190, 900, 290, 112, F, h), PH(2250, 540, 900, 700, { radius: 60, scene: 'geo' }),
    tile(4, 'secondary:1'), mark(4, 'secondary:1'), V(RING, 590, 2200, 460, 460, PRIM, deco('primary', { on: 'secondary:1' })), title('secondary:1', 'Net sözler, emin adımlar', 90, 1620, 900, 420, 146, F, { ...h, ...MID }), text('secondary:1', 'Her adımda yanınızdayız.', 90, 2110, 760, 80, 48),
    tile(5, 'primary'), mark(5, 'primary'), V(BURST, 1330, 1590, 580, 580, SUN, deco('secondary:1', { on: 'primary' })), V(IC.check, 1480, 1740, 280, 280, INK, { auto: 'secondary:1' }), title('primary', 'Güvenle\nyanınızdayız', 1170, 2240, 900, 310, 130, F, { ...h, ...CEN, ...MID }),
    ...shot(6, 'Fikri güce\ndönüştürün', 'kemer')
  ]);
}

// 8) Hizmet paketi (3×3): altta aynı imza satırı, tekrar eden liste kartları ve büyük portreler
function lawPack() {
  const F = 'Cormorant Garamond'; const h = { weight: 700, lineHeight: 1.0 };
  const g = [null, 'dark', 'bg:0', 'primary', 'dark', 'secondary:0', 'secondary:1', 'bg:0', 'dark', 'primary'];
  const sign = k => { const [x, y] = at(k); return [R(x + 90, y + 1206, 900, 3, WH, { auto: g[k], opacity: 45 }), small(g[k], '{{BRAND}}', x + 90, y + 1236, 440), small(g[k], '@kullaniciadi', x + 550, y + 1236, 440, { align: 'right', weight: 500 })]; };
  const list = (k, items) => { const [x, y] = at(k); return items.flatMap((t, i) => [R(x + 90, y + 480 + i * 170, 900, 140, PAPER, { radius: 36, ...as('bg:0') }), C(x + 116, y + 506 + i * 170, 88, 88, SUN, as('secondary:1')), small('secondary:1', String(i + 1), x + 116, y + 522 + i * 170, 88, { ...CEN, size: 42, maxH: 56 }), small('bg:0', t, x + 234, y + 514 + i * 170, 720, { size: 44, maxH: 72, lineHeight: 1.1 })]); };
  const X = k => at(k)[0]; const Y = k => at(k)[1];
  return tpl('hazir-seri-avukat-paketi', 'Hizmet paketi · 3×3 tutarlı', 'S3x3', 'dark', [
    ...[2, 3, 5, 6, 7, 9].map(k => tile(k, g[k])),
    C(440, 520, 640, 640, PRIM, deco('primary', { on: 'dark' })), PH(500, 480, 490, 700, { radius: 245, scene: 'kisi' }), title('dark', 'Desteğe mi ihtiyacınız var?', 90, 110, 900, 330, 150, F, h), text('dark', 'Uzman kadromuzla yanınızdayız.', 90, 560, 370, 260, 46), ...pill('bg:0', 'Bize ulaşın', 90, 980, 370),
    title('bg:0', 'Bunları biliyor muydunuz?', X(2) + 90, Y(2) + 110, 900, 290, 138, F, { ...h, ...MID }), PH(X(2) + 90, Y(2) + 450, 900, 690, { radius: 60, scene: 'geo' }),
    title('primary', 'Nasıl yardımcı oluyoruz?', X(3) + 90, Y(3) + 110, 900, 300, 138, F, { ...h, ...MID }), ...list(3, ['Danışmanlık', 'Planlama', 'Uygulama', 'Destek']),
    PH(X(4), Y(4), W, H, { radius: 0, scene: 'tepe' }), fade(X(4), Y(4) + 520, W, 830), title('dark', 'Güvenilir bir çözüm ortağı', X(4) + 90, Y(4) + 770, 900, 290, 138, F, { ...h, ...LOW }), text('dark', 'Şeffaf süreç, açık iletişim.', X(4) + 90, Y(4) + 1090, 900, 80, 46),
    title('secondary:0', 'Sık sorulan sorular', X(5) + 90, Y(5) + 110, 900, 300, 138, F, { ...h, ...MID }), ...list(5, ['Süreç ne kadar sürer?', 'Ücretlendirme nasıl?', 'İlk görüşme ücretli mi?', 'Nasıl başlarım?']),
    V(IC.quote, X(6) + 90, Y(6) + 130, 200, 200, PRIM, deco('primary', { on: 'secondary:1' })), title('secondary:1', 'Doğru sonuç, baştan doğru atılan adımla gelir.', X(6) + 90, Y(6) + 390, 900, 720, 156, F, h),
    title('bg:0', 'Size özel çözüm', X(7) + 90, Y(7) + 130, 440, 440, 138, F, h), text('bg:0', 'Yol haritasını birlikte çizelim.', X(7) + 90, Y(7) + 610, 400, 260, 46), ...pill('primary', 'Randevu al', X(7) + 90, Y(7) + 980, 380), PH(X(7) + 550, Y(7) + 130, 440, 1010, { radius: 220, scene: 'yaprak' }),
    title('dark', 'Kalite herkes için', X(8) + 90, Y(8) + 110, 900, 290, 138, F, { ...h, ...CEN, ...MID }), PH(X(8) + 190, Y(8) + 450, 700, 690, { circle: true, scene: 'kemer' }),
    title('primary', 'Hemen randevu alın', X(9) + 90, Y(9) + 130, 900, 330, 160, F, h), text('primary', 'Telefon: 0 (000) 000 00 00\nE-posta: iletisim@markan.com\nAdres: Şehir, Türkiye', X(9) + 90, Y(9) + 520, 900, 230, 46), ...pill('bg:0', 'Bize yazın', X(9) + 90, Y(9) + 870, 430, 120),
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap(sign)
  ]);
}

// 9) Kampanya (3×3): üç kare tipi sırayla — renkli zeminde iri söz, fotoğraf ve başlık, ışınlı teklif
function campaign() {
  const F = 'Bebas Neue'; const big = (on, t, x, y, w, h, size, extra = {}) => title(on, t, x, y, w, h, size, F, { weight: 400, lineHeight: 1.12, ...MID, ...extra });
  const word = (k, t, sub) => { const [x, y] = at(k); return [tile(k, 'primary'), V(QUARTER, x, y, 300, 300, SUN, deco('secondary:1', { on: 'primary' })), V(QUARTER, x + 780, y + 1050, 300, 300, SEC, deco('secondary:0', { on: 'primary', rot: 180 })),
    big('primary', t, x + 90, y + 330, 900, 640, 330, CEN), small('primary', sub, x + 90, y + 1010, 670, { size: 46, maxH: 64 })]; };
  const photo = (k, t, sub, scene) => { const [x, y] = at(k); return [tile(k, 'bg:0'), PH(x + 90, y + 90, 900, 830, { radius: 60, scene }), big('bg:0', t, x + 90, y + 960, 900, 190, 180), small('bg:0', sub, x + 90, y + 1180, 900, { size: 42, maxH: 58, weight: 500 })]; };
  const offer = (k, t, sub, cta) => { const [x, y] = at(k); return [tile(k, 'secondary:1'), V(BURST, x + 90, y + 80, 900, 900, PRIM, deco('primary', { on: 'secondary:1' })), big('primary', t, x + 240, y + 330, 600, 260, 250, CEN), small('primary', sub, x + 270, y + 590, 540, { ...CEN, size: 46, maxH: 64 }), ...pill('dark', cta, x + 290, y + 1080, 500, 120)]; };
  return tpl('hazir-seri-kampanya', 'Kampanya · 3×3 tutarlı', 'S3x3', 'bg:0', [
    ...word(1, 'YENİ\nSEZON', 'Koleksiyon yayında'), ...photo(2, 'YENİ GELENLER', 'İlkbahar / yaz koleksiyonu', 'tepe'), ...offer(3, '%50', 'varan indirim', 'Hemen incele'),
    ...photo(4, 'ÇOK SATANLAR', 'En sevilen ürünler', 'geo'), ...word(5, 'SON\nFIRSAT', 'Yalnız bu hafta'), ...photo(6, 'SENİN İÇİN', 'Özenle seçtiklerimiz', 'yaprak'),
    ...offer(7, '5 GÜN', 'kaldı, kaçırma', 'Hatırlat'), ...photo(8, 'YENİ RENKLER', 'Stoklar sınırlı', 'kemer'), ...word(9, 'ABONE\nOL', 'İlk sen haberdar ol')
  ]);
}

// 10) Editoryal (3×3): üstte sade yazı ve iri el yazısı, altta fotoğraf; üç zemin rengi sırayla
function editorial() {
  const texts = [['Bundan bıktıysan', 'oku'], ['Zaman kazandıran', '5 yol'], ['Bunu hiç', 'duymadın'], ['İlhamım', 'nereden?'], ['Yapmaman gereken', '3 şey'], ['En büyük', 'hata'], ['Duruşun', 'güçtür'], ['Bu hafta', 'ne oldu?'], ['Kimsenin söylemediği', 'gerçek']];
  const tones = ['primary', 'bg:0', 'secondary:0']; const scenes = ['tepe', 'yaprak', 'kemer', 'geo'];
  return tpl('hazir-seri-editoryal', 'Editoryal · 3×3 tutarlı', 'S3x3', 'bg:0', texts.flatMap(([a, b], i) => {
    const [x, y] = at(i + 1); const on = tones[(i + Math.floor(i / 3)) % 3]; const arch = i % 2 === 0;
    return [tile(i + 1, on), small(on, '{{BRAND}}', x + 90, y + 80, 900), T('text', a, x + 90, y + 160, 900, 76, WH, 'Inter', { weight: 700, lineHeight: 1.1, maxH: 100, ...MID, auto: on, ...BODY }),
      T('title', b, x + 90, y + 270, 900, 220, WH, 'Great Vibes', { weight: 400, lineHeight: 1.15, maxH: 280, ...MID, auto: on }), PH(x + 90, y + 590, 900, 670, { radius: arch ? 335 : 60, scene: scenes[i % 4] })];
  }));
}

// 11) Cesur bloklar (3×3): iri kalın yazılar; ana renk, koyu, açık ve fotoğraflı kareler
function boldYellow() {
  const F = 'Archivo Black'; const h = { weight: 400, lineHeight: 1.04 };
  const mark = (k, on) => { const [x, y] = at(k); return small(on, '{{BRAND}}', x + 90, y + 90, 700); };
  const solo = (k, on, t, art) => { const [x, y] = at(k); return [tile(k, on), ...art, mark(k, on), title(on, t, x + 90, y + 560, 900, 690, 168, F, { ...h, ...LOW })]; };
  const shot = (k, t, scene) => { const [x, y] = at(k); return [PH(x, y, W, H, { radius: 0, scene }), R(x + 60, y + 890, 960, 400, PAPER, { radius: 48, ...as('bg:0') }), title('bg:0', t, x + 120, y + 930, 840, 320, 124, F, { ...h, ...MID })]; };
  const [x1, y1] = at(1); const [x2, y2] = at(2); const [x4, y4] = at(4); const [x5, y5] = at(5); const [x8, y8] = at(8); const [x9, y9] = at(9);
  return tpl('hazir-seri-cesur-sari', 'Cesur bloklar · 3×3 tutarlı', 'S3x3', 'primary', [
    ...solo(1, 'primary', 'Fikirler nereden gelir?', [V(BURST, x1 + 520, y1 + 180, 420, 420, SUN, deco('secondary:1', { on: 'primary' }))]),
    tile(2, 'dark'), mark(2, 'dark'), title('dark', 'Nasıl çalışıyorsun?', x2 + 90, y2 + 180, 900, 300, 124, F, { ...h, ...MID }), PH(x2 + 90, y2 + 530, 900, 730, { radius: 48, scene: 'geo' }),
    ...shot(3, 'İçeriğin için ipucu', 'kemer'),
    ...solo(4, 'dark', 'Bu hafta ne ilham verdi?', [V(RING, x4 + 560, y4 + 170, 400, 400, PRIM, deco('primary', { on: 'dark' }))]),
    ...solo(5, 'bg:0', 'Her şey kontrol altında', [V(QUARTER, x5 + 700, y5, 380, 380, PRIM, deco('primary', { rot: 90 }))]),
    ...shot(6, 'Sahnede biz varız', 'tepe'), ...shot(7, 'Listede yerim var', 'geo'),
    tile(8, 'secondary:0'), mark(8, 'secondary:0'), PH(x8 + 230, y8 + 190, 620, 620, { circle: true, scene: 'yaprak' }), title('secondary:0', 'Yanlış şeye mi bakıyorsun?', x8 + 90, y8 + 860, 900, 390, 124, F, { ...h, ...CEN, ...MID }),
    ...solo(9, 'primary', '“Severek yapınca iş kolay.”', [V(IC.quote, x9 + 640, y9 + 190, 320, 320, SUN, deco('secondary:1', { on: 'primary' }))])
  ]);
}

// 12) Kolaj ajans (3×3): kâğıt zemin, dar iri yazılar, renkli kâğıt parçalarının üstünde fotoğraflar
function collage() {
  const F = 'Anton'; const h = { weight: 400, lineHeight: 1.16, upper: true };
  const top = (k, on) => { const [x, y] = at(k); return [small(on, '{{BRAND}}', x + 90, y + 80, 560), small(on, '2026', x + 690, y + 80, 300, { align: 'right' })]; };
  const cut = (x, y, w, hh, role, rot, scene) => [R(x, y, w, hh, TONE[role], { rot, ...deco(role, { on: 'bg:0' }) }), PH(x, y, w, hh, { radius: 0, scene })];
  const [x2, y2] = at(2); const [x3, y3] = at(3); const [x4, y4] = at(4); const [x5, y5] = at(5); const [x6, y6] = at(6); const [x7, y7] = at(7); const [x8, y8] = at(8); const [x9, y9] = at(9);
  return tpl('hazir-seri-kolaj', 'Kolaj ajans · 3×3 tutarlı', 'S3x3', 'bg:0', [
    ...top(1, 'bg:0'), title('bg:0', 'Markanı kurmanın zamanı', 90, 160, 900, 400, 170, F, { ...h, ...MID }), ...cut(560, 620, 400, 600, 'primary', 6, 'yaprak'), V(SQUIG, 90, 660, 360, 54, PRIM, deco('primary')), text('bg:0', 'Strateji, içerik ve tasarım tek masada.', 90, 780, 400, 380, 50),
    tile(2, 'dark'), ...top(2, 'dark'), title('dark', 'Yaratıcı insanlar', x2 + 90, y2 + 150, 900, 400, 170, F, { ...h, ...MID }), R(x2 + 140, y2 + 620, 800, 620, PRIM, { rot: -4, ...as('primary') }), PH(x2 + 140, y2 + 620, 800, 620, { radius: 0, scene: 'geo' }),
    ...top(3, 'bg:0'), ...cut(x3 + 120, y3 + 190, 840, 600, 'secondary:1', 4, 'tepe'), title('bg:0', 'Tasarımcıya hediyeler', x3 + 90, y3 + 850, 900, 400, 160, F, { ...h, ...MID }),
    ...top(4, 'bg:0'), title('bg:0', 'Çalışma ritmi', x4 + 90, y4 + 150, 900, 210, 170, F, { ...h, ...MID }), T('text', 'üret, dene, tekrarla', x4 + 90, y4 + 380, 900, 76, PRIM, 'Caveat', { weight: 700, maxH: 90, ...MID, ...as('primary') }), ...cut(x4 + 120, y4 + 530, 840, 690, 'secondary:0', -4, 'kemer'),
    tile(5, 'dark'), C(x5 + 480, y5 + 660, 520, 520, PRIM, deco('primary', { on: 'dark' })), V(BURST, x5 + 590, y5 + 770, 300, 300, SUN, deco('secondary:1', { on: 'primary' })), ...top(5, 'dark'), title('dark', 'İşlevden gelen tasarım', x5 + 90, y5 + 160, 900, 470, 170, F, h),
    PH(x6, y6, W, H, { radius: 0, scene: 'tepe' }), fade(x6, y6 + 540, W, 810), title('dark', 'İyi yaşlanan tasarım', x6 + 90, y6 + 840, 900, 420, 170, F, { ...h, ...LOW }),
    ...top(7, 'bg:0'), title('bg:0', 'Umut veren insanlar', x7 + 90, y7 + 160, 900, 400, 170, F, { ...h, ...MID }), ...cut(x7 + 120, y7 + 620, 400, 600, 'secondary:1', -6, 'kisi'), text('bg:0', 'Her hafta yeni bir hikâye.', x7 + 610, y7 + 780, 380, 380, 50),
    ...top(8, 'bg:0'), ...cut(x8 + 120, y8 + 190, 840, 560, 'primary', -3, 'yaprak'), title('bg:0', 'Fikrin bir *üst* seviyede', x8 + 90, y8 + 820, 900, 420, 160, F, { ...h, ...MID, highlight: PRIM, highlightRole: 'primary' }),
    tile(9, 'primary'), ...top(9, 'primary'), title('primary', 'Sıradaki adımın', x9 + 90, y9 + 170, 900, 680, 240, F, h), C(x9 + 660, y9 + 920, 330, 330, SUN, deco('secondary:1', { on: 'primary' })), V(IC.arrow, x9 + 725, y9 + 985, 200, 200, INK, { auto: 'secondary:1' })
  ]);
}

// 13) Gradyan ajans (3×3): üç kare tipi sırayla — geçişli zemin, açık zemin, tam fotoğraf; her karede tek başlık
function gradient() {
  const F = 'Space Grotesk'; const h = { weight: 700, lineHeight: 1.02 };
  const top = (k, on) => { const [x, y] = at(k); return small(on, '{{BRAND}}', x + 90, y + 90, 900); };
  const grad = k => { const [x, y] = at(k); return [R(x, y, W, H, PRIM, { ...as('primary'), fixed: true }), R(x, y, W, H, INK, { ...as('dark'), fixed: true, locked: true, opacity: 49, gradient: { type: 'linear', angle: 90, stops: [{ c: INK, p: 0, a: 0, colorRole: 'dark' }, { c: INK, p: 100, a: 49, colorRole: 'dark' }] } }), top(k, 'primary')]; };
  const light = k => [tile(k, 'bg:0'), top(k, 'bg:0')];
  const shot = (k, t, scene) => { const [x, y] = at(k); return [PH(x, y, W, H, { radius: 0, scene }), fade(x, y + 540, W, 810), title('dark', t, x + 90, y + 840, 900, 330, 144, F, { ...h, ...LOW }), small('dark', '{{BRAND}}', x + 90, y + 1220, 900)]; };
  const [x2, y2] = at(2); const [x4, y4] = at(4); const [x5, y5] = at(5); const [x8, y8] = at(8); const [x9, y9] = at(9);
  return tpl('hazir-seri-gradyan', 'Gradyan ajans · 3×3 tutarlı', 'S3x3', 'dark', [
    ...grad(1), title('primary', 'Pazarlamadan fazlası', 90, 180, 900, 310, 130, F, { ...h, ...MID }), PH(190, 550, 700, 700, { radius: 350, scene: 'kemer' }),
    ...light(2), title('bg:0', 'Vizyonunu büyüt', x2 + 90, y2 + 180, 900, 310, 144, F, { ...h, ...MID }), PH(x2 + 90, y2 + 540, 900, 580, { radius: 60, scene: 'geo' }), small('bg:0', 'Akıllı strateji, net sonuç', x2 + 90, y2 + 1180, 900, { size: 44, maxH: 60 }),
    ...shot(3, 'Yeni kapılar aç', 'tepe'),
    ...light(4), V(RING, x4 + 560, y4 + 170, 400, 400, PRIM, deco('primary')), title('bg:0', 'Paylaşmak yetmez', x4 + 90, y4 + 590, 900, 330, 160, F, { ...h, ...MID }), text('bg:0', 'Doğru kitleye, doğru mesajla ulaş.', x4 + 90, y4 + 940, 860, 130, 48), ...pill('primary', 'Hemen başla', x4 + 90, y4 + 1130, 440),
    ...grad(5), ...[430, 300, 170].map((r, i) => C(x5 + 540 - r, y5 + 620 - r, r * 2, r * 2, i % 2 ? PRIM : SUN, i % 2 ? as('primary') : deco('secondary:1', { on: 'primary' }))), title('primary', 'Hedef', x5 + 90, y5 + 1060, 900, 220, 190, F, { ...h, ...CEN, ...MID }),
    ...shot(6, 'Yeni nesil trendler', 'geo'), ...shot(7, 'Büyümene odaklan', 'yaprak'),
    ...light(8), title('bg:0', 'Seçilmiş projeler', x8 + 90, y8 + 180, 900, 310, 144, F, { ...h, ...MID }), PH(x8 + 90, y8 + 540, 435, 580, { radius: 60, scene: 'yaprak' }), PH(x8 + 555, y8 + 540, 435, 580, { radius: 217, scene: 'tepe' }), small('bg:0', 'Son işlerimize göz at', x8 + 90, y8 + 1180, 900, { size: 44, maxH: 60 }),
    ...grad(9), title('primary', 'Hamleni yap', x9 + 90, y9 + 200, 900, 540, 250, F, { ...h, ...MID }), ...pill('bg:0', 'Bize yaz', x9 + 90, y9 + 840, 420, 120), V(BURST, x9 + 640, y9 + 860, 340, 340, SUN, deco('secondary:1', { on: 'primary' }))
  ]);
}

export const SERIES_TEMPLATES = [ribbonTrio(), bridgeCircles(), sharedHeadline(), launchTrio(), blobArch(), singleLine(), bordoLaw(), lawPack(), campaign(), editorial(), boldYellow(), collage(), gradient()];
