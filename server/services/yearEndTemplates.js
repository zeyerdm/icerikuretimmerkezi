// Yıl sonu kaydırmalı postu (4:5): kullanıcının "2026 yıl sonu" tasarımlarından. Zemin illüstrasyonu uygulamayla gelen görseldir
// (public/img/sablon-zemin); logo, altın çizgi ve bütün yazılar ayrı, düzenlenebilir katmandır. Yazı renkleri illüstrasyonla
// uyumlu kalsın diye marka rengine çevrilmez. Ölçüler orijinal tasarımlardan alınmıştır.
let n = 0;
const id = () => `ys${(n++).toString(36)}`;
const NAVY = '#182d40';
const SLATE = '#35485a';
const CREAM = '#f5f1e8';
const AQUA = '#86c6d1';
const MIST = '#bbd8e0';
const GOLD = '#bfa573';
const SANS = 'Poppins';
const SERIF = 'Playfair Display';

const T = (role, text, x, y, size, color, extra = {}) => Object.assign({ id: id(), type: 'text', role, text, x, y, w: 1010 - x, size, color, font: SANS, weight: 400, align: 'left', lineHeight: 1.2, maxH: Math.ceil(size * 1.3) }, extra);
const BOLD = { weight: 700 };
const BIG = (text, x, y, size, color) => T('text', text, x, y, size, color, { font: SERIF, field: 'STAT_1', name: 'Büyük rakam ya da yıl (kısa)' });
const BODY = (text, y, size, color, w, lineHeight, lines = 2) => T('body', text, 74, y, size, color, { w, lineHeight, maxH: Math.ceil(size * lineHeight * lines) + 6 });
const HEAD = () => [
  { id: id(), type: 'image', imageRole: 'logo', role: 'logo', x: 72, y: 58, w: 252, h: 72, align: 'left' },
  { id: id(), type: 'shape', shape: 'rect', x: 352, y: 93, w: 658, h: 2, color: GOLD, radius: 0 }
];
const slide = (bg, image, layers) => ({ bg, bgImage: { src: `/img/sablon-zemin/${image}.webp`, fit: 'cover', dim: 0 }, layers: [...HEAD(), ...layers] });
const LIGHT = '#f5efe8';
const DARK = '#0b263b';

const SLIDES = {
  'gozumuzden': () => slide(LIGHT, 'kitap', [
    BIG('2026', 65, 154, 174, '#ac8956'),
    T('title', 'Bizim gözümüzden', 67, 361, 68, NAVY),
    T('title', '{{BRAND}}', 68, 448, 82, NAVY, BOLD),
    T('subtitle', 'İlk 30 günümüz', 73, 563, 35, '#287f88')
  ]),
  'fikirden-urune': () => slide(LIGHT, 'kapi', [
    T('title', 'Bir fikirden', 66, 192, 82, NAVY),
    T('title', 'ürüne.', 67, 295, 95, NAVY, BOLD),
    BODY('Uzun bir Ar-Ge sürecinin ardından {{BRAND}} kullanıcılarla buluştu.', 435, 38, SLATE, 800, 1.36)
  ]),
  'nokta-harita': () => slide(DARK, 'nokta-harita', [
    T('topic', '{{BRAND}} kampüslerde', 72, 163, 42, MIST),
    BIG('50’ye yakın', 68, 233, 132, AQUA),
    T('title', 'üniversitede', 68, 394, 76, CREAM, BOLD),
    T('subtitle', 'deneme sürümü', 73, 491, 57, CREAM)
  ]),
  'il-haritasi': () => slide('#072339', 'il-haritasi', [
    T('topic', '{{BRAND}} kampüslerde', 72, 163, 42, MIST),
    BIG('50’ye yakın', 68, 233, 132, AQUA),
    T('title', 'üniversitede', 68, 394, 76, CREAM, BOLD),
    T('subtitle', 'deneme sürümü', 73, 491, 57, CREAM),
    { id: id(), type: 'shape', shape: 'rect', x: 75, y: 1046, w: 25, h: 25, color: '#8ac7d2', radius: 4 },
    T('text', 'Mevcut üniversite listemizdeki 31 il', 111, 1046, 29, '#d2e9f3', { w: 560, field: 'LEGEND', name: 'Harita açıklaması (kısa)' }),
    // Harita verisinin lisansı (CC BY-SA) kaynak gösterilmesini ister: sabit alan, yapay zekâ değiştirmez
    T('text', 'Harita: geoBoundaries / OpenStreetMap · CC BY-SA 2.0 geoboundaries.org · openstreetmap.org/copyright', 74, 1092, 18, '#a7c5d5', { w: 520, lineHeight: 1.45, maxH: 60, fixed: true })
  ]),
  'ilk-surumler': () => slide(LIGHT, 'kartlar', [
    T('title', 'İlk deneme', 67, 204, 80, NAVY),
    T('title', 'sürümlerimiz', 71, 294, 84, NAVY, BOLD),
    BODY('Kullanıcılarımız ürünümüzü deneyimlemeye başladı.', 426, 41, SLATE, 620, 1.42)
  ]),
  'teknoloji': () => slide(DARK, 'cam-dalga', [
    T('title', 'Yerli yapay zekâ', 73, 194, 74, AQUA, BOLD),
    T('title', 've makine öğrenmesi', 73, 279, 67, CREAM),
    BODY('Araştırma süreçleri için yeni teknolojiler geliştirdik.', 414, 40, MIST, 640, 1.47)
  ]),
  'dijital': () => slide(LIGHT, 'paylasim', [
    T('title', 'Dijital dünyada', 68, 195, 76, NAVY),
    T('title', 'yerimizi aldık.', 74, 294, 81, NAVY, BOLD),
    BODY('Sosyal medya hesaplarımızı kullanıma açtık.', 431, 40, SLATE, 640, 1.47)
  ]),
  'dinledik': () => slide(LIGHT, 'sohbet', [
    T('title', 'Dinledik,', 66, 195, 85, NAVY),
    T('title', 'öğrendik.', 70, 298, 91, NAVY, BOLD),
    BODY('İlk kullanıcı geri bildirimlerimizi aldık.', 433, 41, SLATE, 640, 1.33)
  ]),
  'baslangic': () => slide(DARK, 'gun-dogumu', [
    T('title', 'Bu daha', 66, 183, 79, CREAM),
    T('title', 'başlangıç.', 68, 280, 88, CREAM, BOLD),
    BIG('2027', 66, 370, 179, AQUA),
    BODY('Araştırmanın geleceğini birlikte şekillendirelim.', 630, 34, MIST, 936, 1.3, 1)
  ])
};
// Tek kaydırmalı post: sekiz slayt, kullanıcının sırasıyla. Üçüncü slaytta iki harita seçeneği olduğu için iki takım var.
const carousel = (key, name, map) => ({ id: `hazir-yilsonu-${key}`, name: `Yıl sonu · ${name}`, kind: 'carousel', data: { format: '4:5',
  slides: ['gozumuzden', 'fikirden-urune', map, 'ilk-surumler', 'teknoloji', 'dijital', 'dinledik', 'baslangic'].map(k => SLIDES[k]()) } });
export const YEAR_END_TEMPLATES = [
  carousel('kaydirmali', '8 slaytlık kaydırmalı (noktalı harita)', 'nokta-harita'),
  carousel('kaydirmali-il', '8 slaytlık kaydırmalı (il haritası)', 'il-haritasi')
];
