// Kaydırmalı hazır şablonlar (4:5): kapak + iki ara slayt + kapanış. Ara slaytlar sırayla tekrar ettiği için uzun postta da ritim olur.
// Renkler markadan gelir (colorRole / bgRole); marka rengi yoksa şablonun kendi paleti kalır. Çizimler düzenlenebilir vektör katmandır.
// Fotoğraf gerekmez. Maskot ve logo markada varsa gelir; yoksa "ifMissing" katmanları yerini alır (gri kutu kalmaz).
// vAlign 'bottom': başlık kutusunun tabanına oturur, kısa başlıkta altındaki açıklamayla arası açılmaz.
// deco: markanın rengi zeminle aynıysa sharedTemplates.theme bu süsü görünür bir tona çeker.
import fs from 'node:fs';
import { getIconSvg } from './iconLibrary.js';

const AFIS = JSON.parse(fs.readFileSync(new URL('../../public/vendor/packs/afis.json', import.meta.url), 'utf8')).items;
const lib = i => { const t = AFIS.find(x => x.i === i); return `<svg viewBox="${t.v}">${t.b}</svg>`; };
let n = 0;
const id = () => `c${(n++).toString(36)}`;
const T = (role, text, x, y, w, size, color, font, extra = {}) => ({ id: id(), type: 'text', role, text, x, y, w, size, color, font, weight: 700, align: 'left', ...extra });
const R = (x, y, w, h, color, extra = {}) => ({ id: id(), type: 'shape', shape: 'rect', x, y, w, h, color, radius: 0, ...extra });
const C = (x, y, d, color, extra = {}) => ({ id: id(), type: 'shape', shape: 'circle', x, y, w: d, h: d, color, radius: 0, ...extra });
const V = (svg, x, y, w, h, color, extra = {}) => ({ id: id(), type: 'vector', svg, x, y, w, h, color, recolor: true, ...extra });
const MASCOT = (x, y, w, h) => ({ id: id(), type: 'image', imageRole: 'mascot', role: 'mascot', optional: true, x, y, w, h });
const icon = (name, x, y, s, color, extra = {}) => V((getIconSvg(name) || '').replace(/^[\s\S]*?(?=<svg)/, '') || '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="currentColor"/></svg>', x, y, s, s, color, extra);
const tpl = (tid, name, slides) => ({ id: tid, name, kind: 'carousel', data: { format: '4:5', fresh: true, slides: slides.map(s => ({ ...s, layers: s.layers.map(l => ({ ...l, id: id() })) })) } }); // ortak süsler her slaytta kendi kimliğini alır

const PRI = '#c8553d'; const SEC = '#2f5d62'; const SUN = '#f2b880'; const INK = '#1f2a30'; const TXT = '#46545b'; const PAPER = '#fbf6ef';
const P = { colorRole: 'primary' }; const S = { colorRole: 'secondary:0' }; const A = { colorRole: 'secondary:1' }; const D = { colorRole: 'dark' }; const ACC = { colorRole: 'accent' }; const B = { colorRole: 'body' };
const deco = (role, extra = {}) => ({ ...role, deco: true, ...extra });
const bottom = { vAlign: 'bottom' }; const middle = { vAlign: 'middle' };
const hl = { highlight: PRI, highlightRole: 'primary' };
const PAPER_BG = { bg: PAPER, bgRole: 'bg:0' };

