// Dijital ekip şeridi: kullanıcı ve Koordinatör gerçek kayıtlardaki sayıları gösterir
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';
import { youStatus, planStatus, planNote, youNote } from '../public/js/office.js';
import { localDay } from '../public/js/rules.js';

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* arayüz testi atlanır */ }

test('durum yazıları sayılardan gelir; iş yoksa çalışıyor gibi görünmez', () => {
  const d = x => ({ commands: [], lateCount: 0, todayCount: 0, taskCount: 0, ...x });
  assert.deepEqual([youStatus(0), youStatus(3).text], [{ on: false, text: 'Bekleyen iş yok' }, '3 iş seni bekliyor']);
  assert.deepEqual([null, d(), d({ taskCount: 2 }), d({ todayCount: 1, taskCount: 2 }), d({ lateCount: 1, todayCount: 1 }), d({ commands: [1], lateCount: 1 })].map(x => planStatus(x).text), ['Dinleniyor', 'Dinleniyor', '2 açık görev', 'Bugün 1 görev', '1 görev gecikti', '1 komut yarım']);
  assert.equal(planStatus(d({ taskCount: 2 })).on, false); assert.match(planNote(null), /alınamadı/); assert.match(youNote({ jobs: 2, late: 1, wait: 1 }), /1 geciken içerik ve 1 onay/);
});

test('arayüz: şeritte beş kişi; görev eklenince Koordinatör güncellenir, düğmesi paneli açar', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer(); const br = await chromium.launch();
  try {
    await s.request('POST', '/api/brands', { name: 'DevOrtak' }); await s.request('POST', '/api/tasks', { title: 'Rapor', dueDate: localDay() });
    const pg = await br.newPage({ viewport: { width: 1200, height: 900 } }); pg.setDefaultTimeout(10000); const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('response', r => { if (/\/img\/ofis\//.test(r.url()) && r.status() >= 400) errs.push(r.url()); });
    await pg.goto(s.base + '/#/'); await pg.evaluate(() => localStorage.setItem('ium.tour.done', '1')); await pg.reload();
    await pg.locator('[data-team="koordinator"]', { hasText: 'Bugün 1 görev' }).waitFor();
    assert.deepEqual(await pg.locator('.tm b').allInnerTexts(), ['Sen', 'Koordinatör', 'Fikirci', 'Yazar', 'Tasarımcı']);
    await pg.locator('[data-team="sen"]').click(); await pg.locator('.tm-note', { hasText: 'Karar hep sende' }).waitFor();
    await pg.locator('[data-team="koordinator"]').click(); await pg.locator('.tm-note', { hasText: '1 açık görevi izliyor' }).waitFor();
    await pg.locator('[data-crew="komut"]').click(); await pg.locator('#kd-panel').waitFor();
    assert.deepEqual(errs, []);
  } finally { await br.close(); await s.stop(); }
});
