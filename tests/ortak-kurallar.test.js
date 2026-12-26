// 11.28 Ortak kurallar: tamamlanma (onay + güncel sürüm), gecikme, haftalık hedef ve kural tabanlı denetim her yerde aynı
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { startServer, fakeProvider } from './helpers.js';
import { openDb } from '../server/db.js';
import { weeklyGoal, isLate, isTaskLate, isDone, stageOf, inNext7, serverDay, serverDayStart } from '../public/js/rules.js';

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* playwright yoksa atlanır */ }
const DAY = 86400000;
const at = n => new Date(Date.now() + n * DAY).toISOString();
const slides = (...t) => t.map((x, i) => ({ bg: '#ffffff', layers: [{ id: `k${i}`, type: 'text', x: 100, y: 100, w: 600, text: x, size: 60, color: '#111111', font: 'Inter', weight: 700, align: 'left', role: 'text' }] }));

test('11.28 kurallar: haftalık hedef, gecikme, tamamlanma ve gün hesabı', () => {
  assert.deepEqual([0, null, 1, 4, 10, 12, 13, 30, 60].map(weeklyGoal), [0, 0, 1, 1, 3, 3, 4, 7, 14]);
  assert.equal(isDone('tamamlandi', null), false); assert.equal(isDone('tamamlandi', at(0)), true); assert.equal(isDone('yayinlandi', null), true); assert.equal(isDone('onay', at(0)), false);
  assert.equal(isLate({ done: false, scheduledAt: at(-0.01) }), true); assert.equal(isLate({ done: true, scheduledAt: at(-5) }), false);
  assert.equal(isLate({ done: false, scheduledAt: at(1) }), false); assert.equal(isLate({ done: false, scheduledAt: null }), false);
  assert.equal(isTaskLate({ dueDate: '2026-01-01' }, '2026-01-01'), false, 'son günü bugün olan görev gecikmiş değildir'); assert.equal(isTaskLate({ dueDate: '2026-01-01' }, '2026-01-02'), true);
  assert.equal(stageOf({ status: 'tamamlandi', completedAt: null, hasDesign: true, reopened: false }), 'indir'); assert.equal(stageOf({ status: 'onay', hasDesign: true }), '');
  // Sunucu UTC'de çalışsa da gün Türkiye saatine göredir
  const t = Date.parse('2026-03-01T22:30:00Z');
  assert.equal(serverDay(t), '2026-03-02'); assert.equal(serverDayStart(t), Date.parse('2026-03-01T21:00:00Z'));
  assert.equal(inNext7('2026-03-01T21:00:00Z', serverDayStart(t)), true); assert.equal(inNext7('2026-03-08T21:00:00Z', serverDayStart(t)), false); assert.equal(inNext7(null, 0), false);
});

