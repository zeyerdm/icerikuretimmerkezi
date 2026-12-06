// Referanstan şablon: konuşma balonu gerçekten balon olur (köşeli koyu kutu değil), kuyruğu maskota bakar,
// yazısı okunur kalır; maskotsuz kurulan markada maskot/balon blokları şablona hiç alınmaz.
// Ayrıca balon kuyruğu (tail) tasarım kaydında saklanır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, fakeProvider, PNG_1PX } from './helpers.js';

const png = { 'Content-Type': 'image/png' };
const upload = async (s, brandId, q = 'category=brand_image') => (await s.request('POST', `/api/brands/${brandId}/assets?${q}`, PNG_1PX, png)).data.asset;
// Modelin tipik hatalı çıktısı: balon rolsüz, köşesiz, siyah bir kutu; yazısı da koyu
const analysis = {
  summary: 'Maskotlu', mood: 'neşeli', format: '4:5', background: '#ffffff', fonts: { heading: 'Poppins', body: 'Inter' },
  blocks: [
    { type: 'text', role: 'title', text: 'Başlık buraya', x: 0.1, y: 0.1, w: 0.8, size: 0.08, color: '#111111' },
    { type: 'shape', shape: 'rect', x: 0.1, y: 0.6, w: 0.4, h: 0.1, color: '#000000', radius: 0 },
    { type: 'text', role: 'speech', text: 'Konuşma', x: 0.13, y: 0.63, w: 0.34, h: 0.04, size: 0.03, color: '#111111' },
    { type: 'image', role: 'mascot', x: 0.6, y: 0.6, w: 0.35, h: 0.35 }
  ]
};

test('referans şablonu: konuşma balonu yuvarlak, kuyruklu ve okunur olur', async () => {
  const s = await startServer({ aiProvider: fakeProvider([analysis]) });
  try {
    const a = (await s.request('POST', '/api/brands', { name: 'Balonlu' })).data.brand;
    const ref = await upload(s, a.id, 'category=inspiration');
    await upload(s, a.id, 'category=mascot');
    const r = await s.request('POST', `/api/brands/${a.id}/design-ref`, { assetId: ref.id, type: 'tekli' });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const tpl = (await s.request('GET', `/api/brands/${a.id}/post-templates`)).data.templates.find(t => t.id === r.data.template.id);
    const ls = tpl.data.slides[0].layers;
    const bub = ls.find(l => l.type === 'shape');
    assert.equal(bub.role, 'bubble', 'konuşmayı saran kutu balon sayılır');
    assert.ok(bub.radius >= 30, `köşeler yuvarlanır (${bub.radius})`);
    assert.equal(bub.tail, 'br', 'kuyruk sağ alttaki maskota bakar');
    assert.equal(ls.find(l => l.role === 'speech').color, '#ffffff', 'koyu balonda yazı açık renge döner');
    // Kuyruk tasarım kaydında korunur; geçersiz değer atılır
    const post = (await s.request('POST', `/api/brands/${a.id}/posts`, { blank: true, templateId: tpl.id, title: 'Deneme' })).data.post;
    const data = post.data;
    assert.equal(data.slides[0].layers.find(l => l.role === 'bubble').tail, 'br');
    data.slides[0].layers.find(l => l.role === 'bubble').tail = 'yanlis';
    const saved = (await s.request('PUT', `/api/brands/${a.id}/posts/${post.id}`, { data })).data.post;
    assert.equal(saved.data.slides[0].layers.find(l => l.role === 'bubble').tail, undefined);
  } finally { await s.stop(); }
});

test('referans şablonu: maskotsuz markada maskot, balon ve konuşma alınmaz', async () => {
  const s = await startServer({ aiProvider: fakeProvider([Object.assign({}, analysis, { blocks: analysis.blocks.map((b, i) => (i === 1 ? Object.assign({}, b, { role: 'bubble' }) : b)) })]) });
  try {
    const a = (await s.request('POST', '/api/brands', { name: 'Maskotsuz' })).data.brand;
    await s.request('PUT', `/api/brands/${a.id}/setup/yapi`, { channels: ['instagram'], contentKinds: ['post'], hasMascot: false, hasPlace: false });
    const ref = await upload(s, a.id, 'category=inspiration');
    const r = await s.request('POST', `/api/brands/${a.id}/design-ref`, { assetId: ref.id, type: 'tekli' });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const tpl = (await s.request('GET', `/api/brands/${a.id}/post-templates`)).data.templates.find(t => t.id === r.data.template.id);
    const ls = tpl.data.slides[0].layers;
    assert.deepEqual(ls.map(l => l.role || l.type), ['title'], 'yalnız başlık kalır; "Maskot alanı" kutusu yok');
  } finally { await s.stop(); }
});
