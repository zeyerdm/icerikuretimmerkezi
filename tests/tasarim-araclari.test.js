import { test } from 'node:test';
import assert from 'node:assert/strict';
import { derivePalette, contrastRatio, ensureContrast } from '../server/services/colorHarmony.js';
import { searchIcons, getIconSvg } from '../server/services/iconLibrary.js';
import { buildRemotionSpec } from '../server/services/videoStudio.js';
import { startServer } from './helpers.js';

test('OKLCH renk uyumu ve WCAG kontrast (culori)', () => {
  const pal = derivePalette('#1565c0');
  assert.match(pal.primary, /^#[0-9a-f]{6}$/i);
  assert.match(pal.secondary, /^#[0-9a-f]{6}$/i);
  assert.match(pal.accent, /^#[0-9a-f]{6}$/i);
  assert.ok(contrastRatio(pal.onSoftBg, pal.softBg) >= 4.5, 'açık zeminde metin kontrastı >= 4.5');
  assert.ok(contrastRatio(pal.onDarkBg, pal.darkBg) >= 4.5, 'koyu zeminde metin kontrastı >= 4.5');
  assert.equal(ensureContrast('#111827', '#0f172a'), '#ffffff');
});

test('Lucide ikon kütüphanesi arama ve SVG döndürme', () => {
  const list = searchIcons('arrow', 5);
  assert.ok(list.length > 0 && list.length <= 5);
  assert.ok(list[0].svg.includes('<svg'));
  assert.ok(getIconSvg('check').includes('<svg'));
});

test('Remotion video şeması ve API uçları', async () => {
  const s = await startServer();
  try {
    const ic = await s.request('GET', '/api/icons?q=sparkles&limit=3');
    assert.equal(ic.status, 200);
    assert.ok(ic.data.icons.length > 0);

    const ch = await s.request('POST', '/api/tools/color-harmony', { color: '#7c3aed' });
    assert.equal(ch.status, 200);
    assert.ok(ch.data.palette.softBg && ch.data.palette.accent);

    const b = (await s.request('POST', '/api/brands', { name: 'VideoMarka' })).data.brand;
    const post = (await s.request('POST', `/api/brands/${b.id}/posts`, { blank: true, kind: 'carousel', title: 'Video Deneme' })).data.post;
    const rm = await s.request('POST', `/api/brands/${b.id}/posts/${post.id}/remotion-spec`, { fps: 30, secPerSlide: 2 });
    assert.equal(rm.status, 200);
    assert.equal(rm.data.spec.engine, 'remotion');
    assert.equal(rm.data.spec.fps, 30);
    assert.ok(rm.data.spec.scenes.length >= 1);
    const localSpec = buildRemotionSpec(post.data, { fps: 24, secPerSlide: 2 });
    assert.equal(localSpec.fps, 24);
  } finally { await s.stop(); }
});
