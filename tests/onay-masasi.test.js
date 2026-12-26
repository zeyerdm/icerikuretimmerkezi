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

test('arayüz: marka tablosu; süz, ara, önizle, onayla, geri al, düzelt, tarih ver, paylaşıldı, haftayı planla; ekip gizlenir', { skip: !chromium && 'Playwright yok' }, async () => {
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
    await s.request('PATCH', `/api/contents/${wait.id}`, { status: 'onay', caption: 'Onaylanacak açıklama' });
    await s.request('PATCH', `/api/brands/${a.id}`, { monthlyGoal: 20 });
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
    const brand = t => page.locator('.bt-row', { hasText: t });
    // En acil marka üstte; az markada işi olan satırlar açık
    assert.deepEqual(await page.locator('.bt-toggle b').allInnerTexts(), ['Ada', 'Bora']);
    assert.equal(await page.locator('.dk-row').count(), 4);
    assert.match(await brand('Ada').locator('.bt-pill').innerText(), /Gecikiyor/);
    assert.match(await brand('Bora').locator('.bt-pill').innerText(), /Onay bekliyor/);
    assert.match(await brand('Ada').locator('.bt-plan').innerText(), /^\d+\/5/, 'aylık 20 hedef: haftada 5');
    assert.match(await brand('Bora').locator('.bt-plan').innerText(), /planlı/, 'hedef yoksa yalnız sayı');
    const stat = async k => Number(await page.locator(`.cx-stat[data-kind="${k}"] b`).innerText());
    assert.deepEqual([await stat(''), await stat('wait'), await stat('late'), await stat('gap')], [2, 2, 2, 2]);
    assert.equal(await page.locator('#w-count').innerText(), '4');
    await page.waitForFunction(() => { const c = document.querySelector('.dk-thumb canvas'); return c && c.width > 20; });

    // Satır kapanır, açılır
    await page.locator('.bt-toggle', { hasText: 'Ada' }).click();
    assert.equal(await row('Geciken taslak').count(), 0);
    await page.locator('.bt-toggle', { hasText: 'Ada' }).press('Enter');
    await row('Geciken taslak').waitFor();
    // Sayılar tabloyu süzer; Tümü kaldırır; arama büyük-küçük harfe takılmaz
    await page.locator('.cx-stat.wait').click();
    assert.equal(await brand('Ada').count(), 0);
    assert.equal(await page.locator('.dk-row').count(), 2);
    await page.locator('#bt-chips .chip', { hasText: 'Tümü' }).click();
    assert.equal(await page.locator('.dk-row').count(), 4);
    await page.locator('#bt-q').fill('BOR');
    assert.deepEqual(await page.locator('.bt-toggle b').allInnerTexts(), ['Bora']);
    await page.locator('#bt-q').fill('yokböyle');
    await page.locator('.dk-empty', { hasText: 'bulunamadı' }).waitFor();
    await page.locator('#bt-q').fill('');
    // Sütuna göre sıralama
    await page.locator('[data-sort="name"]').click(); await page.locator('[data-sort="name"]').click();
    assert.deepEqual(await page.locator('.bt-toggle b').allInnerTexts(), ['Bora', 'Ada']);
    await page.locator('[data-sort="name"]').click();
    // Ekip çalışmış gibi görünmez
    const crew = await page.locator('.tm em').allInnerTexts(); assert.deepEqual(crew.slice(2), ['Dinleniyor', '1 metin onayda', '1 tasarım onayda']);
    assert.equal(crew[0], `${await page.locator('#w-count').innerText()} iş bekliyor`, 'masadaki sayı selam satırıyla aynı');
    await page.locator('[data-team="yazar"]').click();
    await page.locator('.tm-note', { hasText: '1 tasarımsız içerik onayını bekliyor' }).waitFor();

    // Önizleme: tasarım ve açıklama metni görülür, buradan da onaylanır
    await row('Tasarımlı onay').getByRole('button', { name: /^Önizle/ }).click();
    await page.waitForFunction(() => { const c = document.querySelector('.dk-slides canvas'); return c && c.width > 300; });
    assert.match(await page.locator('.dk-caption').innerText(), /Onaylanacak açıklama/);
    await page.locator('.modal [type=submit]').click();
    await row('Tasarımlı onay').waitFor({ state: 'detached' });
    await page.locator('.modal').waitFor({ state: 'detached' });
    assert.equal((await status(wait.id)).status, 'tamamlandi');
    await page.locator('[data-dk="undo"]').click();
    await row('Tasarımlı onay').waitFor();

    // Onay: kullanılmamış listede soru yok; geri alınabilir
    await row('Tasarımlı onay').getByRole('button', { name: /^Onayla/ }).click();
    await row('Tasarımlı onay').waitFor({ state: 'detached' });
    assert.equal((await status(wait.id)).status, 'tamamlandi');
    assert.equal(await page.locator('#w-count').innerText(), '3');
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
    await brand('Bora').getByRole('button', { name: /^Haftayı planla/ }).click();
    await page.locator('.modal', { hasText: 'Haftalık plan' }).waitFor(); await page.keyboard.press('Escape');

    // Kart görünümü ve gizlenen ekip hatırlanır
    await page.locator('[data-view="1"]').click();
    await page.locator('.tm-toggle').click();
    assert.equal(await page.locator('.tm').count(), 0);
    await page.reload(); await page.locator('.bt-row').first().waitFor();
    assert.equal(await page.locator('.tm').count(), 0);
    assert.equal(await page.locator('.apdesk.as-cards').count(), 1);
    await page.locator('.tm-toggle', { hasText: 'Ekibi göster' }).click();
    assert.equal(await page.locator('.tm').count(), 5);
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

test('arayüz: çok markada yalnız en acil marka açık gelir, liste onar onar uzar; telefonda taşma yok', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const ids = [];
    for (let i = 1; i <= 14; i++) ids.push((await s.request('POST', '/api/brands', { name: `Marka ${String(i).padStart(2, '0')}` })).data.brand.id);
    await s.request('POST', '/api/contents', { brandId: ids[13], title: 'Onayda', type: 'post', status: 'onay', scheduledAt: iso(3 * DAY) });
    await s.request('POST', '/api/contents', { brandId: ids[8], title: 'Gecikti', type: 'post', status: 'onay', scheduledAt: iso(-2 * DAY) });
    for (const [width, height] of [[1400, 900], [390, 844]]) {
      const page = await browser.newPage({ viewport: { width, height } }); page.setDefaultTimeout(8000);
      await page.goto(`${s.base}/#/`);
      await page.locator('.bt-row').first().waitFor();
      assert.deepEqual((await page.locator('.bt-toggle b').allInnerTexts()).slice(0, 2), ['Marka 09', 'Marka 14']);
      assert.equal(await page.locator('.bt-row.open').count(), 1);
      assert.equal(await page.locator('.bt-row').count(), 10);
      await page.getByRole('button', { name: '4 marka daha göster' }).click();
      assert.equal(await page.locator('.bt-row').count(), 14);
      // Yan sütun açıkken de satırın ok düğmesi kartın içinde kalır (1366 piksellik dizüstünde taşıyordu)
      if (width === 1400) { for (const w of [1366, 1311, 1245]) { await page.setViewportSize({ width: w, height }); assert.ok(await page.evaluate(() => { const c = document.querySelector('.bt-head').closest('.card').getBoundingClientRect().right; return [...document.querySelectorAll('.bt-head, .bt-head *')].every(e => e.getBoundingClientRect().right <= c); }), `${w}: satır karttan taşmaz`); } await page.setViewportSize({ width, height }); }
      // Gecikmiş ve onaydaki iş iki sayıda da görünür, toplamda bir kez sayılır
      assert.equal(await page.locator('.cx-stat.wait b').innerText(), '2');
      assert.equal(await page.locator('#w-count').innerText(), '2');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}: yatay taşma yok`);
      await page.close();
    }
  } finally { await browser.close(); await s.stop(); }
});
