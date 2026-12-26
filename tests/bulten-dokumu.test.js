// Bülten dökümü: haftanın yapılanları sistemden toplanır (içerik, görev, iş listesi, kılavuz, rakamlar, gelecek hafta planı);
// maddeler düzenlenir, çıkarılır, elle eklenir; aylık görünüm haftaları birleştirir; "Bültene aktar" şablonu yapay zekâsız doldurur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';
import { dayOf, mondayOf, weeksOfMonth, weekLabel } from '../server/services/bulletins.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }
const skip = !chromium && 'Playwright yok';
const titles = page => page.$$eval('[data-bd-f="title"]', els => els.map(e => e.value));

const today = dayOf(new Date().toISOString());
const ws = mondayOf(today);
const plusDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

test('tarih yardımcıları: Türkiye günü, pazartesi, ayın haftaları', () => {
  assert.equal(dayOf('2026-12-13T22:30:00.000Z'), '2026-12-14'); // UTC gece yarısından önce, İstanbul'da ertesi gün
  assert.equal(dayOf('2026-12-14T10:00'), '2026-12-14');
  assert.equal(mondayOf('2026-12-20'), '2026-12-14');
  assert.equal(mondayOf('2026-12-14'), '2026-12-14');
  assert.deepEqual(weeksOfMonth('2026-12'), ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
  assert.deepEqual(weeksOfMonth('2027-01'), ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']);
  assert.equal(weekLabel('2026-12-14'), '14–20 Aralık 2026');
  assert.equal(weekLabel('2026-11-30'), '30 Kasım – 6 Aralık 2026');
});

test('haftalık döküm sistemden toplanır, düzenlenir ve elle madde eklenir', async () => {
  const s = await startServer();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Bülten Marka' });
    const bid = brand.id;
    const base = `/api/brands/${bid}/bulletins`;

    // Boş hafta
    let r = await s.request('GET', `${base}/week/${ws}`);
    assert.equal(r.status, 200);
    assert.equal(r.data.digest.weekStart, ws);
    assert.equal(r.data.digest.items.length, 0);
    assert.ok(r.data.cats.haber);

    // Bu hafta tamamlanan içerik, görev, iş listesi maddesi; yeni fikir; gelecek haftaya planlı içerik
    const c = (await s.request('POST', '/api/contents', { brandId: bid, title: 'Kış kampanyası postu', type: 'carousel', status: 'taslak' })).data.content;
    await s.request('PATCH', `/api/contents/${c.id}`, { status: 'yayinlandi', metrics: { reach: 1200, likes: 80 } });
    const t = (await s.request('POST', '/api/tasks', { brandId: bid, title: 'Müşteri sunumu hazırlandı' })).data.task;
    await s.request('PATCH', `/api/tasks/${t.id}`, { status: 'tamamlandi' });
    const { data: { list } } = await s.request('POST', `/api/brands/${bid}/work-lists`, { title: 'SEO', items: [{ action: 'Site haritası yenilendi' }] });
    await s.request('PATCH', `/api/brands/${bid}/work-items/${list.items[0].id}`, { status: 'tamamlandi' });
    await s.request('POST', `/api/brands/${bid}/ideas`, { title: 'Yılbaşı geri sayımı', category: 'eglenceli' });
    const next = plusDays(ws, 9);
    await s.request('POST', '/api/contents', { brandId: bid, title: 'Ocak tanıtım videosu', type: 'reels', status: 'taslak', scheduledAt: `${next}T10:00` });

    r = await s.request('GET', `${base}/week/${ws}`);
    let d = r.data.digest;
    const byRef = ref => d.items.find(i => i.ref === ref);
    assert.ok(byRef(`icerik:${c.id}`), 'tamamlanan içerik');
    assert.equal(byRef(`icerik:${c.id}`).date, today);
    assert.ok(byRef(`gorev:${t.id}`), 'tamamlanan görev');
    assert.ok(byRef(`is:${list.items[0].id}`), 'tamamlanan iş listesi maddesi');
    assert.equal(byRef('rakam:erisim').value, '1.200');
    assert.equal(byRef('rakam:is').value, '2');
    assert.equal(byRef('rakam:fikir').value, '1');
    const plan = d.items.find(i => i.cat === 'plan');
    assert.equal(plan.title, 'Ocak tanıtım videosu');
    assert.equal(plan.date, next);
    assert.equal(d.stats.contents, 1);
    assert.equal(d.stats.tasks, 1);
    assert.equal(d.saved, false);

    // Düzenle: içerik maddesinin başlığı değişir, görev çıkarılır, rakam bültene alınmaz, elle madde eklenir
    const items = d.items
      .filter(i => i.ref !== `gorev:${t.id}`)
      .map(i => i.ref === `icerik:${c.id}` ? { ...i, title: 'Kış kampanyası 3 günde 1.200 kişiye ulaştı', cat: 'basari' } : i.ref === 'rakam:fikir' ? { ...i, include: false } : i);
    items.unshift({ source: 'elle', cat: 'etkinlik', title: 'Fuarda stant açtık', text: 'İstanbul, 3 gün', date: today });
    r = await s.request('PUT', `${base}/week/${ws}`, { title: 'Haftanın *özeti*', note: 'Fuar fotoğrafları eklenecek', items });
    assert.equal(r.status, 200);
    d = r.data.digest;
    assert.equal(d.saved, true);
    assert.equal(d.title, 'Haftanın *özeti*');
    assert.equal(d.items[0].title, 'Fuarda stant açtık');
    assert.equal(d.items[0].source, 'elle');
    assert.equal(byRef(`icerik:${c.id}`).title, 'Kış kampanyası 3 günde 1.200 kişiye ulaştı');
    assert.equal(byRef(`icerik:${c.id}`).edited, true);
    assert.equal(byRef(`gorev:${t.id}`), undefined, 'çıkarılan sistem maddesi geri gelmez');
    assert.equal(byRef('rakam:fikir').include, false);
    assert.equal(d.dismissedCount, 1);

    // Yeni bir iş tamamlanınca sonraki açılışta eklenir; düzenlenmemiş rakam güncel kalır, düzenlenmiş madde korunur
    const t2 = (await s.request('POST', '/api/tasks', { brandId: bid, title: 'Bülten tasarımı onaylandı' })).data.task;
    await s.request('PATCH', `/api/tasks/${t2.id}`, { status: 'tamamlandi' });
    d = (await s.request('GET', `${base}/week/${ws}`)).data.digest;
    assert.ok(byRef(`gorev:${t2.id}`));
    assert.equal(byRef(`gorev:${t2.id}`).fresh, true);
    assert.equal(byRef('rakam:is').value, '3');
    assert.equal(byRef(`icerik:${c.id}`).title, 'Kış kampanyası 3 günde 1.200 kişiye ulaştı');

    // Çıkarılanları geri getir
    d = (await s.request('PUT', `${base}/week/${ws}`, { restore: true })).data.digest;
    assert.ok(byRef(`gorev:${t.id}`));
    assert.equal(d.dismissedCount, 0);
    assert.equal(d.items[0].title, 'Fuarda stant açtık', 'kayıtlı sıra korunur');

    // Hatalı istekler
    assert.equal((await s.request('GET', `${base}/week/2026-13-40`)).status, 400);
    assert.equal((await s.request('GET', `${base}/month/2026-13`)).status, 400);
    assert.equal((await s.request('PUT', `${base}/week/${ws}`, { items: 'x' })).status, 400);

    // Aylık görünüm: haftalar ve toplam sayılar
    const month = (await s.request('GET', `${base}/month/${plusDays(ws, 3).slice(0, 7)}`)).data.month;
    assert.ok(month.weeks.some(w => w.weekStart === ws));
    assert.equal(month.stats.tasks, 2);

    // Bültene aktar: şablon dökümle dolar (yapay zekâ yok)
    r = await s.request('POST', `${base}/to-post`, { period: 'hafta', key: ws, templateId: 'hazir-bulten-haftalik' });
    assert.equal(r.status, 201);
    assert.ok(r.data.filled > 5);
    const post = (await s.request('GET', `/api/brands/${bid}/posts/${r.data.post.id}`)).data.post;
    const layers = post.data.slides.flatMap(sl => sl.layers);
    const txt = id => (layers.find(l => l.id === id) || {}).text;
    assert.equal(txt('hw-cover'), 'Haftanın *özeti*');
    assert.equal(txt('hw-n1t'), 'Fuarda stant açtık');
    assert.equal(txt('hw-n1b'), 'İstanbul, 3 gün');
    assert.equal(txt('hw-n2t'), 'Kış kampanyası 3 günde 1.200 kişiye ulaştı');
    assert.match(txt('hw-cb'), /Ocak tanıtım videosu/);
    assert.match(post.data.caption, /Fuarda stant açtık/);
    assert.equal(post.model, '');

    r = await s.request('POST', `${base}/to-post`, { period: 'ay', key: month.month, templateId: 'hazir-bulten-ferah-aylik' });
    assert.equal(r.status, 201);
    const p2 = (await s.request('GET', `/api/brands/${bid}/posts/${r.data.post.id}`)).data.post;
    const l2 = p2.data.slides.flatMap(sl => sl.layers);
    assert.equal(l2.find(l => l.id === 'fa-n1t').text, 'Fuarda stant açtık');
    assert.ok(l2.some(l => /^fa-s\dv$/.test(l.id) && l.text === '1.200'));
    // Dökümde karşılığı olmayan rakam satırı kartıyla birlikte kalkar; kalan her kartın yazısı vardır
    const cards = l2.filter(l => /^fa-s\dg$/.test(l.id)).map(l => l.id.slice(0, 5)); const vals = l2.filter(l => /^fa-s\dv$/.test(l.id)).map(l => l.id.slice(0, 5));
    assert.deepEqual(cards, vals);

    assert.equal((await s.request('POST', `${base}/to-post`, { period: 'hafta', key: ws, templateId: 'hazir-bulten-gundem' })).status, 400);
  } finally { await s.stop(); }
});

test('bülten dökümü sayfası: madde ekle, kaydet, bültene aktar', { skip }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Arayüz Marka' });
    const t = (await s.request('POST', '/api/tasks', { brandId: brand.id, title: 'Logo revizyonu bitti' })).data.task;
    await s.request('PATCH', `/api/tasks/${t.id}`, { status: 'tamamlandi' });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${s.base}/#/m/${brand.id}/bulten`);
    await page.waitForSelector('[data-bd-item]');
    assert.ok((await titles(page)).includes('Logo revizyonu bitti'));

    await page.click('[data-bd-add]');
    const row = page.locator('[data-bd-item]').last();
    await row.locator('[data-bd-f="title"]').fill('Yeni ofise taşındık');
    await row.locator('[data-bd-f="cat"]').selectOption('haber');
    await page.click('[data-bd-save]');
    await page.waitForSelector('[data-bd-status]:has-text("Kaydedildi")');
    const saved = (await s.request('GET', `/api/brands/${brand.id}/bulletins/week/${ws}`)).data.digest;
    assert.ok(saved.items.some(i => i.title === 'Yeni ofise taşındık' && i.cat === 'haber' && i.source === 'elle'));

    // Aylık görünüm
    await page.click('[data-bd-mode="ay"]');
    await page.waitForSelector('[data-bd-week]');
    assert.ok((await titles(page)).includes('Logo revizyonu bitti'));
    await page.click('[data-bd-mode="hafta"]');
    await page.waitForSelector('[data-bd-item]');

    // Bültene aktar → tasarım düzenleyicisi açılır
    await page.selectOption('[data-bd-tpl]', 'hazir-bulten-aylik');
    await page.click('[data-bd-export]');
    await page.waitForURL(/\/post/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});