// Çizimler
const path = (w, h, d, a = 'fill="currentColor"') => `<svg viewBox="0 0 ${w} ${h}"><path d="${d}" ${a}/></svg>`;
const line = sw => `fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"`;
const RING = `<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="78" fill="none" stroke="currentColor" stroke-width="44"/></svg>`;
const QUARTER = path(100, 100, 'M100 100H0A100 100 0 0 1 100 0Z');
const BURST = `<svg viewBox="-100 -100 200 200">${Array.from({ length: 8 }, (_, i) => `<rect x="-13" y="-96" width="26" height="192" rx="13" transform="rotate(${i * 22.5})" fill="currentColor"/>`).join('')}</svg>`;
const RAYS = `<svg viewBox="0 0 1080 1350">${Array.from({ length: 18 }, (_, i) => { const a = i * Math.PI / 9; const b = a + Math.PI / 18; const q = t => `${Math.round(540 + Math.cos(t) * 1500)} ${Math.round(560 + Math.sin(t) * 1500)}`; return `<path d="M540 560L${q(a)}L${q(b)}Z" fill="currentColor"/>`; }).join('')}</svg>`;
const DOTS = `<svg viewBox="0 0 1080 1350">${Array.from({ length: 27 * 21 }, (_, i) => `<circle cx="${25 + (i % 21) * 51.5}" cy="${25 + Math.floor(i / 21) * 50}" r="3" fill="currentColor"/>`).join('')}</svg>`;
const GRID = path(1080, 1350, `${Array.from({ length: 17 }, (_, i) => `M${60 + i * 60} 0V1350`).join('')}${Array.from({ length: 22 }, (_, i) => `M0 ${45 + i * 60}H1080`).join('')}`, 'fill="none" stroke="currentColor" stroke-width="2"');
const ARCH = path(600, 720, 'M0 720V300A300 300 0 0 1 600 300V720Z');
const ARCH_LINE = path(600, 720, 'M4 716V300A296 296 0 0 1 596 300V716Z', line(4));
const HILL1 = path(600, 300, 'M0 110C120 20 230 40 330 110S520 170 600 90V300H0Z');
const HILL2 = path(600, 220, 'M0 70C90 120 190 130 300 80S500 0 600 50V220H0Z');
const HILL3 = path(600, 130, 'M0 60C140 0 260 20 370 60S540 90 600 60V130H0Z');
const SPRIG = `<svg viewBox="0 0 200 520"><path d="M100 516C96 380 108 220 128 40" ${line(5)}/>${[[122, 90, -1], [118, 150, 1], [113, 210, -1], [109, 275, 1], [105, 340, -1], [102, 405, 1]].map(([x, y, s]) => `<path d="M${x} ${y}C${x + s * 20} ${y - 50} ${x + s * 66} ${y - 62} ${x + s * 84} ${y - 56}C${x + s * 78} ${y - 20} ${x + s * 44} ${y + 6} ${x} ${y}Z" fill="currentColor"/>`).join('')}<path d="M128 44C108 28 112 8 130 0C146 14 146 32 128 44Z" fill="currentColor"/></svg>`;
const CLIP = path(64, 150, 'M18 44V112A14 14 0 0 0 46 112V30A20 20 0 0 0 8 30V116A26 26 0 0 0 58 116V44', line(6));
const BLOB1 = path(200, 200, 'M104 8C146 6 190 38 193 86S168 188 114 193S14 166 8 110S60 10 104 8Z');
const BLOB2 = path(200, 200, 'M62 14C98 -4 128 26 158 36S202 84 190 124S142 196 98 188S20 166 10 118S26 32 62 14Z');
const FLOWER = `<svg viewBox="-100 -100 200 200">${Array.from({ length: 8 }, (_, i) => `<ellipse cx="0" cy="-60" rx="26" ry="38" transform="rotate(${i * 45})" fill="currentColor"/>`).join('')}<circle r="34" fill="currentColor"/></svg>`;
const SMILE = `<svg viewBox="0 0 100 100"><circle cx="34" cy="38" r="7" fill="currentColor"/><circle cx="66" cy="38" r="7" fill="currentColor"/><path d="M26 58C36 78 64 78 74 58" ${line(7)}/></svg>`;

