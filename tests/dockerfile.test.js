// Canlı (Docker) imajı: sunucunun içe aktardığı her yerel dosya imaja kopyalanıyor mu?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

test('Dockerfile, sunucunun kullandığı bütün klasörleri imaja kopyalar', () => {
  const copied = [...fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8').matchAll(/^COPY (\w+) \.\/\1\s*$/gm)].map(m => m[1]);
  const seen = new Set();
  const queue = [path.join(root, 'server', 'hosted.js')];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const rel = path.relative(root, file).split(path.sep);
    assert.ok(copied.includes(rel[0]), `${rel.join('/')} imaja kopyalanmıyor (Dockerfile: COPY ${rel[0]} ./${rel[0]})`);
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const next = path.resolve(path.dirname(file), m[1]);
      if (next.endsWith('.js') && fs.existsSync(next)) queue.push(next);
    }
  }
  assert.ok(seen.has(path.join(root, 'scripts', 'updater.js')) && seen.size > 50, 'içe aktarmalar izlenemedi');
});
