// Sade "kurumsal hesap" şablonları: az öğe, tek başlık, gerçek görsel.
// 1) Arayüz kartı: ekran görüntüsü yuvarlak köşeli, gölgeli bir kart içinde; üstünde tek başlık.
// 2) Foto üstü başlık: tam ekran fotoğraf, koyu geçiş, üstünde başlık.
// Fotoğraf alanları (imageRole: 'image') markanın "site" / "stok" etiketli görselleriyle dolar; boşsa yer tutucu kalır.
let n = 0;
const id = () => `p${(n++).toString(36)}`;
const T = (role, text, x, y, w, size, color, font, extra = {}) => Object.assign({ id: id(), type: 'text', role, text, x, y, w, size, color, font, weight: 700, align: 'left' }, extra);
const R = (x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'shape', shape: 'rect', x, y, w, h, color, radius: 0 }, extra);
const PH = (x, y, w, h, extra = {}) => Object.assign({ id: id(), type: 'image', imageRole: 'image', x, y, w, h, fit: 'cover' }, extra);
const W = 1080; const H = 1350;
const one = (id0, name, slide) => ({ id: id0, name, kind: 'post', data: { format: '4:5', slides: [slide] } });
// Marka adı etiketi: küçük, aralıklı, büyük harf
const tag = (x, y, color, extra = {}) => T('text', '{{BRAND}}', x, y, 600, 22, color, 'Inter', Object.assign({ weight: 600, letterSpacing: 4, upper: true, fixed: true, fontRole: 'body' }, extra));
// Alttan koyulaşan geçiş (şeffaftan renge)
const fade = (y, h, c, to = 88, role = null) => R(0, y, W, h, c, { fixed: true, gradient: { type: 'linear', angle: 90, stops: [Object.assign({ c, p: 0, a: 0 }, role ? { colorRole: role } : {}), Object.assign({ c, p: 100, a: to }, role ? { colorRole: role } : {})] } });

// Koyu zemin, ortalı serif başlık, kart alttan taşar
function uiDark() {
  return one('hazir-pro-arayuz-koyu', 'Arayüz kartı · koyu zemin', { bg: '#0f1115', bgRole: 'dark', layers: [
    T('title', 'Tüm süreç\ntek ekranda', 90, 120, 900, 92, '#ffffff', 'DM Serif Display', { weight: 400, align: 'center', fontRole: 'heading', lineHeight: 1.08, maxH: 230 }),
    T('body', 'Ekibin ne yaptığını, neyin beklediğini bir bakışta gör.', 150, 372, 780, 30, '#c9ccd3', 'Inter', { weight: 400, align: 'center', fontRole: 'body', lineHeight: 1.4, maxH: 90 }),
    PH(84, 520, 912, 960, { radius: 28, shadow: 70, shadowColor: '#00000066' })
  ] });
}

// Açık zemin, sola yaslı başlık, kart sağa ve alta taşar
function uiLight() {
  return one('hazir-pro-arayuz-acik', 'Arayüz kartı · açık zemin', { bg: '#f4f2ee', bgRole: 'light', layers: [
    tag(84, 90, '#5d6470'),
    T('title', 'İşini kolaylaştıran\nyeni görünüm', 84, 170, 900, 80, '#14161a', 'Outfit', { weight: 600, fontRole: 'heading', lineHeight: 1.1, maxH: 200 }),
    T('body', 'Aradığın her şey artık tek adım uzağında.', 84, 396, 760, 30, '#5d6470', 'Inter', { weight: 400, fontRole: 'body', maxH: 80 }),
    PH(170, 540, 1010, 900, { radius: 26, shadow: 60, shadowColor: '#14161a33' })
  ] });
}

// Marka renginde zemin, beyaz çerçeveli kart ortada
function uiColor() {
  return one('hazir-pro-arayuz-renkli', 'Arayüz kartı · marka rengi', { bg: '#2f5bea', bgRole: 'primary', layers: [
    T('title', 'Her şey tek yerde.', 90, 130, 900, 84, '#ffffff', 'Outfit', { weight: 700, align: 'center', fontRole: 'heading', lineHeight: 1.1, maxH: 200 }),
    R(120, 400, 840, 760, '#ffffff', { radius: 34, shadow: 60, shadowColor: '#00000040' }),
    PH(140, 420, 800, 720, { radius: 20 }),
    tag(240, 1236, '#ffffff', { align: 'center' })
  ] });
}

