// 11.30 Koordinatör: komutu kurallarla anlama, soru, önizleme, uygulama, geri alma ve geçmiş; yapay zekâ hiç çağrılmaz
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, fakeProvider } from './helpers.js';
import { parseCommand, addDays, findDate, fold } from '../server/services/coordinator/parse.js';

const BRANDS = ['DevOrtak', 'Lexonomi', 'Zeytin Bayramı', 'Ada'].map(n => ({ id: n, name: n }));
const SAT = '2026-12-26'; // cumartesi
const parse = t => parseCommand(t, { brands: BRANDS, today: SAT });
const day = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
const tz = -new Date().getTimezoneOffset();

test('komut anlama: işlem türü', () => {
  const T = {
    ekle: ['DevOrtak için iki prompt hazırla', "Zeytin Bayramı'nın tasarımlarını tamamla", 'Sunumu bitir', 'Yarın ekmek al', 'Siteyi yeni sunucuya taşı', 'Haftalık planı gözden geçir', 'İki fikirden prompt üretilecek', 'Görev ekle: logo', 'Lexonomi için 5 post tasarla acil', 'Raporu yaz yarın'],
    bitir: ['Sunum bitti', "Lexonomi'nin ikinci görevini tamamlandı olarak işaretle", 'Raporu tamamladım', 'Rapor görevini kapat', 'SUNUM BİTTİ'],
    tasi: ['Yarım kalan işleri yarına taşı', 'Raporu cumaya ertele', 'Raporun tarihini 5 ocak yap', 'Rapor görevini pazartesiye al'],
    liste: ['Bugünkü tamamlanan işleri göster', 'Bütün markalardaki eksik içerikleri kontrol et', 'Instagram için hazırlanan içerikleri listele', 'Bugün ne var', 'Geciken görevler neler', 'Sunum bitti mi?'],
    kaynak: ['Lexonomi için bu kaynakları düzenle'],
    karisik: ['Sunumu bitirdim, yarın raporu yaz'],
    yapamam: ['Her pazartesi rapor hazırla', 'Kalan görevleri sil', "Zeytin Bayramı'nın gelecek haftasını planla"],
    gun_sonu: ['Günü kapat', 'Bugünü kapat', 'Gün sonu', 'Gün sonu değerlendirmesi yap'],
    bilinmiyor: ['merhaba nasılsın', 'asdf', '???', 'Raporu yazmadım', 'Sunum bitmedi']
  };
  for (const [intent, list] of Object.entries(T)) for (const t of list) assert.equal(parse(t).intent, intent, t);
  assert.deepEqual(['Bugünkü tamamlanan işleri göster', 'Eksikleri kontrol et', 'Onay bekleyenleri göster', 'Geciken görevler neler'].map(t => parse(t).list), ['bitenler', 'denetim', 'onay', 'geciken']);
  assert.equal(parse('Instagram için hazırlanan içerikleri listele').platform, 'instagram');
});

test('komut anlama: işleri bölme, marka, tarih, öncelik ve adet', () => {
  const items = t => parse(t).items.map(i => [i.title, i.brandIds.join('+'), i.date, i.priority]);
  assert.deepEqual(items('Bugün DevOrtak için metni yaz, sonra görselleri tasarla'), [['Metni yaz', 'DevOrtak', SAT, null], ['Görselleri tasarla', 'DevOrtak', SAT, null]]);
  assert.deepEqual(items('Lexonomi için post, reklam ve ürün görsellerini hazırla'), [['Post, reklam ve ürün görsellerini hazırla', 'Lexonomi', null, null]], 'sayılan nesneler ayrı görev olmaz');
  assert.deepEqual(items("DevOrtak'a haftaya cuma teklif gönder ve Lexonomi için metni yaz"), [['Teklif gönder', 'DevOrtak', '2027-01-01', null], ['Metni yaz', 'Lexonomi', '2027-01-01', null]]);
  assert.deepEqual(items('3 gün sonra acil müşteriyi ara'), [['Müşteriyi ara', '', '2026-12-29', 'yuksek']]);
  assert.deepEqual(items('Bu haftaki planıma ekle:\n- Lexonomi için sunum\n- DevOrtak için rapor'), [['Sunum', 'Lexonomi', '2026-12-27', null], ['Rapor', 'DevOrtak', '2026-12-27', null]]);
  assert.equal(parse('DevOrtak için iki prompt hazırla').items[0].ideas, 2);
  assert.equal(parse('Lexonomi için üç içerik fikri hazırla').items[0].ideas, 0, 'fikir üretmek fikir seçmek değildir');
  // Yazım hatası ve kısaltma tahmin edilmez, sorulmak üzere işaretlenir; gündelik sözcük marka sayılmaz
  assert.deepEqual(parse('Lexonmi için afiş tasarla').items[0].guess, { ids: ['Lexonomi'], text: 'Lexonmi' });
  assert.deepEqual(parse('Zeytin için afiş tasarla').items[0].guess.ids, ['Zeytin Bayramı']);
  assert.deepEqual(parse('ada satın al').items[0].brandIds, []);
  assert.deepEqual(parse('Ada için çekim yap').items[0].brandIds, ['Ada']);
  const d = t => { const x = findDate(fold(t), SAT); return x && (x.date || x.choices); };
  assert.deepEqual(['yarına', 'öbür gün', 'pazartesiye kadar', 'haftaya', '5 ocak', '28.12.2026', 'ay sonuna', 'iki hafta sonra'].map(d), ['2026-12-27', '2026-12-28', '2026-12-28', '2026-12-28', '2027-01-05', '2026-12-28', '2026-12-31', '2027-01-09']);
  assert.deepEqual(d('cumartesi'), [SAT, '2027-01-02'], 'bugünün adı yazılırsa sorulur');
  for (const t of ['pazar araştırması', 'saat 14.10', 'her cuma', '31 şubat', 'haftalık plan']) assert.equal(d(t), null, t);
});

