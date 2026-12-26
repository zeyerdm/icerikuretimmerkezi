// Marka ana sayfası: bölüm sırası, öncelikli işler, bu hafta, son tasarımlar; asistan yalnız istenince sağ panel olarak açılır
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, fakeProvider } from './helpers.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }

test('ana sayfa: öncelikli işler, bu hafta, son tasarımlar ve istenince açılan asistan paneli', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer({ aiProvider: fakeProvider([{ reply: 'İlk yanıt', actions: [] }, { reply: 'İkinci yanıt', actions: [] }]) });
  const browser = await chromium.launch();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Ana' });
    const add = (title, days, status) => s.request('POST', '/api/contents', { brandId: brand.id, title, type: 'post', status, scheduledAt: new Date(Date.now() + days * 864e5).toISOString() });
    for (const x of [['Geciken iş', -3, 'taslak'], ['Onaylık iş', 4, 'onay'], ['Biten iş', -2, 'yayinlandi'], ['Haftaya iş', 6, 'taslak'], ['Uzak iş', 20, 'taslak']]) assert.equal((await add(...x)).status, 201);
    await s.request('POST', '/api/tasks', { brandId: brand.id, title: 'Geciken görev', dueDate: new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10) });
    await s.request('POST', `/api/brands/${brand.id}/ideas`, { title: 'Bir fikir', description: 'Uzun açıklama metni', category: 'egitici' });
    const { data: { post } } = await s.request('POST', `/api/brands/${brand.id}/posts`, { blank: true, title: 'Yarım tasarım' });
    const cx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const page = await cx.newPage(); page.setDefaultTimeout(8000);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${s.base}/#/m/${brand.id}`);
    // Bölümlerin sırası
    await page.locator('#bh-pri:not([aria-busy])').waitFor();
    assert.deepEqual(await page.locator('.bhome h2, .bhome h3').allInnerTexts(), ['Marka kimliği', 'Öncelikli işler', 'Bu hafta', 'Son fikirler', 'Son çalışmalar', 'Kaldığın yerden devam et']);
    assert.deepEqual(await page.locator('.bstats .kpi-label').allInnerTexts(), ['Fikir', 'Favori fikir', 'Sırada bekleyen', 'Varlık']);
    // Öncelikli işler: geciken içerik ve görev önce, onay bekleyen sonra; biten görünmez
    await page.locator('[data-pri="more"]').click();
    const titles = await page.locator('.bh-pri li b').allInnerTexts();
    assert.deepEqual(titles.slice(0, 2).sort(), ['Geciken görev', 'Geciken iş']); assert.ok(titles.includes('Onaylık iş')); assert.ok(!titles.includes('Biten iş'));
    assert.ok(titles.some(t => /içeriğin metni yok/.test(t)) && titles.some(t => /içeriğin tasarımı yok/.test(t)));
    // Görev yerinde bitirilir, içeriğe yerinde tarih verilir
    await page.getByRole('button', { name: 'Bitti: Geciken görev' }).click();
    await page.waitForFunction(() => ![...document.querySelectorAll('.bh-pri li b')].some(b => b.textContent === 'Geciken görev'));
    await page.getByRole('button', { name: 'Tarih ver: Geciken iş' }).click();
    const soon = new Date(Date.now() + 864e5); await page.locator('#c-date').fill(`${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`);
    await page.locator('.modal [type=submit]').click();
    // Bu hafta: yalnız önümüzdeki 7 gün, en yakın önce; kanal ve saat yazar
    await page.locator('.bh-week b', { hasText: 'Geciken iş' }).waitFor();
    assert.deepEqual(await page.locator('.bh-wt b').allInnerTexts(), ['Geciken iş', 'Onaylık iş', 'Haftaya iş']);
    assert.match(await page.locator('.bh-wt .xsmall').first().innerText(), /^Instagram · \d\d:\d\d$/);
    // Fikrin açıklaması ayrıntı penceresinde
    assert.doesNotMatch(await page.locator('#idea-list').innerText(), /Uzun açıklama/);
    await page.locator('[data-idea]').click(); await page.locator('.modal', { hasText: 'Uzun açıklama metni' }).waitFor(); await page.keyboard.press('Escape');
    await page.locator('[data-fav]').click(); await page.waitForFunction(() => document.getElementById('bh-favs').textContent === '1');
    // Son tasarım küçük resmiyle; bağlantı tasarımı açar
    const d = page.locator(`.bh-design[href$="/post/${post.id}"]`); await d.waitFor();
    assert.match(await d.innerText(), /Yarım tasarım/);
    assert.ok(await d.locator('canvas').evaluate(c => c.getBoundingClientRect().width > 40));
    // Asistan kapalı başlar; komut yazılınca sağ panel olarak açılır, sayfa yenilenince yine kapalıdır
    assert.equal(await page.locator('.ai-panel').isVisible(), false);
    await page.locator('#home-ask').fill('Merhaba'); await page.locator('#home-ask').press('Enter');
    await page.locator('.ai-widget.is-side .msg-assistant', { hasText: 'İlk yanıt' }).waitFor();
    assert.equal(await page.locator('#home-ask').inputValue(), '');
    assert.ok(await page.locator('.ai-panel').evaluate(p => innerWidth - p.getBoundingClientRect().right < 20 && p.getBoundingClientRect().height > innerHeight - 40), 'sağ kenarda tam boy');
    await page.locator('[data-ai-full]').click(); await page.keyboard.press('Escape');
    assert.ok(await page.locator('.ai-panel').isVisible());
    await page.keyboard.press('Escape'); assert.equal(await page.locator('.ai-panel').isVisible(), false);
    await page.reload(); await page.locator('.bh-head').waitFor();
    assert.ok(await page.locator('.ai-fab').isVisible()); assert.equal(await page.locator('.ai-panel').isVisible(), false);
    // Koordinatör paneli açıkken de yanıt görünür; sohbet kaldığı yerden sürer
    await page.locator('#kd-open').click(); await page.locator('#kd-panel').waitFor();
    await page.locator('#home-ask').fill('Devam'); await page.locator('#home-ask').press('Enter');
    await page.locator('.msg-assistant', { hasText: 'İkinci yanıt' }).waitFor();
    assert.equal(await page.locator('#kd-panel').count(), 0);
    assert.equal(await page.locator('.msg-user').count(), 2);
    await page.locator('[data-ai-close]').click();
    await page.locator('.bh-create').click(); await page.waitForFunction(() => location.hash.endsWith('/post/yeni'));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});

