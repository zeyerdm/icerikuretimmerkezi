// OKLCH tabanlı renk uyumu ve WCAG kontrast servisi (culori)
import { oklch, formatHex, wcagContrast } from 'culori';

const FALLBACK = '#1d4ed8';

/**
 * Verilen iki hex renk arasındaki WCAG kontrast oranını hesaplar.
 */
export function contrastRatio(fg, bg) {
  try {
    const r = wcagContrast(String(fg || '#111827'), String(bg || '#ffffff'));
    return Number.isFinite(r) ? Number(r.toFixed(2)) : 1;
  } catch {
    return 1;
  }
}

/**
 * Zemin rengine göre en az minRatio kontrast sağlayan metin rengini (#ffffff veya #111827) döndürür.
 */
export function ensureContrast(fg, bg, minRatio = 4.5) {
  if (contrastRatio(fg, bg) >= minRatio) return fg;
  return contrastRatio('#ffffff', bg) >= contrastRatio('#111827', bg) ? '#ffffff' : '#111827';
}

/**
 * Ana marka renginden OKLCH uzayında uyumlu zemin, vurgu, ikincil ve okunabilir metin paleti türetir.
 */
export function derivePalette(primaryHex) {
  const base = oklch(String(primaryHex || FALLBACK)) || oklch(FALLBACK);
  const hue = Number.isFinite(base.h) ? base.h : 250;
  const ch = Math.max(0.08, Math.min(0.24, base.c || 0.14));

  const primary = formatHex(base) || FALLBACK;
  const secondary = formatHex({ mode: 'oklch', l: Math.min(0.68, Math.max(0.42, base.l)), c: ch * 0.85, h: (hue + 36) % 360 });
  const accent = formatHex({ mode: 'oklch', l: 0.68, c: Math.max(0.16, ch), h: (hue + 150) % 360 });
  const softBg = formatHex({ mode: 'oklch', l: 0.96, c: Math.min(0.025, ch * 0.18), h: hue });
  const darkBg = formatHex({ mode: 'oklch', l: 0.22, c: Math.min(0.05, ch * 0.35), h: hue });

  return {
    primary,
    secondary,
    accent,
    softBg,
    darkBg,
    onPrimary: ensureContrast('#ffffff', primary),
    onSoftBg: ensureContrast('#111827', softBg),
    onDarkBg: ensureContrast('#ffffff', darkBg)
  };
}
