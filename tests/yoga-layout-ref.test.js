import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeStackLayout, reflowCollidingStack } from '../server/services/layoutEngine.js';
import { startServer, fakeProvider, PNG_1PX } from './helpers.js';

test('Yoga computeStackLayout dikey akışta çakışmasız kutular üretir', () => {
  const boxes = computeStackLayout([{ h: 120 }, { h: 200 }, { h: 80 }], {
    width: 1080, height: 1350, padX: 84, padTop: 100, padBottom: 84, gap: 24
  });
  assert.equal(boxes.length, 3);
  assert.deepEqual(boxes[0], { x: 84, y: 100, w: 912, h: 120 });
  assert.deepEqual(boxes[1], { x: 84, y: 244, w: 912, h: 200 });
  assert.deepEqual(boxes[2], { x: 84, y: 468, w: 912, h: 80 });
});

test('reflowCollidingStack çakışan metin kutularını ayırır, çakışmayana dokunmaz', () => {
  const layers = [
    { id: 't1', type: 'text', role: 'title', x: 84, y: 120, w: 900, size: 72, maxH: 220 },
    { id: 't2', type: 'text', role: 'body', x: 84, y: 200, w: 900, size: 32, maxH: 140 }
  ];
  reflowCollidingStack(layers, { canvasW: 1080, canvasH: 1350 });
  assert.ok(layers[1].y >= layers[0].y + layers[0].maxH, 'ikinci kutu birincinin altına taşınır');
});

test('designRef çakışan metinleri Yoga ile ayırır ve düşük kontrastı düzeltir', async () => {
  const analysis = {
    summary: 'Çakışmalı örnek', mood: 'modern', format: '4:5', background: '#0f172a',
    fonts: { heading: 'Poppins', body: 'Inter' },
    blocks: [
      { type: 'text', role: 'title', text: 'Büyük Başlık', x: 0.08, y: 0.1, w: 0.84, h: 0.25, size: 0.08, color: '#111827' },
      { type: 'text', role: 'body', text: 'Alt açıklama', x: 0.08, y: 0.18, w: 0.84, h: 0.15, size: 0.035, color: '#1e293b' }
    ]
  };
  const s = await startServer({ aiProvider: fakeProvider([analysis]) });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'YogaTest' })).data.brand;
    const ref = (await s.request('POST', `/api/brands/${b.id}/assets?category=inspiration`, PNG_1PX, { 'Content-Type': 'image/png' })).data.asset;
    const r = await s.request('POST', `/api/brands/${b.id}/design-ref`, { assetId: ref.id, type: 'tekli' });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const tpl = (await s.request('GET', `/api/brands/${b.id}/post-templates`)).data.templates.find(t => t.id === r.data.template.id);
    const [title, body] = tpl.data.slides[0].layers;
    assert.ok(body.y >= title.y + title.maxH, 'Yoga çakışan başlık ve gövdeyi ayırır');
    assert.equal(title.color, '#ffffff', 'koyu zeminde koyu yazı beyaza çevrilir');
    assert.equal(body.color, '#ffffff', 'koyu zeminde koyu gövde yazısı beyaza çevrilir');
  } finally { await s.stop(); }
});