// Koyu kart: ışıklı küreler; maskot varsa balonuyla köşede durur
function darkCard() {
  const orb = (x, y, d, c, role) => C(x, y, d, c, { ...deco(role), gradient: { type: 'radial', angle: 0, stops: [{ c, p: 0, ...role }, { c, p: 55, ...role }, { c: INK, p: 100, colorRole: 'dark' }] } });
  const glow = (x, y, d, c, role, a = 46) => C(x, y, d, c, { fixed: true, gradient: { type: 'radial', angle: 0, stops: [{ c, p: 0, a, ...role }, { c, p: 100, a: 0, ...role }] }, ...role });
  const base = { bg: '#141c22', bgRole: 'dark' };
  const brand = T('text', '{{BRAND}}', 80, 78, 600, 28, '#ffffff', 'Inter', { weight: 700, letterSpacing: 3, upper: true, fixed: true });
  const talk = (y, text) => [R(80, y, 460, 116, '#ffffff', { radius: 44, role: 'bubble', tail: 'br', ifHas: 'mascot' }), T('speech', text, 116, y + 34, 390, 38, INK, 'Outfit', { weight: 700, fontRole: 'heading', maxH: 50, ...middle, ifHas: 'mascot' })];
  const art = [orb(600, 860, 560, PRI, P), orb(470, 1080, 230, SUN, A), V(RING, 860, 780, 190, 190, SUN, deco(A, { ifMissing: 'mascot' }))].map(l => ({ ...l, ifMissing: 'mascot' }));
  const w = { highlight: SUN, highlightRole: 'accent' };
  return tpl('hazir-koyu-kart', 'Koyu kart · maskotlu carousel', [
    { ...base, layers: [glow(420, 620, 1000, PRI, P), brand, T('title', 'Herkesin atladığı *küçük* ayrıntı', 80, 170, 920, 124, '#ffffff', 'Outfit', { weight: 800, fontRole: 'heading', lineHeight: 1.06, maxH: 530, ...bottom, ...w }),
      T('body', 'Beş dakikada oku, bugün dene.', 80, 740, 800, 42, '#d5dbe0', 'Inter', { weight: 400, fontRole: 'body', lineHeight: 1.35, maxH: 116 }), ...art, ...talk(1010, 'Hadi başlayalım'), MASCOT(590, 860, 450, 470), T('cta', 'Kaydır →', 80, 1240, 420, 36, '#ffffff', 'Inter', { weight: 700, fontRole: 'body' })] },
    { ...base, layers: [glow(-420, -380, 1100, PRI, P), R(80, 70, 210, 86, '#ffffff', { radius: 43, opacity: 14 }), C(88, 78, 70, PRI, P), T('num', '02', 88, 95, 70, 32, '#ffffff', 'Outfit', { weight: 800, align: 'center' }), T('page', '/ 04', 176, 95, 100, 32, '#ffffff', 'Inter'),
      T('title', 'Önce neyi *bırakacağını* seç', 80, 240, 920, 96, '#ffffff', 'Outfit', { weight: 800, fontRole: 'heading', lineHeight: 1.06, maxH: 310, ...bottom, ...w }), T('body', 'Yeni bir şey eklemeden önce listeni hafiflet. Boşalan yer, asıl işe kalır.', 80, 590, 860, 46, '#d5dbe0', 'Inter', { weight: 400, fontRole: 'body', lineHeight: 1.45, maxH: 270 }), ...art, ...talk(1060, 'Tam da bu!'), MASCOT(610, 890, 430, 450)] },
    { bg: PRI, bgRole: 'primary', layers: [V(RING, -300, 880, 760, 760, '#ffffff', { opacity: 14 }), C(850, -120, 400, SUN, deco(A)), T('num', '03', 80, 78, 240, 150, '#ffffff', 'Outfit', { weight: 800, lineHeight: 1 }),
      T('title', 'Küçük adım, *her gün*', 80, 400, 920, 110, '#ffffff', 'Outfit', { weight: 800, fontRole: 'heading', lineHeight: 1.05, maxH: 350, ...bottom }), T('body', 'On dakikayı küçümseme. Düzenli tekrar, bir günlük büyük çabadan fazlasını getirir.', 80, 800, 880, 46, '#ffffff', 'Inter', { weight: 400, fontRole: 'body', lineHeight: 1.45, maxH: 330 })] },
    { ...base, layers: [glow(300, 560, 1100, PRI, P), brand, T('title', 'Sen hangisinden *başlayacaksın?*', 80, 190, 920, 116, '#ffffff', 'Outfit', { weight: 800, fontRole: 'heading', lineHeight: 1.06, maxH: 390, ...bottom, ...w }), T('body', 'Yorumlara yaz, birlikte konuşalım.', 80, 620, 800, 44, '#d5dbe0', 'Inter', { weight: 400, fontRole: 'body', lineHeight: 1.4, maxH: 130 }),
      ...art, ...talk(960, 'Kaydet, lazım olur!'), MASCOT(590, 860, 450, 470), R(80, 1170, 350, 104, '#ffffff', { radius: 52 }), T('cta', 'Kaydet', 105, 1192, 300, 42, INK, 'Inter', { weight: 700, align: 'center', fontRole: 'body', maxH: 60, ...middle, ...D })] }
  ]);
}

