// Dijital ofis: beş kişinin durumu yalnız gerçek kayıtlardan gelir; çizimler hazır dosyadır, alanın yüksekliği değişmez
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';
import { youStatus, planStatus, planNote, youNote, scoutStatus, makerStatus, makerNote, taskRole, pictureOf, STATES } from '../public/js/office.js';
import { localDay, planShort } from '../public/js/rules.js';

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* arayüz testi atlanır */ }
const iso = d => new Date(Date.now() + d * 864e5).toISOString();
const since = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const open = s => new DatabaseSync(path.join(s.dataDir, fs.readdirSync(s.dataDir).find(f => f.endsWith('.db'))));
const office = async s => (await s.request('GET', `/api/office?since=${encodeURIComponent(since())}`)).data;

test('durum ve yazı sayılardan gelir; iş yoksa dinleniyor, hata çizimi değiştirmez; her çizimin dosyası var', () => {
  const d = x => ({ commands: [], lateCount: 0, todayCount: 0, taskCount: 0, ...x });
  assert.deepEqual([youStatus(0).text, youStatus(3).text, youStatus(3).state], ['Bekleyen iş yok', '3 iş bekliyor', 'bekliyor']);
  assert.deepEqual([null, d(), d({ taskCount: 2 }), d({ todayCount: 1, taskCount: 2 }), d({ lateCount: 1, todayCount: 1 }), d({ commands: [1], lateCount: 1 })].map(x => planStatus(x).text), ['Dinleniyor', 'Dinleniyor', '2 açık görev', 'Bugün 1 görev', '1 görev gecikti', '1 komut yarım']);
  assert.deepEqual([planStatus(d({ taskCount: 2 })).state, planStatus(d({ lateCount: 1 })).state, planStatus(d(), true).state], ['dinleniyor', 'bekliyor', 'calisiyor']);
  assert.match(planNote(null), /alınamadı/); assert.match(youNote({ jobs: 2, late: 1, wait: 1 }), /1 geciken içerik ve 1 onay/);
  assert.deepEqual([null, { scanning: true, pending: 2 }, { pending: 2 }, { failed: 1 }].map(r => scoutStatus(r).state), ['dinleniyor', 'calisiyor', 'bekliyor', 'dinleniyor']);
  assert.match(scoutStatus({ failed: 1 }).error, /1 kaynak açılmadı/);
  const q = { working: 0, waiting: 0, permit: 0, failed: 0 };
  assert.deepEqual([{ queue: q }, { queue: { ...q, working: 2 }, approve: 1 }, { queue: q, approve: 1 }, { queue: { ...q, permit: 3 } }, { queue: { ...q, failed: 1 } }].map(r => { const x = makerStatus(r, 'tasarimci'); return [x.state, x.text, Boolean(x.error)]; }),
    [['dinleniyor', 'Dinleniyor', false], ['calisiyor', '2 iş üretiyor', false], ['bekliyor', '1 tasarım onayda', false], ['bekliyor', '3 izin bekliyor', false], ['dinleniyor', 'Dinleniyor', true]]);
  assert.match(makerNote({ queue: q }, 'yazar', true), /Yazar: dinleniyor\. Yapay zekâ kapalı/);
  assert.deepEqual(['Kapakları tasarla', 'Bülten metnini yaz', 'Müşteriyi ara', 'Görsel seç'].map(taskRole), ['tasarimci', 'yazar', '', 'tasarimci']);
  for (const id of ['sen', 'koordinator', 'fikirci', 'yazar', 'tasarimci']) for (const st of Object.keys(STATES)) assert.ok(fs.existsSync(path.join('public', pictureOf(id, st))), `${id} ${st}`);
});

