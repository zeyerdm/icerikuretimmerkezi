// Bülten şablonları: aylık / haftalık bülten, gündem notu, yeni sayı duyurusu ve ferah mavi kurum içi seri hazır tasarım olarak her markada açılır;
// marka renklerine çevrilir (koyu sayfada vurgu okunur kalır), marka adı künyeye yazılır, sayfa numaraları tutarlıdır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';
import { NEWSLETTER_TEMPLATES } from '../server/services/newsletterTemplates.js';
import { BUILTIN_TEMPLATES } from '../server/services/builtinTemplates.js';

const lum = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0); };
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

test('bülten şablonları hazır tasarımlarda en başta; sayfa numaraları sayfa sayısıyla tutarlı', () => {
  const ids = NEWSLETTER_TEMPLATES.map(t => t.id);
  assert.deepEqual(ids, ['hazir-bulten-aylik', 'hazir-bulten-haftalik', 'hazir-bulten-gundem', 'hazir-bulten-duyuru', 'hazir-bulten-ferah-aylik', 'hazir-bulten-ferah-duyuru']);
  assert.deepEqual(BUILTIN_TEMPLATES.slice(0, ids.length).map(t => t.id), ids);
  for (const t of NEWSLETTER_TEMPLATES) {
    assert.ok(t.name.startsWith('Bülten · '));
    assert.equal(t.data.format, '4:5');
    const slides = t.data.slides;
    slides.forEach((s, i) => {
      const folio = s.layers.find(l => l.role === 'num' && /^\d\d \/ \d\d$/.test(l.text));
      if (slides.length > 1) assert.equal(folio.text, `${String(i + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`, `${t.id} ${i + 1}. sayfa`);
      // Kilitli süs katmanları (zemin geçişi, büyük saydam daireler) kenardan taşabilir
      for (const l of s.layers.filter(x => !x.locked)) { assert.ok(l.x >= 0 && l.x + (l.w || 0) <= 1080, `${t.id} yatay taşma`); assert.ok(l.y >= 0 && l.y < 1350, `${t.id} dikey taşma`); }
    });
  }
  const unique = new Set(NEWSLETTER_TEMPLATES.flatMap(t => t.data.slides.flatMap(s => s.layers.map(l => l.id))));
  assert.equal(unique.size, NEWSLETTER_TEMPLATES.reduce((a, t) => a + t.data.slides.reduce((b, s) => b + s.layers.length, 0), 0), 'katman kimlikleri tekil');
});

test('bülten şablonu markada kullanılınca marka kimliğine çevrilir', async () => {
  const s = await startServer();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Ders Arası Kahve' });
    await s.request('PATCH', `/api/brands/${brand.id}`, { colors: { primary: '#7a3e1d', secondary: ['#e0a458', '#2f5d50'], backgrounds: ['#fbf4ea'], heading: '#3b2416', body: '#6b5446' } });
    for (const t of NEWSLETTER_TEMPLATES) {
      const used = await s.request('POST', `/api/brands/${brand.id}/shared-templates/${t.id}/use`, {});
      assert.equal(used.status, 201, t.id);
      const post = (await s.request('GET', `/api/brands/${brand.id}/posts/${used.data.post.id}`)).data.post;
      assert.equal(post.data.slides.length, t.data.slides.length);
      const first = post.data.slides[0];
      // Dergi künyeli şablonlarda marka adı yazılır; ferah mavi seride künye yerine logo alanı var
      if (!t.id.includes('-ferah-')) assert.ok(first.layers.some(l => l.type === 'text' && l.text === 'DERS ARASI KAHVE'), `${t.id}: künyede marka adı`);
      else assert.ok(first.layers.some(l => l.type === 'image' || /Logo alanı/.test(l.text || '')), `${t.id}: logo alanı`);
      for (const sl of post.data.slides) {
        assert.ok(sl.layers.every(l => !('colorRole' in l) && !('fontRole' in l)), 'roller çözülür');
        // Koyu sayfada vurgu (altın yerine markanın okunur canlı rengi) zeminde kaybolmaz
        if (lum(sl.bg) < 0.1) for (const l of sl.layers.filter(x => x.type === 'text' && /^#[0-9a-f]{6}$/i.test(x.color || '') && !x.bgColor)) {
          const under = [...sl.layers].reverse().find(x => x.type === 'shape' && x !== l && sl.layers.indexOf(x) < sl.layers.indexOf(l) && l.x + l.w / 2 >= x.x && l.x + l.w / 2 <= x.x + x.w && l.y + l.size / 2 >= x.y && l.y + l.size / 2 <= x.y + x.h && (x.opacity == null || x.opacity >= 50));
          assert.ok(ratio(l.color, under ? under.color : sl.bg) >= 2.4, `${t.id}: "${l.text}" okunur`);
        }
      }
    }
  } finally { await s.stop(); }
});
