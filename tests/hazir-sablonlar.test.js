// Hazır şablonlar (story, seri, afiş, bülten, kurumsal): marka renginde gelir, yazı kutusuna sığar; fotoğraf yokken gri kutu değil çizim görünür
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';
import { STORY_TEMPLATES } from '../server/services/storyTemplates.js';
import { SERIES_TEMPLATES } from '../server/services/seriesTemplates.js';
import { LEXONOMI_POSTER_TEMPLATES } from '../server/services/lexonomiTemplates.js';
import { NEWSLETTER_TEMPLATES } from '../server/services/newsletterTemplates.js';
import { PRO_TEMPLATES } from '../server/services/proTemplates.js';
import { POST_FORMATS, cleanData } from '../server/services/posts.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }

const ALL = [...STORY_TEMPLATES, ...SERIES_TEMPLATES, ...LEXONOMI_POSTER_TEMPLATES, ...NEWSLETTER_TEMPLATES, ...PRO_TEMPLATES];
const IDS = ALL.map(t => t.id);
const lum = h => { const n = parseInt(h.slice(1), 16); const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const PALETTES = {
  sicak: { primary: '#c8553d', secondary: ['#2f5d62', '#f2b880'], backgrounds: ['#fbf6ef', '#ffffff'], heading: '#1f2a30', body: '#46545b' },
  tekRenk: { primary: '#ffd23f', secondary: [], backgrounds: [], heading: '', body: '' },
  altin: { primary: '#142d3a', secondary: ['#c4a879'], backgrounds: ['#142d3a'], heading: '', body: '' },
  mavi: { primary: '#1d4ed8', secondary: ['#0f172a', '#22d3ee'], backgrounds: ['#ffffff'], heading: '#0f172a', body: '#334155' }
};
const inside = (x, l, cx, cy) => { if (cx < x.x || cx > x.x + x.w || cy < x.y || cy > x.y + x.h) return false; if (x.shape !== 'circle') return true; const dx = (cx - x.x - x.w / 2) / (x.w / 2); const dy = (cy - x.y - x.h / 2) / (x.h / 2); return dx * dx + dy * dy <= 1; };

// Üstüne yazı gelen çizimler: ışınlı rozet ve kalkan
const badge = x => x.type === 'vector' && x.w >= 580 && (/rotate\(22\.5\)/.test(x.svg) || /M12 1\.5 21/.test(x.svg));

test('Hazır şablonlar: 56 şablon, telefonda okunur yazı boyu, sınırlı kutular', () => {
  assert.deepEqual([STORY_TEMPLATES, SERIES_TEMPLATES, LEXONOMI_POSTER_TEMPLATES, NEWSLETTER_TEMPLATES, PRO_TEMPLATES].map(x => x.length), [13, 13, 12, 6, 12]);
  for (const t of ALL) for (const s of t.data.slides) {
    assert.ok(t.data.fresh && s.bgRole, `${t.id}: zemin markadan gelir`);
    const ids = s.layers.map(l => l.id); assert.equal(new Set(ids).size, ids.length, t.id);
    for (const l of s.layers.filter(x => x.type === 'text')) {
      assert.ok(l.size >= (t.kind === 'afis' ? 28 : 30), `${t.id}: "${l.text}" küçük (${l.size})`);
      assert.ok(l.maxH > 0, `${t.id}: "${l.text}" kutusu sınırlı`);
    }
  }
});

test('Hazır şablonlar: renk, okunurluk, sığma ve çizimli fotoğraf yeri', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer({ queueAutostart: false });
  const browser = await chromium.launch();
  try {
    const items = []; const faint = []; let first = null;
    for (const [name, colors] of Object.entries(PALETTES)) {
      const b = (await s.request('POST', '/api/brands', { name: `Marka ${name}` })).data.brand; first ||= b;
      assert.equal((await s.request('PATCH', `/api/brands/${b.id}`, { colors, fonts: { heading: 'Outfit', body: 'Inter' } })).status, 200);
      const list = (await s.request('GET', `/api/brands/${b.id}/shared-templates`)).data.templates.filter(t => IDS.includes(t.id));
      assert.equal(list.length, ALL.length);
      for (const t of list) {
        cleanData(t.data, b.id);
        assert.ok(JSON.stringify(t.data).toLowerCase().includes(colors.primary), `${t.id}: ana renk kullanılır`);
        for (const [i, sl] of t.data.slides.entries()) {
          const at = `${name} ${t.id} ${i + 1}`;
          assert.ok(!sl.layers.some(l => l.text === 'Logo alanı' || ['deco', 'on', 'auto', 'optional', 'ifMissing', 'scene'].some(k => k in l)), `${at}: logo kutusu ve şablon işareti yok`);
          for (const tag of sl.layers.filter(l => l.text === 'Görsel alanı')) { const key = tag.id.slice(0, -1); assert.ok(sl.layers.some(l => l.id === key && l.type === 'shape') && sl.layers.some(l => l.id === `${key}i` && l.type === 'vector' && l.locked), `${at}: fotoğraf yerinde çizim`); }
          sl.layers.forEach((l, k) => {
            if (l.type !== 'text' || l.text === 'Görsel alanı') return;
            const cx = l.x + l.w / 2; const cy = l.y + (l.maxH || l.size) / 2;
            const under = sl.layers.slice(0, k).reverse().find(x => (x.type === 'shape' || badge(x)) && (x.opacity == null || x.opacity >= 50) && !(x.gradient && x.gradient.stops.every(st => st.a != null && st.a < 50)) && inside(badge(x) ? { ...x, shape: 'circle' } : x, l, cx, cy));
            const r = ratio(l.color, under ? under.color : sl.bg);
            if (r < (l.size >= 60 ? 2.4 : 3)) faint.push(`${at}: "${l.text}" ${r.toFixed(2)}`);
          });
        }
        items.push({ brand: { colors, fonts: { heading: 'Outfit', body: 'Inter' } }, n: name, id: t.id, f: POST_FORMATS[t.data.format], slides: t.data.slides });
      }
    }
    assert.deepEqual(faint, [], 'okunmayan yazı');
    const page = await browser.newPage(); await page.goto(`${s.base}/#/`);
    // Düzenleyicinin kendi denetimi (Kontrol) bu şablonlarda yalnız "fotoğraf ekle" der
    const issues = await page.evaluate(async list => { const { checkDesign } = await import('/js/designCheck.js'); return list.flatMap(t => checkDesign({ slides: t.slides }, t.brand, t.f, {}).filter(x => x.level !== 'info' && x.code !== 'missing').map(x => `${t.n} ${t.id} ${x.code} ${x.msg}`)); }, items);
    assert.deepEqual(issues, [], 'tasarım denetimi');
    // Şablonun yazı tipi ve geniş yedek yazı tipi; örnek metin ve iki katı uzunluğu
    for (const wide of [true, false]) {
      const bad = await page.evaluate(async ({ items, wide }) => {
        const m = await import('/js/postCanvas.js'); const ctx = document.createElement('canvas').getContext('2d'); const out = [];
        if (wide) { const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'font'); Object.defineProperty(ctx, 'font', { get() { return d.get.call(this); }, set(v) { d.set.call(this, v.replace(/".*$/, 'Verdana, "DejaVu Sans", sans-serif')); } }); } else for (const it of items) for (const sl of it.slides) await m.resolveImages(sl);
        const news = { 'hs-org': 'Ankara Üniversitesi Hukuk Fakültesi', 'hs-title': 'Öğrenciler hukuk teknolojilerini uygulamalı seminerde yakından tanıdı' };
        for (const it of items) for (const long of [false, true]) it.slides.forEach((sl, i) => {
          const at = `${it.n} ${it.id} ${i + 1} ${long ? 'uzun' : 'örnek'}`; const cols = it.f.cols || 1; const tw = it.f.w / cols; const th = it.f.h / (it.f.rows || 1);
          const boxes = sl.layers.filter(l => l.type === 'text' && l.text !== 'Görsel alanı').map(l => { const l2 = !long ? l : news[l.id] ? { ...l, text: news[l.id] } : ['title', 'body'].includes(l.role) ? { ...l, text: `${l.text} ${l.text}` } : l; const f = m.fitText(ctx, l2); const t = m.textMetrics(ctx, l2); return { x: l.x, y: f.y, w: l.w, h: t.h, l: l2 }; });
          for (const b of boxes) {
            if (b.h > b.l.maxH + 1) out.push(`${at}: "${b.l.text}" taşıyor ${Math.round(b.h)} > ${b.l.maxH}`);
            if (Math.floor((b.x + 1) / tw) !== Math.floor((b.x + b.w - 1) / tw) || Math.floor((b.y + 1) / th) !== Math.floor((b.y + b.h - 1) / th) || b.x < 0 || b.y < 0 || b.x + b.w > it.f.w || b.y + b.h > it.f.h) out.push(`${at}: "${b.l.text}" karesinin dışında`);
          }
          boxes.forEach((a, x) => boxes.slice(x + 1).forEach(b => { if (a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 2 && b.y < a.y + a.h - 2) out.push(`${at}: "${a.l.text}" ile "${b.l.text}" üst üste`); }));
        });
        return out;
      }, { items, wide });
      assert.deepEqual(bad, [], wide ? 'geniş yedek yazı tipi' : 'şablonun yazı tipi');
    }
    // Bölünen karede çizim ve etiket kutusuna bağlı kalır
    const P = `/api/brands/${first.id}`;
    const board = (await s.request('POST', `${P}/shared-templates/hazir-seri-kampanya/use`, { title: 'Kampanya' })).data.post;
    const parts = (await s.request('POST', `${P}/posts/${board.id}/split`)).data.posts; const L2 = parts[1].data.slides[0].layers; const tag = L2.find(l => l.text === 'Görsel alanı');
    assert.ok(tag && L2.some(l => l.id === tag.id.slice(0, -1) && l.type === 'shape') && L2.some(l => l.id === `${tag.id.slice(0, -1)}i` && l.type === 'vector'));
    // Düzenleyicide kutu silinince örnek çizimi ve etiketi de kalkar; ok tuşuyla kayınca birlikte gider
    const story = (await s.request('POST', `${P}/shared-templates/hazir-story-haber-kart/use`, { title: 'Story' })).data.post;
    await page.goto(`${s.base}/#/m/${first.id}/post/${story.id}`); await page.locator('#stage').waitFor();
    const save = () => page.waitForResponse(r => r.request().method() === 'PUT' && r.url().includes(story.id) && r.ok(), { timeout: 15000 });
    const layers = async () => (await s.request('GET', `${P}/posts/${story.id}`)).data.post.data.slides[0].layers;
    const bx = await page.locator('#stage').boundingBox(); const at = (x, y) => [bx.x + x / 1080 * bx.width, bx.y + y / 1920 * bx.height];
    const before = (await layers()).find(l => l.id === 'hs-photo');
    await page.mouse.click(...at(250, 760));
    let done = save(); await page.keyboard.press('ArrowDown'); await done;
    let now = await layers(); const box = now.find(l => l.id === 'hs-photo'); const art = now.find(l => l.id === 'hs-photoi');
    assert.ok(box.y !== before.y && art.y === box.y && art.x === box.x, 'çizim kutuyla kayar');
    done = save(); await page.keyboard.press('Delete'); await done; now = await layers();
    assert.ok(!now.some(l => String(l.id).startsWith('hs-photo')), 'kutu silinince çizim ve etiket de kalkar');
  } finally { await browser.close(); await s.stop(); }
});
