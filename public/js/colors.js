// Görselden renk çıkarma: node-vibrant (MIT) paleti (canlı, koyu canlı, açık canlı, yumuşak tonlar) ve sayım ile baskın
// renkler. Logoda düz renkler sayımla birebir yakalanır; fotoğrafta Vibrant göze çarpan tonları ayırır. Tarayıcıda çalışır,
// görsel sunucuya gitmez.
let vibrantMod = null;
const hex = ([r, g, b]) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const far = (list, c, d = 60) => list.every(o => { const a = rgb(o); const b = rgb(c); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > d; });
const isWhite = h => rgb(h).every(v => v > 238);

async function bitmapOf(src) {
  if (src instanceof Blob) return createImageBitmap(src);
  if (typeof src === 'string') return createImageBitmap(await (await fetch(src)).blob());
  return src; // HTMLImageElement / ImageBitmap
}

// Sayım: küçültülmüş görselde renk kovaları; kovadaki gerçek renklerin ortalaması (logodaki renkle aynı çıkar)
function counted(bmp, skipWhite) {
  const c = document.createElement('canvas');
  const bw = bmp.naturalWidth || bmp.width; const bh = bmp.naturalHeight || bmp.height;
  c.width = 80; c.height = Math.max(1, Math.round(80 * bh / bw));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const counts = new Map();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (skipWhite && r > 238 && g > 238 && b > 238) continue;
    const k = [r, g, b].map(v => Math.min(255, Math.round(v / 24) * 24)).join(',');
    const e = counts.get(k) || [0, 0, 0, 0];
    e[0]++; e[1] += r; e[2] += g; e[3] += b;
    counts.set(k, e);
  }
  return [...counts.values()].sort((a, z) => z[0] - a[0]).map(e => hex([e[1] / e[0], e[2] / e[0], e[3] / e[0]]));
}

// Vibrant paleti: { Vibrant, DarkVibrant, LightVibrant, Muted, DarkMuted, LightMuted } → [{ name, hex, population }]
export async function vibrantPalette(src) {
  try {
    if (!vibrantMod) vibrantMod = await import(new URL('../vendor/vibrant.js', import.meta.url).href);
    const bmp = await bitmapOf(src);
    const c = document.createElement('canvas');
    const bw = bmp.naturalWidth || bmp.width; const bh = bmp.naturalHeight || bmp.height; const k = Math.min(1, 240 / Math.max(bw, bh));
    c.width = Math.max(1, Math.round(bw * k)); c.height = Math.max(1, Math.round(bh * k));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const pal = await vibrantMod.Vibrant.from(c.toDataURL('image/png')).quality(1).getPalette();
    const NAMES = { Vibrant: 'Canlı', DarkVibrant: 'Koyu canlı', LightVibrant: 'Açık canlı', Muted: 'Yumuşak', DarkMuted: 'Koyu yumuşak', LightMuted: 'Açık yumuşak' };
    return Object.entries(pal).filter(([, s]) => s).map(([k2, s]) => ({ name: NAMES[k2] || k2, hex: s.hex.toLowerCase(), population: s.population })).sort((a, b) => b.population - a.population);
  } catch { return []; }
}

// Baskın renkler (logodan marka rengi önerisi): önce sayım (düz renkler), sonra Vibrant'ın canlı tonlarıyla tamamlanır
export async function dominantColors(src, { n = 5, skipWhite = false } = {}) {
  const bmp = await bitmapOf(src);
  const out = [];
  for (const c of counted(bmp, skipWhite)) { if (far(out, c)) out.push(c); if (out.length >= n) break; }
  const pal = out.length < n ? await vibrantPalette(bmp) : [];
  const total = pal.reduce((t, s) => t + s.population, 0) || 1;
  // Kenar yumuşatmasından gelen çok küçük tonlar öneri olmaz
  if (out.length < n) for (const s of pal.filter(x => x.population / total >= 0.03)) { if ((!skipWhite || !isWhite(s.hex)) && far(out, s.hex)) out.push(s.hex); if (out.length >= n) break; }
  return out;
}
