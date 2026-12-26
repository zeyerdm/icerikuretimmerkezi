// 11.31 Görev sırası, bağımlılık ve yapıştırılan haftalık planı göreve çevirme; yapay zekâ çağrılmaz
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, fakeProvider } from './helpers.js';
import { parseCommand, addDays, monday } from '../server/services/coordinator/parse.js';
import { parsePlan, looksLikePlan } from '../server/services/coordinator/plan.js';

const brands = ['DevOrtak', 'Lexonomi', 'Zeytin Bayramı'].map(n => ({ id: n, name: n }));
const WED = '2026-12-23';
const plan = (t, today = WED) => parsePlan(t, { brands, today });
const rows = p => p.items.map(i => [i.title, i.brandIds.join('+') || (i.guess ? `?${i.guess.text}` : ''), i.date || i.wd, i.after.join()]);
const day = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();

test('plan: gün ve marka başlıkları, maddeler, yapılmış satırlar, hafta', () => {
  assert.deepEqual(rows(plan("Pazartesi:\n\n* Lexonomi için üç içerik fikri hazırla.\n* DevOrtak için iki prompt oluştur.\n\nSalı:\n* Zeytin Bayramı'nın tasarımlarını tamamla.")),
    [['Üç içerik fikri hazırla', 'Lexonomi', '2026-12-28', ''], ['İki prompt oluştur', 'DevOrtak', '2026-12-28', ''], ['Tasarımlarını tamamla', 'Zeytin Bayramı', '2026-12-29', '']], 'günler geçtiyse gelecek hafta');
  assert.deepEqual(rows(plan('Salı:\n- rapor\nCuma:\n- sunum')).map(r => r[2]), [1, 4], 'belirsiz hafta tahmin edilmez');
  const p = plan('Gelecek haftanın planı\nDevOrtak:\nPzt - metni yaz, sonra görseli tasarla\nPerşembe (31 Aralık)\n1. [ ] teklif\n✅ sunum\nLexonmi:\n**Cuma**: çekim, montaj\nNotlar:\nher cuma rapor');
  assert.deepEqual(rows(p), [['Metni yaz', 'DevOrtak', '2026-12-28', ''], ['Görseli tasarla', 'DevOrtak', '2026-12-28', '0'], ['Teklif', 'DevOrtak', '2026-12-31', ''], ['Çekim, montaj', '?Lexonmi', '2027-01-01', ''], ['Her cuma rapor', '?Lexonmi', '2027-01-01', '']]);
  assert.deepEqual(p.plan, { heads: ['Notlar:'], done: ['✅ sunum'] }); assert.ok(p.items.at(-1).repeat);
  assert.deepEqual(rows(plan('30 Aralık\n- DevOrtak:\n- a işi\n- Lexonomi:\n- b işi\n31 Aralık\n- c işi')), [['A işi', 'DevOrtak', '2026-12-30', ''], ['B işi', 'Lexonomi', '2026-12-30', ''], ['C işi', '', '2026-12-31', '']], 'gün içindeki marka ertesi güne taşmaz');
  assert.deepEqual(['Pazartesi:\nrapor yaz', '- a yaz\n- b yaz'].map(t => looksLikePlan(t, WED)), [true, true]);
  assert.deepEqual(['Sunum bitti\nRapor bitti', '- Sunum bitti\n- Rapor bitti', 'Rapor yaz', 'Pazartesi: rapor yaz'].map(t => looksLikePlan(t, WED)), [false, false, false, false]);
});

