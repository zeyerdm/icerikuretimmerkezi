// Stok fotoğraf (Pexels, Pixabay) ve ikon (Iconify) araması: anahtar denenip şifreli saklanır, arama sunucudan geçer,
// istemci adres göndermez (yalnız kimlik), fotoğraf markanın kütüphanesine iner, ikonlarda lisans süzgeci çalışır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { startServer, PNG_1PX } from './helpers.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M2 2h20v20H2z"/></svg>';

function fakeStock() {
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = new URL(url); calls.push({ url: String(url), headers: opts.headers || {} });
    if (u.hostname === 'api.pexels.com') {
      if ((opts.headers || {}).Authorization !== 'PEXELS-KEY-0123456789abcdef') return json({ error: 'no' }, 401);
      return json({ photos: [
        { id: 11, width: 4000, height: 3000, photographer: 'Ayşe', url: 'https://www.pexels.com/photo/11/', alt: 'zeytin dalı', src: { medium: 'https://images.pexels.com/photos/11/m.jpg', large2x: 'https://images.pexels.com/photos/11/l.jpg' } },
        { id: 12, width: 100, height: 100, photographer: 'Kötü', url: 'https://www.pexels.com/photo/12/', alt: 'x', src: { medium: 'https://evil.example/m.jpg', large2x: 'https://evil.example/l.jpg' } }
      ] });
    }
    if (u.hostname === 'images.pexels.com') return new Response(PNG_1PX, { status: 200, headers: { 'content-type': 'image/png' } });
    if (u.hostname === 'api.iconify.design' && u.pathname === '/search') {
      return json({ icons: ['mdi:leaf', 'fa:leaf', 'x:../etc'], collections: { mdi: { name: 'Material Design Icons', author: { name: 'Pictogrammers' }, license: { title: 'Apache 2.0', spdx: 'Apache-2.0' } }, fa: { name: 'Font Awesome 4', author: { name: 'Dave Gandy' }, license: { title: 'CC BY 4.0', spdx: 'CC-BY-4.0' } }, x: { name: 'X', license: { spdx: 'MIT' } } } });
    }
    if (u.hostname === 'api.iconify.design') return new Response(SVG, { status: 200, headers: { 'content-type': 'image/svg+xml' } });
    return new Response('yok', { status: 404 });
  };
  return { fetchImpl, calls };
}

test('stok fotoğraf: anahtar denenir ve şifreli saklanır, arama, önizleme, kütüphaneye indirme', async () => {
  const f = fakeStock();
  const s = await startServer({ stockFetch: f.fetchImpl });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Stoklu' })).data.brand;
    assert.equal((await s.request('GET', '/api/stock')).data.providers.every(p => !p.connected), true);
    assert.equal((await s.request('GET', '/api/stock/photos?q=zeytin')).status, 400, 'anahtarsız arama olmaz');
    assert.equal((await s.request('PUT', '/api/stock/keys/pexels', { apiKey: 'YANLIS-ANAHTAR-0123456789' })).status, 400, 'çalışmayan anahtar kaydedilmez');
    assert.equal((await s.request('GET', '/api/stock')).data.providers.find(p => p.id === 'pexels').connected, false);
    const ok = await s.request('PUT', '/api/stock/keys/pexels', { apiKey: 'PEXELS-KEY-0123456789abcdef' });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.equal(ok.data.providers.find(p => p.id === 'pexels').connected, true);
    assert.ok(!JSON.stringify(ok.data).includes('PEXELS-KEY'), 'anahtar istemciye dönmez');
    // Veritabanında düz metin durmaz
    const db = new DatabaseSync(path.join(s.dataDir, 'app.db'), { readOnly: true });
    const row = db.prepare("SELECT value FROM settings WHERE key = 'stock.pexels.apiKey'").get();
    db.close();
    assert.ok(row && row.value.startsWith('enc:v1:'), 'şifreli saklanır');

    const r = await s.request('GET', '/api/stock/photos?q=zeytin');
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual(r.data.items.map(i => i.id), ['11'], 'izinli sunucu dışındaki adresli kayıt atılır');
    const it = r.data.items[0];
    assert.equal(it.thumb, '/api/stock/thumb/pexels/11');
    assert.ok(!JSON.stringify(r.data).includes('images.pexels.com'), 'uzak adres istemciye verilmez');
    // Aynı arama 24 saat önbellekten gelir
    const n = f.calls.length;
    await s.request('GET', '/api/stock/photos?q=zeytin');
    assert.equal(f.calls.length, n);

    const th = await fetch(`${s.base}${it.thumb}`);
    assert.equal(th.status, 200);
    assert.equal(th.headers.get('content-type'), 'image/png');
    assert.equal((await fetch(`${s.base}/api/stock/thumb/pexels/999`)).status, 404, 'aranmamış kimlik için istek yapılmaz');

    const imp = await s.request('POST', `/api/brands/${b.id}/stock/photos`, { provider: 'pexels', id: '11' });
    assert.equal(imp.status, 201, JSON.stringify(imp.data));
    assert.equal(imp.data.asset.category, 'brand_image');
    assert.match(imp.data.asset.label, /Pexels · Ayşe/);
    assert.equal((await s.request('GET', `/api/brands/${b.id}/assets`)).data.assets.length, 1);
    assert.equal((await s.request('POST', `/api/brands/${b.id}/stock/photos`, { provider: 'pexels', id: '12' })).status, 404);

    assert.equal((await s.request('DELETE', '/api/stock/keys/pexels')).data.providers.find(p => p.id === 'pexels').connected, false);
  } finally { await s.stop(); }
});

test('stok ikon: anahtarsız arama, lisans süzgeci, öğe kütüphanesine lisansıyla ekleme', async () => {
  const f = fakeStock();
  const s = await startServer({ stockFetch: f.fetchImpl });
  try {
    const r = await s.request('GET', '/api/stock/icons?q=leaf');
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual(r.data.items.map(i => i.id), ['mdi:leaf'], 'atıf isteyen (CC BY) ve bozuk adlı ikon listelenmez');
    const th = await fetch(`${s.base}${r.data.items[0].thumb}`);
    assert.equal(th.headers.get('content-type'), 'image/svg+xml');
    assert.match(th.headers.get('content-security-policy'), /sandbox/);
    const imp = await s.request('POST', '/api/stock/icons', { id: 'mdi:leaf' });
    assert.equal(imp.status, 201, JSON.stringify(imp.data));
    const el = imp.data.element;
    assert.equal(el.license, 'Apache-2.0');
    assert.equal(el.author, 'Pictogrammers');
    assert.equal(el.recolor, true, 'rengi değiştirilebilir');
    assert.equal(el.category, 'ikonlar');
    // Aynı ikon ikinci kez eklenmez
    assert.equal((await s.request('POST', '/api/stock/icons', { id: 'mdi:leaf' })).data.element.id, el.id);
    assert.equal((await s.request('GET', '/api/elements')).data.elements.length, 1);
    assert.equal((await s.request('POST', '/api/stock/icons', { id: 'fa:leaf' })).status, 404);
  } finally { await s.stop(); }
});
