// Kaynak düzenleme: bağlantı ayırma, tekrar, başlık ve tarih okuma (yapay zekâsız), Kaynaklar sayfası ve Koordinatör yönlendirmesi
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, fakeProvider } from './helpers.js';
import { parseLinks, linkKey, textDate, pageInfo, urlDate, decodeHtml, fileTitle } from '../server/services/linkInfo.js';
import { parseCommand } from '../server/services/coordinator/parse.js';
import { createSiteReader } from '../server/services/siteReader.js';

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* arayüz testi atlanır */ }

test('bağlantı ayırma: metin, markdown, noktalama, tekrar anahtarı', () => {
  const l = parseLinks('1. Yapay zekâ raporu - 5 Ocak 2025 - https://ornek.com/rapor?utm_source=x\n- [Uzun ad](https://a.org/b_(c)) ve (https://b.net/x).\nwww.site.com.tr/yazi, bana yaz: ali@ornek.com ya da dosya.js\nyalnız söz\njavascript:alert(1) ftp://x.com/a');
  assert.deepEqual(l.map(x => x.url), ['https://ornek.com/rapor?utm_source=x', 'https://a.org/b_(c)', 'https://b.net/x', 'https://www.site.com.tr/yazi']);
  assert.deepEqual([l[0].title, l[0].date, l[1].title], ['Yapay zekâ raporu', '2025-01-05', 'Uzun ad']);
  const same = ['http://www.a.com/x/', 'https://a.com/x?fbclid=1#yorum', 'https://A.com/x/index.html', 'https://a.com//x'];
  assert.equal(new Set(same.map(linkKey)).size, 1);
  assert.equal(linkKey('https://a.com/?b=2&a=1'), linkKey('https://a.com?a=1&b=2'));
  for (const [a, b] of [['https://a.com/x', 'https://a.com/X'], ['https://a.com/?id=1', 'https://a.com/?id=2'], ['https://a.com/#/bir', 'https://a.com/#/iki']]) assert.notEqual(linkKey(a), linkKey(b));
});

test('tarih: yazılışlar okunur, belirsiz ve olanaksız tarih boş kalır', () => {
  for (const [s, d] of [['5 Ocak 2025', '2025-01-05'], ['12 KASIM 2024 Salı', '2024-11-12'], ['3 NİSAN 2024', '2024-04-03'], ['March 3rd, 2024', '2024-03-03'], ['05.01.2025', '2025-01-05'], ['2025-01-05', '2025-01-05'], ['25/12/2024', '2024-12-25'], ['12/25/2024', '2024-12-25'],
    ['03/04/2025', ''], ['31 Şubat 2024', ''], ['5 Ocak 2099', ''], ['5 Ocak', ''], ['sürüm 1.2.2024.5', '']]) assert.equal(textDate(s).date, d, s);
  assert.equal(urlDate('https://a.com/2024/03/09/yazi'), '2024-03-09'); assert.equal(urlDate('https://a.com/2024/99/09/yazi'), '');
});

test('sayfa bilgisi: başlıktan site adı, tarihten yan sütun ve güncelleme ayıklanır', () => {
  const at = 'https://ornek.com/yazi'; const pg = (head, body = '') => pageInfo(`<html><head>${head}</head><body>${body}</body></html>`, at);
  assert.deepEqual(pg('<meta property="og:site_name" content="Örnek"><title>Uzun yazı - alt başlık | Örnek</title><meta property="article:published_time" content="2025-01-05T23:30:00+03:00"><link rel="canonical" href="/asil">'), { title: 'Uzun yazı - alt başlık', date: '2025-01-05', site: 'Örnek', canonical: 'https://ornek.com/asil' });
  assert.equal(pg('<script type="application/ld+json">{"@graph":[{"@type":"WebPage","datePublished":"2020-01-01"},{"@type":"NewsArticle","datePublished":"2024-06-07T01:00:00Z"}]}</script>').date, '2024-06-07');
  assert.equal(pg('', '<article><h1>A</h1><time datetime="2024-02-03">3 Şubat</time></article><aside><time datetime="2025-01-01"></time></aside>').date, '2024-02-03');
  assert.equal(pg('', '<article><time datetime="2024-02-03"></time></article><article><time datetime="2024-02-04"></time></article>').date, '', 'liste sayfasında tarih seçilmez');
  assert.equal(pg('', '<p>Yayınlanma tarihi: 7 Mart 2024</p>').date, '2024-03-07');
  assert.equal(pg('<meta property="article:modified_time" content="2025-01-01">', '<p>Etkinlik 9 Mayıs 2024 günü.</p>').date, '');
  assert.equal(pg('<link rel="canonical" href="https://ornek.com/">').canonical, '');
  assert.equal(decodeHtml(Buffer.from([0x3c, 0x70, 0x3e, 0xfe, 0xfd]), 'text/html; charset=windows-1254'), '<p>şı');
  assert.equal(fileTitle('https://a.com/Yillik_Rapor%202024.pdf'), 'Yillik Rapor 2024');
});