test('komutta sıra: yalnız "sonra", "ardından" ve "sırayla" bekletir', () => {
  const after = t => parseCommand(t, { brands, today: WED }).items.map(i => i.after.join());
  assert.deepEqual(after('Metni yaz, sonra görseli tasarla'), ['', '0']);
  assert.deepEqual(after('Önce metni yaz, görseli tasarla ardından onaya gönder'), ['', '', '1']);
  assert.deepEqual(after('Metni yaz ve görseli tasarla'), ['', '']);
  assert.deepEqual(after('Metni yaz, görseli tasarla, raporu gönder, sırayla yap'), ['', '0', '1']);
  assert.deepEqual(after('3 gün sonra müşteriyi ara'), ['']);
  assert.equal(parseCommand('Raporu öne al', { brands, today: WED }).what, 'sira');
});

async function setup(o) {
  const s = await startServer({ queueAutostart: false, ...o });
  const add = async (title, x = {}) => (await s.request('POST', '/api/tasks', { title, ...x })).data.task;
  return { s, add, brand: async name => (await s.request('POST', '/api/brands', { name })).data.brand,
    tasks: async () => (await s.request('GET', '/api/tasks')).data.tasks, over: async (q = '') => (await s.request('GET', `/api/coordinator?day=${day}${q}`)).data,
    say: async (text, x = {}) => (await s.request('POST', '/api/coordinator/commands', { text, day, ...x })).data, step: (c, what, b = {}) => s.request('POST', `/api/coordinator/commands/${c.id}/${what}`, { day, ...b }) };
}

test('bağımlılık: bekler, sırası gelir, halka kurulamaz, çöp kutusundan bağıyla döner', async () => {
  const { s, add, tasks, over } = await setup();
  try {
    const a = await add('A'); const b = await add('B'); const c = await add('C', { after: [a.id, b.id] }); const d = await add('D', { after: [c.id] });
    assert.ok(c.waiting); assert.deepEqual(c.after.map(x => x.title), ['A', 'B']);
    const patch = (t, body) => s.request('PATCH', `/api/tasks/${t.id}`, body);
    for (const [t, after, code] of [[a, [d.id], 400], [a, [a.id], 400], [a, ['yok'], 404], [a, 'x', 400]]) assert.equal((await patch(t, { after, title: 'X' })).status, code);
    assert.equal((await tasks()).find(t => t.id === a.id).title, 'A', 'reddedilen bağ başka alanı da değiştirmez');
    assert.deepEqual((await patch(a, { status: 'tamamlandi' })).data.ready, []);
    assert.deepEqual((await patch(b, { status: 'tamamlandi' })).data.ready.map(x => x.title), ['C']);
    await patch(b, { status: 'yapilacak' });
    let o = await over(); assert.deepEqual(o.tasks.map(t => [t.title, t.no, t.depth]), [['B', 1, 0], ['C', null, 1], ['D', null, 2]]); assert.equal(o.waitCount, 2);
    // Silinen görev beklenmez; geri alınınca bağ da döner
    await s.request('DELETE', `/api/tasks/${c.id}`); assert.equal((await tasks()).find(t => t.id === d.id).waiting, false);
    const bin = async () => (await s.request('GET', '/api/trash')).data.items[0].id;
    await s.request('POST', `/api/trash/${await bin()}/restore`);
    const back = await tasks(); assert.ok(back.find(t => t.id === d.id).waiting); assert.equal(back.find(t => t.id === c.id).after.length, 2);
    // Arada ters yönde bağ kurulduysa geri alma halka oluşturmaz
    await s.request('DELETE', `/api/tasks/${c.id}`); assert.equal((await patch(b, { after: [d.id] })).status, 200);
    assert.equal((await s.request('POST', `/api/trash/${await bin()}/restore`)).status, 200);
    o = await over(); assert.equal(o.tasks.length, 3); assert.ok(o.tasks.some(t => t.no === 1), 'en az bir görev başlanabilir kalır');
  } finally { await s.stop(); }
});