test('11.28 tamamlanma: onay ve güncel sürüm birlikte aranır; değişen tasarım üretimi yeniden açar, yayın doğrulaması istenmez', async () => {
  const s = await startServer();
  try {
    const call = async (m, p, b) => { const r = await s.request(m, p, b); return Object.assign(r.data || {}, { http: r.status }); };
    const b = (await call('POST', '/api/brands', { name: 'Kafe' })).brand;
    const P = `/api/brands/${b.id}/posts`;
    const post = (await call('POST', P, { blank: true, title: 'Menü' })).post;
    const save = (...t) => call('PUT', `${P}/${post.id}`, { data: { format: '4:5', caption: '', hashtags: [], slides: slides(...t) } });
    await save('Bir', 'İki');
    const c = (await call('POST', `${P}/${post.id}/schedule`, { scheduledAt: at(-1) })).content;
    const get = async id => (await call('GET', `/api/contents/${id}`)).content;
    const patch = (id, body) => call('PATCH', `/api/contents/${id}`, body);
    const zip = pages => call('POST', `${P}/${post.id}/exports`, pages ? { kind: 'png', pages } : { kind: 'zip' });
    // Aynı sayı her yerde: pano, süzgeç, marka özeti, uyarı
    const late = async () => {
      const d = await call('GET', `/api/dashboard?brandId=${b.id}`);
      const open = (await call('GET', `/api/contents?brandId=${b.id}&open=1&to=${encodeURIComponent(at(0))}`)).contents.length;
      const ins = (await call('GET', `/api/insights?brandId=${b.id}`)).insights.some(i => i.kind === 'geciken_icerik');
      assert.equal(d.brands[0].contentDone, d.contents.filter(x => x.done).length);
      assert.equal(d.contents.filter(x => isLate(x)).length, open); assert.equal(ins, open > 0);
      return open;
    };

    await call('POST', `/api/contents/${c.id}/review`, { action: 'gonder' });
    await call('POST', `/api/contents/${c.id}/review`, { action: 'onayla', force: true });
    let now = await get(c.id);
    assert.deepEqual([now.status, now.done, now.stage, now.statusLabel, now.completedAt], ['tamamlandi', false, 'indir', 'Onaylandı, indirilmeyi bekliyor', null]);
    assert.equal(await late(), 1, 'onaylandı ama indirilmedi: gecikir');
    assert.equal((await patch(c.id, { produced: true })).http, 400, 'tasarımlı içerik elle tamamlanmaz');

    // Tek sayfa yetmez; bütün sayfalar inince tamam ve gecikme kalkar
    const keys = (await call('GET', `${P}/${post.id}/exports`)).state.keys;
    await zip([keys[0]]); assert.equal((await get(c.id)).done, false);
    await zip([keys[1]]); now = await get(c.id);
    assert.deepEqual([now.done, now.stage, now.statusLabel, Boolean(now.completedAt)], [true, '', 'Tamamlandı', true]);
    assert.equal(await late(), 0, 'yayın tarihi geçse de gecikme yok');
    assert.equal((await call('GET', '/api/tasks')).tasks.length, 0, 'yayın doğrulaması için görev açılmaz');

    // Açıklama değişince bir şey olmaz; görünüş değişince üretim yeniden açılır, onay düşmez
    await call('PUT', `${P}/${post.id}`, { title: 'Yeni ad' }); assert.equal((await get(c.id)).done, true);
    await save('Bir', 'Değişti'); now = await get(c.id);
    assert.deepEqual([now.status, now.done, now.stage], ['tamamlandi', false, 'guncelle']); assert.equal(await late(), 1);
    const ins = (await call('GET', `/api/insights?brandId=${b.id}`)).insights;
    assert.ok(ins.some(i => i.kind === 'onay_sonrasi' && i.kindLabel === 'Onaydan sonra değişen tasarım'));
    await patch(c.id, { title: 'Başlık değişti' }); assert.equal((await get(c.id)).stage, 'guncelle', 'başka alan kaydedilince durum değişmez');
    await zip(); assert.equal((await get(c.id)).done, true);
    await call('POST', `/api/contents/${c.id}/review`, { action: 'surum' });
    assert.ok(!(await call('GET', `/api/insights?brandId=${b.id}`)).insights.some(i => i.kind === 'onay_sonrasi'));

    // Yayınlandı: isteğe bağlı; sonradan değişen tasarım yayını geri açmaz
    await patch(c.id, { status: 'yayinlandi' }); await save('Bir', 'Üç'); assert.equal((await get(c.id)).done, true);

    // Önce indirilip sonra onaylanan tasarım beklemeden tamamlanır
    const p2 = (await call('POST', P, { blank: true, title: 'İkinci' })).post;
    await call('POST', `${P}/${p2.id}/exports`, { kind: 'pdf' });
    const c2 = (await call('POST', `${P}/${p2.id}/schedule`, { scheduledAt: at(3) })).content;
    assert.equal((await patch(c2.id, { status: 'tamamlandi' })).content.done, true);

    // Tasarımsız içerik: onaydan sonra tek tık; geri alınabilir; onaysız tamamlanmaz
    const r = (await call('POST', '/api/contents', { brandId: b.id, title: 'Çekim', type: 'reels', scheduledAt: at(2) })).content;
    assert.equal((await patch(r.id, { produced: true })).http, 400);
    await call('POST', `/api/contents/${r.id}/review`, { action: 'gonder' });
    assert.equal((await call('POST', `/api/contents/${r.id}/review`, { action: 'onayla', force: true })).content.stage, 'uretim');
    assert.equal((await patch(r.id, { produced: true })).content.done, true);
    assert.equal((await patch(r.id, { produced: false })).content.stage, 'uretim');
    // Durumu doğrudan "Tamamlandı" seçmek de üretimi bitirir
    const l = (await call('POST', '/api/contents', { brandId: b.id, title: 'Yazı', type: 'linkedin' })).content;
    assert.equal((await patch(l.id, { status: 'tamamlandi' })).content.done, true);
    assert.equal((await patch(l.id, { status: 'hazirlaniyor' })).content.completedAt, null);
    // Geçmişte iki geçiş de görünür
    const t = (await call('GET', `/api/contents/${c.id}/timeline`)).events.map(e => e.note);
    assert.ok(t.some(n => /güncel hâli indirildi/.test(n)) && t.some(n => /indirildikten sonra değişti/.test(n)));
  } finally { await s.stop(); }
});

