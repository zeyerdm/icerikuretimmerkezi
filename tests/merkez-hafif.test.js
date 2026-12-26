// 11.29 Yönetim Merkezi'nin hafif verisi: tam veriyle aynı sayılar, küçük yanıt, doğru sıralama; denetim aynı uyarıları verir
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { startServer } from './helpers.js';
import { openDb } from '../server/db.js';
import { isLate, planShort } from '../public/js/rules.js';
import { badges } from '../public/js/badges.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }
const DAY = 864e5;
const iso = t => new Date(t).toISOString();
const day0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const week0 = () => { const d = day0(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; };
const url = () => `/api/center?week=${week0().toISOString()}&day=${day0().toISOString()}&tz=${-day0().getTimezoneOffset()}`;
const file = s => path.join(s.dataDir, fs.readdirSync(s.dataDir).find(f => f.endsWith('.db')));

test('sayılar tam veriyle aynı: geciken, onay, plan, boş hafta, üretim, rozet; yanıt içerik sayısıyla büyümez', async () => {
  const s = await startServer({ queueAutostart: false });
  try {
    const ids = [];
    for (const name of ['Ada', 'Bora', 'Cem', 'Boş marka']) ids.push((await s.request('POST', '/api/brands', { name })).data.brand.id);
    const db = new DatabaseSync(file(s)); db.exec('BEGIN');
    const q = db.prepare("INSERT INTO contents (id, brand_id, title, type, status, scheduled_at, completed_at, created_at, updated_at) VALUES (?,?,?,'post',?,?,?,?,?)");
    const now = Date.now();
    for (let i = 0; i < 3000; i++) {
      const at = i % 11 === 0 ? null : iso(now + ((i * 7) % 160 - 130) * DAY + (i % 24) * 36e5 + 1234);
      const st = ['tamamlandi', 'taslak', 'yayinlandi', 'onay', 'hazirlaniyor'][i % 5];
      const made = iso(now - ((i * 3) % 20) * DAY);
      q.run('c' + i, ids[i % 3], `İçerik ${i}`, st, at, st === 'yayinlandi' || (st === 'tamamlandi' && i % 2) ? made : null, made, made);
    }
    const idea = db.prepare("INSERT INTO ideas (id, brand_id, title, category, created_at) VALUES (?,?,?,'genel',?)");
    for (let i = 0; i < 30; i++) idea.run('f' + i, ids[0], 'Fikir ' + i, iso(now - i * DAY));
    db.exec('COMMIT'); db.close();

    const [{ data: full }, light] = await Promise.all([s.request('GET', '/api/dashboard'), s.request('GET', url())]);
    const d = light.data; const at = Date.parse(d.now);
    assert.equal(light.status, 200);
    const w = +week0(); const within = (v, a, z) => Boolean(v) && Date.parse(v) >= a && Date.parse(v) < z;
    for (const b of d.brands) {
      const own = full.contents.filter(c => c.brandId === b.id);
      const late = own.filter(c => isLate(c, at)); const wait = own.filter(c => c.status === 'onay');
      assert.deepEqual([b.late, b.wait, b.total, b.plan, b.gap],
        [late.length, wait.length, new Set([...late, ...wait]).size, own.filter(c => within(c.scheduledAt, +day0(), +day0() + 7 * DAY)).length, planShort({ weekly: 0, next7: own.filter(c => within(c.scheduledAt, +day0(), +day0() + 7 * DAY)).length, recent30: own.filter(c => Date.parse(c.createdAt) >= at - 30 * DAY).length })], b.name);
      // İlk işler: gecikenler tarih sırasıyla önce; "onay bekleyen" süzgecine de yetecek kadar satır var
      const byDate = (x, y) => Date.parse(x.scheduledAt || 0) - Date.parse(y.scheduledAt || 0);
      const first = b.jobs.slice(0, 5).map(j => j.scheduledAt);
      assert.deepEqual(first, [...late.sort(byDate), ...wait.filter(c => !late.includes(c)).sort(byDate)].slice(0, 5).map(c => c.scheduledAt), b.name);
      assert.ok(b.jobs.filter(j => j.status === 'onay').length >= Math.min(5, b.wait));
      assert.equal(new Set(b.jobs.map(j => j.id)).size, b.jobs.length, 'aynı iş iki kez gelmez');
      for (const [kind, n] of [['', b.total], ['late', b.late], ['wait', b.wait]]) assert.equal((await s.request('GET', `/api/center/jobs?brandId=${b.id}&kind=${kind}`)).data.jobs.length, Math.min(200, n));
    }
    const planned = full.contents.filter(c => within(c.scheduledAt, w, w + 7 * DAY));
    assert.deepEqual(d.week.days, Array.from({ length: 7 }, (_, i) => planned.filter(c => within(c.scheduledAt, w + i * DAY, w + (i + 1) * DAY)).length));
    assert.equal(d.week.scheduledPending, planned.filter(c => !c.done).length);
    assert.equal(d.week.created, [...full.contents, ...full.ideas].filter(x => within(x.createdAt, w, w + 7 * DAY)).length);
    assert.equal(d.week.completed, full.contents.filter(c => within(c.completedAt, w, w + 7 * DAY)).length);
    assert.equal(d.badges.streak, badges({ contents: full.contents, ideas: full.ideas }).streak);
    assert.deepEqual([d.badges.done, d.badges.published, d.badges.ideas], [full.contents.filter(c => c.done).length, full.contents.filter(c => c.status === 'yayinlandi').length, 30]);
    assert.deepEqual(d.upcoming.map(c => c.scheduledAt), full.contents.filter(c => within(c.scheduledAt, +day0(), +day0() + 7 * DAY)).map(c => c.scheduledAt).sort().slice(0, 6));
    assert.ok(JSON.stringify(d).length < 20000, `yanıt küçük: ${JSON.stringify(d).length}`);

    // Marka kartlarının sayıları da aynı
    const cards = (await s.request('GET', '/api/brand-summaries')).data.brands;
    assert.deepEqual(cards, full.brands);
    assert.equal((await s.request('GET', '/api/center')).status, 400);
    assert.equal((await s.request('GET', `/api/center/jobs?brandId=${ids[0]}&kind=x`)).status, 400);
    assert.equal((await s.request('GET', '/api/center/jobs?brandId=yok')).status, 404);
  } finally { await s.stop(); }
});

test('açık görevler ve notlar: biten görev gelmez, en çok 50 satır, sayı tam; en çok 2 not, sabitlenen önce', async () => {
  const s = await startServer({ queueAutostart: false });
  try {
    for (let i = 0; i < 53; i++) await s.request('POST', '/api/tasks', { title: `Görev ${i}` });
    await s.request('POST', '/api/tasks', { title: 'Biten', status: 'tamamlandi' });
    for (const [body, pinned] of [['bir', true], ['iki', false], ['üç', false]]) await s.request('POST', '/api/notes', { body, pinned });
    const { data: d } = await s.request('GET', url());
    assert.deepEqual([d.tasks.length, d.taskCount, d.tasks.some(t => t.done)], [50, 53, false]);
    assert.deepEqual([d.notes.length, d.notes[0].body], [2, 'bir']);
  } finally { await s.stop(); }
});

test('yayın saati hep UTC saklanır: saat dilimi yazılmamış kayıt Türkiye saatidir; eski kayıtlar taşınır', () => {
  const f = path.join(fs.mkdtempSync(path.join(process.env.TEMP || '/tmp', 'zanvas-utc-')), 'app.db');
  const add = (db, id, at) => db.prepare("INSERT INTO contents (id, brand_id, title, type, status, scheduled_at, created_at, updated_at) VALUES (?, 'b', 't', 'post', 'taslak', ?, 'x', 'x')").run(id, at);
  const get = (db, id) => db.prepare('SELECT scheduled_at FROM contents WHERE id = ?').get(id).scheduled_at;
  let db = openDb(f); db.exec('PRAGMA foreign_keys = OFF');
  db.exec('DROP TRIGGER trg_contents_utc_new; DROP TRIGGER trg_contents_utc; DROP INDEX idx_contents_status; DROP TABLE brand_links; DROP TABLE coordinator_commands; DROP TABLE task_deps; ALTER TABLE tasks DROP COLUMN position; PRAGMA user_version = 68');
  add(db, 'eski', '2026-12-10T09:00'); add(db, 'tamam', '2026-12-10T06:00:00.000Z'); add(db, 'tarihsiz', null); db.close();
  db = openDb(f); db.exec('PRAGMA foreign_keys = OFF');
  assert.deepEqual(['eski', 'tamam', 'tarihsiz'].map(x => get(db, x)), ['2026-12-10T06:00:00.000Z', '2026-12-10T06:00:00.000Z', null]);
  add(db, 'yeni', '2026-12-10T09:00:00'); add(db, 'dilimli', '2026-12-10T09:00:00+02:00');
  db.prepare("UPDATE contents SET scheduled_at = '2026-12-11T01:30' WHERE id = 'eski'").run();
  assert.deepEqual(['yeni', 'dilimli', 'eski'].map(x => get(db, x)), ['2026-12-10T06:00:00.000Z', '2026-12-10T07:00:00.000Z', '2026-12-10T22:30:00.000Z']);
  db.close(); fs.rmSync(path.dirname(f), { recursive: true, force: true });
});

test('denetim: onay uyarıları ilk 10 içerikten sonra tek uyarıda toplanır; eski arşiv okunmasa da uyarılar durur', async () => {
  const s = await startServer({ queueAutostart: false });
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Kafe', monthlyGoal: 10 })).data.brand;
    for (let i = 0; i < 13; i++) await s.request('POST', '/api/contents', { brandId: b.id, title: `Onay ${i}`, type: 'post', status: 'onay' });
    await s.request('POST', '/api/contents', { brandId: b.id, title: 'Çok eski', type: 'post', status: 'taslak', scheduledAt: iso(Date.now() - 400 * DAY) });
    const list = (await s.request('GET', `/api/insights?brandId=${b.id}`)).data.insights;
    const wait = list.filter(i => i.kind === 'onay_bekliyor');
    assert.equal(wait.length, 11);
    assert.equal(wait.filter(i => i.title === '3 içerik daha onay bekliyor').length, 1);
    assert.match(list.find(i => i.kind === 'geciken_icerik').text, /Çok eski/);
  } finally { await s.stop(); }
});