// Tam ekran fotoğraf, alttan koyu geçiş, sola yaslı serif başlık
function photoBottom() {
  return one('hazir-pro-foto-alt', 'Foto üstü başlık · altta', { bg: '#101114', layers: [
    PH(0, 0, W, H),
    fade(520, 830, '#000000', 86),
    tag(84, 84, '#ffffff'),
    T('title', 'Ekibimiz bu işi\nnasıl yapıyor?', 84, 990, 912, 84, '#ffffff', 'DM Serif Display', { weight: 400, fontRole: 'heading', lineHeight: 1.1, maxH: 200 }),
    T('body', 'Perde arkasından kısa bir bakış', 84, 1226, 800, 30, '#e7e8ec', 'Inter', { weight: 400, fontRole: 'body', maxH: 70 })
  ] });
}

// Tam ekran fotoğraf, hafif koyu örtü, ortada aralıklı büyük harf başlık
function photoCenter() {
  return one('hazir-pro-foto-orta', 'Foto üstü başlık · ortada', { bg: '#101114', layers: [
    PH(0, 0, W, H),
    R(0, 0, W, H, '#000000', { opacity: 42, fixed: true }),
    T('title', 'YILIN\nBULUŞMASI', 90, 500, 900, 92, '#ffffff', 'Outfit', { weight: 300, align: 'center', letterSpacing: 10, upper: true, fontRole: 'heading', lineHeight: 1.2, maxH: 240 }),
    T('body', 'İstanbul · 12 Mart', 190, 770, 700, 30, '#f1f2f4', 'Inter', { weight: 400, align: 'center', letterSpacing: 3, fontRole: 'body', maxH: 60 }),
    tag(240, 1240, '#ffffff', { align: 'center' })
  ] });
}

// Kişi kartı: üstte fotoğraf zemine erir, altta başlık ve ad / unvan
function person() {
  return one('hazir-pro-foto-kisi', 'Kişi kartı · müşteri hikâyesi', { bg: '#12141a', bgRole: 'dark', layers: [
    PH(0, 0, W, 900),
    fade(380, 522, '#12141a', 100, 'dark'),
    tag(84, 84, '#ffffff'),
    T('title', 'Bir müşterimiz işini\nnasıl kolaylaştırdı?', 84, 880, 912, 68, '#ffffff', 'DM Serif Display', { weight: 400, fontRole: 'heading', lineHeight: 1.14, maxH: 170 }),
    R(84, 1100, 64, 3, '#ffffff', { opacity: 70, fixed: true }),
    T('body', 'Ad Soyad', 84, 1136, 800, 32, '#ffffff', 'Inter', { weight: 600, fontRole: 'body', maxH: 44 }),
    T('text', 'Unvan, Kurum', 84, 1186, 800, 26, '#c3c7d0', 'Inter', { weight: 400, fontRole: 'body', maxH: 40 })
  ] });
}

// --- Reels kapağı (9:16, 1080×1920). Profil ızgarası ortadaki 3:4 bölümü gösterir: yazılar y 420–1500 arasında tutulur.
const RH = 1920;
const cover = (id0, name, slide) => ({ id: id0, name, kind: 'kapak', data: { format: '9:16', slides: [slide] } });
const fadeR = (y, h, c, to, role = null) => R(0, y, W, h, c, { fixed: true, gradient: { type: 'linear', angle: 90, stops: [Object.assign({ c, p: 0, a: 0 }, role ? { colorRole: role } : {}), Object.assign({ c, p: 100, a: to }, role ? { colorRole: role } : {})] } });

// Tam ekran fotoğraf, ortada büyük başlık
function coverPhoto() {
  return cover('hazir-pro-kapak-foto', 'Reels kapağı · foto üstü başlık', { bg: '#101114', layers: [
    PH(0, 0, W, RH),
    R(0, 0, W, RH, '#000000', { opacity: 28, fixed: true }),
    fadeR(700, 900, '#000000', 80),
    tag(240, 470, '#ffffff', { align: 'center' }),
    T('title', 'Ofiste\nbir gün', 90, 1010, 900, 124, '#ffffff', 'DM Serif Display', { weight: 400, align: 'center', fontRole: 'heading', lineHeight: 1.05, maxH: 280 }),
    T('body', 'Ekibimizle perde arkası', 140, 1320, 800, 36, '#ecedf0', 'Inter', { weight: 400, align: 'center', fontRole: 'body', maxH: 100 })
  ] });
}

