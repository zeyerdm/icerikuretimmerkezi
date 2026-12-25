// 11.27 Yapay zekâ kullanım politikası: tamamen tokensız, kontrollü (varsayılan) ve limitli. Kilit bütün çağrıları kapsar;
// izinsiz çağrı sağlayıcıya hiç ulaşmaz, kuyruktaki işler kaybolmaz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startServer, fakeProvider } from './helpers.js';
import { createAiService } from '../server/services/ai/index.js';
import { costCtx } from '../server/lib/usageCtx.js';

const IDEAS = { ideas: [{ title: 'Yeni fikir', description: 'x' }] };
const start = (provider, o = {}) => startServer(Object.assign({ aiProvider: provider, aiPolicy: null }, o));
const setup = async (provider, o) => {
  const s = await start(provider, o);
  const b = (await s.request('POST', '/api/brands', { name: 'İzinli' })).data.brand;
  const idea = (await s.request('POST', `/api/brands/${b.id}/ideas`, { title: 'Kahve rehberi', category: 'egitici' })).data.idea;
  return { s, b, idea, similar: `/api/brands/${b.id}/ideas/${idea.id}/similar` };
};
const until = async fn => { for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 30)); } assert.fail('beklenen durum oluşmadı'); };

test('11.27 kontrollü (varsayılan): her işlem ayrı izin ister, izinsiz çağrı yapılmaz', async () => {
  const provider = fakeProvider([IDEAS]);
  const { s, b, similar } = await setup(provider);
  try {
    const ov = (await s.request('GET', '/api/ai')).data;
    assert.equal(ov.policy.mode, 'kontrollu');
    assert.equal(ov.policy.background, false);
    let r = await s.request('POST', similar, { count: 1 });
    assert.equal(r.status, 409); assert.equal(r.data.error.code, 'AI_CONFIRM');
    assert.ok(r.data.error.details.what); assert.equal(r.data.error.details.optional, false);
    assert.equal(provider.calls.length, 0);
    // İzin tutar sınırı 0 (sorma) olsa da istenir
    await s.request('PUT', '/api/ai/budget', { confirmUsd: 0 });
    assert.equal((await s.request('POST', similar, { count: 1 })).data.error.code, 'AI_CONFIRM');
    r = await s.request('POST', similar, { count: 1, confirmCost: true });
    assert.ok(r.status < 300, JSON.stringify(r.data)); assert.equal(provider.calls.length, 1);
    assert.equal((await s.request('POST', similar, { count: 1 })).data.error.code, 'AI_CONFIRM', 'izin sonraki işleme taşınmaz');
    // Akışlı istekte de ayrıntı gelir
    const res = await fetch(`${s.base}${similar}?stream=1`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"count":1}' });
    if ((res.headers.get('content-type') || '').includes('event-stream')) assert.match(await res.text(), /AI_CONFIRM.*"details"/);
    // Kendiliğinden başlayan istek kullanıcıya sorulamaz: yapay zekâsız yanıt verir
    r = await s.request('GET', `/api/brands/${b.id}/stock/suggest?ai=1`);
    assert.equal(r.status, 200); assert.equal(r.data.ai, false);
    // Asistan: kayıt açılmadan sorar
    r = await s.request('POST', `/api/brands/${b.id}/chat`, { message: 'Bana kahve hakkında etkileyici bir şey anlat' });
    if (r.status !== 404) { assert.equal(r.data.error.code, 'AI_CONFIRM'); }
    assert.equal(provider.calls.length, 1);
  } finally { await s.stop(); }
});

