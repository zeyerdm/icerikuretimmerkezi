// Tarayıcı kütüphaneleri: npm paketlerinden tek dosyalık ES modülü üretilir ve public/vendor altına yazılır
// (uygulamada derleme adımı yok; çıktı depoya eklenir). Çalıştırma: npm run vendor
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'public', 'vendor');
const libs = [
  { name: 'smartcrop', entry: 'export { default } from "smartcrop";', license: 'node_modules/smartcrop/LICENSE' },
  { name: 'vibrant', entry: 'export { Vibrant } from "node-vibrant/browser";', license: 'node_modules/node-vibrant/LICENSE.md' }
];
for (const l of libs) {
  await build({ stdin: { contents: l.entry, resolveDir: root, loader: 'js' }, bundle: true, format: 'esm', minify: true, platform: 'browser', target: 'es2020', legalComments: 'none', outfile: path.join(out, `${l.name}.js`) });
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', l.name === 'vibrant' ? 'node-vibrant' : l.name, 'package.json'), 'utf8'));
  const lic = fs.existsSync(path.join(root, l.license)) ? fs.readFileSync(path.join(root, l.license), 'utf8') : '';
  fs.writeFileSync(path.join(out, `${l.name}.LICENSE.txt`), `${pkg.name} ${pkg.version} (${pkg.license})\n${pkg.homepage || ''}\n\n${lic}`);
  console.log(`${l.name}.js ${(fs.statSync(path.join(out, `${l.name}.js`)).size / 1024).toFixed(1)} KB`);
}
