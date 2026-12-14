// Haftalık kılavuz: her haftanın toplantı kılavuzu (gündem, yapılacaklar, notlar, videolar) ayrı menüde.
// Sunucu: kayıtlar markaya bağlı, önceki haftadan açık maddeler aktarılır, videolar doğrulanır ve yedeğe girer.
// Arayüz: menüde "Haftalık kılavuz", iki sekme (Bu hafta / Geçmiş haftalar), ikincil işlemler "⋯" menüsünde;
// Marka kimliğindeki "Kimlik kılavuzu" yalnız kimlik belgesini gösterir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';
import { readZip } from '../server/lib/zip.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }
const skip = !chromium && 'Playwright yok';

// En küçük geçerli MP4 imzası: 4 bayt kutu boyu + "ftyp"
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(200, 7)]);

const brand = async (s, name) => (await s.request('POST', '/api/brands', { name })).data.brand;

test('haftalık kılavuz API: oluştur, güncelle, açık maddeleri aktar, markalar karışmaz', async () => {
  const s = await startServer();
  try {
    const a = await brand(s, 'Kahve Evi');
    const b = await brand(s, 'Kitapçı');
    const g = `/api/brands/${a.id}/guides`;
    assert.equal((await s.request('POST', g, { title: '' })).status, 400);
    const one = (await s.request('POST', g, { title: '1. Hafta', weekStart: '2026-12-07', weekEnd: '2026-12-13', agenda: [{ text: 'Kampanya', done: true }, { text: 'Menü çekimi' }], todos: [{ text: 'Logo dosyası', owner: 'Ayşe' }] })).data.guide;
    assert.equal(one.agenda.length, 2);
    assert.equal(one.sections.agenda, true);
    assert.equal(one.status, 'aktif');

    const up = await s.request('PATCH', `${g}/${one.id}`, { agenda: one.agenda.map(x => ({ ...x, done: true })), notes: 'Karar: Cuma yayın', status: 'tamamlandi' });
    assert.equal(up.status, 200);
    assert.ok(up.data.guide.agenda.every(x => x.done));
    assert.equal(up.data.guide.status, 'tamamlandi');
    assert.equal((await s.request('PATCH', `${g}/${one.id}`, { status: 'bozuk' })).status, 400);

    // Gelecek hafta: tamamlanmayan yapılacaklar aktarılır, tamamlanan gündem aktarılmaz
    const two = (await s.request('POST', g, { title: '2. Hafta', carryOverFromId: one.id })).data.guide;
    assert.deepEqual(two.agenda, []);
    assert.deepEqual(two.todos.map(x => x.text), ['Logo dosyası']);
    assert.equal((await s.request('GET', g)).data.guides[0].id, two.id, 'en yeni hafta önce');

    // Başka marka bu kayıtları göremez ve değiştiremez
    assert.equal((await s.request('GET', `/api/brands/${b.id}/guides`)).data.guides.length, 0);
    assert.equal((await s.request('GET', `/api/brands/${b.id}/guides/${one.id}`)).status, 404);
    assert.equal((await s.request('PATCH', `/api/brands/${b.id}/guides/${one.id}`, { title: 'x' })).status, 404);

    assert.equal((await s.request('DELETE', `${g}/${two.id}`)).status, 204);
    assert.equal((await s.request('GET', g)).data.guides.length, 1);
  } finally { await s.stop(); }
});

test('kılavuz videoları: yalnız video kabul edilir, parça parça izlenir, yedeğe girer, marka silinince diskten kalkar', async () => {
  const s = await startServer();
  try {
    const a = await brand(s, 'Kahve Evi');
    const g = (await s.request('POST', `/api/brands/${a.id}/guides`, { title: '1. Hafta' })).data.guide;
    const vurl = `/api/brands/${a.id}/guides/${g.id}/videos`;
    assert.equal((await s.request('POST', `${vurl}?title=x`, Buffer.from('bu bir video değil'), { 'Content-Type': 'video/mp4' })).status, 400);
    const r = await s.request('POST', `${vurl}?title=${encodeURIComponent('Reels kurgu')}&note=v2`, MP4, { 'Content-Type': 'video/mp4' });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const v = r.data.guide.videos[0];
    assert.equal(v.title, 'Reels kurgu');

    const full = await s.request('GET', v.url);
    assert.equal(full.status, 200);
    assert.equal(full.data.length, MP4.length);
    const part = await s.request('GET', v.url, undefined, { Range: 'bytes=4-11' });
    assert.equal(part.status, 206);
    assert.equal(part.data.toString('latin1'), 'ftypisom');

    // Yedek: video dosyası zip'te; geri yüklemeden sonra hâlâ izlenebilir
    const { data: { backup } } = await s.request('POST', '/api/backups');
    const zip = readZip((await s.request('GET', '/api/backups/' + backup.name)).data);
    assert.ok(zip.some(e => e.name === `uploads/brand-guides/${a.id}/${v.file}`), zip.map(e => e.name).join(', '));
    assert.equal((await s.request('POST', `/api/backups/${backup.name}/restore`)).status, 200);
    assert.equal((await s.request('GET', v.url)).status, 200, 'geri yüklemeden sonra video duruyor');

    const dir = path.join(s.dataDir, 'uploads', 'brand-guides', a.id);
    assert.ok(fs.existsSync(dir));
    assert.equal((await s.request('DELETE', `/api/brands/${a.id}`)).status, 204);
    assert.ok(!fs.existsSync(dir), 'marka silinince videolar diskten kalkar');
  } finally { await s.stop(); }
});

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

