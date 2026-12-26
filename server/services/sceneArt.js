// Fotoğraf yerine geçen çizim: markanın fotoğrafı yokken "Görsel alanı" gri kutu değil, marka renginde bir sahne olur.
// Tek SVG'dir ve kutunun biçimine (köşe, daire) kırpılır; fotoğraf konunca yer tutucuyla birlikte kalkar.
const rgb = h => { const n = parseInt(String(h).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const mixHex = (a, b, t) => { const y = rgb(b); return '#' + rgb(a).map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const far = (a, b) => rgb(a).reduce((s, v, i) => s + Math.abs(v - rgb(b)[i]), 0) > 60;

// Marka renklerinden birbirinden ayrışan beş ton; tek renkli markada eksikler o rengin açığı ve koyusu olur
export function scenePalette({ primary, second, third, dark }) {
  const main = primary; const deep = far(dark, main) ? dark : mixHex(main, '#000000', 0.55);
  const mid = far(second, main) && far(second, deep) ? second : mixHex(main, deep, 0.45);
  const sun = far(third, main) && far(third, mid) && far(third, deep) ? third : mixHex(main, '#ffffff', 0.55);
  return { main, mid, sun, deep, sky: mixHex(sun, '#ffffff', 0.55) };
}

const draw = {
  // Güneş ve tepeler
  tepe(w, h, p) {
    const u = Math.min(w, h); const y = f => Math.round(h * f); const x = f => Math.round(w * f);
    const hill = (a, b, c, col) => `<path d="M0 ${y(a)}C${x(0.2)} ${y(a - 0.12)} ${x(0.36)} ${y(b - 0.08)} ${x(0.55)} ${y(b)}S${x(0.86)} ${y(c + 0.08)} ${w} ${y(c)}V${h}H0Z" fill="${col}"/>`;
    return `<circle cx="${x(0.66)}" cy="${y(0.34)}" r="${Math.round(u * 0.2)}" fill="${p.sun}"/>${hill(0.56, 0.6, 0.5, p.main)}${hill(0.74, 0.7, 0.72, p.mid)}${hill(0.86, 0.9, 0.82, p.deep)}`;
  },
  // İç içe kemerler
  kemer(w, h, p) {
    const u = Math.min(w, h); const cx = w / 2; const top = h - u * 1.02;
    return [[0.46, p.main], [0.35, p.sun], [0.24, p.mid], [0.13, p.sky]].map(([r, c]) => `<path d="M${cx - u * r} ${h}V${Math.round(top + u * 0.5)}A${u * r} ${u * r} 0 0 1 ${cx + u * r} ${Math.round(top + u * 0.5)}V${h}Z" fill="${c}"/>`).join('')
      + `<circle cx="${Math.round(w * 0.14)}" cy="${Math.round(h * 0.16)}" r="${Math.round(u * 0.09)}" fill="${p.sun}"/>`;
  },
  // Büyük yapraklar
  yaprak(w, h, p) {
    const u = Math.min(w, h); const leaf = (x, y, s, r, c) => `<g transform="translate(${Math.round(x)} ${Math.round(y)}) rotate(${r}) scale(${(s / 100).toFixed(2)})"><path d="M0 0C-42 -34 -46 -98 0 -150C46 -98 42 -34 0 0Z" fill="${c}"/><path d="M0 0V-128M0 -36L-20 -58M0 -36L20 -58M0 -70L-19 -92M0 -70L19 -92" stroke="${p.sky}" stroke-width="3" fill="none" stroke-linecap="round"/></g>`;
    return `<circle cx="${Math.round(w * 0.5)}" cy="${Math.round(h * 0.42)}" r="${Math.round(u * 0.3)}" fill="${p.sun}"/>${leaf(w * 0.5, h * 1.02, u * 0.5, 0, p.main)}${leaf(w * 0.42, h * 1.04, u * 0.46, -42, p.mid)}${leaf(w * 0.58, h * 1.04, u * 0.46, 42, p.deep)}`;
  },
  // Daire ve çeyrek daire düzeni
  geo(w, h, p) {
    const n = Math.max(1, Math.round(Math.min(w, h) / Math.max(w, h) * 3)); const s = Math.min(w, h) / n; const cols = Math.ceil(w / s); const rows = Math.ceil(h / s); let out = '';
    const tone = [p.main, p.sun, p.mid, p.deep];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * s; const y = r * s; const k = (r * 3 + c * 2 + ((r * c) % 3)) % 4; const col = tone[k]; const other = tone[(k + 1 + (r % 2)) % 4];
      out += `<rect x="${x}" y="${y}" width="${s + 1}" height="${s + 1}" fill="${k === 1 ? p.sky : other}"/>`;
      out += k === 0 ? `<circle cx="${x + s / 2}" cy="${y + s / 2}" r="${s * 0.36}" fill="${col}"/>` : k === 1 ? `<path d="M${x} ${y}h${s}A${s} ${s} 0 0 1 ${x} ${y + s}Z" fill="${col}"/>` : k === 2 ? `<path d="M${x + s} ${y + s}V${y}A${s} ${s} 0 0 0 ${x} ${y + s}Z" fill="${col}"/>` : `<path d="M${x} ${y + s / 2}a${s / 2} ${s / 2} 0 0 1 ${s} 0Z M${x} ${y + s}a${s / 2} ${s / 2} 0 0 1 ${s} 0Z" fill="${col}"/>`;
    }
    return out;
  },
  // Kişi: omuz ve baş
  kisi(w, h, p) {
    const u = Math.min(w, h); const cx = w / 2; const b = h;
    return `<circle cx="${cx}" cy="${b - u * 0.5}" r="${u * 0.42}" fill="${p.sun}"/><path d="M${cx - u * 0.4} ${b}C${cx - u * 0.4} ${b - u * 0.3} ${cx - u * 0.2} ${b - u * 0.34} ${cx} ${b - u * 0.34}S${cx + u * 0.4} ${b - u * 0.3} ${cx + u * 0.4} ${b}Z" fill="${p.main}"/><circle cx="${cx}" cy="${b - u * 0.54}" r="${u * 0.17}" fill="${p.deep}"/>`;
  }
};
export const SCENES = Object.keys(draw);
export function sceneSvg(kind, w, h, pal, { circle = false, radius = 0 } = {}) {
  const r = Math.min(radius || 0, w / 2, h / 2);
  const clip = circle ? `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}"/>` : `<rect width="${w}" height="${h}" rx="${r}"/>`;
  return `<svg viewBox="0 0 ${w} ${h}"><defs><clipPath id="k">${clip}</clipPath></defs><g clip-path="url(#k)"><rect width="${w}" height="${h}" fill="${pal.sky}"/>${(draw[kind] || draw.tepe)(w, h, pal)}</g></svg>`;
}