// Pastel: marka renginin yumuşak tonlarında lekeler, çiçekler ve script vurgu
function pastel() {
  const soft = (o, e = {}) => [V(BLOB1, -190, -150, 700, 700, PRI, deco(P, { opacity: o })), V(BLOB2, 560, 760, 800, 800, SUN, deco(A, { opacity: o + 22 })), ...(e.more || [])];
  const flower = (x, y, s, c, role) => [V(FLOWER, x, y, s, s, c, deco(role)), C(x + s * 0.36, y + s * 0.36, s * 0.28, PAPER, { colorRole: 'bg:0' })];
  const F = { fontRole: 'heading' };
  return tpl('hazir-pastel', 'Pastel vurgu · script başlık', [
    { ...PAPER_BG, layers: [...soft(20), ...flower(790, 130, 210, PRI, P), ...flower(90, 1130, 140, SEC, S), T('text', '{{BRAND}}', 90, 100, 600, 28, INK, 'Poppins', { weight: 600, fixed: true, ...D }), T('title', 'Kendine iyi *davranma* rehberi', 90, 380, 900, 128, INK, 'Poppins', { weight: 800, ...F, ...hl, lineHeight: 1.06, maxH: 550, ...bottom, ...D }),
      T('body', 'küçük ama iyi gelen şeyler', 90, 960, 900, 60, SEC, 'Pacifico', { weight: 400, lineHeight: 1.3, maxH: 160, ...S }), T('cta', 'Kaydır →', 490, 1230, 500, 36, INK, 'Poppins', { align: 'right', ...D })] },
    { ...PAPER_BG, layers: [V(BLOB2, 420, -330, 900, 900, SUN, deco(A, { opacity: 46 })), V(BLOB1, -260, 980, 620, 620, PRI, deco(P, { opacity: 22 })), ...flower(800, 1030, 190, SEC, S), C(90, 110, 170, PRI, P), T('num', '02', 90, 155, 170, 72, '#ffffff', 'Poppins', { weight: 800, align: 'center' }),
      T('title', 'Güne *yavaş* başla', 90, 370, 860, 104, INK, 'Poppins', { weight: 800, ...F, ...hl, lineHeight: 1.08, maxH: 340, ...bottom, ...D }), T('body', 'İlk on dakika telefon yok. Perdeyi aç, bir bardak su iç, derin bir nefes al.', 90, 750, 820, 46, TXT, 'Poppins', { weight: 400, fontRole: 'body', lineHeight: 1.5, maxH: 280, ...B })] },
    { ...PAPER_BG, layers: [...soft(16), R(90, 220, 900, 900, '#ffffff', { radius: 64, shadow: 50, shadowColor: '#c9c2d6' }), ...flower(770, 130, 220, PRI, P), T('num', '03', 160, 300, 300, 72, PRI, 'Pacifico', { weight: 400, ...P }),
      T('title', 'Bir şeye *hayır* de', 160, 420, 760, 92, INK, 'Poppins', { weight: 800, ...F, ...hl, lineHeight: 1.08, maxH: 300, ...bottom, ...D }), T('body', 'Her davete yetişmen gerekmiyor. Boş bir akşam da plandır.', 160, 760, 740, 44, TXT, 'Poppins', { weight: 400, fontRole: 'body', lineHeight: 1.5, maxH: 290, ...B })] },
    { bg: PRI, bgRole: 'primary', layers: [V(BLOB1, -220, -200, 820, 820, '#ffffff', { opacity: 14 }), V(BLOB2, 520, 760, 860, 860, SUN, deco(A, { opacity: 80 })), V(FLOWER, 740, 160, 230, 230, '#ffffff', { opacity: 90 }), C(823, 243, 64, PRI, P), T('title', 'Kaydet, sonra dene', 90, 420, 900, 136, '#ffffff', 'Poppins', { weight: 800, ...F, lineHeight: 1.05, maxH: 440, ...bottom }),
      T('body', 'daha fazlası için takip et', 90, 890, 900, 62, '#ffffff', 'Pacifico', { weight: 400, lineHeight: 1.3, maxH: 170 }), T('text', '{{BRAND}}', 90, 1230, 560, 30, '#ffffff', 'Poppins', { weight: 600, fixed: true })] }
  ]);
}