test('arayüz: Yönetim Merkezi tam veriyi istemez; "daha göster" ve onaydan sonra sayılar sunucudan tazelenir', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer({ queueAutostart: false });
  const browser = await chromium.launch();
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Kafe' })).data.brand;
    for (let i = 0; i < 9; i++) await s.request('POST', '/api/contents', { brandId: b.id, title: `İş ${i}.`, type: 'reels', status: i < 6 ? 'onay' : 'taslak', scheduledAt: iso(Date.now() - (20 - i) * DAY) });
    const page = await browser.newPage({ viewport: { width: 1400, height: 950 } }); page.setDefaultTimeout(8000);
    const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', x => x.accept());
    const asked = []; page.on('request', r => asked.push(new URL(r.url()).pathname));
    await page.goto(`${s.base}/#/`);
    const rows = page.locator('.dk-row'); await rows.first().waitFor();
    assert.equal(await rows.count(), 5);
    await page.getByRole('button', { name: '4 iş daha göster' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.dk-row').length === 9);
    // Onaylanan iş geciken listesinde kalır (üretimi bekler) ama artık onay beklemez
    await page.locator('.dk-row', { hasText: 'İş 0.' }).getByRole('button', { name: /^Onayla/ }).click();
    await page.waitForFunction(() => document.querySelector('.cx-stat.wait b').textContent === '5');
    assert.equal(await rows.count(), 9, 'uzatılan liste uzun kalır');
    assert.match(await page.locator('.dk-row', { hasText: 'İş 0.' }).innerText(), /üretimi bekliyor/);
    await page.locator('.dk-row', { hasText: 'İş 0.' }).getByRole('button', { name: /Üretim tamam/ }).click();
    await page.waitForFunction(() => document.querySelector('.cx-stat.late b').textContent === '8');
    assert.equal(await page.locator('#w-count').innerText(), '8');
    await page.locator('.cx-stat.wait').click();
    await page.waitForFunction(() => document.querySelectorAll('.dk-row').length === 5);
    assert.equal(asked.includes('/api/dashboard'), false);
    await page.goto(`${s.base}/#/markalar`); await page.locator('.brand-grid').waitFor();
    assert.equal(asked.includes('/api/dashboard'), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});