test('kimlik halkası: bütün oranlar masaüstünde ve telefonda çizginin içinde ve ortada', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Halka', colors: { primary: '#ffd23f' } });
    for (const viewport of [{ width: 1400, height: 900 }, { width: 360, height: 740 }]) {
      const page = await (await browser.newContext({ viewport })).newPage(); page.setDefaultTimeout(8000);
      await page.goto(`${s.base}/#/m/${brand.id}`); await page.locator('#bh-pri:not([aria-busy])').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'yana taşma yok');
      const bad = await page.evaluate(async () => {
        const { ring } = await import('/js/ui.js'); await document.fonts.ready;
        const host = document.querySelector('.bg-side .identity'); const out = [];
        for (const v of [0, 1, 50, 99, 100, 140]) {
          host.querySelector('.ring').outerHTML = ring(v, 68);
          const r = host.querySelector('.ring'); const n = r.querySelector('.num'); const b = r.getBoundingClientRect();
          const range = document.createRange(); range.selectNodeContents(n); const t = range.getBoundingClientRect();
          const far = Math.hypot(t.width / 2, parseFloat(getComputedStyle(n).fontSize) * 0.36); const inner = b.width * 37 / 92;
          const off = Math.max(Math.abs(t.x + t.width / 2 - b.x - b.width / 2), Math.abs(t.y + t.height / 2 - b.y - b.height / 2));
          if (far > inner - 3 || off > 1.5 || Math.abs(b.width - b.height) > 0.5) out.push([v, n.textContent, far, inner, off]);
        }
        return out;
      });
      assert.deepEqual(bad, []);
    }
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