test('sıra: aynı günde elle verilir, öncelikten önce gelir, tarih değişince sıfırlanır; "ikinci görev" ekrandaki numaradır', async () => {
  const { s, add, tasks, say, step } = await setup();
  try {
    const x = await add('X', { dueDate: day, priority: 'yuksek' }); const y = await add('Y', { dueDate: day }); const z = await add('Z', { dueDate: addDays(day, 1) });
    const names = async () => (await tasks()).map(t => t.title).join('');
    const move = (t, body) => s.request('POST', `/api/tasks/${t.id}/move`, body);
    assert.equal(await names(), 'XYZ'); assert.equal((await move(y, { before: x.id })).status, 200); assert.equal(await names(), 'YXZ');
    assert.equal((await move(y, { after: x.id })).status, 200); assert.equal(await names(), 'XYZ'); await move(y, { before: x.id });
    for (const [t, b, code] of [[y, { before: z.id }, 400], [y, { before: y.id }, 400], [y, {}, 404], [y, { after: 'yok' }, 404]]) assert.equal((await move(t, b)).status, code);
    await s.request('PATCH', `/api/tasks/${y.id}`, { dueDate: addDays(day, 1) }); await s.request('PATCH', `/api/tasks/${y.id}`, { dueDate: day }); assert.equal(await names(), 'XYZ');
    await s.request('PATCH', `/api/tasks/${y.id}`, { after: [x.id] });
    let c = (await say('ikinci görev bitti')).command; assert.equal(c.preview.rows[0].title, 'Z'); await s.request('DELETE', `/api/coordinator/commands/${c.id}`);
    c = (await say('Y görevi bitti')).command; if (c.question) c = (await step(c, 'answer', { question: 'gorev', value: [y.id] })).data.command;
    assert.match(c.preview.rows[0].warn, /Beklediği görev açık: X/); await s.request('DELETE', `/api/coordinator/commands/${c.id}`);
    c = (await say('Bugünkü görevleri tamamlandı yap')).command; assert.deepEqual(c.preview.rows.map(r => r.warn), ['', ''], 'ikisi birlikte bitiyorsa uyarmaz'); await s.request('DELETE', `/api/coordinator/commands/${c.id}`);
    // Birinci görev bitince sırası gelen komut yanıtında; taşımada ters düşen sıra söylenir
    c = (await say('birinci görevi 3 gün sonraya taşı')).command; assert.match(c.preview.rows[0].warn, /daha erken: Y/); await s.request('DELETE', `/api/coordinator/commands/${c.id}`);
    c = (await say('birinci görev bitti')).command; c = (await step(c, 'apply', { token: c.preview.token })).data.command; assert.deepEqual(c.ready, ['Y']);
    await step(c, 'undo'); assert.ok((await tasks()).find(t => t.id === y.id).waiting);
  } finally { await s.stop(); }
});