test('11.28 denetim: tasarımsız plan, çift plan, üretimi bekleyen ve hedefin altındaki marka; asistan aynı sayıyı kayıttan söyler', async () => {
  const ai = fakeProvider(['{}']);
  const s = await startServer({ aiProvider: ai });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Denetim' })).data.brand;
    await s.request('PATCH', `/api/brands/${b.id}`, { monthlyGoal: 30 });
    const add = async (title, type, d, status) => (await s.request('POST', '/api/contents', { brandId: b.id, title, type, status, scheduledAt: at(d) })).data.content;
    const kinds = async () => Object.fromEntries((await s.request('GET', `/api/insights?brandId=${b.id}`)).data.insights.map(i => [i.kind, i]));
    await add('Uzak post', 'post', 12); await add('LinkedIn yazısı', 'linkedin', 3);
    let k = await kinds();
    assert.ok(!k.tasarimsiz && !k.cift_plan && !k.uretim_bekliyor, 'uzak plan ve yazı türü uyarı üretmez');
    assert.match(k.plan_bos.text, /haftada 7 içerik gerekiyor; 6 eksik/);
    await add('Kampanya', 'post', 4); await add(' kampanya ', 'story', 4);
    const w = await add('Onaylı', 'reels', 4, 'onay');
    await s.request('POST', `/api/contents/${w.id}/review`, { action: 'onayla', force: true });
    k = await kinds();
    assert.match(k.tasarimsiz.title, /2 içeriğin tasarımı yok/); assert.equal(k.tasarimsiz.priority, 'orta');
    assert.match(k.cift_plan.title, /^1 içerik/); assert.match(k.uretim_bekliyor.text, /Onaylı\. 1 içerikte "Üretim tamam" bekleniyor/);
    for (const i of Object.values(k)) assert.ok(i.kindLabel && i.action.href, i.kind);
    await add('Yarın', 'post', 0.01); assert.equal((await kinds()).tasarimsiz.priority, 'yuksek');
    // Üç ay önceki bitmemiş iş de gecikmiş sayılır
    await add('Eski iş', 'reels', -90); await add('Biten iş', 'reels', -5, 'tamamlandi');
    const reply = (await s.request('POST', `/api/brands/${b.id}/chat`, { message: 'geciken içerik var mı' }));
    assert.match(JSON.stringify(reply.data), /Tarihi geçmiş 1 içerik/); assert.match((await kinds()).geciken_icerik.title, /^1 içeriğin/);
    assert.equal(ai.calls.length, 0, 'denetim ve yanıt yapay zekâ kullanmaz');
  } finally { await s.stop(); }
});