test('koordinatör: bağlantı listesi kaynak sayılır, tarihli ya da karışık iş görev kalır', () => {
  const p = s => parseCommand(s, { brands: [{ id: 'l', name: 'Lexonomi' }], today: '2026-12-26' });
  assert.deepEqual([p('Lexonomi için bu kaynakları düzenle: https://a.com/x\nhttps://b.com/y').intent, p('https://a.com/x').links, p('Lexonomi kaynaklarını kontrol et').brandIds[0]], ['kaynak', 1, 'l']);
  for (const s of ['Yarın Lexonomi kaynaklarını kontrol et', 'Kaynakları kontrol et, sonra postu tasarla', 'Bio kısmına link ekle']) assert.equal(p(s).intent, 'ekle', s);
  assert.notEqual(p('Raporu yaz https://a.com/x').intent, 'kaynak');
  assert.equal(p('Her pazartesi Lexonomi kaynaklarını kontrol et').what, 'tekrar');
});

test('güvenlik: yerel ağa yönlendiren bağlantı açılmaz', async () => {
  const hit = []; const r = createSiteReader({ lookup: async h => [{ address: h === 'ic.com' ? '10.0.0.5' : '93.184.216.34' }], fetchImpl: async u => { hit.push(u); return new Response(null, { status: 302, headers: { location: 'http://ic.com/gizli' } }); } });
  await assert.rejects(r.probe('https://dis.com/a'), /Yerel ağ/); assert.deepEqual(hit, ['https://dis.com/a']);
  await assert.rejects(r.probe('http://127.0.0.1/'), /Yerel ağ/);
});

// Sahte internet: adres → cevap
const html = (title, extra = '') => new Response(`<html><head><title>${title}</title>${extra}</head><body></body></html>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
const NET = {
  'https://a.com/yazi': () => html('Okuma hızı nasıl artar bugün', '<meta property="article:published_time" content="2025-02-01">'),
  'https://a.com/eski': () => new Response(null, { status: 301, headers: { location: '/yazi' } }),
  'https://b.com/kopya': () => html('Okuma hızı nasıl artar bugün'),
  'https://b.com/silindi': () => new Response('yok', { status: 404 }),
  'https://b.com/kalkti': () => new Response(null, { status: 302, headers: { location: '/' } }),
  'https://b.com/': () => html('Ana sayfa'),
  'https://c.com/kapali': () => new Response('', { status: 403 }),
  'https://c.com/2024/05/06/rapor.pdf': () => new Response('%PDF', { headers: { 'content-type': 'application/pdf' } })
};
const siteFetch = async u => { if (!NET[u]) throw new TypeError('fetch failed'); return NET[u](); };
const LIST = 'https://a.com/yazi\nhttps://a.com/eski\nhttps://b.com/kopya\nhttps://b.com/silindi\nhttps://b.com/kalkti\nhttps://c.com/kapali\nRapor adı https://c.com/2024/05/06/rapor.pdf\nhttps://yok.com/x\nhttp://www.a.com/yazi/?utm_source=z';

test('kaynaklar: ekleme, kontrol, tekrar, elle düzeltme, marka ayrımı, çöp', async () => {
  let ai = 0; const s = await startServer({ siteFetch, siteAllowPrivate: true, aiProviders: [fakeProvider(() => { ai++; return { text: '' }; })] });
  try {
    const mk = async name => (await s.request('POST', '/api/brands', { name })).data.brand.id; const a = await mk('Lexonomi'); const b = await mk('DevOrtak'); const at = `/api/brands/${a}/links`;
    const add = await s.request('POST', at, { text: LIST }); assert.equal(add.status, 201); assert.deepEqual([add.data.added, add.data.repeated, add.data.known], [8, 1, 0]);
    assert.equal(add.data.links[0].stateLabel, 'Kontrol edilmedi');
    const again = (await s.request('POST', at, { text: 'https://a.com/yazi/' })).data; assert.deepEqual([again.added, again.known], [0, 1]);
    assert.equal((await s.request('POST', at, { text: 'adres yok' })).status, 400);
    assert.equal((await s.request('POST', `${at}/check`, { ids: add.data.ids })).status, 400, 'tek istekte en çok 5');
    let links; for (let i = 0; i < 8; i += 5) links = (await s.request('POST', `${at}/check`, { ids: add.data.ids.slice(i, i + 5) })).data.links;
    const by = u => links.find(l => l.url === u);
    assert.deepEqual(links.map(l => l.state), ['calisiyor', 'tasindi', 'calisiyor', 'yok', 'yok', 'engelli', 'calisiyor', 'ulasilamadi']);
    assert.deepEqual([by('https://a.com/yazi').title, by('https://a.com/yazi').date, by('https://a.com/yazi').twin], ['Okuma hızı nasıl artar bugün', '2025-02-01', null]);
    assert.deepEqual([by('https://a.com/eski').twin.sure, by('https://a.com/eski').twin.url], [true, 'https://a.com/yazi']); assert.equal(by('https://b.com/kopya').twin.sure, false); assert.equal(by('https://b.com/kopya').date, '');
    const pdf = by('https://c.com/2024/05/06/rapor.pdf'); assert.deepEqual([pdf.kind, pdf.title, pdf.date, pdf.dateFrom], ['pdf', 'Rapor adı', '2024-05-06', 'adres']);
    // Aynı sayfaya giden adresin kendisi eklenmek istenirse kayıtlı sayılır
    const id = by('https://a.com/yazi').id;
    await s.request('PATCH', `${at}/${id}`, { title: 'Benim başlığım', date: '2025-03-01' });
    links = (await s.request('POST', `${at}/check`, { ids: [id] })).data.links; assert.deepEqual([links[0].title, links[0].date, links[0].dateFrom], ['Benim başlığım', '2025-03-01', 'elle']);
    await s.request('PATCH', `${at}/${id}`, { date: '' }); links = (await s.request('POST', `${at}/check`, { ids: [id] })).data.links; assert.equal(links[0].date, '2025-02-01');
    assert.equal((await s.request('PATCH', `${at}/${id}`, { date: '2025-02-31' })).status, 400);
    // Marka ayrımı
    assert.equal((await s.request('GET', `/api/brands/${b}/links`)).data.links.length, 0);
    assert.equal((await s.request('PATCH', `/api/brands/${b}/links/${id}`, { title: 'x' })).status, 404);
    assert.equal((await s.request('DELETE', `/api/brands/${b}/links/${id}`)).status, 404);
    assert.equal((await s.request('POST', `/api/brands/${b}/links/check`, { ids: [id] })).data.checked, 0);
    // Silme geri alınır; takvime ve göreve kayıt açılmaz
    const tid = (await s.request('DELETE', `${at}/${id}`)).headers.get('x-trash-id'); assert.equal((await s.request('GET', at)).data.links.length, 7);
    await s.request('POST', `/api/trash/${tid}/restore`); assert.equal((await s.request('GET', at)).data.links.length, 8);
    assert.equal((await s.request('GET', '/api/contents')).data.contents.length, 0); assert.equal((await s.request('GET', '/api/tasks')).data.tasks.length, 0);
    // Koordinatör: marka bilinmiyorsa sorar, görev açmaz
    const cmd = async text => (await s.request('POST', '/api/coordinator/commands', { text })).data.reply;
    assert.deepEqual((await cmd('Bu kaynakları düzenle: https://a.com/q')).choices.map(c => c.label).sort(), ['DevOrtak', 'Lexonomi']);
    assert.equal((await cmd('Lexonomi kaynaklarını düzenle: https://a.com/q')).link.href, `#/m/${a}/kaynaklar`);
    assert.equal(ai, 0);
  } finally { await s.stop(); }
});

