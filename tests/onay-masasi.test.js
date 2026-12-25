// Onay masası: bütün markaların bekleyen işleri tek listede; onay, düzeltme, tarih, geri alma; ofis sahnesi yalnız gerçek kayıtları gösterir
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }
const DAY = 864e5;
const iso = ms => new Date(Date.now() + ms).toISOString();

test('pano verisi: bitmemiş içerikte tasarımın kimliği gider, bitmişte gitmez', async () => {
  const s = await startServer();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Veri' });
    const { data: { post } } = await s.request('POST', `/api/brands/${brand.id}/posts`, { blank: true, title: 'Tasarım' });
    const { data: { content } } = await s.request('POST', `/api/brands/${brand.id}/posts/${post.id}/schedule`, { scheduledAt: iso(2 * DAY) });
    const get = async () => (await s.request('GET', '/api/dashboard')).data.contents.find(c => c.id === content.id);
    assert.equal((await get()).postId, post.id);
    await s.request('PATCH', `/api/contents/${content.id}`, { status: 'yayinlandi' });
    assert.equal('postId' in await get(), false);
  } finally { await s.stop(); }
});

test('arayüz: onay masasında bütün markalar; onayla, geri al, düzelt, tarih ver, paylaşıldı, haftayı planla; ofis gizlenir', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const mk = async name => (await s.request('POST', '/api/brands', { name })).data.brand;
    const a = await mk('Ada'); const b = await mk('Bora');
    const add = async (br, title, ms, status) => (await s.request('POST', '/api/contents', { brandId: br.id, title, type: 'post', status, scheduledAt: iso(ms) })).data.content;
    const late = await add(a, 'Geciken taslak', -3 * DAY, 'taslak');
    const late2 = await add(a, 'Paylaşılmış iş', -2 * DAY, 'hazirlaniyor');
    const { data: { post } } = await s.request('POST', `/api/brands/${b.id}/posts`, { blank: true, title: 'Tasarımlı onay' });
    const wait = (await s.request('POST', `/api/brands/${b.id}/posts/${post.id}/schedule`, { scheduledAt: iso(20 * DAY) })).data.content;
    await s.request('PATCH', `/api/contents/${wait.id}`, { status: 'onay' });
    const half = await add(b, 'Yarım listeli', 21 * DAY, 'onay');
    const list = (await s.request('GET', `/api/contents/${half.id}`)).data.content.checklist.map((x, i) => ({ ...x, done: i === 0 }));
    await s.request('PATCH', `/api/contents/${half.id}`, { checklist: list });
    await add(b, 'Bitmiş', -4 * DAY, 'yayinlandi');
    const status = async id => (await s.request('GET', `/api/contents/${id}`)).data.content;

    const cx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
    const page = await cx.newPage(); page.setDefaultTimeout(8000);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const asked = []; page.on('dialog', d => { asked.push(d.message()); d.accept(); });
    await page.goto(`${s.base}/#/`);
    const row = t => page.locator('.dk-row', { hasText: t });
    await row('Geciken taslak').waitFor();
    // Gecikenler, onay bekleyenler, gelecek haftası boş markalar
    const titles = await page.locator('.dk-title').allInnerTexts();
    assert.deepEqual(titles.slice(0, 4), ['Geciken taslak', 'Paylaşılmış iş', titles[2], titles[3]]);
    assert.ok(titles.includes('Ada: gelecek hafta boş') && titles.includes('Bora: gelecek hafta boş'));
    assert.equal(await page.locator('#w-count').innerText(), '6');
    await page.waitForFunction(() => { const c = document.querySelector('.dk-thumb canvas'); return c && c.width > 20; });

    // Marka ve tür seçimi
    await page.locator('.dk-brand', { hasText: 'Bora' }).click();
    assert.equal(await row('Geciken taslak').count(), 0);
    await page.locator('[data-kind="wait"]').click();
    assert.equal(await page.locator('.dk-row').count(), 2);
    // Kendi masana tıklayınca hepsi döner; ekip çalışmış gibi görünmez
    await page.locator('[data-team="sen"]').click();
    assert.equal(await page.locator('.dk-row').count(), 6);
    await page.locator('[data-team="yazar"]').press('Enter');
    assert.match(await page.locator('.dk-note').innerText(), /dinleniyor/);

    // Onay: kullanılmamış listede soru yok; geri alınabilir
    await row('Tasarımlı onay').getByRole('button', { name: /^Onayla/ }).click();
    await row('Tasarımlı onay').waitFor({ state: 'detached' });
    assert.equal((await status(wait.id)).status, 'tamamlandi');
    assert.equal(await page.locator('#w-count').innerText(), '5');
    assert.deepEqual(asked, []);
    await page.locator('[data-dk="undo"]').click();
    await row('Tasarımlı onay').waitFor();
    assert.equal((await status(wait.id)).status, 'onay');
    // Yarım kalmış listede açık adımlar sorulur
    await row('Yarım listeli').getByRole('button', { name: /^Onayla/ }).click();
    await row('Yarım listeli').waitFor({ state: 'detached' });
    assert.equal(asked.length, 1); assert.match(asked[0], /adım açık/);

    // Düzeltme notsuz gitmez
    await row('Tasarımlı onay').getByRole('button', { name: /^Düzelt/ }).click();
    await page.locator('.modal [type=submit]').click();
    await page.locator('.modal .field-error').waitFor();
    await page.locator('#dk-fix').fill('Başlık kısalsın'); await page.locator('.modal [type=submit]').click();
    await row('Tasarımlı onay').waitFor({ state: 'detached' });
    assert.equal((await status(wait.id)).status, 'hazirlaniyor');
    assert.equal((await s.request('GET', `/api/contents/${wait.id}/reviews`)).data.reviews.at(-1).note, 'Başlık kısalsın');

    // Tarih ver ve paylaşıldı
    await row('Geciken taslak').getByRole('button', { name: /^Tarih ver/ }).click();
    await page.locator('.modal [type=submit]').click();
    await row('Geciken taslak').waitFor({ state: 'detached' });
    assert.ok(new Date((await status(late.id)).scheduledAt) > new Date());
    await row('Paylaşılmış iş').getByRole('button', { name: /^Paylaşıldı/ }).click();
    await row('Paylaşılmış iş').waitFor({ state: 'detached' });
    assert.equal((await status(late2.id)).status, 'yayinlandi');

    // Boş hafta: hazır plan penceresi o markayla açılır
    await row('Bora: gelecek hafta boş').getByRole('button', { name: 'Haftayı planla' }).click();
    await page.locator('.modal', { hasText: 'Haftalık plan' }).waitFor(); await page.keyboard.press('Escape');

    // Ofis gizlenir ve tercih hatırlanır
    await page.locator('[data-dk="scene"]').click();
    assert.equal(await page.locator('.of-scene').count(), 0);
    await page.reload(); await page.locator('.dk-row').first().waitFor();
    assert.equal(await page.locator('.of-scene').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});

test('arayüz: bekleyen iş yokken masa temiz görünür; simge küçük kalır, sayfa yana taşmaz', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Temiz' });
    for (let i = 1; i < 15; i++) await s.request('POST', '/api/contents', { brandId: brand.id, title: `Plan ${i}`, type: 'post', status: 'hazirlaniyor', scheduledAt: iso(i * DAY) });
    for (const [width, height] of [[390, 844], [1920, 1080]]) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto(`${s.base}/#/`);
      await page.locator('.dk-empty', { hasText: 'Masan temiz' }).waitFor({ timeout: 8000 });
      assert.match(await page.locator('#w-head').innerText(), /Masan temiz/);
      assert.ok((await page.locator('.dk-empty svg').boundingBox()).width <= 24, `${width}: simge küçük`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}: yatay taşma yok`);
      await page.close();
    }
  } finally { await browser.close(); await s.stop(); }
});
