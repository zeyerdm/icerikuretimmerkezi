// Açık kaynak araçlar: cheerio + Readability (sayfanın asıl metni), smartcrop (akıllı kırpma), node-vibrant (görselden renk),
// Tesseract.js (ekran görüntüsündeki yazı). Hepsi yapay zekâsız ve çevrimdışı çalışır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';
import { parseArticle, createSiteReader } from '../server/services/siteReader.js';
import { readable } from '../server/lib/html.js';
import { cleanOcrText } from '../server/services/ocr.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }
const skip = !chromium && 'Playwright yok';

const P = 'Fakültemizde Lexonomi ekibinin katılımıyla hukuk teknolojileri semineri düzenlendi. Öğrencilerimiz yapay zekâ destekli hukuk araştırmasının günlük çalışmayı nasıl değiştirdiğini uygulamalı örneklerle gördü.';
const NOISY = `<!doctype html><html lang="tr"><head><title>Hukuk Teknolojileri Semineri | Ankara Üniversitesi</title><meta property="og:site_name" content="Ankara Üniversitesi"></head><body>
<nav><a href="/">Ana sayfa</a><a href="/duyurular">Duyurular</a><a href="/iletisim">İletişim</a></nav>
<aside class="sidebar">Son haberler: Bahar şenliği programı açıklandı</aside>
<article><h1>Lexonomi ile Hukuk Teknolojileri Semineri</h1><time datetime="2026-11-20">20 Kasım</time><p>${P}</p><p>${P}</p><p>Seminerin sonunda soru-cevap bölümü yapıldı.</p></article>
<footer>© 2026 Ankara Üniversitesi · Tüm hakları saklıdır</footer></body></html>`;

test('Readability: haber sayfasının asıl metni menü, kenar çubuğu ve alt bilgiden ayrılır', async () => {
  const r = readable(NOISY, 'https://hukuk.example.edu.tr/haber/1');
  assert.ok(r, 'okunmalı');
  assert.match(r.text, /hukuk teknolojileri semineri düzenlendi/);
  assert.doesNotMatch(r.text, /Tüm hakları saklıdır|Bahar şenliği|Duyurular/);

  // Haberden story: og:description yoksa özet asıl metinden gelir; tarih <time>'dan
  const a = parseArticle(NOISY, 'https://hukuk.example.edu.tr/haber/1');
  assert.equal(a.org, 'Ankara Üniversitesi');
  assert.equal(a.title, 'Hukuk Teknolojileri Semineri');
  assert.equal(a.date, '2026-11-20');
  assert.match(a.description, /^Fakültemizde Lexonomi/);
  assert.doesNotMatch(a.text, /Tüm hakları saklıdır/);

  // Tek makale okuma (sektör kaynakları vb.) da asıl metni döndürür
  const reader = createSiteReader({ allowPrivate: true, fetchImpl: async () => new Response(NOISY, { headers: { 'content-type': 'text/html; charset=utf-8' } }) });
  const ra = await reader.readArticle('https://hukuk.example.edu.tr/haber/1');
  assert.match(ra.text, /soru-cevap/);
  assert.doesNotMatch(ra.text, /Tüm hakları saklıdır/);
  // Kısa / boş sayfada Readability vazgeçer, eski yöntem çalışır
  assert.equal(readable('<html><body><p>kısa</p></body></html>'), null);
});

test('OCR metni temizlenir', () => {
  assert.equal(cleanOcrText('  Satır   bir \r\n\n\n\nSatır iki  '), 'Satır bir\n\nSatır iki');
});

test('ekran görüntüsündeki yazı okunur, eke kaydedilir ve listede aranır', { skip }, async () => {
  const browser = await chromium.launch();
  const s = await startServer();
  try {
    const shot = await browser.newPage({ viewport: { width: 900, height: 260 } });
    await shot.setContent('<body style="margin:24px;font:24px sans-serif;background:#fff;color:#222"><h3>LinkedIn Premium teklifi</h3><p>Rakip şirketlerin takipçilerine ulaşmak için İçerik Gücü özelliği</p></body>');
    const png = await shot.screenshot();
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'OCR Marka' });
    const bid = brand.id;
    const { data: { list } } = await s.request('POST', `/api/brands/${bid}/work-lists`, { title: 'Sosyal', items: [{ action: 'Premium kararı' }] });
    const item = list.items[0];
    const up = await s.request('POST', `/api/brands/${bid}/work-items/${item.id}/shots`, png, { 'Content-Type': 'image/png' });
    const sid = up.data.item.shots[0].id;
    assert.equal(up.data.item.shots[0].ocr, undefined);

    const r = await s.request('POST', `/api/brands/${bid}/work-items/${item.id}/shots/${sid}/ocr`);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.match(r.data.text, /LinkedIn Premium/);
    assert.match(r.data.text, /takipçilerine/);
    const saved = r.data.item.shots[0];
    assert.equal(saved.ocr, true);
    assert.match(saved.text, /Premium/);
    // Liste yeniden açılınca okunan yazı yerinde
    const again = (await s.request('GET', `/api/brands/${bid}/work-lists/${list.id}`)).data.list.items[0].shots[0];
    assert.match(again.text, /Premium/);

    // Belge eki okunmaz
    const txt = await s.request('POST', `/api/brands/${bid}/work-items/${item.id}/shots`, Buffer.from('not'), { 'Content-Type': 'text/plain', 'X-File-Name': encodeURIComponent('not.txt') });
    const tid = txt.data.item.shots.find(x => !x.image).id;
    assert.equal((await s.request('POST', `/api/brands/${bid}/work-items/${item.id}/shots/${tid}/ocr`)).status, 400);

    // Arayüz: "Aa" yazıyı gösterir; listede ararken görseldeki yazı da bulunur
    const page = await browser.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${s.base}/#/m/${bid}/is-listeleri/${list.id}`);
    await page.locator('.ekg-ocr.done').first().click();
    await page.locator('.modal textarea[name=text]').waitFor();
    assert.match(await page.locator('.modal textarea[name=text]').inputValue(), /LinkedIn Premium/);
    await page.locator('.modal [data-close]').first().click();
    await page.locator('[data-wl-q]').fill('takipçilerine');
    await page.locator('.wl-item', { hasText: 'Premium kararı' }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});

