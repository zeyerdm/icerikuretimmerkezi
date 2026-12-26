// Kaydırmalı hazır şablonlar: markanın renklerini alır, uzun metinde taşmaz, maskot/logo yoksa gri kutu bırakmaz
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';
import { CAROUSEL_TEMPLATES } from '../server/services/carouselTemplates.js';
import { cleanData, POST_FORMATS } from '../server/services/posts.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }

const IDS = CAROUSEL_TEMPLATES.map(t => t.id);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const lum = h => { const n = parseInt(h.slice(1), 16); const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const PALETTES = {
  sicak: { primary: '#c8553d', secondary: ['#2f5d62', '#f2b880'], backgrounds: ['#fbf6ef', '#ffffff'], heading: '#1f2a30', body: '#46545b' },
  tekRenk: { primary: '#ffd23f', secondary: [], backgrounds: [], heading: '', body: '' },
  mavi: { primary: '#1d4ed8', secondary: ['#0f172a', '#22d3ee'], backgrounds: ['#ffffff'], heading: '#0f172a', body: '#334155' }
};

test('Kaydırmalı şablonlar: roller, sınırlar ve kısa kimlikler', () => {
  assert.equal(IDS.length, 7);
  for (const t of CAROUSEL_TEMPLATES) {
    assert.equal(t.data.slides.length, 4, t.id);
    for (const s of t.data.slides) {
      const texts = s.layers.filter(l => l.type === 'text');
      assert.equal(texts.filter(l => l.role === 'title').length, 1, `${t.id}: tek başlık`);
      assert.equal(texts.filter(l => l.role === 'body').length + (t.id === 'hazir-kutu-vurgu' && s === t.data.slides[0] ? 1 : 0), 1, `${t.id}: tek açıklama`);
      for (const l of texts.filter(x => ['title', 'body', 'topic', 'speech'].includes(x.role))) assert.ok(l.maxH > 0, `${t.id}: ${l.role} kutusu sınırlı`);
      assert.ok(texts.every(l => l.role !== 'text' || (l.fixed && l.text === '{{BRAND}}')), `${t.id}: konuya özel sabit yazı kalmaz`);
      assert.ok(s.bgRole, `${t.id}: zemin markadan gelir`);
    }
    const ids = t.data.slides.flatMap(s => s.layers.map(l => l.id)); assert.equal(new Set(ids).size, ids.length);
  }
});

test('Kaydırmalı şablonlar: marka rengi, uzun metin, maskot ve yazı kalınlıkları', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer({ queueAutostart: false });
  const browser = await chromium.launch();
  try {
    const themed = {};
    for (const [name, colors] of Object.entries(PALETTES)) {
      const b = (await s.request('POST', '/api/brands', { name: `Marka ${name}` })).data.brand;
      assert.equal((await s.request('PATCH', `/api/brands/${b.id}`, { colors, fonts: { heading: 'Outfit', body: 'Inter' } })).status, 200);
      const get = async () => (await s.request('GET', `/api/brands/${b.id}/shared-templates`)).data.templates.filter(t => IDS.includes(t.id));
      themed[name] = await get();
      for (const t of themed[name]) {
        cleanData(t.data, b.id);
        for (const [i, sl] of t.data.slides.entries()) {
          const at = `${name} ${t.id} ${i + 1}`;
          assert.ok(!sl.layers.some(l => /alanı$/.test(l.text || '') || l.role === 'mascot' || l.role === 'speech'), `${at}: maskotsuz markada yer tutucu yok`);
          assert.ok(!sl.layers.some(l => ['deco', 'on', 'auto', 'optional', 'ifMissing', 'ifHas'].some(k => k in l)), `${at}: şablon işaretleri tasarıma sızmaz`);
          // Yazı ile altındaki dolu şekil ya da zemin arasında yeterli karşıtlık
          sl.layers.forEach((l, k) => {
            if (l.type !== 'text') return;
            const cx = l.x + l.w / 2; const cy = l.y + (l.maxH || l.size) / 2;
            const under = sl.layers.slice(0, k).reverse().find(x => x.type === 'shape' && !x.gradient && (x.opacity == null || x.opacity >= 50) && cx >= x.x && cx <= x.x + x.w && cy >= x.y && cy <= x.y + x.h);
            const r = ratio(l.color, under ? under.color : sl.bg);
            assert.ok(r >= (l.size >= 60 ? 2.4 : 3), `${at}: "${l.text}" okunur (${r.toFixed(2)})`);
          });
        }
        assert.ok(JSON.stringify(t.data).toLowerCase().includes(colors.primary), `${t.id}: ana renk kullanılır`);
      }
      if (name === 'sicak') {
        assert.equal((await s.request('POST', `/api/brands/${b.id}/assets?category=mascot&label=Mutlu`, PNG, { 'Content-Type': 'image/png' })).status, 201);
        const dark = (await get()).find(t => t.id === 'hazir-koyu-kart').data.slides[0].layers;
        assert.ok(dark.some(l => l.role === 'mascot' && l.src) && dark.some(l => l.role === 'speech') && dark.some(l => l.role === 'bubble'), 'maskot varsa balonuyla gelir');
      }
    }
    const page = await browser.newPage();
    await page.goto(`${s.base}/#/`);
    const list = Object.entries(themed).flatMap(([n, ts]) => ts.map(t => ({ n, id: t.id, f: POST_FORMATS[t.data.format], slides: t.data.slides })));
    // İki ölçüm: geniş yedek yazı tipi (yazı tipi yüklenemezse; Linux'taki yedek de bu genişlikte) ve şablonun kendi yazı tipi
    for (const wide of [true, false]) {
    const bad = await page.evaluate(async ({ items, wide }) => {
      const m = await import('/js/postCanvas.js'); const ctx = document.createElement('canvas').getContext('2d'); const out = [];
      if (wide) { const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'font'); Object.defineProperty(ctx, 'font', { get() { return d.get.call(this); }, set(v) { d.set.call(this, v.replace(/".*$/, 'Verdana, "DejaVu Sans", sans-serif')); } }); } else for (const it of items) for (const sl of it.slides) await m.resolveImages(sl);
      const LONG = { title: 'Sosyal medyada takipçi değil güven *kazandıran* hesaplar ne yapıyor', topic: 'Sosyal medya yönetimi ve içerik planı', cta: 'Kaydırarak incele →', num: '12', page: '/ 12' };
      const MID = 'Her gün paylaşmak yerine haftada üç kez, aynı saatte ve tek bir konuya odaklanan içerik yayınla. Yorumlara ilk saat içinde yanıt ver; insanlar bunu fark eder.';
      const box = l => { const t = m.textMetrics(ctx, l); const f = m.fitText(ctx, l); return { x: l.x, y: f.y, w: l.w, h: t.h, l }; };
      for (const it of items) for (const long of [false, true]) it.slides.forEach((sl, i) => {
        const last = i === it.slides.length - 1;
        const texts = sl.layers.filter(l => l.type === 'text').map(l => (!long ? l : { ...l, text: l.role === 'body' ? (i === 0 || last ? 'Kaydet, ekibinle paylaş ve bu hafta dene.' : MID) : l.role === 'cta' && last ? 'Kaydet, lazım olur!' : LONG[l.role] || l.text }));
        const boxes = texts.map(box); const at = `${it.n} ${it.id} ${i + 1} ${long ? 'uzun' : 'örnek'}`;
        for (const b of boxes) {
          if (b.l.maxH && b.h > b.l.maxH + 1) out.push(`${at}: ${b.l.role} taşıyor ${Math.round(b.h)} > ${b.l.maxH}`);
          if (b.x < 0 || b.y < 0 || b.x + b.w > it.f.w || b.y + b.h > it.f.h) out.push(`${at}: ${b.l.role} sayfa dışında`);
        }
        boxes.forEach((a, x) => boxes.slice(x + 1).forEach(b => { if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h - 2 && b.y < a.y + a.h - 2) out.push(`${at}: ${a.l.role} ile ${b.l.role} üst üste`); }));
      });
      return out;
    }, { items: list, wide });
    assert.deepEqual(bad, [], wide ? 'geniş yedek yazı tipi' : 'şablonun yazı tipi');
    }
    // Kullanılan bütün kalınlıklar çizimden önce istenir (yoksa ilk görsel yedek yazı tipiyle çıkar)
    const asked = await page.evaluate(async () => {
      const m = await import('/js/postCanvas.js'); const seen = []; const o = document.fonts.load.bind(document.fonts); document.fonts.load = (f, t) => { seen.push(f); return o(f, t); };
      await m.resolveImages({ bg: '#ffffff', layers: [{ type: 'text', text: 'a', font: 'Outfit', weight: 800, size: 40, x: 0, y: 0, w: 200, color: '#000000' }, { type: 'text', text: 'b', font: 'Outfit', weight: 500, size: 40, x: 0, y: 90, w: 200, color: '#000000' }] });
      // Kutusunun tabanına oturan yazı: kısa metin aşağıda, kutuyu dolduran metin yukarıda başlar
      const ctx = document.createElement('canvas').getContext('2d'); const l = { type: 'text', text: 'Kısa', font: 'Arial', weight: 700, size: 50, x: 0, y: 100, w: 500, maxH: 300, lineHeight: 1, vAlign: 'bottom' };
      return { seen, bottom: m.fitText(ctx, l).y, middle: m.fitText(ctx, { ...l, vAlign: 'middle' }).y, top: m.fitText(ctx, { ...l, vAlign: undefined }).y };
    });
    for (const w of [400, 500, 700, 800]) assert.ok(asked.seen.some(f => f.startsWith(`${w} `)), `${w} kalınlık yüklenir: ${asked.seen}`);
    assert.deepEqual([asked.top, asked.middle, asked.bottom], [100, 225, 350]);
  } finally { await browser.close(); await s.stop(); }
});