// Yapışkan not: noktalı pano, üst üste kâğıtlar, bant ve el çizimi vurgular
function stickyNote() {
  const paper = (x, y, w, h, c, e = {}) => R(x, y, w, h, c, { radius: 6, shadow: 30, shadowColor: '#b9b3aa', ...e });
  const tape = (x, y, rot) => R(x, y, 250, 62, PRI, { opacity: 74, rot, ...P });
  const NOTE = '#fff1a8'; const F = 'Caveat'; const dots = V(DOTS, 0, 0, 1080, 1350, SEC, { ...S, opacity: 26, locked: true });
  const onPaper = { color: INK, ...D };
  return tpl('hazir-yapiskan-not', 'Yapışkan not · el yazısı', [
    { ...PAPER_BG, layers: [dots, paper(190, 230, 780, 800, SEC, { ...deco(S), rot: 7 }), paper(150, 220, 780, 800, PRI, { ...deco(P), rot: -4 }), paper(140, 210, 800, 810, NOTE), tape(415, 176, -3), T('title', 'Bugün bunu *öğren!*', 200, 300, 680, 180, INK, F, { ...onPaper, ...hl, lineHeight: 0.94, maxH: 575, ...bottom }),
      V(lib('vurgu-altcizgi-kalin'), 210, 890, 460, 92, PRI, P), V(lib('vurgu-uclu-isik'), 810, 240, 110, 110, PRI, P), T('body', 'kaydır, hepsi kısa', 120, 1110, 580, 76, INK, F, { ...onPaper, lineHeight: 1, maxH: 160 }), V(lib('vurgu-kavisli-ok'), 740, 1080, 190, 190, PRI, P)] },
    { ...PAPER_BG, layers: [dots, paper(120, 130, 840, 1060, SUN, { ...deco(A), rot: 4 }), paper(110, 130, 850, 1070, '#ffffff'), V(CLIP, 800, 78, 90, 210, TXT), C(170, 200, 170, PRI, P), T('num', '02', 170, 228, 170, 116, '#ffffff', F, { align: 'center', lineHeight: 1 }),
      T('title', 'Önce listeyi *kısalt*', 170, 410, 730, 146, INK, F, { ...onPaper, ...hl, lineHeight: 0.96, maxH: 290, ...bottom }), V(lib('vurgu-cift-cizgi'), 170, 710, 380, 80, PRI, P), T('body', 'Üç işten fazlasını yazma. Biten işin yerine yenisini eklersin, liste seni yormaz.', 170, 820, 720, 70, INK, F, { ...onPaper, weight: 400, lineHeight: 1.1, maxH: 330 })] },
    { bg: SUN, bgRole: 'secondary:1', layers: [V(DOTS, 0, 0, 1080, 1350, '#ffffff', { opacity: 60, locked: true }), paper(150, 250, 800, 880, SEC, { ...deco(S), rot: -5 }), paper(140, 240, 800, 890, NOTE), tape(415, 206, 3), T('num', '03', 200, 320, 300, 110, PRI, F, { lineHeight: 1, ...P }),
      T('title', 'En zoru *sabah* yap', 200, 440, 680, 146, INK, F, { ...onPaper, ...hl, lineHeight: 0.96, maxH: 290, ...bottom }), T('body', 'Gözünde büyüyen iş bitince günün geri kalanı hafifler.', 200, 780, 680, 64, INK, F, { ...onPaper, weight: 400, lineHeight: 1.08, maxH: 325 }), V(lib('vurgu-dikkat-tik'), 780, 960, 220, 220, PRI, P)] },
    { bg: SEC, bgRole: 'secondary:0', layers: [V(DOTS, 0, 0, 1080, 1350, '#ffffff', { opacity: 18, locked: true }), paper(170, 310, 760, 700, SUN, { ...deco(A), rot: -6, shadowColor: '#1b2530' }), paper(150, 300, 780, 710, NOTE, { shadowColor: '#1b2530' }), tape(415, 266, 3), T('title', 'Kaydet, *unutma!*', 190, 370, 700, 176, INK, F, { ...onPaper, ...hl, align: 'center', lineHeight: 0.94, maxH: 430, ...middle }),
      T('body', 'yarın yeni bir not var', 220, 820, 640, 74, INK, F, { ...onPaper, align: 'center', lineHeight: 1.05, maxH: 160, ...middle }), V(lib('vurgu-uclu-isik'), 90, 160, 160, 160, SUN, deco(A)), T('text', '{{BRAND}}', 80, 1190, 920, 60, '#ffffff', F, { align: 'center', fixed: true })] }
  ]);
}