test('video ve post geri bildirimi: notlar ve karar kaydedilir, dosya bilgisi istemciden değiştirilemez, postlar stüdyodan ya da görselle eklenir', async () => {
  const s = await startServer();
  try {
    const a = await brand(s, 'Hukuk Yazılımı');
    const base = `/api/brands/${a.id}/guides`;
    const g = (await s.request('POST', base, { title: '2. Hafta' })).data.guide;
    assert.deepEqual(g.posts, []);
    assert.equal(g.sections.posts, true);
    const v = (await s.request('POST', `${base}/${g.id}/videos?title=Tanıtım`, MP4, { 'Content-Type': 'video/mp4' })).data.guide.videos[0];
    assert.equal(v.kind, 'video');
    assert.deepEqual(v.feedback, []);

    // Not + karar; istemcinin gönderdiği dosya adı yok sayılır, bilinmeyen yeni video eklenemez
    const up = await s.request('PATCH', `${base}/${g.id}`, { videos: [
      { ...v, file: '../../evil.mp4', decision: 'onay', feedback: [{ text: 'Bu güzel olmuş, bunun gibi olsun', who: 'Ayşe' }, { text: '' }] },
      { id: 'uydurma', title: 'x', file: 'a.mp4' }
    ] });
    assert.equal(up.status, 200, JSON.stringify(up.data));
    const v2 = up.data.guide.videos;
    assert.equal(v2.length, 1);
    assert.equal(v2[0].file, v.file);
    assert.equal(v2[0].decision, 'onay');
    assert.deepEqual(v2[0].feedback.map(f => [f.text, f.who]), [['Bu güzel olmuş, bunun gibi olsun', 'Ayşe']]);
    assert.ok(v2[0].feedback[0].id && v2[0].feedback[0].createdAt);
    assert.equal((await s.request('GET', v2[0].url)).status, 200, 'video hâlâ izlenir');
    assert.equal((await s.request('PATCH', `${base}/${g.id}`, { videos: [{ ...v, decision: 'belki' }] })).status, 400);

    // Postlar: stüdyodan (postId) ya da görsel yükleyerek; video olmayan dosya reddedilir
    const post = await s.request('PATCH', `${base}/${g.id}`, { posts: [{ postId: 'p-123', title: 'Fatura postu', feedback: [{ text: 'Bunu paylaşma' }], decision: 'paylasma' }] });
    assert.equal(post.data.guide.posts.length, 1);
    assert.equal(post.data.guide.posts[0].postId, 'p-123');
    assert.equal(post.data.guide.posts[0].decision, 'paylasma');
    assert.equal(post.data.guide.videos.length, 1, 'post eklemek videolara dokunmaz');
    assert.equal((await s.request('POST', `${base}/${g.id}/videos?kind=post`, Buffer.from('metin'), { 'Content-Type': 'image/png' })).status, 400);
    const img = await s.request('POST', `${base}/${g.id}/videos?kind=post&title=Afiş`, PNG, { 'Content-Type': 'image/png' });
    assert.equal(img.status, 201);
    const ip = img.data.guide.posts.find(x => x.title === 'Afiş');
    assert.equal(ip.mime, 'image/png');
    assert.equal((await s.request('GET', ip.url)).status, 200);
    // Görsel post yedeğe girer
    const { data: { backup } } = await s.request('POST', '/api/backups');
    const zip = readZip((await s.request('GET', '/api/backups/' + backup.name)).data);
    assert.ok(zip.some(e => e.name === `uploads/brand-guides/${a.id}/${ip.file}`));

    // Listeden çıkarılan görselin dosyası da silinir
    const after = await s.request('PATCH', `${base}/${g.id}`, { posts: post.data.guide.posts });
    assert.equal(after.data.guide.posts.length, 1);
    assert.ok(!fs.existsSync(path.join(s.dataDir, 'uploads', 'brand-guides', a.id, ip.file)));
  } finally { await s.stop(); }
});

