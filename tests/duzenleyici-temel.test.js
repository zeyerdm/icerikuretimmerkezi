// Düzenleyicinin temel hareketleri: titreyen tıklama öğeyi kaydırmaz, sürükleme fareyi izler, görsel elle kırpılır,
// kopyalanan öğe başka sekmeye de yapışır, dışarıdan metin yazı olarak gelir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';
import { applyCrop, dragFrame, panImage, zoomImage, zoomOf, ratioFrame, visiblePart } from '../public/js/crop.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }
const skip = !chromium && 'Playwright yok';

test('kırpma geometrisi: çerçeve görselin dışına çıkmaz, yakınlık ve oran korunur, ayna hesaba katılır', () => {
  const r = { x: 0, y: 0, w: 1000, h: 500 };
  assert.deepEqual(dragFrame({ x: 100, y: 100, w: 300, h: 300 }, r, 'se', 5000, 5000), { x: 100, y: 100, w: 900, h: 400 });
  assert.equal(dragFrame({ x: 100, y: 100, w: 300, h: 300 }, r, 'w', 5000, 0).w, 24);
  const sq = dragFrame({ x: 100, y: 100, w: 300, h: 300 }, r, 'se', 200, 50, 1); assert.equal(sq.w, sq.h);
  assert.deepEqual(panImage(r, { x: 100, y: 100, w: 300, h: 300 }, 999, -999), { x: 100, y: -100, w: 1000, h: 500 });
  const f = { x: 100, y: 100, w: 250, h: 250 };
  assert.equal(zoomOf(r, f), 2);
  assert.ok(Math.abs(zoomOf(zoomImage(r, f, 3), f) - 3) < 1e-9);
  assert.deepEqual(ratioFrame({ x: 0, y: 0, w: 1000, h: 500 }, r, 1), { x: 250, y: 0, w: 500, h: 500 });
  const l = applyCrop({}, f, r); assert.deepEqual([l.fit, l.focusX, l.focusY, l.cropZ], ['cover', 0.225, 0.45, 2]);
  assert.equal(applyCrop({ flipX: true }, f, r).focusX, 0.775);
  assert.deepEqual(visiblePart({ x: 0, y: 0, w: 400, h: 400 }, { x: 0, y: 100, w: 400, h: 200 }), { x: 0, y: 100, w: 400, h: 200 });
});

