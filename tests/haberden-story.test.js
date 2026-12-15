// Haberden story: kurumun markayı anlattığı haber / blog yazısının adresinden 9:16 duyuru story'si.
// Sayfa sunucuda okunur (Open Graph, JSON-LD, <time>), haberin görseli markanın görsellerine iner, şablonun alanları dolar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, PNG_1PX } from './helpers.js';
import { parseArticle } from '../server/services/siteReader.js';
import { trDate } from '../server/services/storyNews.js';
import { STORY_TEMPLATES, NEWS_STORY_TEMPLATES } from '../server/services/storyTemplates.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }
const skip = !chromium && 'Playwright yok';

const HTML = `<!doctype html><html lang="tr"><head>
<title>Lexonomi ile Hukuk Teknolojileri Semineri | Ankara Üniversitesi Hukuk Fakültesi</title>
<meta property="og:site_name" content="Ankara Üniversitesi Hukuk Fakültesi">
<meta property="og:title" content="Lexonomi ile Hukuk Teknolojileri Semineri">
<meta property="og:description" content="Fakültemizde Lexonomi ekibinin katılımıyla hukuk teknolojileri semineri düzenlendi.">
<meta property="og:image" content="/img/seminer.png">
<meta property="article:published_time" content="2026-11-20T10:00:00+03:00">
<link rel="icon" href="/favicon.png">
</head><body><article><h1>Lexonomi ile Hukuk Teknolojileri Semineri</h1><p>Öğrencilerimiz yapay zekâ destekli hukuk araştırmasını tanıdı.</p></article></body></html>`;

