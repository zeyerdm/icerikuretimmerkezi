// Markaya göre doldur: şablon metinleri sayfa sayfa (küçük parçalarla) marka için yeniden yazılır
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, fakeProvider } from './helpers.js';

test('Markaya göre doldur: her sayfa ayrı istekle yazılır, sınırı aşan metin kısaltılır, bilinmeyen kimlik atlanır', async () => {
  let calls = 0;
  const provider = fakeProvider([prompt => {
    calls++;
    const ids = [...String(prompt || '').matchAll(/"id":"([^"]+)"/g)].map(m => m[1]);
    return { changes: [...ids.map(id => ({ id, text: `Marka metni ${id} ve oldukça uzun bir devam cümlesi` })), { id: 'yok', text: 'x' }] };
  }]);
  const s = await startServer({ aiProvider: provider });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Doldur', sector: 'Yazılım' })).data.brand;
    const texts = [{ id: 'a1', text: 'Sabah Kahvesi', slide: 0, max: 20 }, { id: 'a2', text: 'Güne yavaş başla', slide: 0, max: 200 }, { id: 'b1', text: 'Sonuç cümlesi', slide: 1, max: 200 }];
    const r = await s.request('POST', `/api/brands/${b.id}/posts/brand-fill`, { texts });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(calls, 4, 'bir plan isteği + iki sayfa + sığmayan metin için bir kısaltma isteği');
    assert.equal(r.data.changes.find(c => c.id === 'a1').text, 'Marka metni a1', 'yarım kelime ya da sonda bağlaç kalmaz');
    assert.deepEqual(r.data.changes.map(c => c.id).sort(), ['a1', 'a2', 'b1']);
    assert.ok(r.data.changes.find(c => c.id === 'a1').text.length <= 20, 'karakter sınırı korunur');
    assert.equal(r.data.usedSources, false);
    const g = await s.request('POST', `/api/brands/${b.id}/posts/brand-fill`, { texts, given: 'Sözleşmeni dakikalar içinde incele. Riskli maddeleri işaretler, özet çıkarır. Hemen dene.' });
    assert.equal(g.status, 200, JSON.stringify(g.data));
    assert.equal(g.data.given, true);
    assert.equal(calls, 8, 'kendi metni: bir bölme isteği + iki sayfa + bir kısaltma isteği');
    const bad = await s.request('POST', `/api/brands/${b.id}/posts/brand-fill`, { texts: [] });
    assert.equal(bad.status, 400);
  } finally { await s.stop(); }
});
