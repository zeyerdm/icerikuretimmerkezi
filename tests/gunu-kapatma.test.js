// 11.35 Günü kapatma: özet, somut kayda dayanan "bitmiş olabilir", seçimleri uygulama, değişen liste, geri alma ve ekran
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';
import { addDays } from '../server/services/coordinator/parse.js';
import { localDay } from '../public/js/rules.js';

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* arayüz testi atlanır */ }
const day = localDay(); const tz = -new Date().getTimezoneOffset();

async function setup() {
  const s = await startServer(); const ok = async (...a) => { const r = await s.request(...a); assert.ok(r.status < 300, JSON.stringify(r.data)); return r.data; };
  return { s, ok, brand: async name => (await ok('POST', '/api/brands', { name })).brand, task: async b => (await ok('POST', '/api/tasks', b)).task,
    get: () => ok('GET', `/api/coordinator/day?day=${day}&tz=${tz}`), close: (d, choices) => s.request('POST', '/api/coordinator/day', { day, tz, token: d.token, choices }),
    tasks: async () => Object.fromEntries((await ok('GET', '/api/tasks')).tasks.map(t => [t.title, t])) };
}

test('özet: bugünün ve gecikenlerin açık işleri, marka marka yapılanlar, yarının listesi', async () => {
  const { s, ok, brand, task, get } = await setup();
  try {
    const b = await brand('Lexonomi'); const other = await brand('DevOrtak');
    await task({ title: 'Geciken iş', dueDate: addDays(day, -2) }); await task({ title: 'Bugünkü iş', brandId: b.id, dueDate: day }); await task({ title: 'Sürüyor', status: 'devam' });
    await task({ title: 'Yarınki iş', brandId: other.id, dueDate: addDays(day, 1) }); await task({ title: 'Tarihsiz iş' }); await task({ title: 'Haftaya', dueDate: addDays(day, 6) });
    const done = await task({ title: 'Biten iş', brandId: b.id, dueDate: day }); await ok('PATCH', `/api/tasks/${done.id}`, { status: 'tamamlandi' });
    await ok('POST', '/api/contents', { brandId: b.id, title: 'Sabah postu', type: 'post', scheduledAt: new Date(new Date(`${addDays(day, 1)}T10:00`)).toISOString() });
    const d = await get();
    assert.deepEqual(d.tasks.map(t => t.title).sort(), ['Bugünkü iş', 'Geciken iş', 'Sürüyor']); assert.ok(d.tasks.find(t => t.title === 'Geciken iş').late);
    assert.deepEqual(d.done, [{ brandId: b.id, brandName: 'Lexonomi', items: ['1 görev bitti'] }]);
    assert.deepEqual(d.next.map(x => [x.kind, x.title]), [['icerik', 'Sabah postu'], ['gorev', 'Yarınki iş']]); assert.equal(d.closedAt, null); assert.ok(d.tasks.every(t => !t.proof));
  } finally { await s.stop(); }
});

test('bitmiş olabilir: yalnız aynı markada adı tutan, görevden sonra oluşan kayıt; iş türü de uymalı', async () => {
  const { s, ok, brand, task, get } = await setup();
  try {
    const b = await brand('Zeytin Bayramı'); const other = await brand('DevOrtak');
    const post = async (title, brandId) => (await ok('POST', `/api/brands/${brandId}/posts`, { blank: true, title })).post;
    const early = await post('Bağ bozumu duyurusu', b.id); await ok('POST', `/api/brands/${b.id}/posts/${early.id}/exports`, { kind: 'png' }); await new Promise(r => setTimeout(r, 15));
    for (const [title, brandId] of [['Hasat şenliği postunu tasarla', b.id], ['Hasat şenliği metnini yaz', b.id], ['Hasat şenliği postunu paylaş', b.id], ['Hasat raporu tasarla', b.id], ['Hasat şenliği postunu tasarla', other.id], ['Bağ bozumu duyurusu tasarla', b.id]]) await task({ title, brandId, dueDate: addDays(day, 3) });
    const p = await post('Hasat şenliği', b.id); await ok('POST', `/api/brands/${b.id}/posts/${p.id}/exports`, { kind: 'png' });
    let d = await get(); assert.deepEqual(d.tasks.map(t => [t.title, t.brandId]), [['Hasat şenliği postunu tasarla', b.id]]); assert.match(d.tasks[0].proof, /“Hasat şenliği” tasarımının son hâli dışa aktarıldı \(bugün \d\d\.\d\d\)/);
    // İndirildikten sonra tasarım değişirse kanıt düşer
    await ok('PUT', `/api/brands/${b.id}/posts/${p.id}`, { data: { format: '4:5', caption: '', hashtags: [], slides: [{ bg: '#ff0000', layers: [] }] } });
    d = await get(); assert.deepEqual(d.tasks, []);
  } finally { await s.stop(); }
});