// Kareli defter: kareli sayfa, dış çizgili çıkartma başlık, çıkartma şekiller
function gridPaper() {
  const F = 'Fredoka'; const grid = V(GRID, 0, 0, 1080, 1350, SEC, { ...S, opacity: 20, locked: true });
  const stick = { strokeW: 12, strokeColor: '#ffffff', shadow: 18, shadowColor: '#b8bcc8' };
  const badge = (x, y, s, c, role) => [V(BURST, x, y, s, s, c, deco(role)), C(x + s * 0.2, y + s * 0.2, s * 0.6, c, deco(role)), V(SMILE, x + s * 0.26, y + s * 0.27, s * 0.48, s * 0.48, '#ffffff', { auto: role.colorRole })];
  return tpl('hazir-kareli-defter', 'Kareli defter · çıkartma başlık', [
    { ...PAPER_BG, layers: [grid, ...badge(740, 90, 280, SUN, A), R(80, 130, 540, 84, PRI, { radius: 42, rot: -3, ...P }), T('topic', 'Mini rehber', 110, 146, 480, 38, '#ffffff', F, { weight: 600, align: 'center', rot: -3, maxH: 52, ...middle }), T('title', 'Evde kolay *düzen* kurmanın yolu', 80, 380, 920, 148, INK, F, { ...D, ...hl, ...stick, lineHeight: 1.04, maxH: 620, ...bottom }),
      V(lib('vurgu-altcizgi-kalin'), 80, 1010, 520, 90, PRI, P), T('body', 'dört adım, bir hafta sonu', 80, 1130, 640, 54, INK, F, { ...D, weight: 500, lineHeight: 1.2, maxH: 130 }), V(lib('vurgu-kavisli-ok'), 800, 1080, 190, 190, SEC, deco(S))] },
    { ...PAPER_BG, layers: [grid, C(80, 90, 210, PRI, P), T('num', '02', 80, 146, 210, 96, '#ffffff', F, { align: 'center', lineHeight: 1 }), V(BURST, 850, 70, 160, 160, SUN, deco(A)), T('title', 'Tek *çekmeceyle* başla', 80, 350, 920, 118, INK, F, { ...D, ...hl, ...stick, lineHeight: 1.05, maxH: 380, ...bottom }),
      R(80, 780, 920, 420, '#ffffff', { radius: 40, shadow: 26, shadowColor: '#c5c9d6', strokeW: 6, strokeColor: SEC, strokeColorRole: 'secondary:0' }), T('body', 'Bütün evi aynı gün toplamaya çalışma. Küçük bir alan bitince devamı kolay gelir.', 130, 830, 820, 52, TXT, F, { weight: 400, lineHeight: 1.38, maxH: 320, vAlign: 'middle', ...B })] },
    { bg: SEC, bgRole: 'secondary:0', layers: [V(GRID, 0, 0, 1080, 1350, '#ffffff', { opacity: 14, locked: true }), ...badge(850, 1130, 280, SUN, A), T('num', '03', 80, 90, 320, 150, '#ffffff', F, { lineHeight: 1 }), T('title', 'Kutulara etiket yapıştır', 80, 330, 920, 124, '#ffffff', F, { lineHeight: 1.05, maxH: 400, ...bottom }),
      T('body', 'Neyin nerede olduğunu herkes görsün; toplamak tek kişinin işi olmasın.', 80, 780, 840, 48, '#ffffff', F, { weight: 400, lineHeight: 1.4, maxH: 340 })] },
    { bg: PRI, bgRole: 'primary', layers: [V(GRID, 0, 0, 1080, 1350, '#ffffff', { opacity: 16, locked: true }), ...badge(390, 130, 300, SUN, A), T('title', 'Kaydet, hafta sonu dene!', 80, 470, 920, 150, '#ffffff', F, { align: 'center', lineHeight: 1.06, maxH: 480, vAlign: 'middle' }), T('body', 've bir arkadaşına gönder', 80, 980, 920, 54, '#ffffff', F, { weight: 500, align: 'center', maxH: 130 }), T('text', '{{BRAND}}', 80, 1230, 920, 36, '#ffffff', F, { weight: 600, align: 'center', fixed: true })] }
  ]);
}