test('11.27 kurallı yolu olan işlem: soru yutulmaz, "yapay zekâsız devam" çalışır', async () => {
  const provider = fakeProvider([{ items: [{ n: 1, format: 'reels', category: 'egitici' }] }]);
  const { s, b } = await setup(provider);
  try {
    const url = `/api/brands/${b.id}/ideas/bulk`;
    const body = { text: 'Demleme süresi videosu', format: 'otomatik', category: 'otomatik' };
    let r = await s.request('POST', url, body);
    assert.equal(r.status, 409, JSON.stringify(r.data)); assert.equal(r.data.error.details.optional, true);
    assert.equal((await s.request('GET', `/api/brands/${b.id}/ideas`)).data.ideas.length, 1, 'izin beklerken kayıt açılmaz');
    r = await s.request('POST', url, Object.assign({ aiSkip: true }, body));
    assert.ok(r.status < 300); assert.equal(r.data.added.length, 1);
    assert.match(r.data.note, /Yapay zekâ kullanılmadı/);
    assert.equal(provider.calls.length, 0);
    // Marka kurulumu: arka plan işi başlamadan sorulur, yapay zekâsız da biter
    r = await s.request('POST', `/api/brands/${b.id}/onboard/finish`, {});
    assert.equal(r.status, 409); assert.equal(r.data.error.details.optional, true);
    r = await s.request('POST', `/api/brands/${b.id}/onboard/finish`, { aiSkip: true });
    assert.equal(r.status, 200); assert.equal(r.data.state.finished, true); assert.ok(!r.data.state.ai);
    assert.equal(provider.calls.length, 0);
  } finally { await s.stop(); }
});

test('11.27 tamamen tokensız: izin verilse bile hiçbir çağrı sağlayıcıya ulaşmaz', async () => {
  let hits = 0;
  const hit = async () => { hits++; throw new Error('çağrıldı'); };
  const gemini = { id: 'gemini', generate: hit, image: hit, speech: hit, videoStart: hit, listModels: hit };
  const kv = new Map([['ai.gemini.apiKey', 'x'], ['ai.policy', '{"mode":"kapali"}']]);
  const ai = createAiService({ get: k => kv.get(k) || null, set: (k, v) => kv.set(k, v), remove: k => kv.delete(k) }, { providers: { gemini }, allowEnvKeys: false });
  await costCtx.run({ confirmed: true }, async () => {
    const calls = { run: () => ai.run({ prompt: 'a' }), generate: () => ai.generate('a'), runOne: () => ai.runOne('gemini:gemini-flash-latest', { prompt: 'a' }), image: () => ai.image({ prompt: 'a' }),
      speech: () => ai.speech({ text: 'a' }), video: () => ai.videoStart({ prompt: 'a' }), smoke: () => ai.smokeTest(), batch: async () => ai.guardBatch(2), compare: async () => ai.guardCompare(['gemini:gemini-flash-latest'], 'a') };
    for (const [name, fn] of Object.entries(calls)) await assert.rejects(fn, e => e.code === 'AI_KAPALI', name);
  });
  assert.equal(await ai.dailyModelCheck(), null);
  assert.equal(hits, 0);
  assert.equal(ai.status().configured, false); assert.equal(ai.status().connected, true);
});

