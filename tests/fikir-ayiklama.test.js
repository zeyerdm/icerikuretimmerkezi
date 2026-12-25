// Kaynaklardan gelen fikirlerin tokensiz ayıklanması: silinen geri gelmez, düzenlenen silinmez, konu/engel/benzerlik kuralları,
// elenenleri geri alma ve ofisteki Fikirci'nin gerçek durumu. Yapay zekâ hiçbir adımda çağrılmaz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, fakeProvider } from './helpers.js';
import { mentions } from '../server/services/ideaScreen.js';

const feed = titles => `<?xml version="1.0"?><rss version="2.0"><channel><title>Blog</title>${titles.map((t, i) => `<item><title>${t}</title><link>https://blog.example/yazi-${i}</link><description>Kısa özet ${i}</description></item>`).join('')}</channel></rss>`;
async function setup(titles, brand = {}) {
  const box = { titles };
  const provider = fakeProvider([]);
  // Açılıştan 4 sn sonraki otomatik tarama kapalı: yavaş bilgisayarda testin kendi taramasının önüne geçiyordu
  const siteFetch = async u => (String(u).includes('rss') ? new Response(feed(box.titles), { status: 200, headers: { 'content-type': 'application/xml' } }) : new Response('<html><body><p>Yazı</p></body></html>', { status: 200, headers: { 'content-type': 'text/html' } }));
  const s = await startServer({ aiProvider: provider, siteFetch, siteAllowPrivate: true, queueAutostart: false });
  const b = (await s.request('POST', '/api/brands', { name: 'Kahveci', ...brand })).data.brand;
  const base = `/api/brands/${b.id}`;
  const src = (await s.request('POST', `${base}/sources`, { url: 'https://blog.example/rss.xml', label: 'Blog' })).data.source;
  const pull = async () => (await s.request('POST', `${base}/sources/${src.id}/fetch`, {})).data;
  const ideas = async (q = '') => (await s.request('GET', `${base}/ideas${q}`)).data.ideas;
  return { s, b, base, src, pull, ideas, box, provider };
}

test('silinen kaynak fikri sonraki taramada geri gelmez', async () => {
  const x = await setup(['Evde filtre kahve demlemenin beş püf noktası']);
  try {
    await x.pull();
    const [i] = await x.ideas();
    assert.equal(i.source, 'kaynak');
    assert.equal((await x.s.request('DELETE', `${x.base}/ideas/${i.id}`)).status, 204);
    await x.pull();
    assert.equal((await x.ideas()).length, 0);
  } finally { await x.s.stop(); }
});

test('başlığı kısaltılan kaynak fikri silinmez, eski başlığıyla yeniden de eklenmez', async () => {
  const x = await setup(['Evde filtre kahve demlemenin beş püf noktası']);
  try {
    await x.pull();
    const [i] = await x.ideas();
    await x.s.request('PATCH', `${x.base}/ideas/${i.id}`, { title: 'Filtre kahve', description: '' });
    await x.pull();
    assert.deepEqual((await x.ideas()).map(k => k.title), ['Filtre kahve']);
  } finally { await x.s.stop(); }
});

test('kurallar: istenmeyen kelime, konu ve benzerlik eler; elenen geri alınır; kural değişince yeniden bakılır; yapay zekâ çağrılmaz', async () => {
  const x = await setup(['Büyük indirim: kahve makinelerinde fırsat haftası', 'Yeni telefon modellerinin pil ömrü karşılaştırması', 'Evde filtre kahve demlemenin beş püf noktası', 'Kahveler arasında asidite farkı nasıl anlaşılır'], { sector: 'Kahve ve kafe' });
  const { s, base } = x;
  try {
    await s.request('POST', `${base}/ideas`, { title: 'Evde filtre kahve demlemenin püf noktası', category: 'egitici' });
    const g = (await s.request('GET', `${base}/idea-screen`)).data;
    assert.deepEqual([g.topics, g.blocked, g.suggestions, g.sources], [[], [], ['kahve', 'kafe'], 1]);
    assert.equal((await s.request('PUT', `${base}/idea-screen`, { topics: 'kahve' })).status, 400);
    const saved = (await s.request('PUT', `${base}/idea-screen`, { topics: ['kahve', ' Kahve '], blocked: ['indirim'] })).data;
    assert.deepEqual([saved.topics, saved.blocked], [['kahve'], ['indirim']]);
    const since = new Date(Date.now() - 6e4).toISOString();
    assert.equal((await x.pull()).ideasAdded, 1);
    // "Kahveler" ekli hâliyle de konuya uyar
    assert.deepEqual((await x.ideas('?status=yeni')).map(i => i.title), ['Kahveler arasında asidite farkı nasıl anlaşılır']);
    let r = (await s.request('GET', `${base}/idea-screen`)).data;
    assert.equal(r.rejectedCount, 3); assert.equal(r.pending, 1);
    const why = t => r.rejected.find(k => k.title.startsWith(t)).reason;
    assert.match(why('Büyük'), /indirim/); assert.match(why('Yeni telefon'), /Konu/); assert.match(why('Evde'), /benzeri/);
    const rep = (await s.request('GET', `/api/scout?since=${encodeURIComponent(since)}`)).data;
    assert.deepEqual([rep.scanning, rep.scanned, rep.failed, rep.found, rep.rejected], [false, 1, 0, 1, 3]);
    assert.equal((await s.request('GET', '/api/scout')).status, 400);

    // Günde bir fikir: silinse de aynı gün ikincisi gelmez
    const [n] = await x.ideas('?status=yeni');
    await s.request('PATCH', `${base}/ideas/${n.id}`, { keep: true });
    assert.equal((await x.ideas('?status=yeni')).length, 0);
    await s.request('DELETE', `${base}/ideas/${n.id}`);
    assert.equal((await x.pull()).ideasAdded, 0);

    // Geri alma ve başka markadan erişememe
    const phone = r.rejected.find(k => k.title.startsWith('Yeni telefon'));
    const other = (await s.request('POST', '/api/brands', { name: 'Başka' })).data.brand;
    assert.equal((await s.request('POST', `/api/brands/${other.id}/idea-screen/${phone.id}/restore`, {})).status, 404);
    assert.equal((await s.request('POST', `${base}/idea-screen/${phone.id}/restore`, {})).status, 201);
    assert.ok((await x.ideas('?status=yeni')).some(i => i.title === phone.title));
    assert.equal((await s.request('POST', `${base}/idea-screen/${phone.id}/restore`, {})).status, 404);

    r = (await s.request('PUT', `${base}/idea-screen`, { topics: [], blocked: [] })).data;
    assert.deepEqual(r.rejected.map(k => k.title), ['Evde filtre kahve demlemenin beş püf noktası']);
    assert.equal(x.provider.calls.length, 0);
  } finally { await s.stop(); }
});

