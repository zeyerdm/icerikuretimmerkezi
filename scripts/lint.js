// Söz dizimi denetimi (bağımlılık yok): bütün .js dosyaları esbuild ile çözümlenir, hatalar dosya:satır ile yazılır.
// Çalıştırma: npm run lint
import { transform } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const DIRS = ['server', 'public/js', 'scripts', 'tests', 'site'];
const files = DIRS.flatMap(d => fs.readdirSync(path.join(root, d), { recursive: true })
  .filter(f => f.endsWith('.js')).map(f => path.join(d, f)));

let bad = 0;
await Promise.all(files.map(async file => {
  const report = (kind, m) => console.error(`${kind}: ${file}:${m.location ? m.location.line : 0} ${m.text}`);
  try {
    const { warnings } = await transform(fs.readFileSync(path.join(root, file), 'utf8'), { loader: 'js', format: 'esm', logLevel: 'silent' });
    for (const w of warnings) { bad++; report('uyarı', w); }
  } catch (err) {
    bad++;
    for (const m of err.errors || [{ text: err.message }]) report('hata', m);
  }
}));
console.log(`${files.length} dosya denetlendi, ${bad} sorun.`);
process.exitCode = bad ? 1 : 0;