test('11.27 limitli: aylık sınır zorunlu, işe göre izin, bilinmeyen fiyat ve sınır aşımı durur', async () => {
  const provider = fakeProvider([IDEAS]);
  const { s, b, similar } = await setup(provider);
  try {
    const put = body => s.request('PUT', '/api/ai/policy', body);
    assert.equal((await put({ mode: 'limitli', monthlyUsd: 0 })).status, 400);
    assert.equal((await put({ mode: 'yok' })).status, 400);
    assert.equal((await put({ mode: 'limitli', monthlyUsd: 5, tasks: ['uydurma'] })).status, 400);
    assert.equal((await put({ mode: 'limitli', monthlyUsd: 5, confirmUsd: -1 })).status, 400);
    assert.equal((await s.request('GET', '/api/ai')).data.policy.mode, 'kontrollu', 'hatalı kayıt politikayı değiştirmez');
    assert.equal((await put({ mode: 'limitli', monthlyUsd: 5, confirmUsd: 0.1 })).data.policy.mode, 'limitli');
    assert.ok((await s.request('POST', similar, { count: 1 })).status < 300, 'sınır içinde sorulmaz');
    assert.equal((await s.request('PUT', '/api/ai/budget', { monthlyUsd: 0 })).status, 400, 'sınır sonradan kaldırılamaz');
    assert.equal((await s.request('GET', `/api/brands/${b.id}/stock/suggest?ai=1`)).data.ai, false, 'arka plan kapalı gelir');
    await put({ tasks: ['yazim'] });
    let r = await s.request('POST', similar, { count: 1, confirmCost: true });
    assert.equal(r.status, 403); assert.equal(r.data.error.code, 'AI_IZIN_YOK');
    // Tahmin aylık sınırı aşıyorsa çağrı yapılmaz
    await put({ tasks: ['fikir'], monthlyUsd: 0.05 });
    await s.request('PUT', '/api/ai/prices', { ref: 'fake:test', price: { input: 10, output: 100 } });
    const n = provider.calls.length;
    r = await s.request('POST', similar, { count: 1, confirmCost: true });
    assert.equal(r.status, 402); assert.equal(r.data.error.code, 'AI_BUDGET'); assert.equal(provider.calls.length, n);
  } finally { await s.stop(); }
  // Fiyatı bilinmeyen gerçek model limitli kullanımda da sorulur
  const kv = new Map([['ai.openrouter.apiKey', 'x'], ['ai.policy', '{"mode":"limitli","background":true}']]);
  const openrouter = { id: 'openrouter', generate: async () => assert.fail('çağrılmamalı') };
  const ai = createAiService({ get: k => kv.get(k) || null, set: (k, v) => kv.set(k, v), remove: k => kv.delete(k) }, { providers: { openrouter }, allowEnvKeys: false });
  await costCtx.run({}, () => assert.rejects(() => ai.run({ prompt: 'a', modelRef: 'openrouter:bilinmeyen/model' }), e => e.code === 'AI_CONFIRM' && e.details.estimate === null));
  await assert.rejects(() => ai.run({ prompt: 'a', modelRef: 'openrouter:bilinmeyen/model' }), e => e.code === 'AI_ARKA_PLAN');
});

test('11.27 toplu üretim: süzgeçle de izin istenir; kapanınca iş kaybolmaz, devam ederken çalışır', async () => {
  const provider = fakeProvider([() => { throw new Error('üretim hatası'); }]);
  const { s, b } = await setup(provider);
  try {
    const url = `/api/brands/${b.id}/gen-batches`;
    const jobs = async () => (await s.request('GET', `/api/brands/${b.id}/gen-jobs`)).data.jobs;
    for (const body of [{ category: 'egitici' }, { ideaIds: [(await s.request('GET', `/api/brands/${b.id}/ideas`)).data.ideas[0].id] }]) {
      const r = await s.request('POST', url, body);
      assert.equal(r.status, 409, JSON.stringify(r.data)); assert.equal(r.data.error.code, 'AI_CONFIRM');
    }
    assert.equal((await jobs()).length, 0);
    const r = await s.request('POST', url, { category: 'egitici', confirmCost: true });
    assert.equal(r.status, 201);
    await until(async () => (await jobs())[0].status === 'hata');
    assert.ok(provider.calls.length > 0, 'verilen izin kuyruktaki işe taşınır');
    const n = provider.calls.length;
    await s.request('PUT', '/api/ai/policy', { mode: 'kapali' });
    const retry = await s.request('POST', `/api/brands/${b.id}/gen-jobs/${(await jobs())[0].id}/retry`, {});
    assert.equal(retry.status, 403); assert.equal((await jobs()).length, 1); assert.equal(provider.calls.length, n);
  } finally { await s.stop(); }
});

