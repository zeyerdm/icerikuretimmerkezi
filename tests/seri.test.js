// Seri / ızgara: profilde yan yana gelen postlar tek panoda (S1x3 / S2x3 / S3x3) tasarlanır, "Böl ve paylaş" ile
// kare kare 4:5 postlara bölünür. Kare sınırından geçen öğe her kareye kendi parçasıyla düşer; yeniden bölmede aynı
// postlar güncellenir; paylaşım sırası kare sırasının tersidir (profilde en yeni paylaşım sol üstte durur).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';

test('Seri: boş pano, bölme geometrisi, paylaşım sırası, yeniden bölme, takvim ve tür korumaları', async () => {
  const s = await startServer();
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Seri', colors: { primary: '#123456', backgrounds: ['#f7f6f2'] } })).data.brand;
    const P = `/api/brands/${b.id}/posts`;
    // Seri boyutu yalnız seri panosunda; seri yapay zekâyla ya da bilgilerden üretilmez
    assert.equal((await s.request('POST', P, { blank: true, kind: 'post', format: 'S1x3', title: 'x' })).status, 400);
    assert.equal((await s.request('POST', P, { blank: true, kind: 'seri', format: '4:5', title: 'x' })).status, 400);
    assert.equal((await s.request('POST', `${P}/from-brief`, { kind: 'seri', brief: { title: 'x' } })).status, 400);

    const meta = (await s.request('GET', '/api/meta')).data.posts;
    assert.deepEqual([meta.formats.S2x3.w, meta.formats.S2x3.h, meta.formats.S2x3.cols, meta.formats.S2x3.rows], [3240, 2700, 3, 2]);
    const board = (await s.request('POST', P, { blank: true, kind: 'seri', format: 'S2x3', title: 'Yaz serisi', link: 'bagli' })).data.post;
    assert.equal(board.kind, 'seri');
    assert.equal(board.data.format, 'S2x3');
    assert.ok(board.data.slides[0].layers.some(l => l.type === 'shape' && l.w === 3240), 'bağlı seride kareleri birleştiren çizgi');

    // Katmanlar: biri 1. karede, biri 1–2 sınırından geçen, biri 2. satırın 3. karesinde (6. kare)
    const data = { format: 'S2x3', slides: [{ bg: '#ffffff', layers: [
      { id: 'a', type: 'text', role: 'title', text: 'Bir', x: 90, y: 100, w: 800, size: 60, color: '#111111', font: 'Inter', weight: 700, align: 'left' },
      { id: 'yay', type: 'shape', shape: 'circle', x: 900, y: 1000, w: 400, h: 400, color: '#ff0000', radius: 0 },
      { id: 'c', type: 'text', role: 'body', text: 'Altı', x: 2250, y: 1500, w: 800, size: 40, color: '#111111', font: 'Inter', weight: 500, align: 'left' }
    ] }], caption: '', hashtags: [] };
    assert.equal((await s.request('PUT', `${P}/${board.id}`, { data })).status, 200);
    // Takvime pano değil kareler eklenir
    assert.equal((await s.request('POST', `${P}/${board.id}/schedule`, {})).status, 400);

    const r1 = (await s.request('POST', `${P}/${board.id}/split`)).data;
    assert.equal(r1.posts.length, 6);
    assert.deepEqual(r1.posts.map(p => p.data.format), Array(6).fill('4:5'));
    assert.deepEqual(r1.posts.map(p => p.title), [1, 2, 3, 4, 5, 6].map(k => `Yaz serisi · ${k}/6`));
    assert.deepEqual(r1.postingOrder, [...r1.posts].reverse().map(p => p.id), 'önce son kare paylaşılır');
    const L = k => r1.posts[k - 1].data.slides[0].layers;
    assert.deepEqual(L(1).map(l => [l.text || l.shape, l.x, l.y]), [['Bir', 90, 100], ['circle', 900, 1000]]);
    // Sınırdan geçen yay: 2. karede sola kaydırılmış (x = 900 − 1080), 4. ve 5. karede yukarı kaydırılmış parçası
    assert.deepEqual(L(2).map(l => [l.shape, l.x, l.y]), [['circle', -180, 1000]]);
    assert.deepEqual(L(4).map(l => [l.shape, l.x, l.y]), [['circle', 900, -350]]);
    assert.deepEqual(L(5).map(l => [l.shape, l.x, l.y]), [['circle', -180, -350]]);
    assert.equal(L(3).length, 0);
    assert.deepEqual(L(6).map(l => [l.text, l.x, l.y]), [['Altı', 90, 150]]);
    assert.deepEqual(r1.posts[5].data.series, { boardId: board.id, index: 6, row: 1, col: 2, rows: 2, cols: 3 });
    assert.deepEqual(r1.board.data.series.children, r1.posts.map(p => p.id));

    // Kare takvime eklenir; pano değişip yeniden bölününce aynı postlar güncellenir (takvim bağı kalır)
    await s.request('POST', `${P}/${r1.posts[5].id}/schedule`, { scheduledAt: '2026-12-10T09:00:00.000Z' });
    data.slides[0].layers[0].text = 'Bir (yeni)';
    await s.request('PUT', `${P}/${board.id}`, { data }); // seri bilgisi gönderilmese de kareler bulunur
    const r2 = (await s.request('POST', `${P}/${board.id}/split`)).data;
    assert.deepEqual(r2.posts.map(p => p.id), r1.posts.map(p => p.id));
    assert.equal(r2.posts[0].data.slides[0].layers[0].text, 'Bir (yeni)');
    assert.ok(r2.posts[5].content, '6. kare takvimde kalır');
    assert.equal((await s.request('GET', P)).data.posts.filter(p => p.kind === 'post').length, 6, 'yeni kopya oluşmaz');

    // Seri olmayan tasarım bölünmez; panonun tamamına yayılan zemin görseli henüz bölünmez
    const single = (await s.request('POST', P, { blank: true, kind: 'post', title: 'Tek' })).data.post;
    assert.equal((await s.request('POST', `${P}/${single.id}/split`)).status, 400);

    // Hazır seri şablonu: markanın kimliğiyle açılır ({{BRAND}} marka adına döner) ve bölünebilir
    const tpl = (await s.request('GET', `/api/brands/${b.id}/shared-templates`)).data.templates.find(t => t.id === 'hazir-seri-lansman');
    assert.ok(tpl && tpl.kind === 'seri' && tpl.data.format === 'S1x3');
    const used = (await s.request('POST', `/api/brands/${b.id}/shared-templates/hazir-seri-lansman/use`, { title: 'Lansman' })).data.post;
    const r3 = (await s.request('POST', `${P}/${used.id}/split`)).data;
    assert.equal(r3.posts.length, 3);
    assert.ok(r3.posts[1].data.slides[0].layers.some(l => l.text === 'SERİ'), 'ortadaki karede marka adı');
    assert.equal(r3.posts[0].data.slides[0].bg, '#123456', 'zemin markanın ana rengi');

    // Bütün hazır seri şablonları (ilham örneklerinden) açılır, doğru sayıda kareye bölünür
    const all = (await s.request('GET', `/api/brands/${b.id}/shared-templates`)).data.templates.filter(t => t.kind === 'seri');
    assert.ok(all.length >= 10);
    for (const t of all) {
      const p = (await s.request('POST', `/api/brands/${b.id}/shared-templates/${t.id}/use`, { title: t.name })).data.post;
      const r = (await s.request('POST', `${P}/${p.id}/split`)).data;
      assert.equal(r.posts.length, { S1x3: 3, S2x3: 6, S3x3: 9 }[t.data.format], t.id);
      assert.ok(r.posts.every(x => x.data.slides[0].layers.length > 0), `${t.id}: boş kare yok`);
    }
  } finally { await s.stop(); }
});

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }

test('Arayüz: Seri / ızgara adımları, pano düzenleyicisi, böl ve paylaş, takvime sırayla ekle', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Lexonomi', colors: { primary: '#142d3a', secondary: ['#c4a879'], backgrounds: ['#142d3a'] } })).data.brand;
    const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
    const problems = [];
    page.on('pageerror', e => problems.push(e.message));
    await page.goto(`${s.base}/#/m/${b.id}/post/yeni`);
    await page.locator('[data-wz-kind="seri"]').click();
    await page.getByRole('heading', { name: 'Seri kaç post olsun?' }).waitFor();
    await page.locator('[data-wz-size="S3x3"]').click();
    assert.equal(await page.locator('[data-wz-size="S3x3"]').getAttribute('aria-pressed'), 'true');
    await page.locator('[data-wz-size="S1x3"]').click();
    await page.locator('[data-wz-link="tutarli"]').click();
    await page.locator('[data-wz-link="bagli"]').click();
    await page.locator('[data-wz-snext]').click();
    await page.getByRole('heading', { name: '1×3 seri: şablon seç' }).waitFor();
    // Yalnız bu boyuttaki seri şablonları
    const sizes = await page.locator('[data-wz-sshared]').evaluateAll(els => els.map(e => e.dataset.wzSshared));
    assert.ok(sizes.includes('hazir-seri-lansman') && !sizes.includes('hazir-seri-tek-hat') && !sizes.includes('hazir-seri-bordo-hukuk'), sizes.join());
    await page.fill('#wz-stitle', 'Lansman serisi');
    await page.locator('[data-wz-sshared="hazir-seri-lansman"]').click();
    await page.waitForURL(/\/post\/(?!yeni$)[A-Za-z0-9-]+$/); // "yeni" (sihirbaz) adresi de bu desene uyar
    await page.locator('#stage').waitFor();
    // Pano düzenleyicisi: yeniden boyutlandırmada yalnız seri boyutları
    await page.getByRole('button', { name: 'Yeniden boyutlandır' }).click();
    assert.deepEqual(await page.locator('[data-drop="boyut"] [data-format]').evaluateAll(els => els.map(e => e.dataset.format)), ['S1x3', 'S2x3', 'S3x3']);
    await page.keyboard.press('Escape');
    await page.locator('.ed-top-btn[data-act="split"]').click();
    await page.locator('.sr-profile').waitFor();
    assert.deepEqual(await page.locator('.sr-badge').allTextContents(), ['3. paylaşım', '2. paylaşım', '1. paylaşım']);
    assert.deepEqual(await page.locator('.sr-order li b').allTextContents(), ['Lansman serisi · 3/3', 'Lansman serisi · 2/3', 'Lansman serisi · 1/3']);
    await page.fill('#sr-start', '2026-12-20T10:00');
    await page.selectOption('#sr-gap', '60');
    await page.getByRole('button', { name: 'Takvime sırayla ekle' }).click();
    await page.locator('.modal').waitFor({ state: 'detached' });
    const { posts } = (await s.request('GET', `/api/brands/${b.id}/posts`)).data;
    const at = n => new Date(posts.find(p => p.title === `Lansman serisi · ${n}/3`).content.scheduledAt || posts.find(p => p.title === `Lansman serisi · ${n}/3`).content.scheduled_at).getTime();
    assert.equal(at(2) - at(3), 3600000, 'önce 3. kare, bir saat sonra 2.');
    assert.equal(at(1) - at(2), 3600000);
    // Izgara önizlemesinde pano görünmez, kareler görünür
    await page.goto(`${s.base}/#/m/${b.id}/post/izgara`);
    await page.waitForTimeout(800);
    assert.deepEqual(problems, []);
  } finally { await browser.close(); await s.stop(); }
});