const siteFetch = async url => {
  const u = String(url);
  if (u.endsWith('/img/seminer.png')) return new Response(PNG_1PX, { status: 200, headers: { 'content-type': 'image/png' } });
  if (u.includes('/haber/')) return new Response(HTML, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  return new Response('yok', { status: 404 });
};

test('haber sayfası ayrıştırılır, tarih Türkçe yazılır', () => {
  const a = parseArticle(HTML, 'https://hukuk.example.edu.tr/haber/lexonomi');
  assert.equal(a.org, 'Ankara Üniversitesi Hukuk Fakültesi');
  assert.equal(a.title, 'Lexonomi ile Hukuk Teknolojileri Semineri');
  assert.equal(a.date, '2026-11-20');
  assert.equal(a.image, 'https://hukuk.example.edu.tr/img/seminer.png');
  assert.equal(trDate('2026-11-20'), '20 Kasım 2026');
  assert.equal(trDate('Geçen hafta'), 'Geçen hafta');
});

test('story şablonları 9:16, tekil kimlikli ve doldurulacak alanları taşır', () => {
  assert.ok(STORY_TEMPLATES.length >= 10);
  assert.ok(NEWS_STORY_TEMPLATES.length >= 9);
  for (const t of STORY_TEMPLATES) {
    assert.equal(t.kind, 'story');
    assert.equal(t.data.format, '9:16');
    const ids = t.data.slides.flatMap(s => s.layers.map(l => l.id));
    assert.equal(new Set(ids).size, ids.length, t.id);
    if (NEWS_STORY_TEMPLATES.includes(t)) for (const k of ['hs-org', 'hs-title', 'hs-date', 'hs-kicker', 'hs-cta']) assert.ok(ids.includes(k), `${t.id}: ${k}`);
    // Yazılar Instagram'ın üst ve alt şeritlerinden uzak durur
    for (const l of t.data.slides[0].layers) if (l.type === 'text') assert.ok(l.y >= 220 && l.y + (l.maxH || l.size) <= 1760, `${t.id}: ${l.id} güvenli alanda değil`);
  }
});

test('adresten okunur, story oluşur, haberin görseli markaya iner', async () => {
  const s = await startServer({ siteFetch, siteAllowPrivate: true });
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Lexonomi' });
    const base = `/api/brands/${brand.id}/story-news`;
    let r = await s.request('POST', `${base}/read`, { url: 'hukuk.example.edu.tr/haber/lexonomi' });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const a = r.data.article;
    assert.equal(a.org, 'Ankara Üniversitesi Hukuk Fakültesi');
    assert.ok(a.preview);
    const pv = await fetch(s.base + a.preview);
    assert.equal(pv.status, 200);
    assert.equal(pv.headers.get('content-type'), 'image/png');

    r = await s.request('POST', `${base}/create`, { templateId: 'hazir-story-haber-koyu', url: a.url, org: a.org, title: a.title, date: a.date, desc: a.description, kicker: 'BİZDEN BAHSETTİLER', cta: 'Haberin tamamı bağlantıda', imageUrl: a.image, useImage: true });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.ok(r.data.image, 'görsel indirilmeli');
    assert.equal(r.data.imageError, '');
    const { data: { post } } = await s.request('GET', `/api/brands/${brand.id}/posts/${r.data.post.id}`);
    assert.equal(post.kind, 'story');
    const layers = post.data.slides[0].layers;
    const byId = id => layers.find(l => l.id === id);
    assert.equal(byId('hs-org').text, 'Ankara Üniversitesi Hukuk Fakültesi');
    assert.equal(byId('hs-title').text, 'Lexonomi ile Hukuk Teknolojileri Semineri');
    assert.equal(byId('hs-date').text, '20 Kasım 2026');
    assert.equal(byId('hs-photo').type, 'image');
    assert.equal(byId('hs-photo').assetId, r.data.image.id);
    assert.ok(!byId('hs-photot'), 'yer tutucu etiketi kalkmalı');
    assert.match(post.data.caption, /Ankara Üniversitesi Hukuk Fakültesi bizden bahsetti/);
    assert.match(post.data.caption, /hukuk\.example\.edu\.tr\/haber\/lexonomi/);
    const { data: { assets } } = await s.request('GET', `/api/brands/${brand.id}/assets`);
    assert.ok(assets.some(x => x.id === r.data.image.id && /haber/.test(x.tags || '')));

    // Alıntı şablonu başlığı tırnak içine alır; görsel alınamazsa story yine oluşur
    r = await s.request('POST', `${base}/create`, { templateId: 'hazir-story-haber-alinti', org: 'Boğaziçi Üniversitesi', title: '"Lexonomi kampüste"', date: '2026-12-01', imageUrl: 'https://hukuk.example.edu.tr/img/yok.png' });
    assert.equal(r.status, 201);
    assert.equal(r.data.image, null);
    assert.ok(r.data.imageError);
    const p2 = (await s.request('GET', `/api/brands/${brand.id}/posts/${r.data.post.id}`)).data.post;
    assert.equal(p2.data.slides[0].layers.find(l => l.id === 'hs-title').text, '“Lexonomi kampüste”');

    // Doğrulama
    assert.equal((await s.request('POST', `${base}/create`, { templateId: 'hazir-story-haber-koyu', title: '' })).status, 400);
    assert.equal((await s.request('POST', `${base}/create`, { templateId: 'hazir-bulten-x', title: 'a' })).status, 400);
    assert.equal((await s.request('POST', `${base}/read`, { url: '' })).status, 400);
  } finally { await s.stop(); }
});

test('arayüz: Post stüdyosunda "Haberden story" adresi okur ve düzenleyiciyi açar', { skip }, async () => {
  const s = await startServer({ siteFetch, siteAllowPrivate: true });
  const browser = await chromium.launch();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Lexonomi' });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${s.base}/#/m/${brand.id}/post`);
    await page.locator('[data-story-news]').click();
    await page.locator('#sn-url').fill('https://hukuk.example.edu.tr/haber/lexonomi');
    await page.locator('[data-sn-read]').click();
    await page.locator('.sn-fields:not([hidden])').waitFor();
    assert.equal(await page.locator('#sn-org').inputValue(), 'Ankara Üniversitesi Hukuk Fakültesi');
    assert.equal(await page.locator('#sn-date').inputValue(), '20 Kasım 2026');
    await page.waitForFunction(() => { const i = document.querySelector('.sn-img img'); return i && !i.hidden && i.complete && i.naturalWidth > 0; });
    await page.locator('.sn-tpl').nth(1).click();
    await page.getByRole('button', { name: "Story'yi oluştur" }).click();
    await page.waitForFunction(() => /\/post\/[^/]+$/.test(location.hash) && !location.hash.endsWith('/post'));
    const id = (await page.evaluate(() => location.hash)).split('/').pop();
    const post = (await s.request('GET', `/api/brands/${brand.id}/posts/${id}`)).data.post;
    assert.equal(post.kind, 'story');
    assert.equal(post.data.slides[0].layers.find(l => l.id === 'hs-org').text, 'Ankara Üniversitesi Hukuk Fakültesi');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await s.stop(); }
});

