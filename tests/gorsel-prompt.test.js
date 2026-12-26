// Şablondan görsel prompt (yapay zekâsız) ve prompt türü ayrımı: görsel prompt içeriğin tasarımı sayılmaz, senaryo sayılır
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { startServer, fakeProvider } from './helpers.js';
import { buildVisualPrompt, colorName, templateMeta } from '../server/services/promptTemplates.js';
import { checkPrompt } from '../server/services/promptQuality.js';

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* arayüz testi atlanır */ }
const soon = n => new Date(Date.now() + n * 864e5).toISOString();

test('şablon: her tür ve seçimde kalite kontrolünden geçer', () => {
  const { kinds, options } = templateMeta();
  for (const kind of Object.keys(kinds)) for (const [key, map] of Object.entries(options)) for (const v of Object.keys(map)) {
    const p = buildVisualPrompt({ name: 'X' }, {}, { kind, [key]: v, fields: { konu: 'Kahve' } });
    assert.deepEqual(checkPrompt(kind, p.text, 'tr').missing, [], `${kind} ${key}=${v}`);
    assert.doesNotMatch(p.text, /undefined|\[|#[0-9a-f]{6}|\.\.|(sade arka plan).*\1/i);
  }
  assert.throws(() => buildVisualPrompt({}, {}, { kind: 'reels', fields: { konu: 'x' } }), /Görsel türü/);
  assert.throws(() => buildVisualPrompt({}, {}, { kind: 'post', fields: {} }), /Görsel ne anlatsın/);
  assert.throws(() => buildVisualPrompt({}, {}, { kind: 'post', fields: { konu: 'x' }, isik: 'yok' }), /Işık/);
});

test('şablon: marka bilgisi girer, kullanıcının seçimi önce gelir, eksik olan söylenir', () => {
  assert.deepEqual(['#4f46e5', '#b4532a', '#0b1020', '#fff1e6', '#9b1c31', '#ffffff', '#111111'].map(colorName), ['mavi', 'kiremit', 'lacivert', 'krem', 'bordo', 'beyaz', 'siyah']);
  const brand = { sector: 'Kafe', audience: 'Üniversite öğrencileri. Uzun açıklama burada.', colors: { primary: '#4f46e5', secondary: ['#b4532a'] } };
  const idt = { lighting: 'altin', colors: 'baskin', mood: ['samimi', 'sakin'], places: ['kafe içi'], avoid: ['alkol'], noRealPeople: true };
  const p = buildVisualPrompt(brand, idt, { kind: 'post', fields: { konu: 'Vize haftası.  ' } });
  for (const t of ['Sektör: Kafe.', 'Konu: Vize haftası.', 'Hedef kitle: Üniversite öğrencileri.', 'kafe içi', 'altın saat', 'mavi ve kiremit baskın', 'samimi, sakin', 'bulunmasın: alkol', 'ünlü kişi yok']) assert.ok(p.text.includes(t), t);
  assert.doesNotMatch(p.text, /Uzun açıklama/);
  assert.deepEqual(p.defaults, ['Görsel stil', 'Kamera']);
  const mine = buildVisualPrompt(brand, idt, { kind: 'post', isik: 'neon', aspect: '9:16', fields: { konu: 'Gece', ortam: 'sokak' } });
  assert.match(mine.text, /^Dikey 9:16.*sokak.*neon/); assert.doesNotMatch(mine.text, /altın saat|kafe içi/);
});

test('görsel prompt: yapay zekâ çağrılmadan kaydedilir ve içeriğe bağlanır; tasarım beklentisi sürer', async () => {
  let calls = 0; const s = await startServer({ aiProviders: [fakeProvider(() => { calls++; return { text: '{}' }; })] });
  try {
    const mk = async name => (await s.request('POST', '/api/brands', { name })).data.brand;
    const b = await mk('DevOrtak'); const other = await mk('Lexonomi'); const at = `/api/brands/${b.id}`;
    const add = async (title, type = 'post', brandId = b.id) => (await s.request('POST', '/api/contents', { title, type, brandId, scheduledAt: soon(2) })).data.content;
    const get = async id => (await s.request('GET', `/api/contents/${id}`)).data.content;
    const tpl = (body, path = '') => s.request('POST', `${at}/prompts/template${path}`, { kind: 'post', fields: { konu: 'Kampanya' }, ...body });
    const c = await add('Kampanya postu');
    const pre = await tpl({ contentId: c.id }, '/preview');
    assert.equal(pre.status, 200); assert.equal((await s.request('GET', `${at}/prompts`)).data.prompts.length, 0, 'önizleme kaydetmez');
    const made = await tpl({ contentId: c.id }); assert.equal(made.status, 201);
    const p = made.data.prompt; assert.equal(p.text, pre.data.preview.text); assert.equal(p.role, 'gorsel'); assert.equal(p.model, ''); assert.equal(p.aspect, '4:5');
    assert.equal(p.versions[0].note, 'Şablondan hazırlandı'); assert.equal(p.content.id, c.id);
    assert.deepEqual([(await get(c.id)).promptId, (await get(c.id)).promptRole], [p.id, 'gorsel']);
    // Tasarım yine beklenir ve bağlanabilir; prompt bağı korunur
    assert.equal((await s.request('GET', `/api/contents/${c.id}/design-links`)).data.designable, true);
    const bare = async () => (await s.request('GET', '/api/insights')).data.insights.find(i => i.kind === 'tasarimsiz' && i.brandId === b.id);
    assert.match((await bare()).title, /1 içeriğin/);
    const post = (await s.request('POST', `${at}/posts`, { blank: true, title: 'Tasarım' })).data.post;
    assert.ok(post, 'tasarım açıldı');
    assert.equal((await s.request('PUT', `${at}/posts/${post.id}/plan`, { contentId: c.id })).status, 200);
    assert.deepEqual([(await get(c.id)).postId, (await get(c.id)).promptId], [post.id, p.id]);
    // Senaryo: tasarımın yerine geçer, görsel prompt onun yerini alamaz
    const reel = (await s.request('POST', `${at}/prompts`, { manual: true, kind: 'reels', text: 'Sahne 1' })).data.prompt;
    const rc = (await s.request('POST', `${at}/prompts/${reel.id}/schedule`, { scheduledAt: soon(3) })).data.content;
    assert.equal(rc.promptRole, 'senaryo');
    assert.equal((await s.request('GET', `/api/contents/${rc.id}/design-links`)).data.designable, false);
    const no = await tpl({ contentId: rc.id }); assert.equal(no.status, 400); assert.match(no.data.error.message, /senaryoyla/);
    assert.equal((await s.request('DELETE', `${at}/contents/${rc.id}/prompt`)).status, 400);
    // Başka markanın içeriğine bağlanmaz; hata olunca yarım kayıt kalmaz
    const foreign = await add('Yabancı', 'post', other.id); const before = (await s.request('GET', `${at}/prompts`)).data.prompts.length;
    assert.equal((await tpl({ contentId: foreign.id })).status, 404);
    assert.equal((await s.request('GET', `${at}/prompts`)).data.prompts.length, before);
    // Süzgeç, bağı kaldırma, silinen prompt
    assert.deepEqual((await s.request('GET', `${at}/prompts?role=gorsel`)).data.prompts.map(x => x.id), [p.id]);
    assert.equal((await s.request('DELETE', `${at}/contents/${c.id}/prompt`)).data.content.promptId, null);
    const c2 = await add('Story', 'story'); const p2 = (await tpl({ contentId: c2.id, aspect: '9:16' })).data.prompt;
    const trash = (await s.request('DELETE', `${at}/prompts/${p2.id}`)).headers.get('x-trash-id'); assert.ok(trash); assert.equal((await get(c2.id)).promptId, null);
    await s.request('POST', `/api/trash/${trash}/restore`); assert.equal((await get(c2.id)).promptId, p2.id, 'geri alınınca bağ da döner');
    assert.equal(calls, 0, 'yapay zekâ çağrılmadı');
  } finally { await s.stop(); }
});

test('listede olmayan türdeki taslak (LinkedIn) metin promptu olarak açılır', async () => {
  const s = await startServer();
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'A' })).data.brand;
    const p = (await s.request('POST', `/api/brands/${b.id}/prompts`, { manual: true, kind: 'metin', text: 'x' })).data.prompt;
    const db = new DatabaseSync(path.join(s.dataDir, fs.readdirSync(s.dataDir).find(f => f.endsWith('.db'))));
    db.prepare("UPDATE prompts SET kind = 'linkedin' WHERE id = ?").run(p.id); db.close();
    const r = await s.request('GET', `/api/brands/${b.id}/prompts/${p.id}`); assert.equal(r.status, 200); assert.equal(r.data.prompt.role, 'metin');
  } finally { await s.stop(); }
});