// Düz koyu zemin, ortada serif başlık ve ince vurgu çizgisi
function coverPlain() {
  return cover('hazir-pro-kapak-duz', 'Reels kapağı · düz zemin', { bg: '#12141a', bgRole: 'dark', layers: [
    T('text', 'BÖLÜM 01', 240, 560, 600, 26, '#c9ccd3', 'Inter', { weight: 600, align: 'center', letterSpacing: 6, fontRole: 'body' }),
    T('title', 'Sık yapılan\nüç hata', 90, 760, 900, 132, '#ffffff', 'DM Serif Display', { weight: 400, align: 'center', fontRole: 'heading', lineHeight: 1.05, maxH: 300 }),
    R(490, 1110, 100, 4, '#d9a441', { colorRole: 'accent', fixed: true }),
    T('body', 've nasıl önlenir', 140, 1160, 800, 38, '#c9ccd3', 'Inter', { weight: 400, align: 'center', fontRole: 'body', maxH: 100 }),
    tag(240, 1420, '#ffffff', { align: 'center' })
  ] });
}

// Konuk / röportaj: üstte fotoğraf zemine erir, altta soru ve konuk adı
function coverGuest() {
  return cover('hazir-pro-kapak-konuk', 'Reels kapağı · konuk / röportaj', { bg: '#12141a', bgRole: 'dark', layers: [
    PH(0, 0, W, 1180),
    fadeR(560, 622, '#12141a', 100, 'dark'),
    tag(84, 470, '#ffffff'),
    T('title', 'Bu işe nasıl\nbaşladınız?', 84, 1080, 912, 96, '#ffffff', 'DM Serif Display', { weight: 400, fontRole: 'heading', lineHeight: 1.08, maxH: 230 }),
    R(84, 1340, 64, 3, '#ffffff', { opacity: 70, fixed: true }),
    T('body', 'Ad Soyad', 84, 1372, 800, 36, '#ffffff', 'Inter', { weight: 600, fontRole: 'body', maxH: 50 }),
    T('text', 'Unvan, Kurum', 84, 1428, 800, 28, '#c3c7d0', 'Inter', { weight: 400, fontRole: 'body', maxH: 44 })
  ] });
}

// --- Alıntı, rakam ve vaka
// Alıntı: açık zemin, büyük tırnak, serif söz; altta yuvarlak fotoğraf ve ad
function quote() {
  return one('hazir-pro-alinti', 'Alıntı · müşteri sözü', { bg: '#f4f2ee', bgRole: 'light', layers: [
    tag(84, 90, '#5d6470'),
    T('text', '“', 76, 190, 200, 220, '#14161a', 'DM Serif Display', { weight: 400, fixed: true, lineHeight: 1 }),
    T('title', 'Eskiden günler süren iş artık bir öğleden sonrada bitiyor.', 84, 400, 912, 70, '#14161a', 'DM Serif Display', { weight: 400, fontRole: 'heading', lineHeight: 1.18, maxH: 500 }),
    PH(84, 1040, 150, 150, { circle: true }),
    T('body', 'Ad Soyad', 262, 1070, 700, 34, '#14161a', 'Inter', { weight: 600, fontRole: 'body', maxH: 46 }),
    T('text', 'Unvan, Kurum', 262, 1122, 700, 26, '#5d6470', 'Inter', { weight: 400, fontRole: 'body', maxH: 40 })
  ] });
}

// Rakam: koyu zemin, dev sayı vurgu renginde, altında tek cümle
function stat() {
  return one('hazir-pro-rakam', 'Rakam · tek çarpıcı veri', { bg: '#0f1115', bgRole: 'dark', layers: [
    tag(84, 90, '#c9ccd3'),
    T('title', '3 kat', 84, 330, 912, 260, '#d9a441', 'Outfit', { weight: 700, fontRole: 'heading', colorRole: 'accent', lineHeight: 1, maxH: 280 }),
    T('body', 'daha hızlı sonuç. Aynı işi daha az adımda tamamlayın.', 84, 660, 860, 54, '#ffffff', 'Inter', { weight: 500, fontRole: 'body', lineHeight: 1.3, maxH: 300 }),
    R(84, 1130, 912, 1, '#ffffff', { opacity: 25, fixed: true }),
    T('text', 'Kaynak: kendi ölçümümüz', 84, 1166, 800, 24, '#9aa0ab', 'Inter', { weight: 400, fontRole: 'body', maxH: 40 })
  ] });
}

