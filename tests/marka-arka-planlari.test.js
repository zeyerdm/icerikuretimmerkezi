// Markanın arka planları: Zemin panelinden ZIP ile toplu yüklenir, tek tıkla zemine konur; başka markada görünmez.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, PNG_1PX } from './helpers.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }

test('arayüz: Zemin panelinde marka arka planları yüklenir, seçilir ve kaydedilir', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const mk = async name => (await s.request('POST', '/api/brands', { name })).data.brand;
    const a = await mk('A'); const b = await mk('B');
    const post = async br => (await s.request('POST', `/api/brands/${br.id}/posts`, { blank: true, title: 'Deneme' })).data.post;
    const pa = await post(a); const pb = await post(b);
    const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
    page.setDefaultTimeout(15000);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const zemin = async (br, p) => { await page.goto(`${s.base}/#/m/${br.id}/post/${p.id}`); await page.locator('[data-rail="zemin"]').click(); await page.locator('#bg-own-up').waitFor({ state: 'attached' }); };
    await zemin(a, pa);
    assert.equal(await page.locator('[data-bg-own]').count(), 0);
    const files = process.env.ARKA_ZIP || [1, 2].map(n => ({ name: `Zemin ${n}.png`, mimeType: 'image/png', buffer: PNG_1PX }));
    const n = process.env.ARKA_ZIP ? 20 : 2;
    await page.locator('#bg-own-up').setInputFiles(files);
    await page.waitForFunction(c => document.querySelectorAll('[data-bg-own]').length === c, n);
    await page.locator('[data-bg-own]').first().click();
    await page.locator('[data-bg-own].on').waitFor();
    if (process.env.EKRAN) { await page.waitForTimeout(1200); await page.screenshot({ path: process.env.EKRAN + '/arka-panel.png' }); }
    await page.getByRole('button', { name: /^Kaydet/ }).first().click();
    let src;
    for (let i = 0; i < 30 && !src; i++) { await page.waitForTimeout(100); src = ((await s.request('GET', `/api/brands/${a.id}/posts/${pa.id}`)).data.post.data.slides[0].bgImage || {}).src; }
    assert.match(src || '', new RegExp(`^/api/brands/${a.id}/assets/`));
    await zemin(b, pb);
    assert.equal(await page.locator('[data-bg-own]').count(), 0, 'başka markada görünmez');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});
