// Şablon galerisi örnek görsel önizlemeleri: yer tutucu gri kutu ve "Görsel alanı" etiketi yerine gerçek örnek fotoğraflar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { TEMPLATE_SAMPLES, previewSlideWithSamples } from '../public/js/templateSamples.js';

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
