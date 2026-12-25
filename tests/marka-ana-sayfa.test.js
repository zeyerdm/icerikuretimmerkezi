// Marka ana sayfası: tek AI girişi, son tasarımlar, ilgilenilecekler; asistan paneli kapatılır ve tercih hatırlanır
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, fakeProvider } from './helpers.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }

test('ana sayfa: ilgilenilecekler, son tasarımlar, tek giriş ve kapanan asistan paneli', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer({ aiProvider: fakeProvider([{ reply: 'İlk yanıt', actions: [] }, { reply: 'İkinci yanıt', actions: [] }]) });
  const browser = await chromium.launch();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Ana' });
    const add = (title, days, status) => s.request('POST', '/api/contents', { brandId: brand.id, title, type: 'post', status, scheduledAt: new Date(Date.now() + days * 864e5).toISOString() });
    for (const x of [['Geciken iş', -3, 'taslak'], ['Onaylık iş', 4, 'onay'], ['Biten iş', -2, 'yayinlandi'], ['Haftaya iş', 6, 'taslak']]) assert.equal((await add(...x)).status, 201);
    const { data: { post } } = await s.request('POST', `/api/brands/${brand.id}/posts`, { blank: true, title: 'Yarım tasarım' });
    const cx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const page = await cx.newPage(); page.setDefaultTimeout(8000);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${s.base}/#/m/${brand.id}`);
    // Geciken önce, sonra onay bekleyen; biten görünmez, ilerideki "Yaklaşan" sekmesinde
    await page.locator('#bh-p-todo .bh-title').first().waitFor(); // allInnerTexts beklemez
    assert.deepEqual(await page.locator('#bh-p-todo .bh-title').allInnerTexts(), ['Geciken iş', 'Onaylık iş']);
    await page.locator('[data-flow="next"]').click();
    assert.equal(await page.locator('#bh-p-todo').isVisible(), false);
    assert.deepEqual(await page.locator('#bh-p-next .bh-title').allInnerTexts(), ['Haftaya iş']);
    // Son tasarım küçük resmiyle; bağlantı tasarımı açar
    const d = page.locator(`.bh-design[href$="/post/${post.id}"]`); await d.waitFor();
    assert.match(await d.innerText(), /Yarım tasarım/);
    assert.ok(await d.locator('canvas').evaluate(c => c.getBoundingClientRect().width > 40));
    // Aynı anda tek yazma alanı görünür; ortadan yazılan sağdaki sohbete düşer
    assert.equal(await page.locator('#chat-input').isVisible(), false);
    await page.locator('#home-ask').fill('Merhaba'); await page.locator('#home-ask').press('Enter');
    await page.locator('#ai-dock .msg-assistant', { hasText: 'İlk yanıt' }).waitFor();
    await page.locator('[data-ai-reply]').click();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'home-ask');
    // Tam ekranda sohbetin kendi kutusu; Esc ile yerine döner
    await page.locator('[data-ai-full]').click(); assert.ok(await page.locator('#chat-input').isVisible()); await page.keyboard.press('Escape');
    assert.equal(await page.locator('#ai-dock .ai-widget.docked').count(), 1);
    // Kapatınca kolon kalkar, yenilenince kapalı kalır
    await page.locator('[data-ai-close]').click();
    assert.equal(await page.locator('.bg-side').isVisible(), false);
    await page.reload(); await page.locator('.bgrid.ai-closed').waitFor();
    assert.ok(await page.locator('.ai-fab').isVisible());
    // Kapalıyken yazınca panel açılır, sohbet kaldığı yerden sürer
    await page.locator('#home-ask').fill('Devam'); await page.locator('#home-ask').press('Enter');
    await page.locator('#ai-dock .msg-assistant', { hasText: 'İkinci yanıt' }).waitFor();
    assert.equal(await page.locator('#ai-dock .msg-user').count(), 2);
    await page.locator('.bh-create').click(); await page.waitForFunction(() => location.hash.endsWith('/post/yeni'));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});

test('yavaş bağlantı: ana sayfa çizilmeden ayrılınca asistan kaybolmaz; geçmiş yüklenirken yazılan mesaj ve yanıtı silinmez', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer({ aiProvider: fakeProvider([{ reply: 'Geç kalan yanıt', actions: [] }]) });
  const browser = await chromium.launch();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Yavaş' });
    const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); page.setDefaultTimeout(8000);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const hold = () => { let open; const p = new Promise(r => { open = r; }); return { p, open }; };
    // Sohbet geçmişi, mesaj gönderildikten sonra gelir
    const chat = hold();
    await page.route('**/chat', async r => { if (r.request().method() === 'GET') await chat.p; await r.continue(); });
    await page.goto(`${s.base}/#/m/${brand.id}/fikirler`);
    await page.locator('.ai-fab').click();
    await page.locator('#chat-input').fill('Merhaba'); await page.locator('#chat-input').press('Enter');
    await page.waitForTimeout(400); chat.open();
    await page.locator('.msg-assistant', { hasText: 'Geç kalan yanıt' }).waitFor();
    assert.equal(await page.locator('#chat-body .msg-user').count(), 1);
    // Ana sayfanın verisi, kullanıcı başka sayfaya geçtikten sonra gelir
    const home = hold();
    await page.route('**/overview', async r => { await home.p; await r.continue(); });
    const asked = page.waitForRequest('**/overview');
    await page.evaluate(id => { location.hash = `#/m/${id}`; }, brand.id); await asked;
    await page.evaluate(id => { location.hash = `#/m/${id}/fikirler`; }, brand.id);
    await page.locator('.sidebar a.active[href$="/fikirler"]').waitFor();
    const came = page.waitForResponse('**/overview'); home.open(); await came; await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => !!document.querySelector('.ai-widget')), true, 'asistan sayfada kalır');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});
