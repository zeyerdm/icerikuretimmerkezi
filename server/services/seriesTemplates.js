// Seri / ızgara hazır şablonları: profilde yan yana gelen postların tek panosu (kare = 1080×1350).
// "Bağlı seri": her kare tek başına anlamlı; bir motif (yay, çizgi) kare sınırlarından geçerek kareleri birleştirir.
// Rol işaretli (bgRole / colorRole / fontRole / {{BRAND}}): sharedTemplates.theme ile hedef markanın kimliğine çevrilir.
// Düzenleyicide "Böl ve paylaş" ile kare kare postlara bölünür (posts.split).
let n = 0;
const id = () => `sr${(n++).toString(36)}`;
const T = (role, text, x, y, w, size, color, font, extra = {}) => Object.assign({ id: id(), type: 'text', role, text, x, y, w, size, color, font, weight: 700, align: 'left' }, extra);
const R = (x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'shape', shape: 'rect', x, y, w, h, color, radius: 0 }, extra);
const C = (x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'shape', shape: 'circle', x, y, w, h, color, radius: 0 }, extra);
const V = (svg, x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'vector', svg, x, y, w, h, color, recolor: true }, extra);
const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${d}</svg>`;
const IC = {
  scale: svg('<path d="M12 3v18M5 7h14M7 7l-3 7h6zM17 7l-3 7h6zM8 21h8"/>'),
  book: svg('<path d="M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4z"/><path d="M20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  doc: svg('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h4"/>')
};

// Lansman üçlüsü (Lexonomi lansman serisinden): Neden biz? · logo ve vaat · Biz kimiz? — üçünü altın ufuk yayı birleştirir
function launchTrio() {
  const NAVY = '#142d3a'; const DEEP = '#0f2330'; const GOLD = '#c4a879'; const CREAM = '#f7f6f2'; const MUTE = '#9fb3bd'; const LINE = '#22495a';
  const head = (t, x, y, w, size, color, extra = {}) => T('title', t, x, y, w, size, color, 'DM Serif Display', Object.assign({ weight: 400, fontRole: 'heading' }, extra));
  const small = (role, t, x, y, w, size, color, extra = {}) => T(role, t, x, y, w, size, color, 'Inter', Object.assign({ weight: 600, fontRole: 'body' }, extra));
  const row = (icon, label, y) => [R(2250, y, 84, 84, DEEP, { radius: 18, strokeW: 2, strokeColor: GOLD, strokeColorRole: 'secondary' }), V(icon, 2270, y + 20, 44, 44, GOLD, { colorRole: 'secondary' }),
    small('text', label, 2360, y + 24, 700, 34, CREAM, { weight: 500 })];
  return { id: 'hazir-seri-lansman', name: 'Lansman üçlüsü · ufuk yayı', kind: 'seri', data: { format: 'S1x3', slides: [{ bg: NAVY, bgRole: 'primary', layers: [
    // Kareleri birleştiren motif: iki yay ve alt çizgi
    C(560, 860, 2120, 2120, LINE), C(566, 866, 2108, 2108, NAVY, { colorRole: 'primary' }),
    C(720, 960, 1800, 1800, GOLD, { colorRole: 'secondary' }), C(726, 966, 1788, 1788, DEEP),
    R(0, 1180, 3240, 2, LINE),
    // 1. kare: Neden biz?
    small('text', 'NEDEN {{BRAND}}?', 90, 110, 800, 26, GOLD, { weight: 700, letterSpacing: 8, upper: true, colorRole: 'secondary' }),
    head('Hukuki araştırmada', 90, 230, 900, 66, CREAM),
    head('daha hızlı,\ndaha doğru', 90, 320, 900, 92, GOLD, { lineHeight: 1.02, colorRole: 'secondary' }),
    head('sonuçlar için.', 90, 520, 900, 66, CREAM),
    small('body', 'Dağınık kaynaklar, uzun arama süreçleri\nartık geride kalıyor.', 90, 650, 640, 32, MUTE, { weight: 500, lineHeight: 1.4 }),
    R(90, 1040, 470, 84, DEEP, { radius: 42, strokeW: 2, strokeColor: GOLD, strokeColorRole: 'secondary' }),
    small('cta', 'Tek arama, güçlü analiz.', 90, 1066, 470, 30, CREAM, { align: 'center' }),
    small('text', '01 / 03', 90, 1240, 300, 24, MUTE, { letterSpacing: 4 }),
    // 2. kare: logo (marka adı) ve vaat
    T('text', '{{BRAND}}', 1080, 360, 1080, 108, CREAM, 'Inter', { weight: 400, align: 'center', letterSpacing: 22, upper: true, fontRole: 'body' }),
    small('subtitle', 'Yapay zekâ destekli\nhukuk ve regülasyon araştırma platformu.', 1170, 520, 900, 36, MUTE, { weight: 500, align: 'center', lineHeight: 1.4 }),
    R(1330, 690, 200, 2, GOLD, { colorRole: 'secondary' }), R(1710, 690, 200, 2, GOLD, { colorRole: 'secondary' }), V(IC.scale, 1584, 654, 72, 72, GOLD, { colorRole: 'secondary' }),
    small('text', 'Yakında yayında', 1080, 1220, 1080, 30, GOLD, { weight: 700, align: 'center', letterSpacing: 6, colorRole: 'secondary' }),
    // 3. kare: Biz kimiz?
    small('text', 'BİZ KİMİZ?', 2250, 110, 700, 26, GOLD, { weight: 700, letterSpacing: 8, colorRole: 'secondary' }),
    head('Hukuk ve teknolojiyi', 2250, 230, 900, 62, CREAM),
    head('bir araya getiren', 2250, 310, 900, 62, GOLD, { colorRole: 'secondary' }),
    head('yenilikçi bir platform.', 2250, 390, 900, 62, CREAM),
    ...row(IC.scale, '11 Milyon+ karar', 560), ...row(IC.book, '48 farklı kaynak', 670),
    ...row(IC.search, 'Yapay zekâ destekli araştırma', 780), ...row(IC.doc, 'Belge geliştirme', 890),
    small('text', 'markan.com   ·   03 / 03', 2250, 1240, 900, 24, MUTE, { align: 'right', letterSpacing: 3 })
  ] }] } };
}

export const SERIES_TEMPLATES = [launchTrio()];