async function setup(options) {
  const s = await startServer({ queueAutostart: false, ...options });
  const mk = async name => (await s.request('POST', '/api/brands', { name })).data.brand;
  const [dev, lex] = [await mk('DevOrtak'), await mk('Lexonomi')];
  return { s, dev, lex,
    say: async (text, o = {}) => (await s.request('POST', '/api/coordinator/commands', { text, day, tz, ...o })).data,
    step: (c, what, body = {}) => s.request('POST', `/api/coordinator/commands/${c.id}/${what}`, { day, ...body }),
    tasks: async () => (await s.request('GET', '/api/tasks')).data.tasks,
    over: async (q = '') => (await s.request('GET', `/api/coordinator?day=${day}&tz=${tz}&audit=1&log=1${q}`)).data };
}

test('soru → önizleme → onay → geri al: onaydan önce görev açılmaz, yarım komut kaybolmaz, yapay zekâ çağrılmaz', async () => {
  const ai = fakeProvider(['{}']);
  const { s, dev, say, step, tasks, over } = await setup({ aiProvider: ai });
  try {
    for (const title of ['Kod incelemesi', 'Açık kaynak', 'Uzaktan ekip']) await s.request('POST', `/api/brands/${dev.id}/ideas`, { title, category: 'egitici', format: 'post' });
    let { command: c } = await say('Bugün iki prompt hazırla, sonra görselleri tasarla');
    assert.equal(c.question.id, 'marka');
    c = (await step(c, 'answer', { question: 'marka', value: dev.id })).data.command;
    assert.equal(c.question.id, 'fikir:0'); assert.deepEqual([c.question.min, c.question.max, c.question.options.length], [2, 2, 3]);
    assert.equal((await step(c, 'answer', { question: 'marka', value: dev.id })).status, 409, 'eski soruya cevap geçmez');
    assert.equal((await step(c, 'answer', { question: 'fikir:0', value: [c.question.options[0].id] })).status, 400);
    assert.equal((await tasks()).length, 0);
    assert.equal((await over()).commands[0].question.id, 'fikir:0', 'sayfa kapansa da soru durur');
    c = (await step(c, 'answer', { question: 'fikir:0', value: c.question.options.slice(0, 2).map(o => o.id) })).data.command;
    assert.equal(c.preview.rows.length, 3); assert.match(c.preview.rows[0].title, /^Prompt hazırla: /); assert.match(c.preview.notes[0], /işin kendisi yapılmaz/);
    // Düzenleme ve değişen önizleme: eski onay geçmez
    const old = c.preview.token;
    const items = c.preview.rows.map(r => ({ title: r.title, brandId: r.brandId, date: r.date, priority: r.priority })); items[2].title = 'Kapakları tasarla'; items[2].date = addDays(day, 2);
    c = (await s.request('PATCH', `/api/coordinator/commands/${c.id}`, { items, day })).data.command;
    assert.equal((await step(c, 'apply', { token: old })).status, 409);
    assert.equal((await tasks()).length, 0);
    const both = await Promise.all([1, 2].map(() => step(c, 'apply', { token: c.preview.token })));
    assert.deepEqual(both.map(r => r.status).sort(), [200, 409], 'çift tıklama iki kez eklemez');
    let list = await tasks(); assert.equal(list.length, 3); assert.ok(list.every(t => t.brandId === dev.id)); assert.ok(list.some(t => t.title === 'Kapakları tasarla' && t.dueDate === addDays(day, 2)));
    let o = await over(); assert.equal(o.commands.length, 0); assert.equal(o.history[0].title, '3 görev eklendi'); assert.equal(o.todayCount, 2);
    // Aynı ad uyarısı
    const dup = (await say('DevOrtak için kapakları tasarla')).command; assert.match(dup.preview.rows[0].warn, /açık bir görev/);
    assert.equal((await s.request('DELETE', `/api/coordinator/commands/${dup.id}`)).status, 204);
    // Elle değiştirilen görev geri almada korunur
    await new Promise(r => setTimeout(r, 5));
    await s.request('PATCH', `/api/tasks/${list[0].id}`, { priority: 'yuksek' });
    const u = await step(c, 'undo'); assert.deepEqual(u.data, { undone: 2, kept: 1 });
    list = await tasks(); assert.equal(list.length, 1); assert.equal((await s.request('GET', '/api/trash')).data.items.length, 2, 'geri alınan görev çöp kutusunda');
    assert.equal((await step(c, 'undo')).status, 409);
    assert.equal(ai.calls.length, 0);
  } finally { await s.stop(); }
});