test('plan eksiği: hedef varsa haftalık paya, yoksa son üretime bakılır; hedefi ve üretimi olmayan marka eksik sayılmaz', async () => {
  assert.deepEqual([[3, 2, 9], [3, 3, 0], [0, 0, 1], [0, 1, 1], [0, 0, 0]].map(([weekly, next7, recent30]) => planShort({ weekly, next7, recent30 })), [true, false, true, false, false]);
  const s = await startServer({ queueAutostart: false });
  try {
    const [a, b] = await Promise.all(['Hedefli', 'Yeni'].map(async name => (await s.request('POST', '/api/brands', { name })).data.brand));
    await s.request('PATCH', `/api/brands/${a.id}`, { monthlyGoal: 13 });
    for (const n of [1, 6, 8]) await s.request('POST', '/api/contents', { brandId: a.id, title: `Post ${n}`, type: 'post', scheduledAt: iso(n) });
    const day = since(); const c = (await s.request('GET', `/api/center?week=${day}&day=${day}&tz=${-new Date().getTimezoneOffset()}`)).data.brands;
    assert.deepEqual(['Hedefli', 'Yeni'].map(n => { const x = c.find(k => k.name === n); return [x.plan, x.gap]; }), [[2, true], [0, false]]);
    const kinds = async id => (await s.request('GET', `/api/insights?brandId=${id}`)).data.insights.map(i => i.kind);
    assert.ok((await kinds(a.id)).includes('plan_bos')); assert.ok(!(await kinds(b.id)).includes('plan_bos'), 'denetim aynı kuralı kullanır');
  } finally { await s.stop(); }
});

test('Yazar ve Tasarımcı: süren çağrı, onay, eksik, kuyruk ve hata gerçek kayıttan; sonraki başarı hatayı kaldırır', async () => {
  let release; let mode = 'bekle';
  const aiProvider = { label: 'Test', async generate() { if (mode === 'hata') throw new Error('Kota doldu'); if (mode === 'bekle') await new Promise(r => { release = r; }); return { output: 'x' }; } };
  const s = await startServer({ queueAutostart: false, aiProvider });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Ada' })).data.brand;
    let d = await office(s);
    assert.deepEqual([makerStatus(d.yazar, 'yazar').state, makerStatus(d.tasarimci, 'tasarimci').state, scoutStatus(d.fikirci).state], ['dinleniyor', 'dinleniyor', 'dinleniyor']);
    const add = async (title, x) => (await s.request('POST', '/api/contents', { brandId: b.id, title, type: 'post', scheduledAt: iso(2), ...x })).data.content;
    const wait = await add('Metinsiz', { status: 'onay' }); await add('Metinli', { caption: 'Açıklama' }); await add('Uzak', { scheduledAt: iso(12) }); await add('Tarihsiz', { scheduledAt: null });
    await add('Geçmiş', { scheduledAt: iso(-1) }); await add('Yayında', { status: 'yayinlandi' });
    d = await office(s);
    assert.deepEqual([d.yazar.approve, d.yazar.missing.items.map(x => x.title), d.tasarimci.missing.count, d.tasarimci.approve], [1, ['Metinsiz'], 2, 0]);
    // Süren çağrı yalnız sürdüğü sürece görünür
    const going = s.request('POST', `/api/contents/${wait.id}/write`, { field: 'caption', confirmCost: true });
    for (let i = 0; i < 100 && !release; i++) await new Promise(r => setTimeout(r, 20));
    assert.ok(release, 'çağrı başladı'); assert.equal(makerStatus((await office(s)).yazar, 'yazar').state, 'calisiyor');
    release(); await going; mode = 'hata';
    assert.equal((await office(s)).yazar.writing, false);
    // Hata kaydı görünür, sonraki başarılı kayıt kaldırır
    const db = open(s); const log = (ok, at) => db.prepare("INSERT INTO ai_usage (id, created_at, provider, model, task, ok, error) VALUES (?, ?, 'fake', 'test', 'yazim', ?, ?)").run(`k${at}`, new Date(Date.now() + at).toISOString(), ok, ok ? '' : 'Kota doldu');
    log(0, 1000); assert.equal((await office(s)).yazar.error, 'Kota doldu'); log(1, 2000); assert.equal((await office(s)).yazar.error, '');
    const job = (id, status, error, options = '{}') => db.prepare("INSERT INTO gen_jobs (id, brand_id, batch_id, idea_id, options, status, error, created_at, updated_at) VALUES (?, ?, 'x', 'f', ?, ?, ?, ?, ?)").run(id, b.id, options, status, error, iso(0), iso(0));
    job('1', 'isleniyor', ''); job('2', 'bekliyor', ''); job('3', 'hata', 'Olmadı'); job('4', 'durduruldu', 'Yapay zekâ izni bekliyor; devam ettirince sorulur.'); job('5', 'isleniyor', '', '{"type":"reels"}');
    db.close(); d = await office(s);
    assert.deepEqual(['working', 'waiting', 'failed', 'permit'].map(k => d.tasarimci.queue[k]), [1, 1, 1, 1]); assert.equal(d.yazar.queue.working, 1);
    assert.equal((await s.request('GET', '/api/office')).status, 400);
  } finally { await s.stop(); }
});

