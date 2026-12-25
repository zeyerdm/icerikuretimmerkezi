// 11.26 Dışa aktarma kaydı ve sürüm izi: sayfa sayfa kayıt, değişen sürüm, onaydan sonra değişiklik, çöp kutusu ve ekran akışı
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* playwright yoksa atlanır */ }
const text = (id, t) => ({ id, type: 'text', x: 100, y: 100, w: 600, text: t, size: 60, color: '#111111', font: 'Inter', weight: 700, align: 'left', role: 'text' });
const slides = (...t) => t.map((x, i) => ({ bg: '#ffffff', layers: [text(`k${i}`, x)] }));

test('11.26 sunucu: dışa aktarma sayfa sayfa izlenir, onaydan sonraki değişiklik belli olur', async () => {
  const s = await startServer();
  try {
    const call = (m, p, b) => s.request(m, p, b);
    const a = (await call('POST', '/api/brands', { name: 'A' })).data.brand;
    const z = (await call('POST', '/api/brands', { name: 'Z' })).data.brand;
    const P = `/api/brands/${a.id}/posts`;
    const post = (await call('POST', P, { blank: true, title: 'Kahve' })).data.post;
    const save = data => call('PUT', `${P}/${post.id}`, { data: { format: '4:5', caption: '', hashtags: [], ...data } });
    await save({ slides: slides('Bir', 'İki') });
    const state = async () => (await call('GET', `${P}/${post.id}/exports`)).data.state;
    const rec = body => call('POST', `${P}/${post.id}/exports`, body);
    const s0 = await state();
    assert.deepEqual([s0.status, s0.total, s0.exported], ['yok', 2, 0]);

    // Tek sayfa: eksik; öbürü de inince güncel
    assert.equal((await rec({ kind: 'png', pages: [s0.keys[0]] })).data.state.status, 'eksik');
    assert.equal((await rec({ kind: 'png', pages: [s0.keys[1]] })).data.state.status, 'guncel');

    // Görünüşü değiştirmeyen düzenlemeler yeni sürüm sayılmaz
    const same = slides('Bir', 'İki'); same[0].layers[0].locked = true; same[0].layers[0].name = 'Başlık';
    await save({ slides: same, caption: 'Yeni açıklama' });
    await call('PUT', `${P}/${post.id}`, { title: 'Kahve 2' });
    assert.equal((await state()).status, 'guncel');

    // İkinci sayfa değişti: yalnız o sayfa eksik; sayfa eklenince hepsi yeniden indirilmeli
    await save({ slides: slides('Bir', 'İki!') });
    assert.deepEqual([(await state()).status, (await state()).exported], ['eksik', 1]);
    await save({ slides: slides('Bir', 'İki!', 'Üç') });
    assert.equal((await state()).status, 'eski');
    assert.equal((await rec({ kind: 'zip' })).data.state.status, 'guncel');

    // Geçersiz istekler ve başka marka
    for (const b of [{ kind: 'yayin' }, { kind: 'png', pages: [] }, { kind: 'png', pages: ['x'] }]) assert.equal((await rec(b)).status, 400);
    assert.equal((await call('POST', `/api/brands/${z.id}/posts/${post.id}/exports`, { kind: 'png' })).status, 404);

    // Onay: sürüm izi yazılır; değişince onay düşmez ama belli olur; yeni hâli onaylanabilir
    const c = (await call('POST', '/api/contents', { brandId: a.id, title: 'Kahve', type: 'post' })).data.content;
    assert.equal((await call('GET', `/api/contents/${c.id}/design-state`)).data.design, null);
    await call('PUT', `${P}/${post.id}/plan`, { contentId: c.id });
    const design = async () => (await call('GET', `/api/contents/${c.id}/design-state`)).data.design;
    const review = action => call('POST', `/api/contents/${c.id}/review`, { action, force: true });
    assert.equal((await review('surum')).status, 400, 'onaylanmamış içerikte sürüm onayı olmaz');
    await review('gonder'); await review('onayla');
    assert.equal((await design()).changedAfterApproval, false);
    await save({ slides: slides('Bir', 'İki!', 'Dört') });
    assert.deepEqual([(await design()).changedAfterApproval, (await design()).status], [true, 'eksik']);
    const got = async () => (await call('GET', `/api/contents/${c.id}`)).data.content.status;
    assert.equal(await got(), 'tamamlandi');
    // Tamamlandı → Yayınlandı geçişi değişikliği gizlemez
    await call('PATCH', `/api/contents/${c.id}`, { status: 'yayinlandi' });
    assert.equal((await design()).changedAfterApproval, true);
    assert.equal((await review('surum')).status, 201);
    assert.deepEqual([(await design()).changedAfterApproval, await got()], [false, 'yayinlandi']);
    const ev = (await call('GET', `/api/contents/${c.id}/timeline`)).data.events;
    assert.ok(ev.some(e => e.kind === 'aktarma' && e.title === 'ZIP indirildi' && e.note === '3 sayfa'));

    // Silinip geri alınan tasarımın kaydı kaybolmaz
    await call('DELETE', `${P}/${post.id}`);
    assert.equal((await design()), null);
    const t = (await call('GET', '/api/trash')).data.items.find(i => i.kind === 'post');
    await call('POST', `/api/trash/${t.id}/restore`);
    assert.equal((await state()).lastKind, 'zip');
  } finally { await s.stop(); }
});

