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

export const PRO_TEMPLATES = [uiDark(), uiLight(), uiColor(), photoBottom(), photoCenter(), person()];