async function setup(s, cx) {
  const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Düzen' });
  const img = fs.readFileSync(path.resolve(import.meta.dirname, '../public/img/sablon-zemin/kitap.webp')); // 1080×1350
  const { data: { asset } } = await s.request('POST', `/api/brands/${brand.id}/assets?category=brand_image&label=foto`, img, { 'Content-Type': 'image/webp' });
  const { data: { post } } = await s.request('POST', `/api/brands/${brand.id}/posts`, { blank: true, title: 'T' });
  const url = `/api/brands/${brand.id}/posts/${post.id}`;
  const slides = [{ bg: '#ffffff', layers: [
    { id: 'gorsel01', type: 'image', src: asset.url, assetId: asset.id, x: 303, y: 401, w: 400, h: 500 },
    { id: 'yazi0001', type: 'text', text: 'Yazı', x: 100, y: 100, w: 400, size: 60, color: '#000000', font: 'Inter', weight: 700 }] }, { bg: '#eeeeee', layers: [] }];
  assert.equal((await s.request('PUT', url, { data: { ...post.data, slides } })).status, 200);
  const page = await cx.newPage(); page.setDefaultTimeout(8000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${s.base}/#/m/${brand.id}/post/${post.id}`);
  await page.locator('#stage').waitFor(); await page.waitForTimeout(500);
  const at = async (x, y, p = page) => { const r = await p.locator('#stage').boundingBox(); return [r.x + x * r.width / 1080, r.y + y * r.height / 1350]; };
  const drag = async (a, b, key) => { const p1 = await at(...a); const p2 = await at(...b); await page.mouse.move(...p1); await page.mouse.down(); if (key) await page.keyboard.down(key); await page.mouse.move((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2, { steps: 3 }); await page.mouse.move(...p2, { steps: 3 }); await page.mouse.up(); if (key) await page.keyboard.up(key); await page.waitForTimeout(80); };
  const layers = async () => {
    const b = page.locator('.ed-save');
    if (/•/.test(await b.innerText())) { await Promise.all([page.waitForResponse(r => r.request().method() === 'PUT' && r.url().endsWith(post.id)), b.click()]); }
    return (await s.request('GET', url)).data.post.data.slides[0].layers;
  };
  const img1 = async () => (await layers()).find(l => l.id === 'gorsel01');
  return { page, at, drag, layers, img1, errors, brand };
}
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m}: ${a} ≈ ${b}`);

test('arayüz: tıklama kaydırmaz, sürükleme fareyi izler; kenar kırpar, köşe büyütür, döndürme, boş yerden toplu seçim', { skip }, async () => {
  const s = await startServer(); const browser = await chromium.launch();
  try {
    const { page, at, drag, img1, layers, errors } = await setup(s, await browser.newContext({ viewport: { width: 1400, height: 950 } }));
    const box0 = await page.locator('#stage').boundingBox();
    // Titreyen tıklama: seçer ama oynatmaz; tuval de yerinden kaymaz
    let p = await at(500, 650);
    await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move(p[0] + 2, p[1] + 1); await page.mouse.up();
    await page.locator('#layer-panel').waitFor();
    assert.deepEqual(await page.locator('#stage').boundingBox(), box0, 'seçince tuval kaymaz');
    let l = await img1(); assert.deepEqual([l.x, l.y, l.w, l.h], [303, 401, 400, 500]);
    p = await at(711, 909); await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move(p[0] + 2, p[1]); await page.mouse.up(); // köşe tutamacı
    l = await img1(); assert.deepEqual([l.w, l.h], [400, 500]);
    // İlk dokunuşta sürükleme (seçim yokken)
    await page.keyboard.press('Escape');
    await drag([500, 650], [617, 723], 'Alt');
    l = await img1(); near(l.x, 420, 4, 'x'); near(l.y, 474, 4, 'y');
    // Shift: yalnız yatay
    const y0 = l.y; const x0 = l.x; await drag([600, 700], [700, 720], 'Shift'); l = await img1(); assert.equal(l.y, y0); assert.ok(l.x > x0 + 60);
    // Kenar tutamacı kırpar: görselin ölçüsü değişmez
    await drag([l.x + 408, l.y + 250], [l.x + 208, l.y + 250], 'Alt');
    let c = await img1(); near(c.w, 200, 5, 'genişlik'); assert.equal(c.h, 500); assert.equal(c.fit, 'cover'); near(c.focusX, 0.25, 0.01, 'sol yarı görünür');
    // Döndürme
    const h = [c.x + c.w / 2, c.y + 564]; const cy = c.y + 250; await drag(h, [h[0] - 314, cy], 'Shift');
    c = await img1(); assert.equal(c.rot, 90);
    // Odak panelde bir düğmedeyken de oklar taşır
    await page.locator('#layer-panel [data-order="1"]').click(); await page.locator('#layer-panel [data-order="1"]').focus(); await page.keyboard.press('ArrowRight');
    assert.equal((await img1()).x, c.x + 1);
    // Boş yerden sürükleyince ikisi de seçilir, birlikte silinir
    await drag([40, 60], [900, 1200]);
    await page.keyboard.press('Delete');
    assert.equal((await layers()).length, 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});

test('arayüz: çift tıkla kırp — kaydır, yakınlaştır, Esc vazgeçer, Tamam uygular; yeniden açılınca kaldığı yerden', { skip }, async () => {
  const s = await startServer(); const browser = await chromium.launch();
  try {
    const { page, at, drag, img1, errors } = await setup(s, await browser.newContext({ viewport: { width: 1400, height: 950 } }));
    const open = async (x, y) => { await page.mouse.dblclick(...await at(x, y)); await page.locator('#crop-zoom').waitFor(); };
    await open(500, 650);
    await drag([703, 901], [503, 651]);
    await page.keyboard.press('Escape'); await page.locator('#crop-zoom').waitFor({ state: 'detached' });
    let l = await img1(); assert.deepEqual([l.w, l.h, l.cropZ, l.fit], [400, 500, undefined, undefined], 'Esc hiçbir şeyi değiştirmez');
    await open(500, 650);
    await drag([703, 901], [503, 651]); // sağ alt köşe: çeyrek kalır
    await drag([400, 520], [350, 470]); // görsel çerçevenin altında sola/yukarı kayar
    if (process.env.EKRAN) await page.screenshot({ path: process.env.EKRAN + '/kirpma.png' });
    await page.locator('[data-cb="crop-ok"]').click(); await page.locator('#crop-zoom').waitFor({ state: 'detached' });
    l = await img1();
    near(l.w, 200, 4, 'genişlik'); near(l.h, 250, 4, 'yükseklik'); near(l.cropZ, 2, 0.05, 'yakınlık'); near(l.focusX, 0.375, 0.012, 'odak x'); near(l.focusY, 0.35, 0.012, 'odak y');
    const kept = { ...l };
    // Yeniden aç, dokunmadan kapat: hiçbir şey değişmez; 1:1 seçilince kare olur
    await open(l.x + 100, l.y + 125); await page.keyboard.press('Enter'); assert.deepEqual(await img1(), kept);
    await open(l.x + 100, l.y + 125); await page.locator('[data-cb="crop-r1"]').click(); await page.locator('#crop-zoom').fill('400'); await page.locator('[data-cb="crop-ok"]').click();
    l = await img1(); assert.equal(l.w, l.h); near(l.cropZ, 4, 0.05, 'kaydırıcı');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(100); assert.deepEqual(await img1(), kept, 'tek geri alma');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});

test('arayüz: Ctrl+C / Ctrl+V aynı sayfada, öbür sayfada, başka sekmede; dışarıdaki metin yazı olur', { skip }, async () => {
  const s = await startServer(); const browser = await chromium.launch();
  try {
    const cx = await browser.newContext({ viewport: { width: 1400, height: 950 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const { page, at, layers, errors } = await setup(s, cx);
    await page.mouse.click(...await at(500, 650));
    await page.keyboard.press('Control+c'); await page.waitForTimeout(150); await page.keyboard.press('Control+v'); await page.waitForTimeout(300);
    assert.equal((await layers()).length, 3);
    await page.locator('#lp-iw').focus(); await page.keyboard.press('Control+v'); await page.waitForTimeout(300);
    assert.equal((await layers()).length, 4, 'sayı kutusu odaktayken de');
    // Sayfa yenilense de (başka sekme gibi) pano geçerli
    await page.reload(); await page.locator('#stage').waitFor(); await page.waitForTimeout(500);
    await page.locator('#stage').focus(); await page.keyboard.press('Control+v'); await page.waitForTimeout(300);
    assert.equal((await layers()).length, 5);
    await page.evaluate(() => navigator.clipboard.writeText('Dışarıdan gelen metin'));
    await page.keyboard.press('Control+v'); await page.waitForTimeout(300);
    const l = await layers(); assert.equal(l.length, 6); assert.equal(l.at(-1).text, 'Dışarıdan gelen metin');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});