// Vaka: kaydırmalı üç sayfa (kapak → sorun / çözüm / sonuç → çağrı)
function caseStudy() {
  const DARK = '#12141a';
  const row = (n, head, text, y) => [
    T('text', n, 84, y, 700, 30, '#d9a441', 'Inter', { weight: 700, letterSpacing: 3, colorRole: 'accent', fixed: true }),
    T('text', head, 84, y + 50, 912, 46, '#ffffff', 'DM Serif Display', { weight: 400, fontRole: 'heading', maxH: 60 }),
    T('body', text, 84, y + 122, 880, 34, '#c9ccd3', 'Inter', { weight: 400, fontRole: 'body', lineHeight: 1.4, maxH: 110 })
  ];
  return { id: 'hazir-pro-vaka', name: 'Vaka · sorun, çözüm, sonuç', kind: 'carousel', data: { format: '4:5', slides: [
    { bg: DARK, bgRole: 'dark', layers: [
      PH(0, 0, W, 900), fade(380, 522, DARK, 100, 'dark'), tag(84, 84, '#ffffff'),
      T('text', 'MÜŞTERİ HİKÂYESİ', 84, 860, 800, 24, '#d9a441', 'Inter', { weight: 700, letterSpacing: 5, colorRole: 'accent', fixed: true }),
      T('title', 'Küçük bir ekip işini\nnasıl hızlandırdı?', 84, 916, 912, 68, '#ffffff', 'DM Serif Display', { weight: 400, fontRole: 'heading', lineHeight: 1.14, maxH: 170 }),
      T('text', 'Kaydır  →', 84, 1200, 400, 28, '#c9ccd3', 'Inter', { weight: 600, fontRole: 'body', fixed: true })
    ] },
    { bg: DARK, bgRole: 'dark', layers: [
      tag(84, 84, '#ffffff'),
      ...row('01 · SORUN', 'Zaman yetmiyordu', 'Aynı işi her seferinde baştan yapmak saatler alıyordu.', 240),
      R(84, 545, 912, 1, '#ffffff', { opacity: 20, fixed: true }),
      ...row('02 · ÇÖZÜM', 'Tek yerden yönetim', 'Bütün adımlar tek ekranda toplandı, tekrar eden işler kısaldı.', 605),
      R(84, 910, 912, 1, '#ffffff', { opacity: 20, fixed: true }),
      ...row('03 · SONUÇ', 'Daha az iş, daha çok sonuç', 'Ekip, asıl işine ayırdığı zamanı belirgin biçimde artırdı.', 970)
    ] },
    { bg: DARK, bgRole: 'dark', layers: [
      tag(240, 300, '#ffffff', { align: 'center' }),
      T('title', 'Sıradaki hikâye\nsizin olsun', 90, 470, 900, 88, '#ffffff', 'DM Serif Display', { weight: 400, align: 'center', fontRole: 'heading', lineHeight: 1.1, maxH: 220 }),
      T('body', 'Nasıl çalıştığını birlikte görelim.', 140, 730, 800, 34, '#c9ccd3', 'Inter', { weight: 400, align: 'center', fontRole: 'body', maxH: 100 }),
      R(330, 860, 420, 96, '#d9a441', { radius: 48, colorRole: 'accent' }),
      T('cta', 'Bize yazın  →', 330, 890, 420, 32, '#12141a', 'Inter', { weight: 700, align: 'center', fontRole: 'body' }),
      T('text', 'markan.com', 240, 1180, 600, 26, '#9aa0ab', 'Inter', { weight: 500, align: 'center', fontRole: 'body' })
    ] }
  ] } };
}

export const PRO_TEMPLATES = [uiDark(), uiLight(), uiColor(), photoBottom(), photoCenter(), person(), quote(), stat(), caseStudy(), coverPhoto(), coverPlain(), coverGuest()];