test('11.26 ekran: indirme kaydedilmemiş tasarımı kaydeder, durum menüde ve içerikte görünür', { skip: chromium ? false : 'playwright kurulu değil', timeout: 90000 }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const mk = async (p, b) => (await s.request('POST', p, b)).data;
    const a = (await mk('/api/brands', { name: 'Kafe' })).brand;
    const P = `/api/brands/${a.id}/posts`;
    const post = (await mk(P, { blank: true, title: 'Menü' })).post;
    const put = (...t) => s.request('PUT', `${P}/${post.id}`, { data: { format: '4:5', slides: slides(...t), caption: '', hashtags: [] } });
    await put('Bir', 'İki');
    const c = (await mk('/api/contents', { brandId: a.id, title: 'Menü', type: 'post', scheduledAt: new Date().toISOString() })).content;
    await s.request('PUT', `${P}/${post.id}/plan`, { contentId: c.id });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const problems = []; page.on('pageerror', e => problems.push(e.message));
    page.on('dialog', d => d.accept());
    await page.goto(`${s.base}/#/m/${a.id}/post/${post.id}`);
    const menu = page.locator('[data-menu="paylas"]'); const line = page.locator('#ed-export-state');
    await menu.click();
    await line.filter({ hasText: 'henüz indirilmedi' }).waitFor();

    // Yazıyı kaydır (kaydedilmedi) ve ZIP indir: önce kaydedilir, son hâli kaydedilmiş olur
    await page.keyboard.press('Escape'); await menu.click();
    const cv = page.locator('#ed-stage-area canvas').first(); const size = await cv.boundingBox();
    await cv.click({ position: { x: 130 * size.width / 1080, y: 130 * size.width / 1080 } });
    await page.keyboard.press('ArrowRight');
    await page.locator('.ed-save', { hasText: 'Kaydet •' }).waitFor();
    await menu.click();
    const dl = page.waitForEvent('download');
    await page.locator('[data-zip]').click(); await dl;
    await page.locator('.toast', { hasText: 'ZIP olarak indirildi' }).waitFor();
    await menu.click();
    await line.filter({ hasText: 'Son hâli dışa aktarıldı' }).waitFor();
    if (process.env.EKRAN) await page.screenshot({ path: `${process.env.EKRAN}/e1.png` });
    const st = (await s.request('GET', `${P}/${post.id}/exports`)).data.state;
    assert.deepEqual([st.status, st.lastKind, st.total], ['guncel', 'zip', 2]);
    assert.equal((await s.request('GET', `${P}/${post.id}`)).data.post.data.slides[0].layers[0].x, 101, 'kaydedilmemiş değişiklik indirmeden önce kaydedildi');

    // Onaydan sonra değişen tasarım içerik penceresinde uyarılır ve yeni hâli onaylanır
    await s.request('PATCH', `/api/contents/${c.id}`, { status: 'tamamlandi' });
    await put('Bir', 'Yeni');
    await page.goto(`${s.base}/#/m/${a.id}/takvim`);
    await page.locator('[data-item]', { hasText: 'Menü' }).first().click();
    const box = page.locator('#c-export');
    await box.locator('[data-approve-ver]').waitFor();
    if (process.env.EKRAN) await page.screenshot({ path: `${process.env.EKRAN}/e2.png` });
    // Durum yavaş gelse de bildirim, uyarı ekrandan kalktıktan sonra çıkar
    await page.route('**/design-state', async r => { await new Promise(ok => setTimeout(ok, 400)); await r.continue(); });
    await box.locator('[data-approve-ver]').click();
    await page.locator('.toast', { hasText: 'yeni hâli onaylandı' }).waitFor();
    assert.equal(await box.locator('[data-approve-ver]').count(), 0);
    assert.match(await box.innerText(), /2 sayfasından|son dışa aktarmadan sonra değişti/);
    assert.deepEqual(problems, []);
  } finally { await browser.close(); await s.stop(); }
});