test('görev bitirme ve taşıma: sıra, küme, ad, belirsizlik sorusu, geri alma; geçmişte tek satır', async () => {
  const { s, dev, lex, say, step, tasks, over } = await setup();
  try {
    const add = async (title, brandId, dueDate) => (await s.request('POST', '/api/tasks', { title, brandId, dueDate })).data.task;
    const late = await add('Sunum hazırla', dev.id, addDays(day, -2)); const today = await add('Rapor yaz', lex.id, day);
    const next = await add('Rapor kapağı', lex.id, addDays(day, 3)); const free = await add('Arşivi topla', null, null);
    const due = async id => (await tasks()).find(t => t.id === id).dueDate;

    let { command: c } = await say('Kalan işleri yarına taşı');
    assert.deepEqual(c.preview.rows.map(r => r.title), ['Sunum hazırla', 'Rapor yaz']); assert.match(c.preview.notes[0], /içeriklerin tarihi değişmez/);
    await step(c, 'apply', { token: c.preview.token });
    assert.deepEqual([await due(late.id), await due(today.id), await due(next.id), await due(free.id)], [addDays(day, 1), addDays(day, 1), addDays(day, 3), null]);
    await step(c, 'undo'); assert.deepEqual([await due(late.id), await due(today.id)], [addDays(day, -2), day]);

    // Marka bağlamı: "ikinci görev" o markanın ikinci görevidir; başka markanın adı yazılırsa o geçerli
    c = (await say('ikinci görev bitti', { brandId: lex.id })).command; assert.equal(c.preview.rows[0].title, 'Rapor kapağı');
    await s.request('DELETE', `/api/coordinator/commands/${c.id}`);
    c = (await say('Lexonomi raporu bitti', { brandId: dev.id })).command;
    assert.equal(c.question.id, 'gorev'); assert.deepEqual(c.question.options.map(o => o.id), [today.id, next.id]);
    c = (await step(c, 'answer', { question: 'gorev', value: [today.id] })).data.command;
    // Görev bu arada elle kapanırsa onay geçmez
    const token = c.preview.token; await s.request('PATCH', `/api/tasks/${today.id}`, { status: 'tamamlandi' });
    assert.equal((await step(c, 'apply', { token })).status, 409); assert.match((await over()).commands[0].problem, /artık açık değil/);
    await s.request('DELETE', `/api/coordinator/commands/${c.id}`); await s.request('PATCH', `/api/tasks/${today.id}`, { status: 'yapilacak' });

    c = (await say('Sunum bitti', { brandId: lex.id })).command; assert.equal(c.preview.rows[0].taskId, late.id, 'bu markada yoksa bütün görevlerde aranır');
    await step(c, 'apply', { token: c.preview.token });
    let o = await over(); const done = o.history.filter(h => /tamamlan/i.test(h.title) && !h.undone);
    assert.equal(done.length, 2, 'komut tek satır; elle tamamlanan ayrı satır'); assert.ok(done.find(h => h.kind === 'komut').canUndo);
    await step(c, 'undo'); assert.equal((await tasks()).find(t => t.id === late.id).done, false);
    assert.equal((await over(`&brandId=${lex.id}`)).tasks.length, 2);

    c = (await say('Raporu ertele')).command; assert.equal(c.question.id, 'gorev');
    c = (await step(c, 'answer', { question: 'gorev', value: [next.id] })).data.command; assert.equal(c.question.id, 'tarih');
    assert.equal((await step(c, 'answer', { question: 'tarih', value: addDays(day, -1) })).status, 400);
    c = (await step(c, 'answer', { question: 'tarih', value: addDays(day, 9) })).data.command; assert.equal(c.preview.rows.length, 1);
  } finally { await s.stop(); }
});

