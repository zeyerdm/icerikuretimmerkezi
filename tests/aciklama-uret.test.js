// Açıklama üret: tasarımdaki yazılardan açıklama + hashtag; bölünen seri karelerine ayrı ayrı açıklama
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startServer, fakeProvider } from './helpers.js';
import { HttpError } from '../server/lib/http.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }

test('Açıklama üret: tek tasarım ve bölünmüş seri kareleri', async () => {
  let calls = 0;
  const provider = fakeProvider([prompt => {
    calls++;
    if (/"kareler"/.test(String(prompt))) {
      const ks = (/Açıklaması yazılacak kareler: ([\d, ]+)/.exec(String(prompt)) || [])[1].split(',').map(x => Number(x.trim()));
      return { kareler: ks.map(k => ({ k, caption: `Kare ${k} için açıklama.\n\n\n\nDevamı.`, hashtags: ['hukuk', '#yapay zeka', '#hukuk'] })) };
    }
    return { caption: 'Kanca satırı.\n\nAyrıntı paragrafı.', hashtags: '#bir #iki' };
  }]);
  const s = await startServer({ aiProvider: provider });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Açıklama', sector: 'Hukuk' })).data.brand;
    const P = `/api/brands/${b.id}/posts`;
    const one = await s.request('POST', `${P}/caption`, { texts: [{ slide: 0, text: 'Doğru *bilgiye* ulaşın' }, { slide: 1, text: 'Hemen dene' }], topic: 'arama' });
    assert.equal(one.status, 200, JSON.stringify(one.data));
    assert.equal(one.data.caption, 'Kanca satırı.\n\nAyrıntı paragrafı.');
    assert.deepEqual(one.data.hashtags, ['#bir', '#iki']);
    assert.ok(!provider.calls[0].prompt.includes('*bilgiye*'), 'vurgu yıldızları modele gitmez');
    assert.equal((await s.request('POST', `${P}/caption`, { texts: [] })).status, 400);

    const board = (await s.request('POST', P, { blank: true, kind: 'seri', format: 'S1x3', title: 'Üçlü' })).data.post;
    assert.equal((await s.request('POST', `${P}/${board.id}/split-captions`, {})).status, 400, 'bölünmeden açıklama yazılmaz');
    const data = board.data;
    data.slides[0].layers = [0, 1, 2].map(i => ({ id: `t${i}`, type: 'text', text: `Kare yazısı ${i + 1}`, x: i * 1080 + 100, y: 200, w: 800, size: 60 }));
    await s.request('PUT', `${P}/${board.id}`, { data });
    const sp = (await s.request('POST', `${P}/${board.id}/split`)).data;
    assert.equal(sp.posts.length, 3);
    const before = calls;
    const c1 = await s.request('POST', `${P}/${board.id}/split-captions`, {});
    assert.equal(c1.status, 200, JSON.stringify(c1.data));
    assert.equal(calls, before + 1, 'bütün kareler tek istekle yazılır');
    assert.equal(c1.data.written, 3);
    assert.equal(c1.data.posts[1].data.caption, 'Kare 2 için açıklama.\n\nDevamı.');
    assert.deepEqual(c1.data.posts[1].data.hashtags, ['#hukuk', '#yapayzeka']);
    // Açıklaması olan kareye dokunulmaz; yeniden bölmede açıklama korunur
    const c2 = await s.request('POST', `${P}/${board.id}/split-captions`, {});
    assert.equal(c2.data.written, 0);
    assert.equal(calls, before + 1);
    const sp2 = (await s.request('POST', `${P}/${board.id}/split`)).data;
    assert.equal(sp2.posts[0].data.caption, 'Kare 1 için açıklama.\n\nDevamı.');
    const c3 = await s.request('POST', `${P}/${board.id}/split-captions`, { force: true });
    assert.equal(c3.data.written, 3);
  } finally { await s.stop(); }
});

test('arayüz: yazısı görselin içinde olan tasarımda da açıklama üretilir; hata nedeni panelde kalır', { skip: !chromium && 'Playwright yok' }, async () => {
  const provider = fakeProvider([new HttpError(402, 'AI_QUOTA', 'Günlük kota doldu.'), { 'açıklama': 'Görselden yazıldı.', hashtags: ['#a'] }]);
  const s = await startServer({ aiProvider: provider }); const browser = await chromium.launch();
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Görselli' })).data.brand; const other = (await s.request('POST', '/api/brands', { name: 'Başka' })).data.brand;
    const img = fs.readFileSync(path.resolve(import.meta.dirname, '../public/img/sablon-zemin/kitap.webp'));
    const up = async id => (await s.request('POST', `/api/brands/${id}/assets?category=brand_image&label=x`, img, { 'Content-Type': 'image/webp' })).data.asset;
    const asset = await up(b.id); const foreign = await up(other.id);
    const P = `/api/brands/${b.id}/posts`;
    assert.equal((await s.request('POST', `${P}/caption`, { texts: [], images: [foreign.url, 'https://x.test/a.png'] })).status, 400, 'başka markanın görseli okunmaz');
    const { data: { post } } = await s.request('POST', P, { blank: true, title: 'T' });
    const save = layers => s.request('PUT', `${P}/${post.id}`, { data: { ...post.data, slides: [{ bg: '#ffffff', layers }] } });
    assert.equal((await save([{ id: 'gorsel01', type: 'image', src: asset.url, assetId: asset.id, x: 0, y: 0, w: 1080, h: 1350 }])).status, 200);
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }); page.setDefaultTimeout(8000);
    const open = async () => { await page.goto('about:blank'); await page.goto(`${s.base}/#/m/${b.id}/post/${post.id}`); await page.locator('[data-rail="aciklama"]').click(); await page.locator('#pc-gen').click(); };
    await open();
    await page.locator('#pc-err', { hasText: 'Günlük kota doldu.' }).waitFor();
    await page.locator('#pc-gen').click();
    await page.waitForFunction(() => document.querySelector('#pc-caption').value === 'Görselden yazıldı.');
    assert.equal(provider.calls.at(-1).opts.images.length, 1);
    await save([]); await open();
    await page.locator('#pc-err', { hasText: 'okunacak yazı ya da görsel yok' }).waitFor();
  } finally { await browser.close(); await s.stop(); }
});
