// Afiş, bülten ve kurumsal hazır şablonların ortak parçaları. Renkler rol işaretlidir: sharedTemplates.theme hedef markanın
// kimliğine çevirir; marka rengi yoksa buradaki palet kalır. Bütün katmanlar düzenleyicide tek tek düzenlenebilir.
import { getIconSvg } from './iconLibrary.js';

export const TONE = { primary: '#c8553d', 'secondary:0': '#2f5d62', 'secondary:1': '#f2b880', dark: '#1f2a30', 'bg:0': '#fdf6ee', accent: '#f2b880' };
export const as = role => ({ colorRole: role });
export const deco = (role, extra = {}) => ({ colorRole: role, deco: true, locked: true, ...extra });
export const hl = role => ({ highlight: TONE[role], highlightRole: role });
export const MID = { vAlign: 'middle' }; export const LOW = { vAlign: 'bottom' }; export const CEN = { align: 'center' }; export const RIGHT = { align: 'right' };
export const icon = name => (getIconSvg(name) || '').replace(/^[\s\S]*?(?=<svg)/, '') || '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="currentColor"/></svg>';

export const RING = '<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="78" fill="none" stroke="currentColor" stroke-width="44"/></svg>';
export const BURST = `<svg viewBox="-100 -100 200 200">${Array.from({ length: 8 }, (_, i) => `<rect x="-13" y="-96" width="26" height="192" rx="13" transform="rotate(${i * 22.5})" fill="currentColor"/>`).join('')}</svg>`;
export const QUOTE = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 18v-5c0-4 2-7 6-8l1 2c-2 1-3 2-3 4h3v7zm9 0v-5c0-4 2-7 6-8l1 2c-2 1-3 2-3 4h3v7z"/></svg>';

// prefix: katman kimliği öneki; font: başlık yazısı (markanın başlık yazısı varsa o gelir)
export function kit(prefix, font = 'Outfit') {
  let n = 0; let face = font;
  const id = () => `${prefix}${(n++).toString(36)}`;
  const T = (role, text, x, y, w, size, color, extra = {}) => ({ id: id(), type: 'text', role, text, x, y, w, size, color, font: 'Inter', weight: 700, align: 'left', ...extra });
  const R = (role, x, y, w, h, extra = {}) => ({ id: id(), type: 'shape', shape: 'rect', x, y, w, h, color: TONE[role] || role, radius: 0, ...(TONE[role] ? as(role) : {}), ...extra });
  const C = (role, x, y, d, extra = {}) => ({ ...R(role, x, y, d, d, extra), shape: 'circle' });
  const V = (svg, x, y, w, h, color, extra = {}) => ({ id: id(), type: 'vector', svg, x, y, w, h, color, recolor: true, ...extra });
  const D = (svg, role, x, y, w, h, extra = {}) => V(svg, x, y, w, h, TONE[role], deco(role, extra)); // süs çizimi
  const I = (name, on, x, y, s, extra = {}) => V(icon(name), x, y, s, s, '#ffffff', { auto: on, ...extra }); // zeminde okunan simge
  // Fotoğraf yeri: markanın görseli varsa o, yoksa marka renginde çizim (sceneArt.js)
  const PH = (x, y, w, h, extra = {}) => ({ id: id(), type: 'image', imageRole: 'image', x, y, w, h, fit: 'cover', ...extra });
  // on: yazının üstünde durduğu zeminin rolü; rengi o zeminde okunacak biçimde seçilir. h: uzun metin bu yüksekliğe sığacak kadar küçülür
  const txt = (role, on, text, x, y, w, h, size, extra = {}) => T(role, text, x, y, w, size, '#ffffff', { maxH: h, vAlign: 'top', lineHeight: 1.3, auto: on, fontRole: 'body', ...extra });
  const title = (on, text, x, y, w, h, size, extra = {}) => txt('title', on, text, x, y, w, h, size, { font: face, weight: 800, lineHeight: 1.04, fontRole: 'heading', ...extra });
  const body = (on, text, x, y, w, h, size = 38, extra = {}) => txt('body', on, text, x, y, w, h, size, { weight: 500, lineHeight: 1.36, ...extra });
  const small = (on, text, x, y, w, extra = {}) => txt('text', on, text, x, y, w, 44, 32, { vAlign: 'middle', ...extra });
  const big = (on, text, x, y, w, h, size, extra = {}) => txt('text', on, text, x, y, w, h, size, { font: face, weight: 800, lineHeight: 1.02, fontRole: 'heading', vAlign: 'middle', ...extra });
  // Afişin özel alanı: konu yazılınca yapay zekâ, bilgi girilince kullanıcı doldurur
  const F = (field, name, on, text, x, y, w, h, size, extra = {}) => txt('text', on, text, x, y, w, h, size, { field, name, vAlign: 'middle', lineHeight: 1.18, ...extra });
  const pill = (role, text, x, y, w, h = 104, extra = {}) => [R(role, x, y, w, h, { radius: h / 2 }), txt('cta', role, text, x + 34, y + 14, w - 68, h - 28, 38, { align: 'center', vAlign: 'middle', lineHeight: 1.1, ...extra })];
  // Logo varsa logo (renkli zeminde beyaz plaka üstünde), yoksa markanın adı
  const sign = (on, x, y, w = 420, h = 76, extra = {}) => {
    const plate = on !== 'bg:0'; const pw = plate ? Math.min(w, 250) : w; const px = extra.align === 'right' ? x + w - pw : extra.align === 'center' ? x + (w - pw) / 2 : x;
    return [...(plate ? [R('#ffffff', px, y, pw, h, { radius: 20, ifHas: 'logo' })] : []),
      { id: id(), type: 'image', imageRole: 'logo', role: 'logo', optional: true, x: plate ? px + 16 : px, y: plate ? y + 9 : y, w: plate ? pw - 32 : pw, h: plate ? h - 18 : h, align: plate ? 'center' : extra.align || 'left' },
      txt('text', on, '{{BRAND}}', x, y, w, h, 34, { weight: 800, letterSpacing: 2, upper: true, fixed: true, ifMissing: 'logo', vAlign: 'middle', lineHeight: 1.1, ...extra })];
  };
  // Fotoğrafın üstünde duran marka etiketi
  const tag = (x, y, w = 330, h = 84) => [R('bg:0', x, y, w, h, { radius: 24 }), ...sign('bg:0', x + 24, y + 8, w - 48, h - 16, { align: 'center', letterSpacing: 1 })];
  // Fotoğrafı yazı için koyulaştıran geçiş
  const fade = (x, y, w, h, stops = [[0, 0], [45, 88], [100, 100]]) => R('dark', x, y, w, h, { fixed: true, locked: true, gradient: { type: 'linear', angle: 90, stops: stops.map(([p, a]) => ({ c: TONE.dark, p, a, colorRole: 'dark' })) } });
  return { id, T, R, C, V, D, I, PH, txt, title, body, small, big, F, pill, sign, tag, fade, use: f => { face = f; } };
}
// fresh / tones: marka renklerinin tonları ve fotoğraf yerine çizim (sharedTemplates.theme)
export const make = (id, name, kind, format, slides) => ({ id, name, kind, data: { format, fresh: true, tones: true, slides: slides.map(([role, layers]) => ({ bg: TONE[role], bgRole: role, layers: layers.flat(Infinity) })) } });