test('arayüz: koordinatörden kaynaklara, ekle, kontrol et, süz, düzenle, sil', { skip: !chromium && 'Playwright yok' }, async () => {
  const s = await startServer({ siteFetch, siteAllowPrivate: true }); const br = await chromium.launch();
  try {
    const b = (await s.request('POST', '/api/brands', { name: 'Lexonomi' })).data.brand;
    const pg = await br.newPage(); pg.setDefaultTimeout(10000); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(s.base + '/#/'); await pg.evaluate(() => localStorage.setItem('ium.tour.done', '1')); await pg.goto(`${s.base}/#/koordinator`); await pg.reload();
    await pg.locator('main textarea').first().fill(`Lexonomi için bu kaynakları düzenle:\n${LIST}`); await pg.locator('main textarea').first().press('Control+Enter');
    if (!await pg.locator('[data-links]').waitFor({ timeout: 1500 }).then(() => true, () => false)) await pg.locator('main form button.btn-primary').first().click();
    await pg.locator('[data-links]').click(); await pg.locator('#lk-text').waitFor(); assert.match(await pg.locator('#lk-text').inputValue(), /b\.com\/silindi/);
    await pg.getByRole('button', { name: 'Ekle ve kontrol et' }).click();
    await pg.getByText('8 bağlantı kontrol edildi').waitFor(); assert.equal(await pg.locator('.lk-row').count(), 8);
    await pg.locator('[data-lk-filter="sorun"]').click(); assert.equal(await pg.locator('.lk-row').count(), 3);
    await pg.locator('[data-lk-filter="tekrar"]').click(); assert.equal(await pg.locator('.lk-row').count(), 2);
    await pg.locator('[data-lk-filter=""]').click(); await pg.locator('#lk-q').fill('rapor'); assert.equal(await pg.locator('.lk-row').count(), 1);
    await pg.locator('[data-lk-edit]').click(); await pg.locator('#lk-t').fill('Yıllık rapor'); await pg.locator('.modal [type=submit]').click(); await pg.locator('.lk-title', { hasText: 'Yıllık rapor' }).waitFor();
    await pg.locator('[data-lk-del]').click(); await pg.getByText('Bu süzgece uyan bağlantı yok').waitFor();
    assert.deepEqual(errs, []);
  } finally { await br.close(); await s.stop(); }
});