test('okuyan cevaplar kayıt bırakmaz; tanınmayan cümle yapay zekâya gitmez; yetki ve doğrulama', async () => {
  const ai = fakeProvider(['{}']);
  const { s, dev, lex, say, step, tasks, over } = await setup({ aiProvider: ai });
  try {
    await s.request('POST', '/api/contents', { brandId: dev.id, title: 'Instagram postu', type: 'post' });
    await s.request('POST', '/api/contents', { brandId: dev.id, title: 'LinkedIn yazısı', type: 'linkedin', status: 'onay' });
    await s.request('POST', '/api/tasks', { title: 'Geciken iş', dueDate: addDays(day, -1), brandId: dev.id });
    const titles = r => r.reply.items.map(i => i.title);
    assert.deepEqual(titles(await say('Instagram için hazırlanan içerikleri listele')), ['Instagram postu']);
    assert.deepEqual(titles(await say('Onay bekleyenleri göster')), ['LinkedIn yazısı']);
    assert.deepEqual(titles(await say('Geciken görevler neler')), ['Geciken iş']);
    assert.match((await say('Geciken görevler neler', { brandId: lex.id })).reply.title, /Geciken görev yok/);
    assert.ok((await say('Bütün markalardaki eksikleri kontrol et')).reply.items.length > 0);
    assert.match((await say('Bugün tamamlananları göster')).reply.title, /yok/);
    const x = (await say('asdf qwer')).reply; assert.ok(x.unknown && x.asTask); assert.match(x.text, /Yapay zekâya da göndermedim/);
    assert.equal((await say('Günü kapat')).reply.dayClose, true);
    assert.equal((await over()).commands.length, 0);
    // İstenirse cümle olduğu gibi görev olur; yine önizlemeden geçer
    const c = (await say('asdf qwer', { asTask: true, brandId: dev.id })).command; assert.equal(c.preview.rows[0].title, 'Asdf qwer'); assert.equal((await tasks()).length, 1);
    assert.equal((await say('asdf qwer', { asTask: true, brandId: dev.id })).command.id, c.id, 'aynı komut ikinci kez açılmaz');

    const all = (await say('Bütün markalar için rapor yaz')).command; assert.equal(all.question.id, 'her_marka');
    assert.equal((await step(all, 'answer', { question: 'her_marka', value: 'her' })).data.command.preview.rows.length, 2);
    for (const [m, u, b, code] of [['POST', '/api/coordinator/commands', { text: '' }, 400], ['POST', '/api/coordinator/commands', { text: 'Rapor yaz', brandId: 'yok' }, 404], ['POST', '/api/coordinator/commands', { text: 'Rapor yaz', day: '2026-02-31' }, 400],
      ['POST', '/api/coordinator/commands/yok/apply', {}, 404], ['PATCH', `/api/coordinator/commands/${c.id}`, { items: [], day }, 400], ['GET', '/api/coordinator?tz=9999', undefined, 400]]) assert.equal((await s.request(m, u, b)).status, code, `${m} ${u}`);
    assert.equal(ai.calls.length, 0);
  } finally { await s.stop(); }
});

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }
test('arayüz: panel, soru, önizleme, düzenleme, onay, geri al; çalışma alanı ve günlük özet aynı kaydı gösterir', { skip: !chromium && 'Playwright yok' }, async () => {
  const { s, dev, lex, tasks } = await setup();
  const browser = await chromium.launch();
  try {
    for (const title of ['Kod incelemesi', 'Açık kaynak', 'Uzaktan ekip']) await s.request('POST', `/api/brands/${dev.id}/ideas`, { title, category: 'egitici', format: 'post' });
    await s.request('POST', '/api/tasks', { title: 'Sunum hazırla', brandId: lex.id, dueDate: addDays(day, -1) });
    const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); page.setDefaultTimeout(8000);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${s.base}/#/`);
    await page.locator('[data-team="koordinator"]', { hasText: '1 görev gecikti' }).click(); await page.locator('[data-crew="komut"]').click();
    const panel = page.locator('.kd-panel');
    const say = async (box, t) => { await box.locator('textarea').fill(t); await page.keyboard.press('Enter'); };
    // Markaya geçince panel açık kalır ve o markayı seçer; yazılan taslak silinmez
    await panel.locator('textarea').fill('iki prompt'); await page.evaluate(h => { location.hash = h; }, `#/m/${dev.id}`);
    await panel.locator('.kd-ctx', { hasText: 'bu sayfa' }).waitFor(); assert.equal(await panel.locator('[data-brand]').inputValue(), dev.id); assert.equal(await panel.locator('textarea').inputValue(), 'iki prompt');
    await say(panel, 'iki prompt hazırla, sonra görselleri tasarla');
    const opt = panel.locator('.kd-many .kd-opt'); await opt.first().waitFor(); assert.equal(await opt.count(), 3);
    const next = panel.getByRole('button', { name: 'Önizlemeye geç' });
    await opt.nth(0).click(); assert.ok(await next.isDisabled()); await opt.nth(1).click(); await opt.nth(2).click();
    assert.equal(await panel.locator('.kd-opt[aria-pressed="true"]').count(), 2, 'üçüncü seçilmez');
    // Yenilense de soru durur; üst çubukta sayısı görünür
    await page.reload(); await page.locator('#kd-count', { hasText: '1' }).waitFor(); await page.locator('#kd-open').click();
    await opt.nth(0).click(); await opt.nth(1).click(); await next.click();
    await panel.getByRole('button', { name: 'Düzenle' }).click(); await panel.locator('.kd-edit').nth(2).locator('[name="title"]').fill('Kapakları tasarla');
    await panel.locator('[data-k="drop"]').first().click();
    await panel.getByRole('button', { name: 'Kaydet' }).click(); await panel.locator('.kd-rows li', { hasText: 'Kapakları tasarla' }).waitFor(); assert.equal(await panel.locator('.kd-rows li').count(), 2);
    assert.equal((await tasks()).length, 1, 'onaydan önce görev açılmaz');
    await panel.getByRole('button', { name: 'Görevleri ekle' }).click(); await panel.locator('.kd-reply.ok', { hasText: '2 görev eklendi' }).waitFor(); assert.equal((await tasks()).length, 3);
    await page.keyboard.press('Escape'); assert.equal(await panel.count(), 0); assert.equal(await page.evaluate(() => document.activeElement.id), 'kd-open');

    // Koordinatör sayfası: aynı kayıtlar; geri al, tanınmayan cümle, liste
    await page.goto(`${s.base}/#/koordinator`); const work = page.locator('.kd-page');
    await work.getByRole('tab', { name: 'Bitenler' }).click();
    await work.locator('.kd-log', { hasText: '2 görev eklendi' }).getByRole('button', { name: /Geri al/ }).click(); await work.locator('.kd-log.undone').waitFor(); assert.equal((await tasks()).length, 1);
    await say(work, 'asdf qwer'); await work.locator('.kd-reply', { hasText: 'anlayamadım' }).waitFor();
    await say(work, 'Geciken görevleri göster'); await work.locator('.kd-found li', { hasText: 'Sunum hazırla' }).waitFor();
    await say(work, 'Sunumu yarına ertele'); await work.getByRole('button', { name: 'Tarihi değiştir' }).click(); await work.locator('.kd-reply.ok').waitFor(); assert.equal((await tasks())[0].dueDate, addDays(day, 1));
    await say(work, 'rapor yaz'); await work.locator('.kd-card.ask').waitFor(); await work.getByRole('button', { name: 'Sonraya bırak' }).click();
    await work.locator('.kd-wait').getByRole('button', { name: 'Cevapla' }).click(); await work.getByRole('button', { name: 'Lexonomi' }).click(); await work.getByRole('button', { name: 'Komuttan vazgeç' }).click();
    await work.locator('.kd-wait').waitFor({ state: 'detached' }); assert.equal((await tasks()).length, 1);
    await work.getByRole('tab', { name: 'Görevler' }).click(); await work.locator('[data-done]').click(); await work.locator('.aj-task.done').waitFor(); await work.getByRole('tab', { name: 'Bitenler' }).click(); await work.locator('.kd-log', { hasText: 'Görev tamamlandı: Sunum hazırla' }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});