test('yeni hafta: geçen haftanın maddeleri istenirse "geçen haftadan" işaretiyle gelir, marka kimliği bölümleri taşınmaz', async () => {
  const s = await startServer();
  try {
    const a = await brand(s, 'Hukuk Yazılımı');
    const base = `/api/brands/${a.id}/guides`;
    const one = (await s.request('POST', base, { title: '1. Hafta', sections: { identity: true, social: true }, agenda: [{ text: 'Renkler' }] })).data.guide;
    assert.equal(one.sections.identity, true);
    const two = (await s.request('POST', base, { title: '2. Hafta', carryOverFromId: one.id })).data.guide;
    assert.equal(two.sections.identity, false);
    assert.equal(two.sections.social, false);
    assert.deepEqual(two.agenda.map(x => [x.text, x.carried]), [['Renkler', true]]);
    // İstemci "carried" işaretini korur; temizlenince geçen hafta olduğu gibi kalır
    const cleared = (await s.request('PATCH', `${base}/${two.id}`, { agenda: two.agenda.filter(x => !x.carried) })).data.guide;
    assert.deepEqual(cleared.agenda, []);
    assert.equal((await s.request('GET', `${base}/${one.id}`)).data.guide.agenda.length, 1);
  } finally { await s.stop(); }
});

test('arayüz: Haftalık kılavuz ayrı menüde; hafta başlatılır, gündeme madde eklenir, geçmiş haftalar ve ⋯ menüsü', { skip }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const a = await brand(s, 'Kahve Evi');
    const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
    const problems = [];
    page.on('pageerror', e => problems.push('pageerror: ' + e.message));
    page.on('dialog', d => d.accept());

    // Menüden açılır; boşken ilk haftayı başlatma çağrısı
    await page.goto(`${s.base}/#/m/${a.id}`);
    await page.locator('.sidebar a', { hasText: 'Haftalık kılavuz' }).click();
    await page.waitForURL(/\/haftalik$/);
    await page.locator('.page-head h1', { hasText: 'Haftalık kılavuz' }).waitFor();
    await page.locator('.empty', { hasText: 'Henüz haftalık kılavuz yok' }).waitFor();
    assert.equal(await page.locator('.id-tabs').count(), 0, 'marka kimliği sekmeleri burada yok');

    await page.locator('.page-head [data-bb-open-create]').click();
    await page.locator('.bb-modal input[name=title]').fill('1. Hafta Kılavuzu');
    await page.locator('.bb-modal button[type=submit]').click();
    await page.locator('#bb-doc h1', { hasText: '1. Hafta Kılavuzu' }).waitFor();
    assert.equal(await page.locator('.bb-week-tabs button.active').innerText(), 'Bu hafta');

    // Gündeme madde eklenir ve kaydedilir
    await page.locator('[data-bb-add-agenda] input[name=text]').fill('Aralık kampanyası');
    await page.locator('[data-bb-add-agenda] button[type=submit]').click();
    await page.locator('.bb-checklist li', { hasText: 'Aralık kampanyası' }).waitFor();
    const saved = (await s.request('GET', `/api/brands/${a.id}/guides`)).data.guides[0];
    assert.deepEqual(saved.agenda.map(x => x.text), ['Aralık kampanyası']);

    // Video: solda video, sağda notlar; not ve karar kaydedilir
    await s.request('POST', `/api/brands/${a.id}/guides/${saved.id}/videos?title=${encodeURIComponent('Tanıtım videosu')}`, MP4, { 'Content-Type': 'video/mp4' });
    await page.reload();
    const vcard = page.locator('.bb-review', { hasText: 'Tanıtım videosu' });
    await vcard.locator('video').waitFor();
    const [mediaBox, panelBox] = [await vcard.locator('.bb-review-media').boundingBox(), await vcard.locator('.bb-review-panel').boundingBox()];
    assert.ok(mediaBox.x + mediaBox.width <= panelBox.x + 1, 'video solda, notlar sağda');
    await vcard.locator('.bb-fb-form input[name=text]').fill('Bu güzel olmuş, bunun gibi olsun');
    await vcard.locator('.bb-fb-form input[name=who]').fill('Ayşe');
    await vcard.locator('.bb-fb-form button[type=submit]').click();
    await page.locator('.bb-review .bb-fb-list li', { hasText: 'Bu güzel olmuş' }).waitFor();
    await page.locator('.bb-review [data-bb-rv-dec$=":duzelt"]').click();
    await page.locator('.bb-review .bb-dec-duzelt.active').waitFor();
    const fbSaved = (await s.request('GET', `/api/brands/${a.id}/guides/${saved.id}`)).data.guide.videos[0];
    assert.equal(fbSaved.decision, 'duzelt');
    assert.deepEqual(fbSaved.feedback.map(f => [f.text, f.who]), [['Bu güzel olmuş, bunun gibi olsun', 'Ayşe']]);
    await page.locator('.bb-sec h2', { hasText: 'Haftanın postları' }).waitFor();

    // İkincil işlemler ⋯ menüsünde; Sil en altta ve kırmızı
    await page.locator('.bb-bar .bb-more > summary').click();
    const items = await page.locator('.bb-bar .bb-menu button').allInnerTexts();
    assert.deepEqual(items.map(x => x.trim()), ['Bölümleri seç', 'Metin olarak indir', 'PDF olarak kaydet', 'Bu haftayı sil']);
    assert.equal(await page.locator('.bb-bar .bb-menu button.danger').count(), 1);
    await page.keyboard.press('Escape');

    // Geçmiş haftalar: kartta tarih başlık, tek ana düğme "Aç"
    await page.locator('.bb-week-tabs button', { hasText: 'Geçmiş haftalar (1)' }).click();
    const card = page.locator('.bb-hist-card').first();
    await card.waitFor();
    assert.deepEqual((await card.locator('.bb-hist-actions > .btn').allInnerTexts()).map(x => x.trim()), ['Aç']);
    assert.match(await card.locator('.bb-hist-metrics').innerText(), /Gündem 0\/1/);
    assert.equal(await page.locator('.bb-hist-filters').count(), 0, '5 haftadan azken filtre yok');

    // Adresle doğrudan geçmiş haftalar açılır
    await page.goto(`${s.base}/#/m/${a.id}/haftalik/gecmis`);
    await page.locator('.bb-hist-card').first().waitFor();

    // Marka kimliğindeki Kimlik kılavuzu yalnız kimlik belgesini gösterir
    await page.goto(`${s.base}/#/m/${a.id}/kimlik/kilavuz`);
    await page.locator('#bb-doc .bb-kicker', { hasText: 'Marka kimliği kılavuzu' }).waitFor();
    assert.equal(await page.locator('.bb-week-tabs').count(), 0);
    assert.equal(await page.locator('.id-tabs a.active').innerText(), 'Kimlik kılavuzu');
    assert.deepEqual(problems, []);
  } finally { await browser.close(); await s.stop(); }
});

