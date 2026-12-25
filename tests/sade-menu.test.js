// Sade menü: yeni markada dört temel bölüm; ek bölümler kurulumda ya da sonradan seçilir. Eski markaların menüsü değişmez.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }

test('ek bölümler: seçilmeyen marka eskisi gibi kalır, bilinmeyen bölüm atılır, başka cevap seçimi silmez, soru bir kez sorulur', async () => {
  const s = await startServer();
  try {
    const old = (await s.request('POST', '/api/brands', { name: 'Eski' })).data.brand;
    assert.equal(old.scope.modules, null);
    await s.request('POST', `/api/brands/${old.id}/onboard/absorb`, {});
    assert.ok(!(await s.request('GET', `/api/brands/${old.id}/onboard`)).data.questions.some(q => q.key === 'modules'));

    const b = (await s.request('POST', '/api/brands', { name: 'Yeni', modules: ['uydurma', 'constructor'] })).data.brand;
    assert.deepEqual(b.scope.modules, []);
    const url = `/api/brands/${b.id}/onboard`;
    await s.request('POST', `${url}/absorb`, {});
    let st = (await s.request('PUT', `${url}/answer/channels`, { value: ['instagram', 'linkedin'] })).data;
    assert.deepEqual(st.questions.find(q => q.key === 'modules').checked, ['linkedin'], 'kanala uyan bölüm işaretli gelir');
    st = (await s.request('PUT', `${url}/answer/modules`, { value: ['linkedin', 'prompt', 'uydurma'] })).data;
    assert.ok(!st.questions.some(q => q.key === 'modules'));
    await s.request('PUT', `${url}/answer/hasPlace`, { value: false });
    const scope = (await s.request('GET', `/api/brands/${b.id}`)).data.brand.scope;
    assert.deepEqual(scope.modules, ['linkedin', 'prompt']);
    assert.deepEqual(scope.channels, ['instagram', 'linkedin']);
  } finally { await s.stop(); }
});

test('arayüz: kurulumda yalnız dört bölüm; seçilen bölüm menüye gelir, sonradan kaldırılır; eski marka isterse geçer', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const old = (await s.request('POST', '/api/brands', { name: 'Eski Marka' })).data.brand;
    const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
    page.setDefaultTimeout(8000);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const links = () => page.locator('.sidebar .nav a:not(.nav-more)').allInnerTexts().then(l => l.map(x => x.trim()));
    const CORE = ['Markam', 'Tasarla', 'Tasarımlarım', 'Takvim'];

    // Yeni marka arayüzden açılır
    await page.goto(`${s.base}/#/marka/yeni`);
    await page.locator('#view input[name="name"]').first().fill('Sade Marka');
    await page.locator('#view form button[type="submit"]').first().click();
    await page.locator('#ob-none').waitFor();
    assert.deepEqual(await links(), CORE);
    await page.locator('#ob-none').click();
    for (let i = 0; i < 8 && !(await page.locator('#ob-q .chip-check', { hasText: 'Prompt stüdyosu' }).count()); i++) {
      const li = page.locator('#ob-q .chip-check', { hasText: 'LinkedIn' });
      const n = await page.locator('.ob-msg').count();
      if (await li.count()) { await li.first().click(); await page.locator('#ob-q [type="submit"]').click(); } else await page.locator('#ob-q [data-skip]').click();
      await page.waitForFunction(c => document.querySelectorAll('.ob-msg').length >= c + 2, n);
    }
    assert.ok(await page.locator('#ob-q input[value="linkedin"]').isChecked());
    await page.locator('#ob-q .chip-check', { hasText: 'Prompt stüdyosu' }).click();
    if (process.env.EKRAN) await page.screenshot({ path: process.env.EKRAN + '/sade-1.png' });
    await page.locator('#ob-q [type="submit"]').click();
    await page.waitForFunction(() => /Prompt stüdyosu/.test(document.querySelector('.sidebar').innerText));
    assert.deepEqual(await links(), [...CORE, 'Prompt stüdyosu', 'LinkedIn']);

    // Tasarla ve Tasarımlarım ayrı sayfalar; etkin olan işaretlenir
    await page.locator('.sidebar a', { hasText: 'Tasarla' }).first().click();
    await page.locator('.wz-h').waitFor();
    assert.equal((await page.locator('.sidebar a.active').innerText()).trim(), 'Tasarla');
    await page.locator('.sidebar a', { hasText: 'Tasarımlarım' }).click();
    await page.locator('#view h1', { hasText: 'Tasarımlarım' }).waitFor();
    assert.equal((await page.locator('.sidebar a.active').innerText()).trim(), 'Tasarımlarım');
    if (process.env.EKRAN) await page.screenshot({ path: process.env.EKRAN + '/sade-2.png' });

    // Sonradan kaldırma
    await page.locator('.nav-more').click();
    await page.locator('#su-form').waitFor();
    if (process.env.EKRAN) await page.locator('[data-modules]').scrollIntoViewIfNeeded().then(() => page.screenshot({ path: process.env.EKRAN + '/sade-3.png' }));
    await page.locator('[data-modules] .chip-check', { hasText: 'Prompt stüdyosu' }).click();
    await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
    await page.waitForFunction(() => !/Prompt stüdyosu/.test(document.querySelector('.sidebar').innerText));
    assert.deepEqual(await links(), [...CORE, 'LinkedIn']);

    // Eski marka: tam menü; seçimi değiştirmeden kaydetmek menüyü değiştirmez, isterse sade menüye geçer
    await page.goto(`${s.base}/#/m/${old.id}/kimlik/duzenle/yapi`);
    await page.locator('#su-form').waitFor();
    assert.ok((await links()).includes('Kampanya kanvası'));
    await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
    await page.waitForURL(/\/kimlik$/);
    assert.equal((await s.request('GET', `/api/brands/${old.id}`)).data.brand.scope.modules, null);
    await page.goto(`${s.base}/#/m/${old.id}/kimlik/duzenle/yapi`);
    await page.locator('[name="simpleMenu"]').check();
    await page.locator('[data-modules] .chip-check', { hasText: 'İçerik fikirleri' }).click();
    await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
    await page.waitForFunction(() => !/Kampanya kanvası/.test(document.querySelector('.sidebar').innerText));
    assert.deepEqual(await links(), [...CORE, 'İçerik fikirleri']);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});