test('kelime eşleşmesi: Türkçe ek ve yumuşama tutar, kısa kelime başka kelimenin içinde aranmaz', () => {
  assert.ok(mentions('Kitabınızı seçerken', 'kitap')); assert.ok(mentions('İstanbul’un kafeleri', 'istanbul'));
  assert.ok(mentions('AI ile üretim', 'ai')); assert.ok(!mentions('Aile kahvaltısı', 'ai'));
  assert.ok(mentions('Soğuk demleme kahvesi', 'soğuk demleme')); assert.ok(!mentions('Soğuk havada demleme', 'soğuk demleme'));
});

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }
test('arayüz: Fikirci gerçek taramayı gösterir; fikir tutulur, düzenlenir, silinip geri alınır; kural ve elenenler', { skip: !chromium && 'Playwright yok' }, async () => {
  const x = await setup(['Büyük indirim: kahve makinelerinde fırsat haftası', 'Evde filtre kahve demlemenin beş püf noktası'], { sector: 'Kahve' });
  const { s, b, base } = x;
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1400, height: 950 } })).newPage(); page.setDefaultTimeout(8000);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const shot = async n => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); } };
    const seat = page.locator('[data-team="fikirci"]');
    await page.goto(`${s.base}/#/`);
    await seat.waitFor();
    assert.match(await seat.innerText(), /Dinleniyor/); // tarama yapılmadan çalışmış görünmez
    assert.match(await seat.locator('img').getAttribute('src'), /fikirci-bos/);

    await page.goto(`${s.base}/#/m/${b.id}/fikirler`);
    await page.locator('[data-screen="rules"]').click();
    await page.locator('[data-word="kahve"]').click();
    await page.locator('#sc-blocked').fill('indirim, çekiliş');
    await page.locator('.modal [type=submit]').click();
    await page.locator('.modal').waitFor({ state: 'detached' });
    const g = (await s.request('GET', `${base}/idea-screen`)).data;
    assert.deepEqual([g.topics, g.blocked], [['kahve'], ['indirim', 'çekiliş']]);
    assert.equal((await x.pull()).ideasAdded, 1);

    await page.goto(`${s.base}/#/`);
    await page.reload();
    await page.waitForFunction(() => /Bugün 1 fikir buldu/.test((document.querySelector('[data-team="fikirci"]') || {}).innerText || ''));
    assert.ok(await seat.locator('img').evaluate(async i => { await i.decode(); return i.naturalWidth > 0; }));
    await seat.press('Enter');
    assert.match(await page.locator('.dk-note').innerText(), /1 kaynağa baktı, 1 fikir buldu, 1 başlığı eledi/);
    await shot('f1');
    await page.locator('[data-dk="ideas"]').click();
    const card = page.locator('.idea-card');
    await card.locator('[data-keep]').waitFor();
    assert.equal(await card.count(), 1);
    await shot('f2');

    await card.locator('[data-drop]').click();
    await card.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Geri al' }).click();
    await card.waitFor();
    await card.locator('.ic-decide [data-edit]').click();
    await page.locator('#ie-title').fill('Filtre kahve');
    await page.locator('.modal [type=submit]').click();
    await card.waitFor({ state: 'detached' }); // karar verildi: yeni gelenlerden çıkar
    assert.deepEqual((await x.ideas()).map(i => [i.title, i.pending]), [['Filtre kahve', false]]);

    await page.locator('[data-screen="rejected"]').click();
    await shot('f3');
    await page.locator('[data-back]').click();
    await page.waitForFunction(() => !document.querySelector('[data-back]'));
    await page.locator('.modal [type=submit]').click();
    await card.locator('[data-keep]').click();
    await card.waitFor({ state: 'detached' });
    assert.equal((await x.ideas()).length, 2);
    if (process.env.SHOTS) {
      await page.goto(`${s.base}/#/`); await seat.waitFor();
      await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await shot('f4');
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});