// Zarif serif: kemerli manzara, ince çerçeve ve dal çizimi
function elegant() {
  const F = 'DM Serif Display'; const M = 'Montserrat';
  const scene = (x, y, k) => [V(ARCH, x, y, 600 * k, 720 * k, SEC, S), C(x + 190 * k, y + 170 * k, 220 * k, SUN, deco(A, { on: 'secondary:0' })), V(HILL1, x, y + 420 * k, 600 * k, 300 * k, PRI, deco(P, { on: 'secondary:0' })), V(HILL2, x, y + 500 * k, 600 * k, 220 * k, INK, { ...D, opacity: 55 }), V(HILL3, x, y + 590 * k, 600 * k, 130 * k, INK, D)];
  const caps = { weight: 600, letterSpacing: 7, upper: true };
  return tpl('hazir-zarif-serif', 'Zarif serif · dergi kapağı', [
    { ...PAPER_BG, layers: [T('text', '{{BRAND}}', 80, 62, 920, 26, INK, M, { ...caps, align: 'center', fixed: true, ...D }), ...scene(240, 146, 1), V(ARCH_LINE, 212, 114, 656, 787, SEC, S), V(SPRIG, 760, 440, 176, 458, SEC, { ...S, rot: 8 }), T('title', 'Daha sakin bir gün için', 90, 930, 900, 120, INK, F, { weight: 400, align: 'center', lineHeight: 1.02, maxH: 260, ...middle, ...D }),
      T('body', 'Beş küçük alışkanlık', 90, 1222, 900, 30, PRI, M, { ...caps, align: 'center', lineHeight: 1.3, maxH: 84, ...P })] },
    { ...PAPER_BG, layers: [T('num', '02', 72, 60, 420, 230, PRI, F, { weight: 400, lineHeight: 1, ...P }), V(SPRIG, 870, 60, 140, 364, SEC, { ...S, rot: 14 }), T('title', 'Güne ekransız başla', 80, 370, 750, 116, INK, F, { weight: 400, lineHeight: 1.05, maxH: 250, ...bottom, ...D }), R(80, 662, 120, 5, PRI, P),
      T('body', 'İlk yarım saat telefona bakma. Perdeyi aç, bir bardak su iç, gününü sen başlat.', 80, 710, 560, 42, TXT, M, { weight: 400, lineHeight: 1.5, maxH: 520, ...B }), ...scene(690, 780, 0.8)] },
    { bg: SEC, bgRole: 'secondary:0', layers: [V(ARCH, 480, 830, 740, 888, '#ffffff', { opacity: 10 }), V(ARCH, 580, 950, 740, 888, '#ffffff', { opacity: 10 }), T('num', '03', 72, 60, 420, 230, SUN, F, { weight: 400, lineHeight: 1, ...A }), T('title', 'Tek işle ilgilen', 80, 370, 900, 126, '#ffffff', F, { weight: 400, lineHeight: 1.05, maxH: 270, ...bottom }), R(80, 682, 120, 5, SUN, deco(A)),
      T('body', 'Bir iş bitmeden diğerine geçme. Yavaş görünür, gün sonunda daha çok şey bitmiş olur.', 80, 730, 740, 44, '#ffffff', M, { weight: 400, lineHeight: 1.5, maxH: 430 }), V(SPRIG, 850, 880, 160, 416, SUN, deco(A, { rot: 10 }))] },
    { bg: SEC, bgRole: 'secondary:0', layers: [V(ARCH_LINE, 90, 90, 900, 1080, SUN, deco(A)), V(SPRIG, 440, 170, 190, 440, SUN, deco(A)), T('title', 'Bugün hangisini deneyeceksin?', 170, 650, 740, 108, '#ffffff', F, { weight: 400, align: 'center', lineHeight: 1.05, maxH: 350, ...bottom }), T('body', 'Kaydet, yarın sabah bak.', 190, 1030, 700, 34, '#ffffff', M, { weight: 600, align: 'center', lineHeight: 1.4, maxH: 100 }),
      T('text', '{{BRAND}}', 90, 1222, 900, 28, '#ffffff', M, { ...caps, align: 'center', fixed: true })] }
  ]);
}

// Kalın + el yazısı: güneş ışınları, dev başlık, script satır ve hap etiket
function fontCombo() {
  const F = 'Anton'; const H = 'Dancing Script'; const rays = o => V(RAYS, 0, 0, 1080, 1350, '#ffffff', { opacity: o, locked: true });
  return tpl('hazir-kalin-el-yazisi', 'Kalın + el yazısı · hap etiket', [
    { bg: PRI, bgRole: 'primary', layers: [rays(12), C(170, 210, 740, SUN, deco(A)), T('title', 'Yazın en iyi *beş* tarifi', 70, 200, 940, 206, '#ffffff', F, { weight: 400, upper: true, align: 'center', lineHeight: 1.2, maxH: 770, vAlign: 'middle', ...D }), T('body', 'hepsi on dakikada', 90, 990, 900, 96, '#ffffff', H, { align: 'center', lineHeight: 1.05, maxH: 150 }), R(240, 1160, 600, 92, INK, { radius: 46, ...D }), T('topic', 'Mutfak notları', 270, 1180, 540, 34, '#ffffff', 'Montserrat', { align: 'center', letterSpacing: 1, maxH: 52, ...middle })] },
    { ...PAPER_BG, layers: [R(0, 0, 1080, 330, PRI, P), T('num', '02', 80, 60, 400, 220, '#ffffff', F, { weight: 400, lineHeight: 1 }), V(BURST, 780, 190, 250, 250, SUN, deco(A)), T('title', 'Limonu son dakika ekle', 80, 440, 900, 134, INK, F, { weight: 400, upper: true, lineHeight: 1.12, maxH: 320, ...bottom, ...D }), T('body', 'Erken eklersen acılaşır. Ocağın altını kapat, sonra sık; tadı canlı kalır.', 80, 800, 880, 50, TXT, 'Montserrat', { weight: 400, lineHeight: 1.45, maxH: 370, ...B }), R(80, 1230, 920, 8, PRI, P)] },
    { bg: SEC, bgRole: 'secondary:0', layers: [rays(7), T('num', '03', 80, 80, 400, 130, SUN, H, { lineHeight: 1, ...A }), T('title', 'Tencereyi küçük seç', 80, 250, 920, 170, '#ffffff', F, { weight: 400, upper: true, lineHeight: 1.12, maxH: 400, ...bottom }), T('body', 'Küçük kapta su daha çabuk kaynar, malzeme eşit pişer.', 80, 710, 860, 50, '#ffffff', 'Montserrat', { weight: 400, lineHeight: 1.45, maxH: 300 }), V(BURST, 700, 1000, 460, 460, SUN, deco(A))] },
    { bg: PRI, bgRole: 'primary', layers: [rays(12), V(BURST, 370, 120, 340, 340, SUN, deco(A)), T('title', 'Kaydet ve paylaş', 70, 470, 940, 200, '#ffffff', F, { weight: 400, upper: true, align: 'center', lineHeight: 1.18, maxH: 520, vAlign: 'middle' }), T('body', 'bu akşam dene', 90, 1020, 900, 100, '#ffffff', H, { align: 'center', lineHeight: 1.05, maxH: 180, ...middle }), T('text', '{{BRAND}}', 80, 1240, 920, 30, '#ffffff', 'Montserrat', { align: 'center', letterSpacing: 4, upper: true, fixed: true })] }
  ]);
}