test('yapıştırılan plan: hafta sorusu, bağlar, düzenleme, yeniden yapıştırma, geri alma', async () => {
  const ai = fakeProvider(['{}']); const { s, brand, tasks, say, step } = await setup({ aiProvider: ai });
  try {
    const dev = await brand('DevOrtak'); await brand('Lexonomi'); const next = addDays(monday(day), 7);
    for (const title of ['Bir', 'İki', 'Üç']) await s.request('POST', `/api/brands/${dev.id}/ideas`, { title, category: 'egitici', format: 'post' });
    const TEXT = 'Haftalık plan\nPazartesi:\n- DevOrtak için iki prompt hazırla, sonra görselleri tasarla\nPazar:\n- Müşteriyi ara\n- [x] Teklifi gönder';
    const week = async c => (c.question && c.question.id === 'hafta' ? (await step(c, 'answer', { question: 'hafta', value: next })).data.command : c);
    let c = (await say(TEXT)).command; assert.equal(c.question.id, 'hafta', 'pazar henüz geçmediği için sorulur'); assert.equal(c.question.options.length, 2);
    assert.equal((await step(c, 'answer', { question: 'hafta', value: '2020-01-06' })).status, 400);
    c = await week(c); assert.equal(c.question.id, 'fikir:0'); const ids = c.question.options.slice(0, 2).map(o => o.id);
    c = (await step(c, 'answer', { question: 'fikir:0', value: ids })).data.command;
    assert.deepEqual(c.preview.rows.map(r => [r.date, r.after]), [[next, []], [next, []], [next, [0, 1]], [addDays(next, 6), []]], 'görseller iki promptu da bekler');
    assert.match(c.preview.notes.join(' '), /1 görevde marka yazmıyor.*1 satır yapılmış/); assert.equal((await tasks()).length, 0);
    const edit = items => s.request('PATCH', `/api/coordinator/commands/${c.id}`, { items, day });
    const items = c.preview.rows.map(r => ({ title: r.title, brandId: r.brandId, date: r.date, priority: r.priority, after: r.after }));
    for (const bad of [[3], [2], [-1], ['0'], 'x']) assert.equal((await edit(items.map((r, i) => (i === 2 ? { ...r, after: bad } : r)))).status, 400, `geçersiz bağ ${bad}`);
    c = (await edit(items)).data.command;
    c = (await step(c, 'apply', { token: c.preview.token })).data.command; const list = await tasks();
    assert.deepEqual(list.map(t => t.title), items.map(r => r.title), 'önizlemedeki sıra korunur'); assert.equal(list[2].after.length, 2);
    // Aynı plan yeniden yapıştırılırsa var olan görevler açılmaz; yeni satır var olana bağlanır
    const again = (await say(`${addDays(next, 6).split('-').reverse().join('.')}:\n- Müşteriyi ara, sonra özetini yaz`)).command;
    assert.equal(again.preview.rows.length, 1); assert.match(again.preview.rows[0].waits, /Müşteriyi ara/); assert.match(again.preview.notes.join(' '), /1 görev zaten var/);
    await step(again, 'apply', { token: again.preview.token }); assert.equal((await tasks()).find(t => t.title === 'Özetini yaz').after[0].title, 'Müşteriyi ara');
    assert.match((await say(`${addDays(next, 6).split('-').reverse().join('.')}:\n- Müşteriyi ara`)).reply.text, /hepsi zaten var/);
    // Tarihsiz planda bitmiş eski görev yeni işi engellemez, açık olanı engeller
    const old = (await s.request('POST', '/api/tasks', { title: 'Arşivle', status: 'tamamlandi' })).data.task;
    const free = (await say('- arşivle\n- yedekle')).command; assert.equal(free.preview.rows.length, 2); await s.request('DELETE', `/api/coordinator/commands/${free.id}`);
    await s.request('PATCH', `/api/tasks/${old.id}`, { status: 'yapilacak' }); const one = (await say('- arşivle\n- yedekle')).command; assert.deepEqual(one.preview.rows.map(r => r.title), ['Yedekle']);
    await s.request('DELETE', `/api/coordinator/commands/${one.id}`); await s.request('DELETE', `/api/tasks/${old.id}`);
    assert.equal((await step(c, 'undo')).data.undone, 4); assert.equal((await tasks()).length, 1);
    assert.match((await say('☑ a yaz\n☑ b yaz', { plan: true })).reply.text, /yapılacak iş kalmamış/); assert.match((await say('Notlar:', { plan: true })).reply.text, /görev bulamadım/);
    assert.equal((await s.request('POST', '/api/coordinator/commands', { text: `Yarın:\n${'- iş yap\n'.repeat(60)}`, day })).status, 400);
    assert.equal(ai.calls.length, 0);
  } finally { await s.stop(); }
});

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }
test('arayüz: plan yapıştır, bağı düzenle, sırala, bitir; görev penceresinde bekleme', { skip: !chromium && 'Playwright yok' }, async () => {
  const { s, brand, tasks } = await setup(); const browser = await chromium.launch();
  try {
    await brand('DevOrtak');
    const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 } })).newPage(); page.setDefaultTimeout(8000);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${s.base}/#/koordinator`); const work = page.locator('.kd-page'); const box = work.locator('textarea');
    await work.getByRole('button', { name: 'Haftalık plan yapıştır' }).click(); await box.fill('Yarın:'); await box.press('End'); await box.press('Enter');
    assert.equal(await box.inputValue(), 'Yarın:\n', 'plan kutusunda Enter göndermez');
    await box.fill('Yarın:\n- DevOrtak için metni yaz\n- DevOrtak için taslak çiz\n- DevOrtak için sunumu hazırla, sonra teklifi gönder'); await work.getByRole('button', { name: 'Komutu gönder' }).click();
    await work.locator('.kd-waits', { hasText: '3. görevi bekler' }).waitFor(); assert.ok(await work.getByRole('button', { name: 'Haftalık plan yapıştır' }).isVisible(), 'gönderince tek satıra döner');
    // Satır çıkarılınca bağ yeni numarayı izler; işaretlenen satır öncekini bekler
    await work.getByRole('button', { name: 'Düzenle' }).click(); await work.getByRole('button', { name: 'Metni yaz görevini listeden çıkar' }).click();
    await work.locator('.kd-edit').nth(1).getByRole('checkbox').check(); await work.getByRole('button', { name: 'Kaydet' }).click();
    assert.deepEqual(await work.locator('.kd-waits').allInnerTexts(), ['1. görevi bekler', '2. görevi bekler']);
    await work.getByRole('button', { name: 'Görevleri ekle' }).click(); await work.locator('.kd-reply.ok').waitFor();
    await work.locator('.kd-sub').nth(1).waitFor(); // görev listesi onay yazısından biraz sonra gelir
    assert.equal(await work.locator('.kd-sub').count(), 2); assert.equal(await work.locator('.aj-task:not(.done) [data-done]').count(), 1, 'bekleyen görevde Bitti düğmesi yok');
    await work.locator('[data-done]').click(); await page.getByText('Sırası gelen: Sunumu hazırla').waitFor(); await work.locator('.kd-sub').nth(1).waitFor({ state: 'detached' });

    await s.request('POST', '/api/tasks', { title: 'Yeni iş', dueDate: addDays(day, 1) }); await page.reload();
    const titles = () => work.locator('.aj-task:not(.done) .aj-tt').allInnerTexts().then(l => l.map(x => x.replace(/^\d+\. /, ''))); await work.getByRole('button', { name: 'Yeni iş: aşağı al' }).click();
    await page.waitForFunction(() => /Sunumu hazırla$/.test(document.querySelector('.aj-task .aj-tt').textContent)); assert.deepEqual(await titles(), ['Sunumu hazırla', 'Teklifi gönder', 'Yeni iş']);

    // Görev penceresinden bağ kurma ve kaldırma
    await page.goto(`${s.base}/#/gorevler`); await page.locator('.task-row', { hasText: 'Teklifi gönder' }).locator('.task-wait', { hasText: 'Sunumu hazırla bitince' }).waitFor();
    await page.locator('.task-row', { hasText: 'Yeni iş' }).getByRole('button', { name: 'Düzenle' }).click(); await page.locator('#t-after:enabled').selectOption({ label: 'Sunumu hazırla (DevOrtak)' });
    await page.getByRole('button', { name: 'Kaydet' }).click(); await page.locator('.task-row', { hasText: 'Yeni iş' }).locator('.task-wait').waitFor(); assert.ok((await tasks()).find(t => t.title === 'Yeni iş').waiting);
    await page.locator('.task-row', { hasText: 'Yeni iş' }).getByRole('button', { name: 'Düzenle' }).click(); await page.locator('#t-after:enabled').waitFor(); await page.getByRole('button', { name: 'Sunumu hazırla görevini beklemesin' }).click();
    await page.getByRole('button', { name: 'Kaydet' }).click(); await page.waitForFunction(() => document.querySelectorAll('.task-wait').length === 1); assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});