test('arayüz: içerik penceresinden şablona, kaydet, içerikte görsel prompt görünür', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer(); const br = await chromium.launch();
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'DevOrtak', colors: { primary: '#4f46e5' } })).data.brand;
    const c = (await s.request('POST', '/api/contents', { title: 'Kış kampanyası reklamı', type: 'reklam', brandId: b.id, scheduledAt: soon(1) })).data.content;
    const pg = await br.newPage(); pg.setDefaultTimeout(10000); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(s.base + '/#/'); await pg.evaluate(() => localStorage.setItem('ium.tour.done', '1'));
    const openContent = async () => { await pg.goto(`${s.base}/#/m/${b.id}/takvim`); await pg.reload(); await pg.getByText('Kış kampanyası').first().click(); await pg.locator('.modal').waitFor(); };
    await openContent();
    await pg.getByRole('button', { name: 'Görsel prompt hazırla' }).click();
    await pg.locator('.pt-text').waitFor();
    assert.equal(await pg.locator('#pt-konu').inputValue(), 'Kış kampanyası'); assert.equal(await pg.locator('#pt-content').inputValue(), c.id);
    assert.equal(await pg.locator('[data-pt-kind="reklam"]').getAttribute('aria-checked'), 'true');
    await pg.locator('[data-pt-kind="urun"]').click(); assert.equal(await pg.locator('#pt-konu').inputValue(), ''); await pg.locator('[data-pt-kind="reklam"]').click();
    await pg.locator('#pt-fayda').fill('sıcacık his'); await pg.locator('.pt-text', { hasText: 'sıcacık his' }).waitFor();
    await pg.getByRole('button', { name: 'Kaydet ve içeriğe bağla' }).click();
    await pg.locator('#pp-text').waitFor(); assert.match(await pg.locator('#pp-text').inputValue(), /mavi yalnız küçük vurgularda/);
    await openContent(); await pg.locator('.modal', { hasText: 'Bu içeriğin görsel promptu hazır.' }).waitFor();
    await pg.locator('.modal', { hasText: 'Bu içeriğin tasarımı henüz yok.' }).waitFor();
    assert.deepEqual(errs, []);
  } finally { await br.close(); await s.stop(); }
});