test('LinkedIn paylaşımları haftalık kılavuza eklenir, güncellenir ve kaldırılır', async () => {
  const s = await startServer();
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'LinkedIn Marka' })).data.brand;
    const g = (await s.request('POST', `/api/brands/${b.id}/guides`, { title: '1. Hafta' })).data.guide;

    const add1 = await s.request('POST', `/api/brands/${b.id}/guides/${g.id}/linkedin`, {
      contentId: 'li-1',
      title: 'Yapay zekâ ve hukuk',
      text: 'Örnek LinkedIn paylaşım metni.',
      hashtags: ['#LegalTech', '#Zanvas'],
      statusLabel: 'Taslak'
    });
    assert.equal(add1.status, 201);
    assert.equal(add1.data.guide.linkedinPosts.length, 1);
    assert.equal(add1.data.guide.linkedinPosts[0].title, 'Yapay zekâ ve hukuk');

    // Aynı contentId tekrar eklenirse üstüne yazar, çoğaltmaz
    const add2 = await s.request('POST', `/api/brands/${b.id}/guides/${g.id}/linkedin`, {
      contentId: 'li-1',
      title: 'Yapay zekâ ve hukuk v2',
      text: 'Güncellenmiş metin.'
    });
    assert.equal(add2.status, 201);
    assert.equal(add2.data.guide.linkedinPosts.length, 1);
    assert.equal(add2.data.guide.linkedinPosts[0].title, 'Yapay zekâ ve hukuk v2');

    const lid = add2.data.guide.linkedinPosts[0].id;
    const del = await s.request('DELETE', `/api/brands/${b.id}/guides/${g.id}/linkedin/${lid}`);
    assert.equal(del.status, 200);
    assert.equal(del.data.guide.linkedinPosts.length, 0);
  } finally { await s.stop(); }
});
