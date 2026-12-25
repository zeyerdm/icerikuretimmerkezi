// 11.23 Plan ve tasarım tek kayıtta: bağlama, öneri sırası, çift kayıt birleştirme, bağı kaldırma ve ekran akışı
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* playwright yoksa atlanır */ }
const iso = d => new Date(Date.now() + d * 864e5).toISOString();

test('11.23 sunucu: plan korunarak bağlanır, ikinci kayıt açılmaz, çift kayıt birleşir, markalar ayrıdır', async () => {
  const s = await startServer();
  try {
    const call = (m, p, b) => s.request(m, p, b);
    const a = (await call('POST', '/api/brands', { name: 'A' })).data.brand;
    const z = (await call('POST', '/api/brands', { name: 'Z' })).data.brand;
    const P = `/api/brands/${a.id}/posts`;
    const mkPost = async (title, brand = a) => (await call('POST', `/api/brands/${brand.id}/posts`, { blank: true, title })).data.post;
    const mk = async (title, x = {}) => (await call('POST', '/api/contents', { brandId: a.id, title, type: 'post', scheduledAt: iso(5), ...x })).data.content;
    const count = async () => (await call('GET', '/api/contents')).data.contents.length;

    const plan = await mk('Kahve günü', { notes: 'Fincan görseli' });
    await mk('Önceki iş', { scheduledAt: iso(1) });
    await mk('Çekim', { type: 'reels' });
    const post = await mkPost('kahve  GÜNÜ');
    // Öneri: aynı başlık önce; reels listede yok
    const plans = (await call('GET', `${P}/${post.id}/plans`)).data.plans;
    assert.deepEqual(plans.map(p => [p.title, p.match]), [['Kahve günü', 'baslik'], ['Önceki iş', '']]);

    // Bağlama: başlık, tarih ve not kalır; durum hazırlanıyor olur; kayıt sayısı artmaz
    const before = await count();
    const l = await call('PUT', `${P}/${post.id}/plan`, { contentId: plan.id });
    assert.equal(l.status, 200);
    assert.deepEqual([l.data.content.title, l.data.content.scheduledAt, l.data.content.notes, l.data.content.status, l.data.content.postId], ['Kahve günü', plan.scheduledAt, 'Fincan görseli', 'hazirlaniyor', post.id]);
    assert.equal((await call('PUT', `${P}/${post.id}/plan`, { contentId: plan.id })).status, 200, 'aynı bağ yeniden istenirse sorun çıkmaz');
    assert.equal((await call('POST', `${P}/${post.id}/schedule`, {})).status, 400, 'aynı tasarıma ikinci kayıt açılmaz');
    assert.equal(await count(), before);
    assert.ok((await call('GET', `/api/contents/${plan.id}/timeline`)).data.events.some(e => /Tasarım bağlandı/.test(e.note)));

    // Dolu plana, başka markaya ve bitmiş içeriğe bağlanmaz
    const p2 = await mkPost('İkinci');
    assert.equal((await call('PUT', `${P}/${p2.id}/plan`, { contentId: plan.id })).status, 409);
    const zp = await mkPost('Z tasarımı', z);
    assert.equal((await call('PUT', `/api/brands/${z.id}/posts/${zp.id}/plan`, { contentId: plan.id })).status, 404);
    const done = await mk('Bitti'); await call('PATCH', `/api/contents/${done.id}`, { status: 'tamamlandi' });
    assert.equal((await call('PUT', `${P}/${p2.id}/plan`, { contentId: done.id })).status, 400);

    // Bağı kaldırma: ikisi de durur
    assert.equal((await call('DELETE', `${P}/${post.id}/plan/${plan.id}`)).data.content.postId, null);
    assert.equal((await call('GET', `${P}/${post.id}`)).status, 200);

    // Çift kayıt: plan + stüdyodan açılmış kayıt; önerilir, isteyince birleşir, öbürü çöpten geri alınabilir
    await call('PATCH', `/api/contents/${plan.id}`, { caption: '' });
    const twin = (await call('POST', `${P}/${post.id}/schedule`, { scheduledAt: iso(1) })).data.content;
    await call('PATCH', `/api/contents/${twin.id}`, { caption: 'Günün kahvesi', status: 'onay' });
    for (const id of [plan.id, twin.id]) assert.equal((await call('GET', `/api/contents/${id}/design-links`)).data.duplicate.planId, plan.id);
    assert.equal((await call('PUT', `${P}/${post.id}/plan`, { contentId: plan.id })).status, 409, 'onaysız birleşmez');
    const m = (await call('PUT', `${P}/${post.id}/plan`, { contentId: plan.id, merge: true })).data.content;
    assert.deepEqual([m.scheduledAt, m.caption, m.postId, m.status], [plan.scheduledAt, 'Günün kahvesi', post.id, 'hazirlaniyor']);
    assert.equal((await call('GET', `/api/contents/${twin.id}`)).status, 404);
    assert.ok((await call('GET', '/api/trash')).data.items.some(i => i.kind === 'content' && i.title === twin.title));

    // Her hafta aynı adla planlanan işler çift kayıt sayılmaz
    const w1 = await mk('Haftalık özet', { scheduledAt: iso(2) }); const w2 = await mk('Haftalık özet', { scheduledAt: iso(9) });
    const wp = await mkPost('Haftalık özet'); await call('PUT', `${P}/${wp.id}/plan`, { contentId: w1.id });
    assert.equal((await call('GET', `/api/contents/${w2.id}/design-links`)).data.duplicate, null);
  } finally { await s.stop(); }
});