test('arayüz: beş kişi eşit boyda; durum değişince yükseklik aynı; ayrıntılar gerçek işleri açar; Koordinatör ayrı şerit değil', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer(); const br = await chromium.launch();
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'DevOrtak' })).data.brand; await s.request('POST', '/api/tasks', { title: 'Rapor metnini yaz', dueDate: localDay() });
    await s.request('POST', '/api/contents', { brandId: b.id, title: 'Uzak plan', type: 'post', scheduledAt: iso(12) });
    const pg = await br.newPage({ viewport: { width: 1200, height: 900 } }); pg.setDefaultTimeout(10000); const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('response', r => { if (/\/img\/ofis\//.test(r.url()) && r.status() >= 400) errs.push(r.url()); });
    await pg.addInitScript(() => localStorage.setItem('ium.tour.done', '1')); await pg.goto(s.base + '/#/');
    const seat = id => pg.locator(`[data-team="${id}"]`); const height = () => pg.locator('#cx-team').evaluate(e => e.offsetHeight);
    await seat('koordinator').filter({ hasText: 'Bugün 1 görev' }).waitFor();
    assert.deepEqual(await pg.locator('.tm b').allInnerTexts(), ['Sen', 'Koordinatör', 'Fikirci', 'Yazar', 'Tasarımcı']); assert.equal(await pg.locator('#kd-day').count(), 0);
    const sizes = await pg.locator('.tm img').evaluateAll(l => l.map(i => `${i.offsetWidth}x${i.offsetHeight}@${i.offsetTop}`)); assert.equal(new Set(sizes).size, 1, sizes.join());
    const h0 = await height(); assert.match(await pg.locator('#w-head').innerText(), /Onay bekleyen ya da geciken içeriğin yok\. 1 markanın önümüzdeki 7 gün için içerik planı eksik/);
    await s.request('POST', '/api/contents', { brandId: b.id, title: 'Duyuru', type: 'post', status: 'onay', scheduledAt: iso(2) });
    await pg.reload(); await seat('yazar').filter({ hasText: '1 metin onayda' }).waitFor();
    assert.match(await seat('yazar').locator('img').getAttribute('src'), /yazar-bekliyor/); assert.equal(await height(), h0);
    await seat('yazar').click(); const panel = pg.locator('#tm-panel'); await panel.getByText('Rapor metnini yaz').waitFor(); await panel.getByRole('button', { name: 'Aç: Duyuru' }).click(); await pg.locator('.modal').waitFor(); await pg.keyboard.press('Escape');
    await seat('sen').click(); await panel.locator('.tm-note', { hasText: 'Karar hep sende' }).waitFor(); await panel.getByRole('button', { name: '1 onayı göster' }).click(); await pg.locator('#bt-chips .chip', { hasText: 'Onay bekleyen' }).waitFor();
    await seat('koordinator').click(); await panel.locator('.tm-note', { hasText: '1 açık görevi izliyor' }).waitFor();
    assert.match(await panel.innerText(), /denetim bulgusu/); assert.doesNotMatch(await panel.innerText(), /Onay bekliyor/, 'tablodaki uyarı burada yinelenmez');
    await pg.locator('[data-crew="komut"]').click(); await pg.locator('#kd-panel').waitFor();
    assert.deepEqual(errs, []);
  } finally { await br.close(); await s.stop(); }
});
