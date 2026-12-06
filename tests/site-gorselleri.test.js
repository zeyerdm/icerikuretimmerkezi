// Web sitesinden görsel çekme: sitedeki görseller listelenir, simge ve SVG atlanır, seçilenler kütüphaneye iner
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, PNG_1PX } from './helpers.js';

test('Siteden görsel çek: listeler, küçük/SVG görselleri atlar, seçileni "site" etiketiyle kütüphaneye ekler', async () => {
  const html = `<html><head><title>Örnek</title><meta property="og:image" content="/img/kapak.png"></head><body>
    <img src="/img/urun.png" alt="Ürün fotoğrafı"><img src="/img/urun.png"><img src="/img/logo.svg"><img src="/img/ikon.png" width="32" height="32">
    <img data-src="https://cdn.ornek.test/a.png" srcset="/img/kucuk.png 400w, /img/buyuk.png 1200w"><a href="/hakkimizda">Hakkımızda</a></body></html>`;
  const siteFetch = async url => (/\.png/.test(String(url))
    ? new Response(PNG_1PX, { status: 200, headers: { 'content-type': 'image/png' } })
    : new Response(html, { status: 200, headers: { 'content-type': 'text/html' } }));
  const s = await startServer({ siteFetch, siteAllowPrivate: true });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Site', website: 'ornek.test' })).data.brand;
    const r = await s.request('GET', `/api/brands/${b.id}/site-images?url=ornek.test`);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.items.length, 3, 'kapak, ürün ve srcset\'in en genişi; yinelenen, SVG ve simge yok');
    assert.equal(r.data.items[1].alt, 'Ürün fotoğrafı');
    const th = await s.request('GET', r.data.items[0].thumb);
    assert.equal(th.status, 200); assert.equal(th.headers.get('content-type'), 'image/png');
    assert.equal((await s.request('GET', `/api/brands/${b.id}/site-images/99`)).status, 404, 'listede olmayan adres indirilmez');
    const imp = await s.request('POST', `/api/brands/${b.id}/site-images`, { keys: [1] });
    assert.equal(imp.status, 201, JSON.stringify(imp.data));
    assert.deepEqual(imp.data.assets[0].tags, ['site']);
    assert.equal(imp.data.assets[0].category, 'brand_image');
    assert.equal((await s.request('POST', `/api/brands/${b.id}/site-images`, { keys: [] })).status, 400);
  } finally { await s.stop(); }
});