test('11.27 kuyruk sürerken kapatma: bekleyen işler durur, izinliler sormadan, izinsiz eski kayıtlar sorularak devam eder', async () => {
  let release; const gate = new Promise(r => { release = r; });
  const provider = fakeProvider([async () => { await gate; throw new Error('üretim hatası'); }]);
  const { s, b } = await setup(provider);
  try {
    for (const t of ['Çay kültürü', 'Fırın sırları', 'Bahar menüsü', 'Yaz içecekleri']) await s.request('POST', `/api/brands/${b.id}/ideas`, { title: t, category: 'egitici' });
    const jobs = async () => (await s.request('GET', `/api/brands/${b.id}/gen-jobs`)).data.jobs;
    const url = `/api/brands/${b.id}/gen-batches`;
    const batch = (await s.request('POST', url, { category: 'egitici', confirmCost: true })).data.batchId;
    await until(() => provider.calls.length === 2);
    await s.request('PUT', '/api/ai/policy', { mode: 'kapali' });
    release();
    await until(async () => (await jobs()).every(j => j.status === 'durduruldu'));
    assert.equal((await jobs()).length, 5); assert.equal(provider.calls.length, 2, 'kapandıktan sonra çağrı yok');
    assert.match((await jobs())[0].error, /kapalı/);
    assert.equal((await s.request('POST', `${url}/${batch}/resume`, {})).status, 403);
    await s.request('PUT', '/api/ai/policy', { mode: 'kontrollu' });
    // Politikadan önce kuyruğa alınmış kayıt
    const file = fs.readdirSync(s.dataDir).find(f => /\.(db|sqlite)$/.test(f));
    const db = new DatabaseSync(path.join(s.dataDir, file));
    db.prepare("UPDATE gen_jobs SET options = json_remove(options, '$.izin') WHERE id = ?").run((await jobs())[0].id); db.close();
    const r = await s.request('POST', `${url}/${batch}/resume`, {});
    assert.equal(r.status, 409); assert.equal(r.data.error.code, 'AI_CONFIRM');
    assert.equal(provider.calls.length, 2);
    assert.equal((await s.request('POST', `${url}/${batch}/resume`, { confirmCost: true })).status, 200);
    await until(async () => (await jobs()).every(j => j.status === 'hata'));
    assert.ok(provider.calls.length > 2);
  } finally { release(); await s.stop(); }
});

test('11.27 ekran: izin penceresi, vazgeçme ve kullanım seçeneği', async t => {
  let chromium; try { ({ chromium } = await import('playwright')); } catch { return t.skip('playwright yok'); }
  const provider = fakeProvider([IDEAS]);
  const { s, b, similar } = await setup(provider);
  const browser = await chromium.launch();
  try {
    await s.request('PUT', '/api/profile', { tourDone: true }).catch(() => {});
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${s.base}/#/ai/izin`);
    await page.locator('#policy-form').waitFor();
    assert.ok(await page.locator('[name=mode][value=kontrollu]').isChecked());
    assert.ok(await page.locator('#policy-limits').isHidden());
    const call = () => page.evaluate(async ([bid, id]) => { const { api } = await import('/js/api.js'); return api.similarIdeas(bid, id, { count: 1 }).then(() => 'tamam', e => e.code); }, [b.id, similar.split('/')[5]]);
    let done = call();
    const box = page.locator('dialog.ai-permit');
    await box.waitFor();
    assert.match(await box.innerText(), /Yapay zekâ kullanılsın mı/);
    await page.keyboard.press('Escape');
    assert.equal(await done, 'AI_CANCELLED'); assert.equal(provider.calls.length, 0);
    done = call();
    await box.getByRole('button', { name: 'İzin ver' }).click();
    assert.equal(await done, 'tamam'); assert.equal(provider.calls.length, 1);
    await page.locator('[name=mode][value=limitli]').check();
    await page.locator('#pl-month').fill('5');
    await page.locator('#policy-form [type=submit]').click();
    await page.getByText('Kullanım izni kaydedildi.').waitFor();
    assert.equal((await s.request('GET', '/api/ai')).data.budget.monthlyUsd, 5);
    await page.locator('[name=mode][value=kapali]').check();
    await page.locator('#policy-form [type=submit]').click();
    await page.locator('#topbar').getByText('AI kapalı').waitFor();
    assert.equal(await call(), 'AI_KAPALI'); assert.equal(provider.calls.length, 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});
