// Lucide açık kaynak vektör ikon kütüphanesi (lucide-static)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let iconDir = null;
let iconNames = null;

function init() {
  if (iconNames) return;
  try {
    const pkgPath = require.resolve('lucide-static/package.json');
    iconDir = path.join(path.dirname(pkgPath), 'icons');
    iconNames = fs.readdirSync(iconDir)
      .filter(f => f.endsWith('.svg'))
      .map(f => f.slice(0, -4))
      .sort();
  } catch {
    iconDir = null;
    iconNames = [];
  }
}

export function getIconSvg(name) {
  init();
  const safe = String(name || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!safe || !iconDir || !iconNames.includes(safe)) return null;
  return fs.readFileSync(path.join(iconDir, `${safe}.svg`), 'utf8');
}

export function searchIcons(query = '', limit = 24) {
  init();
  const q = String(query || '').trim().toLowerCase();
  const max = Math.min(60, Math.max(1, Number(limit) || 24));
  const matched = q ? iconNames.filter(n => n.includes(q)) : iconNames;
  return matched.slice(0, max).map(name => ({ name, svg: getIconSvg(name) }));
}