test('fotoğraf alanları her tasarımda aynı stok görselle dolmaz, en az kullanılan öne geçer', async () => {
  const s = await startServer();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Görsel Marka' });
    const up = async i => (await fetch(`${s.base}/api/brands/${brand.id}/assets?category=brand_image&label=stok${i}&tags=stok`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: PNG_1PX })).json();
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push((await up(i)).asset.id);
    const first = [];
    for (let k = 0; k < 3; k++) {
      const { data: { post } } = await s.request('POST', `/api/brands/${brand.id}/shared-templates/hazir-story-haber-anlar/use`, {});
      const full = (await s.request('GET', `/api/brands/${brand.id}/posts/${post.id}`)).data.post;
      first.push(full.data.slides[0].layers.find(l => l.id === 'hs-photo').assetId);
    }
    assert.equal(new Set(first).size, 3, `üç tasarımda üç farklı görsel: ${first}`);
    // Kolajın üç şeridi de ayrı görsel alır
    const { data: { post } } = await s.request('POST', `/api/brands/${brand.id}/shared-templates/hazir-story-haber-kolaj/use`, {});
    const L = (await s.request('GET', `/api/brands/${brand.id}/posts/${post.id}`)).data.post.data.slides[0].layers;
    assert.equal(new Set(['hs-photo', 'hs-photo2', 'hs-photo3'].map(id => L.find(l => l.id === id).assetId)).size, 3);
  } finally { await s.stop(); }
});

test('kampüs duyuru story\'leri: üniversite adı büyük, fotoğrafsız açık şablon haber görselini indirmez', async () => {
  const { storyHasPhoto } = await import('../server/services/storyTemplates.js');
  const ids = NEWS_STORY_TEMPLATES.map(t => t.id);
  for (const id of ['hazir-story-kampus-gece', 'hazir-story-kampus-acik']) assert.ok(ids.includes(id), id);
  assert.equal(storyHasPhoto('hazir-story-kampus-gece'), true);
  assert.equal(storyHasPhoto('hazir-story-kampus-acik'), false);
  // Çerçeveli etiketin kenarı çizilir (çizim strokeW okur)
  const gece = STORY_TEMPLATES.find(t => t.id === 'hazir-story-kampus-gece').data.slides[0].layers;
  assert.ok(gece.some(l => l.type === 'shape' && l.strokeW > 0));
  for (const t of STORY_TEMPLATES) for (const l of t.data.slides[0].layers) assert.equal(l.strokeWidth, undefined, `${t.id}: strokeWidth yerine strokeW`);
  const s = await startServer({ siteFetch, siteAllowPrivate: true });
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Lexonomi' });
    const r = await s.request('POST', `/api/brands/${brand.id}/story-news/create`, { templateId: 'hazir-story-kampus-acik', org: 'Pamukkale Üniversitesi', title: 'Öğrenciler için deneme erişimi başladı', imageUrl: 'https://ornek.edu.tr/img/seminer.png' });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.image, null);
    const L = (await s.request('GET', `/api/brands/${brand.id}/posts/${r.data.post.id}`)).data.post.data.slides[0].layers;
    assert.equal(L.find(l => l.id === 'hs-org').text, 'Pamukkale Üniversitesi');
    const assets = (await s.request('GET', `/api/brands/${brand.id}/assets`)).data.assets || [];
    assert.equal(assets.filter(a => /haber/.test(a.tags || '')).length, 0);
  } finally { await s.stop(); }
});