test('akıllı kırpma ve görselden renk tarayıcıda çalışır; logodan marka rengi önerilir', { skip }, async () => {
  const browser = await chromium.launch();
  const s = await startServer();
  try {
    const pp = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    // Konu sağda: kişi silueti
    await pp.setContent('<body style="margin:0;background:#cfd6dc"><div style="position:absolute;left:900px;top:200px;width:180px;height:220px;border-radius:90px;background:#c98a62"></div><div style="position:absolute;left:860px;top:420px;width:260px;height:380px;border-radius:120px 120px 0 0;background:#b0322a"></div></body>');
    const photo = await pp.screenshot({ type: 'jpeg' });
    await pp.setViewportSize({ width: 400, height: 200 });
    await pp.setContent('<body style="margin:0;background:#fff"><div style="position:absolute;left:20px;top:40px;width:120px;height:120px;background:#142d3a;border-radius:20px"></div><div style="position:absolute;left:160px;top:60px;width:200px;height:40px;background:#c4a879"></div><div style="position:absolute;left:160px;top:120px;width:120px;height:30px;background:#2b7a8a"></div></body>');
    const logo = await pp.screenshot({ type: 'png' });
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Renk Marka' });
    const up = async (buf, mime, category) => (await fetch(`${s.base}/api/brands/${brand.id}/assets?category=${category}&label=x`, { method: 'POST', headers: { 'Content-Type': mime }, body: buf })).json();
    const a = (await up(photo, 'image/jpeg', 'brand_image')).asset;
    await up(logo, 'image/png', 'logo');

    const page = await browser.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${s.base}/#/m/${brand.id}/post`);
    const r = await page.evaluate(async src => {
      const m = await import('/js/postCanvas.js');
      const sl = { bg: '#fff', layers: [{ id: 'a', type: 'image', src, x: 0, y: 0, w: 540, h: 960, fit: 'cover' }] };
      await m.resolveImages(sl);
      const f = m.smartFocusOf(sl.layers[0]);
      const px = [...m.drawSlide(document.createElement('canvas'), sl, { w: 540, h: 960 }).getContext('2d').getImageData(270, 650, 1, 1).data];
      // Akıllı kırpma kapalıysa ortadan kırpılır
      const off = { bg: '#fff', layers: [{ ...sl.layers[0], smartCrop: false }] };
      await m.resolveImages(off);
      const px0 = [...m.drawSlide(document.createElement('canvas'), off, { w: 540, h: 960 }).getContext('2d').getImageData(270, 650, 1, 1).data];
      const c = await import('/js/colors.js');
      const pal = await c.vibrantPalette(src);
      return { f, px, px0, pal };
    }, a.url);
    assert.ok(r.f && r.f.x > 0.6, `odak sağa kaymalı: ${JSON.stringify(r.f)}`);
    assert.ok(r.px[0] > 150 && r.px[1] < 90, `kutunun ortasında kişi olmalı: ${r.px}`);
    assert.ok(r.px0[0] < 230 && Math.abs(r.px0[0] - r.px0[2]) < 30, `kapalıyken ortadaki gri zemin: ${r.px0}`);
    assert.ok(r.pal.length >= 2 && r.pal.every(p => /^#[0-9a-f]{6}$/.test(p.hex)));

    // Kaydedilen tasarımda akıllı kırpma tercihi ve elle odak korunur
    const { data: { post } } = await s.request('POST', `/api/brands/${brand.id}/posts`, { blank: true, title: 'Kırpma' });
    const slide = { bg: '#ffffff', layers: [{ id: 'i1', type: 'image', src: a.url, assetId: a.id, x: 0, y: 0, w: 540, h: 960, fit: 'cover', smartCrop: false, focusX: 0.25, focusY: 2 }] };
    const put = await s.request('PUT', `/api/brands/${brand.id}/posts/${post.id}`, { data: Object.assign({}, post.data, { slides: [slide] }) });
    assert.equal(put.status, 200, JSON.stringify(put.data));
    const l = put.data.post.data.slides[0].layers[0];
    assert.equal(l.smartCrop, false);
    assert.equal(l.focusX, 0.25);
    assert.equal(l.focusY, 1);

    // Marka düzenleyici: logodan renk önerisi, tıklanan renk ikincil renklere eklenir
    await page.goto(`${s.base}/#/m/${brand.id}/kimlik/gorsel`);
    await page.locator('[data-action="logo-colors"]').click();
    await page.locator('[data-logo-col]').first().waitFor();
    const cols = await page.$$eval('[data-logo-col]', els => els.map(e => e.dataset.logoCol));
    for (const c of ['#142d3a', '#c4a879', '#2b7a8a']) assert.ok(cols.includes(c), `${c} önerilmeli: ${cols}`);
    // Ana renk varsayılandaysa ana renk olur, değilse ikincil renklere eklenir
    await page.locator('[data-logo-col="#142d3a"]').click();
    await page.waitForFunction(() => document.querySelector('[data-hex="primary"]')?.value === '#142d3a');
    await page.locator('[data-action="logo-colors"]').click();
    await page.locator('[data-logo-col="#c4a879"]').click();
    await page.locator('.color-chip', { hasText: '#c4a879' }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});