test('11.23 ekran: plandan "Tasarla", "Var olanı bağla" ve "Takvime ekle" aynı kaydı kullanır', { skip: chromium ? false : 'playwright kurulu değil', timeout: 90000 }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const mk = async (p, b) => (await s.request('POST', p, b)).data;
    const a = (await mk('/api/brands', { name: 'Kafe' })).brand;
    // Ayrı günlerde (aynı güne düşenleri aylık görünüm "+n daha" altında toplar), hep bu ayın içinde
    let day = 10; const plan = async title => (await mk('/api/contents', { brandId: a.id, title, type: 'post', scheduledAt: new Date(new Date().getFullYear(), new Date().getMonth(), day++, 12).toISOString() })).content;
    const c1 = await plan('Birinci plan'); const c2 = await plan('İkinci plan'); const c3 = await plan('Üçüncü plan');
    const get = async id => (await s.request('GET', `/api/contents/${id}`)).data.content;
    const old = (await mk(`/api/brands/${a.id}/posts`, { blank: true, title: 'Eski tasarım' })).post;
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const problems = []; page.on('pageerror', e => problems.push(e.message));
    const open = async title => { await page.goto(`${s.base}/#/m/${a.id}/arsiv`); await page.goto(`${s.base}/#/m/${a.id}/takvim`); await page.locator('[data-item]', { hasText: title }).first().click(); await page.locator('#c-design .notice').waitFor(); };

    // Tasarla: eski tasarım açılınca bağlanmaz, yeni tasarım bağlanır
    await open('Birinci plan');
    if (process.env.EKRAN) await page.screenshot({ path: `${process.env.EKRAN}/p1.png` });
    await page.locator('[data-pl-make]').click();
    await page.locator('#plan-for', { hasText: 'Birinci plan' }).waitFor();
    if (process.env.EKRAN) await page.screenshot({ path: `${process.env.EKRAN}/p2.png` });
    await page.goto(`${s.base}/#/m/${a.id}/post/${old.id}`);
    await page.locator('[data-rail]').first().waitFor();
    assert.equal((await get(c1.id)).postId, null);
    const np = (await mk(`/api/brands/${a.id}/posts`, { blank: true, title: 'Yeni tasarım' })).post;
    await page.goto(`${s.base}/#/m/${a.id}/post/${np.id}`);
    await page.locator('.toast', { hasText: 'planına bağlandı' }).waitFor();
    assert.equal((await get(c1.id)).postId, np.id);

    // Var olanı bağla
    await open('İkinci plan');
    await page.locator('[data-pl-pick]').click();
    await page.locator('.pl-list .fi-design', { hasText: 'Eski tasarım' }).click();
    if (process.env.EKRAN) await page.screenshot({ path: `${process.env.EKRAN}/p3.png` });
    await page.getByRole('button', { name: 'Bağla', exact: true }).click();
    await page.locator('.toast', { hasText: 'Tasarım içeriğe bağlandı' }).waitFor();
    assert.equal((await get(c2.id)).postId, old.id);
    assert.equal(await page.getByRole('dialog').count(), 0);

    // Takvime ekle: aynı adlı plan seçili gelir, yeni kayıt açılmaz
    const third = (await mk(`/api/brands/${a.id}/posts`, { blank: true, title: 'Üçüncü plan' })).post;
    await page.goto(`${s.base}/#/m/${a.id}/post/${third.id}`);
    await page.locator('[data-rail]').first().waitFor();
    await page.locator('[data-act="schedule"]').first().evaluate(b => b.click());
    await page.locator('.pl-list .fi-design.on', { hasText: 'Üçüncü plan' }).waitFor();
    if (process.env.EKRAN) await page.screenshot({ path: `${process.env.EKRAN}/p4.png` });
    await page.getByRole('dialog').getByRole('button', { name: 'Ekle', exact: true }).click();
    await page.locator('.toast', { hasText: 'plana bağlandı' }).waitFor();
    assert.equal((await get(c3.id)).postId, third.id);
    assert.equal((await s.request('GET', '/api/contents')).data.contents.length, 3);

    // Bağı kaldır
    page.on('dialog', d => d.accept());
    await page.goto(`${s.base}/#/m/${a.id}/takvim`);
    await page.locator('[data-item]', { hasText: 'Üçüncü plan' }).first().click();
    await page.locator('[data-unlink]').click();
    await page.locator('.toast', { hasText: 'bağı kaldırıldı' }).waitFor();
    assert.equal((await get(c3.id)).postId, null);
    assert.deepEqual(problems, []);
  } finally { await browser.close(); await s.stop(); }
});