// Kutu vurgu: dev şekiller, siyah başlık yazısı (haber / bilgi)
function boxNews() {
  const F = 'Archivo Black'; const W = 'Inter';
  const brand = T('text', '{{BRAND}}', 80, 78, 560, 28, '#ffffff', W, { letterSpacing: 4, upper: true, fixed: true });
  return tpl('hazir-kutu-vurgu', 'Kutu vurgu · bilgi kartı', [
    { bg: PRI, bgRole: 'primary', layers: [V(RING, 560, -260, 720, 720, SUN, deco(A)), V(BURST, 800, -20, 240, 240, '#ffffff'), brand, T('title', 'İşe başlamadan bilmen gereken beş şey', 80, 470, 920, 118, '#ffffff', F, { weight: 400, lineHeight: 1.06, maxH: 620, ...bottom }), T('cta', 'Kaydır →', 80, 1216, 500, 40, '#ffffff', W)] },
    { ...PAPER_BG, layers: [C(-190, -190, 640, PRI, P), T('num', '02', 70, 100, 340, 170, '#ffffff', F, { weight: 400, lineHeight: 1 }), T('page', '/ 04', 800, 84, 200, 32, INK, W, { align: 'right', ...D }), T('title', 'Önce tek bir hedef seç', 80, 480, 920, 104, INK, F, { weight: 400, lineHeight: 1.08, maxH: 340, ...bottom, ...D }),
      T('body', 'Aynı anda her şeyi düzeltmeye çalışma. Bu hafta tek bir sonuç belirle, gerisini listeye yaz.', 80, 850, 860, 44, TXT, W, { weight: 400, lineHeight: 1.45, maxH: 200, ...B }), V(QUARTER, 760, 1030, 320, 320, SUN, deco(A)), C(650, 1080, 230, SEC, deco(S, { on: 'secondary:1' })), icon('lightbulb', 705, 1135, 120, '#ffffff', { auto: 'secondary:0' })] },
    { bg: INK, bgRole: 'dark', layers: [V(QUARTER, 800, 1070, 280, 280, PRI, deco(P)), C(820, -110, 380, SUN, deco(A)), T('num', '03', 80, 90, 340, 170, SUN, F, { weight: 400, lineHeight: 1, ...ACC }), T('title', 'Küçük bir adımla başla', 80, 330, 920, 108, '#ffffff', F, { weight: 400, lineHeight: 1.08, maxH: 350, ...bottom }), T('body', 'Beş dakikalık bir iş seç ve hemen bitir. Başlamış olmak, planlamaktan daha çok yol aldırır.', 80, 720, 800, 46, '#ffffff', W, { weight: 400, lineHeight: 1.45, maxH: 340 })] },
    { bg: INK, bgRole: 'dark', layers: [V(RING, -330, 960, 760, 760, PRI, deco(P)), C(780, -170, 440, SUN, deco(A)), brand, T('title', 'Kaydet, sonra lazım olur', 80, 330, 900, 126, '#ffffff', F, { weight: 400, lineHeight: 1.05, maxH: 410, ...bottom }), T('body', 'Hangisini deneyeceğini yorumlara yaz.', 80, 780, 860, 46, '#ffffff', W, { weight: 400, lineHeight: 1.4, maxH: 140 }), R(560, 1130, 440, 116, '#ffffff', { radius: 58 }), T('cta', 'Kaydet', 596, 1158, 368, 44, INK, W, { align: 'center', maxH: 60, ...middle, ...D })] }
  ]);
}

export const CAROUSEL_TEMPLATES = [darkCard(), pastel(), stickyNote(), gridPaper(), elegant(), fontCombo(), boxNews()];