test('11.28 geçiş: kuraldan önceki "Tamamlandı" kayıtları tamam sayılır, tasarımı değişse de geri açılmaz', async () => {
  const s = await startServer();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ium-kural-'));
  const file = path.join(dir, 'app.db');
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Eski' })).data.brand;
    const post = (await s.request('POST', `/api/brands/${b.id}/posts`, { blank: true, title: 'Eski tasarım' })).data.post;
    const c = (await s.request('POST', `/api/brands/${b.id}/posts/${post.id}/schedule`, { scheduledAt: at(-9) })).data.content;
    // 67. sürüme geri dön: yeni sütunlar, dizinler ve tetikleyici yok
    const live = new DatabaseSync(path.join(s.dataDir, 'app.db')); live.exec(`VACUUM INTO '${file.replace(/\\/g, '/')}'`); live.close();
    const old = new DatabaseSync(file);
    old.exec(`DROP TRIGGER trg_contents_utc_new; DROP TRIGGER trg_contents_utc; DROP INDEX idx_contents_status; DROP TRIGGER trg_posts_design; DROP INDEX idx_contents_post; DROP INDEX idx_contents_recheck;
      ALTER TABLE contents DROP COLUMN done_by; ALTER TABLE contents DROP COLUMN design_changed; ALTER TABLE contents DROP COLUMN recheck;
      UPDATE contents SET status = 'tamamlandi', completed_at = NULL; DROP TABLE brand_links; DROP TABLE coordinator_commands; DROP TABLE task_deps; ALTER TABLE tasks DROP COLUMN position; PRAGMA user_version = 67;`);
    old.close();
    const db = openDb(file);
    const row = () => db.prepare('SELECT * FROM contents WHERE id = ?').get(c.id);
    assert.deepEqual([row().done_by, Boolean(row().completed_at), isDone(row().status, row().completed_at)], ['kayit', true, true]);
    db.close();
    const z = await startServer({ dataDir: dir });
    try {
      const P = `/api/brands/${b.id}/posts/${post.id}`;
      const st = async () => (await z.request('GET', `/api/contents/${c.id}`)).data.content.done;
      assert.equal(await st(), true);
      await z.request('PUT', P, { data: { format: '4:5', caption: '', hashtags: [], slides: slides('A', 'B') } }); assert.equal(await st(), true);
      const { keys } = (await z.request('GET', `${P}/exports`)).data.state;
      await z.request('POST', `${P}/exports`, { kind: 'png', pages: [keys[0]] }); assert.equal(await st(), true, 'tek sayfa indirmek eski kaydı geri açmaz');
    } finally { await z.stop(); }
  } finally { await s.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('11.28 ekran: onay masasında ve içerik penceresinde "Üretim tamam"; geciken sayısı Yönetim Merkezi, Analizler ve özette aynı', { skip: chromium ? false : 'playwright kurulu değil', timeout: 90000 }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Kafe' })).data.brand;
    const add = async (title, type, d, status) => (await s.request('POST', '/api/contents', { brandId: b.id, title, type, status, scheduledAt: at(d) })).data.content;
    const ok = async c => { await s.request('POST', `/api/contents/${c.id}/review`, { action: 'onayla', force: true }); return c; };
    const a = await ok(await add('Onaylı çekim', 'reels', -2, 'onay')); const c = await ok(await add('Bugünkü çekim', 'reels', -0.0005, 'onay'));
    await add('Üç ay önceki', 'reels', -90, 'taslak'); await add('Biten', 'post', -3, 'tamamlandi'); await add('Bekleyen', 'reels', 2, 'onay');
    const post = (await s.request('POST', `/api/brands/${b.id}/posts`, { blank: true, title: 'Afiş' })).data.post;
    const d = (await s.request('POST', `/api/brands/${b.id}/posts/${post.id}/schedule`, { scheduledAt: at(-1) })).data.content;
    await s.request('PATCH', `/api/contents/${d.id}`, { status: 'tamamlandi' });
    const page = await browser.newPage({ viewport: { width: 1400, height: 950 } }); page.setDefaultTimeout(8000);
    const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', x => x.accept());
    await page.goto(`${s.base}/#/`);
    const row = t => page.locator('.dk-row', { hasText: t });
    await row('Onaylı çekim').waitFor();
    assert.match(await row('Onaylı çekim').innerText(), /gecikti · üretimi bekliyor/);
    assert.match(await row('Afiş').innerText(), /indirilmeyi bekliyor/); assert.equal(await row('Afiş').getByRole('button', { name: /Aç ve indir/ }).count(), 1);
    assert.equal(await row('Biten').count(), 0);
    assert.equal(await page.locator('.cx-stat.late b').innerText(), '4');
    assert.match(await page.locator('#daily-slot').innerText(), /4 içeriğin tarihi geçti/);
    if (process.env.EKRAN) await page.screenshot({ path: `${process.env.EKRAN}/k1.png` });
    await row('Onaylı çekim').getByRole('button', { name: /Üretim tamam/ }).click();
    await page.locator('.dk-note', { hasText: 'üretim tamamlandı' }).waitFor(); assert.equal(await row('Onaylı çekim').count(), 0);
    await page.locator('[data-dk="undo"]').click(); await row('Onaylı çekim').waitFor();
    assert.equal((await s.request('GET', `/api/contents/${a.id}`)).data.content.stage, 'uretim');
    // Onayla: tasarımsız içerikte hemen "Üretim tamam" sunulur
    await row('Bekleyen').getByRole('button', { name: /^Onayla/ }).click();
    await page.locator('.dk-snack [data-dk="made"]').click(); await page.locator('.dk-note', { hasText: 'üretim tamamlandı' }).waitFor();

    await page.goto(`${s.base}/#/analizler`);
    const m = t => page.locator('.metric', { hasText: t }).locator('b').innerText();
    await page.locator('.metric', { hasText: 'Geciken içerik' }).waitFor();
    assert.equal(await m('Geciken içerik'), '4'); assert.equal(await m('Yayını doğrulanan'), '0');
    if (process.env.EKRAN) await page.screenshot({ path: `${process.env.EKRAN}/k2.png` });
    await page.goto(`${s.base}/#/m/${b.id}/takvim`);
    await page.locator('[data-item]', { hasText: 'Bugünkü çekim' }).first().click();
    await page.locator('#c-made [data-made]').waitFor();
    const chosen = () => page.locator('#c-status option:checked').innerText(); assert.equal(await chosen(), 'Onaylandı');
    if (process.env.EKRAN) await page.screenshot({ path: `${process.env.EKRAN}/k3.png` });
    await page.locator('#c-made [data-made]').click(); await page.locator('.toast', { hasText: 'Üretim tamamlandı' }).waitFor();
    assert.equal(await page.locator('#c-made [data-made]').count(), 0); assert.equal(await chosen(), 'Tamamlandı');
    assert.equal((await s.request('GET', `/api/contents/${c.id}`)).data.content.done, true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});
