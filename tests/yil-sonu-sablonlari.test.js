// Yıl sonu post şablonları: zemin görseli uygulamayla gelir, yazılar düzenlenebilir katmandır; başka zemin adresi kabul edilmez.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startServer, PNG_1PX } from './helpers.js';
import { YEAR_END_TEMPLATES } from '../server/services/yearEndTemplates.js';
import { TEMPLATE_BACKGROUNDS } from '../public/js/templateBackgrounds.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }
const pub = path.resolve(import.meta.dirname, '..', 'public');

test('iki kaydırmalı şablonun sekizer slaytı sırayla, zeminleri dosyada var, katman kimlikleri tekil, kutular sayfada kalır', () => {
  assert.equal(YEAR_END_TEMPLATES.length, 2);
  const ids = new Set();
  for (const t of YEAR_END_TEMPLATES) {
    assert.equal(t.kind, 'carousel');
    const bgs = t.data.slides.map(s => path.basename(s.bgImage.src, '.webp'));
    assert.deepEqual(bgs, ['kitap', 'kapi', t.id.endsWith('-il') ? 'il-haritasi' : 'nokta-harita', 'kartlar', 'cam-dalga', 'paylasim', 'sohbet', 'gun-dogumu']);
    for (const s of t.data.slides) {
      assert.ok(TEMPLATE_BACKGROUNDS.some(b => b.src === s.bgImage.src), `${s.bgImage.src}: Zemin panelinde yok`);
      for (const l of s.layers) {
        assert.ok(!ids.has(l.id)); ids.add(l.id);
        assert.ok(l.x >= 0 && l.x + l.w <= 1080 && l.y >= 0 && l.y < 1350, `${t.id}: ${l.text || l.type} taşıyor`);
      }
    }
  }
  for (const b of TEMPLATE_BACKGROUNDS) assert.ok(fs.statSync(path.join(pub, b.src)).size > 1000, b.src);
  const map = YEAR_END_TEMPLATES.find(t => t.id === 'hazir-yilsonu-kaydirmali-il').data.slides[2].layers;
  assert.ok(map.some(l => l.fixed && /OpenStreetMap · CC BY-SA/.test(l.text)), 'harita kaynağı sabit alan');
});

test('şablon markada açılır, zemin ve logo gelir, ortak kütüphaneye kaydedilince zemin korunur', async () => {
  const s = await startServer();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Örnek Marka' });
    const base = `/api/brands/${brand.id}`;
    await s.request('POST', `${base}/assets?category=logo&label=logo`, PNG_1PX, { 'Content-Type': 'image/png' });
    const open = async id => {
      const used = await s.request('POST', `${base}/shared-templates/${id}/use`, {});
      assert.equal(used.status, 201, id);
      return (await s.request('GET', `${base}/posts/${used.data.post.id}`)).data.post;
    };
    for (const t of YEAR_END_TEMPLATES) {
      const post = await open(t.id);
      assert.equal(post.data.slides.length, 8);
      post.data.slides.forEach((sl, i) => {
        assert.equal(sl.bgImage.src, t.data.slides[i].bgImage.src);
        assert.ok(sl.layers.some(l => l.type === 'image' && l.role === 'logo'), `${t.id} ${i + 1}: logo`);
        assert.ok(!JSON.stringify(sl).includes('{{BRAND}}'));
      });
    }
    const post = await open('hazir-yilsonu-kaydirmali');
    assert.ok(post.data.slides[0].layers.some(l => l.text === 'Örnek Marka'));
    const saved = await s.request('POST', `${base}/posts/${post.id}/share-template`, { name: 'Bizim yıl sonu' });
    assert.equal(saved.status, 201);
    assert.equal(saved.data.template.data.slides[0].bgImage.src, '/img/sablon-zemin/kitap.webp');
    const own = await s.request('POST', `${base}/shared-templates/hazir-yilsonu-kaydirmali/to-brand`, { name: 'Dinledik' });
    assert.equal(own.status, 201);
    const mine = (await s.request('GET', `${base}/post-templates`)).data.templates[0];
    assert.equal(mine.data.slides[6].bgImage.src, '/img/sablon-zemin/sohbet.webp');

    const patch = src => { const d = structuredClone(post.data); d.slides[0].bgImage.src = src; return s.request('PUT', `${base}/posts/${post.id}`, { data: d }); };
    assert.equal((await patch('/img/sablon-zemin/kapi.webp')).status, 200);
    for (const bad of ['https://example.com/a.webp', '/img/sablon-zemin/../logo.svg', '/api/brands/baska/assets/x/file']) assert.equal((await patch(bad)).status, 400, bad);
  } finally { await s.stop(); }
});

test('arayüz: şablon düzenleyicide açılır, Zemin panelinden başka hazır zemin seçilir', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Örnek Marka' });
    const { data: { post } } = await s.request('POST', `/api/brands/${brand.id}/shared-templates/hazir-yilsonu-kaydirmali-il/use`, {});
    const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${s.base}/#/m/${brand.id}/post`);
    await page.locator('[data-sh-cat="Yıl sonu"]').click();
    assert.equal(await page.locator('[data-sh-item="Yıl sonu"]').count(), 2);
    await page.goto(`${s.base}/#/m/${brand.id}/post/${post.id}`);
    await page.locator('[data-rail="zemin"]').click();
    assert.equal(await page.locator('[data-bg-ready]').count(), 9);
    await page.locator('[data-bg-ready$="kapi.webp"]').click();
    await page.locator('[data-bg-ready$="kapi.webp"].on').waitFor();
    if (process.env.EKRAN) await page.screenshot({ path: process.env.EKRAN });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});