test('kapat: her işe karar gerekir, seçimler birlikte uygulanır, geri alınca eski hâli döner', async () => {
  const { s, ok, task, get, close, tasks } = await setup();
  try {
    const t = {}; for (const [k, title] of Object.entries({ a: 'Metni yaz', b: 'Afişi bas', c: 'Raporu yolla', d: 'Eski iş', e: 'Eski işin devamı', f: 'Sunum' })) t[k] = (await task({ title, dueDate: day, ...(k === 'e' ? { after: [t.d] } : {}) })).id;
    let d = await get(); assert.equal(d.tasks.length, 6);
    const all = { [t.a]: { act: 'bitti' }, [t.b]: { act: 'yarin' }, [t.c]: { act: 'tarih', date: addDays(day, 4) }, [t.d]: { act: 'iptal' }, [t.e]: { act: 'iptal' }, [t.f]: { act: 'birak' } };
    let r = await close(d, { ...all, [t.f]: undefined }); assert.equal(r.status, 400); assert.match(r.data.error.message, /kalan 1 işe karar ver/);
    for (const bad of [{ act: 'uçur' }, { act: 'tarih' }, { act: 'tarih', date: day }, { act: 'tarih', date: '2027-02-31' }, { act: 'constructor' }]) assert.equal((await close(d, { ...all, [t.f]: bad })).status, 400, JSON.stringify(bad));
    assert.ok(Object.values(await tasks()).every(x => !x.done && x.dueDate === day), 'hatalı istekte hiçbir görev değişmez');
    // Liste bu arada değiştiyse eski onay geçmez
    await ok('PATCH', `/api/tasks/${t.f}`, { title: 'Sunumu bitir' }); assert.equal((await close(d, all)).status, 409); d = await get();
    r = await close(d, all); assert.equal(r.status, 200); assert.equal(r.data.summary, 'Gün kapatıldı: 1 görev bitti, 1 görev yarına taşındı, 1 görev açık kaldı, 1 görev başka güne alındı, 2 görev çöp kutusuna gitti');
    let now = await tasks(); assert.deepEqual(Object.keys(now).length, 4); assert.ok(now['Metni yaz'].done); assert.equal(now['Afişi bas'].dueDate, addDays(day, 1)); assert.equal(now['Raporu yolla'].dueDate, addDays(day, 4)); assert.equal(now['Sunumu bitir'].dueDate, day);
    d = await get(); assert.ok(d.closedAt); assert.deepEqual(d.tasks.map(x => x.title), ['Sunumu bitir']);
    const log = (await ok('GET', `/api/coordinator?log=1&day=${day}&tz=${tz}`)).history; assert.deepEqual(log.map(h => [h.kind, h.canUndo]), [['komut', true]], 'günlükte tek satır');
    // Sonradan elle değişen göreve dokunulmaz
    await ok('PATCH', `/api/tasks/${t.c}`, { dueDate: addDays(day, 9) });
    assert.deepEqual(await ok('POST', `/api/coordinator/commands/${r.data.id}/undo`), { undone: 4, kept: 1 });
    now = await tasks(); assert.equal(Object.keys(now).length, 6); assert.ok(!now['Metni yaz'].done); assert.equal(now['Afişi bas'].dueDate, day); assert.equal(now['Raporu yolla'].dueDate, addDays(day, 9)); assert.deepEqual(now['Eski işin devamı'].after.map(x => x.title), ['Eski iş']);
    assert.equal((await get()).closedAt, null);
  } finally { await s.stop(); }
});

test('arayüz: komutla açılır, seçilir, kapatılır, Bitenler sekmesinden geri alınır', { skip: !chromium && 'Playwright yok' }, async () => {
  const { s, brand, task, tasks } = await setup(); const br = await chromium.launch();
  try {
    const b = await brand('Lexonomi'); await task({ title: 'Metni yaz', brandId: b.id, dueDate: day }); await task({ title: 'Sunumu hazırla', dueDate: day }); await task({ title: 'Faturayı kes', dueDate: day });
    const pg = await br.newPage({ viewport: { width: 1300, height: 950 } }); pg.setDefaultTimeout(8000); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(s.base + '/#/'); await pg.evaluate(() => localStorage.setItem('ium.tour.done', '1')); await pg.goto(s.base + '/#/koordinator'); await pg.reload();
    await pg.locator('.kd-work textarea').fill('Günü kapat'); await pg.locator('.kd-work textarea').press('Enter');
    const m = pg.getByRole('dialog'); await m.getByText('3 iş karar bekliyor').waitFor();
    const row = t => m.locator('.dc-row', { hasText: t });
    await row('Metni yaz').getByRole('button', { name: 'Bitti' }).click(); await m.getByRole('button', { name: 'Günü kapat' }).click(); await pg.getByText('Önce kalan 2 işe karar ver.').waitFor(); assert.equal((await tasks())['Metni yaz'].done, false);
    // Pencere kapanıp açılınca seçim durur
    await pg.keyboard.press('Escape'); await pg.locator('[data-k="day"]').click(); await m.getByText('2 iş karar bekliyor').waitFor();
    await row('Faturayı kes').getByRole('button', { name: 'Tarih seç' }).click(); await m.getByText('2 iş karar bekliyor').waitFor(); await row('Faturayı kes').locator('input').fill(addDays(day, 1)); await m.getByText('1 iş karar bekliyor').waitFor(); await m.locator('.dc-next', { hasText: 'Faturayı kes' }).waitFor();
    await row('Sunumu hazırla').getByRole('button', { name: 'Yarına taşı' }).click(); await m.getByText('Hepsi seçildi').waitFor();
    await m.getByRole('button', { name: 'Günü kapat' }).click(); await m.waitFor({ state: 'detached' });
    await pg.getByRole('tab', { name: 'Bitenler' }).click(); await pg.locator('.kd-log', { hasText: 'Gün kapatıldı: 1 görev bitti, 1 görev yarına taşındı, 1 görev başka güne alındı' }).getByRole('button', { name: /Geri al/ }).click();
    await pg.locator('.kd-log.undone').waitFor(); const now = await tasks(); assert.ok(Object.values(now).every(t => !t.done && t.dueDate === day)); assert.deepEqual(errs, []);
  } finally { await br.close(); await s.stop(); }
});
