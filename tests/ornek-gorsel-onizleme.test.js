// Şablon galerisi örnek görsel önizlemeleri: yer tutucu gri kutu ve "Görsel alanı" etiketi yerine gerçek örnek fotoğraflar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './helpers.js';
import { TEMPLATE_SAMPLES, previewSlideWithSamples, sampleOrder } from '../public/js/templateSamples.js';

const pub = path.resolve(import.meta.dirname, '..', 'public');

test('örnek görsellerin tamamı public/img/ornek-gorsel altında mevcut ve dolu', () => {
  assert.equal(TEMPLATE_SAMPLES.length, 6);
  for (const s of TEMPLATE_SAMPLES) {
    assert.match(s.src, /^\/img\/ornek-gorsel\/[a-z0-9-]+\.webp$/);
    const full = path.join(pub, s.src);
    assert.ok(fs.existsSync(full), `${s.src} eksik`);
    assert.ok(fs.statSync(full).size > 5000, `${s.src} çok küçük`);
  }
});

test('previewSlideWithSamples yer tutucu grubunu örnek fotoğrafa çevirir ve orijinali bozmaz', () => {
  const orig = {
    bg: '#f7f6f2',
    layers: [
      { id: 'hs-photo', type: 'shape', shape: 'circle', x: 230, y: 290, w: 620, h: 620, color: '#e5e7eb', radius: 0 },
      { id: 'hs-photoi', type: 'vector', svg: '<svg/>', x: 230, y: 290, w: 620, h: 620, locked: true },
      { id: 'hs-photot', type: 'text', role: 'label', text: 'Görsel alanı', x: 300, y: 580, w: 480, size: 30 },
      { id: 'hs-title', type: 'text', role: 'title', text: 'Başlık', x: 90, y: 1050, w: 900, size: 80 }
    ]
  };
  const out = previewSlideWithSamples(orig, 'hazir-story-haber-kart');
  assert.equal(orig.layers.length, 4, 'orijinal slayt değişmemeli');
  assert.equal(out.layers.length, 2, 'etiket ve yer tutucu ikonu önizlemeden kalkmalı');
  const img = out.layers.find(l => l.id === 'hs-photo');
  assert.equal(img.type, 'image');
  assert.equal(img.circle, true);
  assert.equal(img.fit, 'cover');
  assert.equal(img.src, '/img/ornek-gorsel/kampus-etkinlik.webp');
  assert.ok(!out.layers.some(l => l.text === 'Görsel alanı'));
});

test('yer tutucusu olmayan slayda dokunulmaz', () => {
  const clean = { bg: '#ffffff', layers: [{ id: 't1', type: 'text', text: 'Merhaba' }] };
  assert.equal(previewSlideWithSamples(clean, 'hazir-yilsonu-kaydirmali'), clean);
});

test('forceSamples açıkken tek tekrarlanan marka fotoğrafı örnek fotoğrafla değişir, logo korunur', () => {
  const sl = {
    bg: '#ffffff',
    layers: [
      { id: 'lg', type: 'image', role: 'logo', src: '/api/brands/b1/assets/a0/file', x: 40, y: 40, w: 120, h: 60 },
      { id: 'ph', type: 'image', src: '/api/brands/b1/assets/a1/file', x: 0, y: 120, w: 1080, h: 800, fit: 'cover' }
    ]
  };
  const out = previewSlideWithSamples(sl, 'hazir-bulten-aylik', { forceSamples: true });
  assert.equal(out.layers[0].src, '/api/brands/b1/assets/a0/file', 'logo korunmalı');
  assert.equal(out.layers[1].src, '/img/ornek-gorsel/editoryal-masa.webp', 'fotoğraf örnekle değişmeli');
  assert.equal(sl.layers[1].src, '/api/brands/b1/assets/a1/file', 'orijinal slayt değişmemeli');
});

test('yenilenen şablonlar: çizim yerine fotoğraf gelir, biçim korunur, portre alanlarında kişi çizimi kalır, fotoğraflar dağılır', async () => {
  const s = await startServer();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Örnek', colors: { primary: '#c8553d' } });
    const { data: { templates } } = await s.request('GET', `/api/brands/${brand.id}/shared-templates`);
    const first = {}; let n = 0;
    for (const t of templates) {
      const slide = t.data.slides[0]; const spots = slide.layers.filter(l => l.type === 'text' && l.text === 'Görsel alanı').map(l => l.id.slice(0, -1));
      const out = previewSlideWithSamples(slide, t.id);
      if (!spots.length || ['hazir-story-duyuru-ekip', 'hazir-pro-alinti'].includes(t.id)) { assert.equal(out, slide, t.id); continue; }
      n++; first[sampleOrder(t.id)[0]] = (first[sampleOrder(t.id)[0]] || 0) + 1;
      assert.ok(!out.layers.some(l => l.name === 'Örnek çizim' || l.text === 'Görsel alanı'), `${t.id}: çizim ya da etiket kaldı`);
      for (const id of spots) {
        const box = slide.layers.find(l => l.id === id); const img = out.layers.find(l => l.id === id);
        assert.deepEqual([img.type, img.x, img.y, img.w, img.h, img.circle, img.radius], ['image', box.x, box.y, box.w, box.h, box.shape === 'circle', box.radius || 0], t.id);
      }
    }
    assert.ok(n >= 40, `${n} şablon`);
    assert.equal(Object.keys(first).length, 6); assert.ok(Math.max(...Object.values(first)) <= 12, JSON.stringify(first));
  } finally { await s.stop(); }
});
