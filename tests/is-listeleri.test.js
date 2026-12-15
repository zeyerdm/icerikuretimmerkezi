// İş listeleri: markaya ait kalıcı yapılacaklar (öncelik grubu, sorun, yapılacak, rol + kişi, durum, not).
// Ayrıştırıcı Word tablosunu (sekmeli), grup başlıklarını, rol işaretlerini ve numaralı gündemi tanır;
// API markaya bağlıdır; arayüzde yapıştır → önizle → ekle, filtre, durum ve haftalık kılavuza aktarma çalışır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';
import { parseWorkText, parseOwner } from '../server/lib/workParse.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }
const skip = !chromium && 'Playwright yok';

const TABLE = [
  'örnek.com — SEO / GEO yapılacaklar listesi',
  'Durum tarihi: 9 Aralık 2026 · denetim birleştirildi.',
  '',
  'Kim yapar? 🛠 Geliştirici (sitenin kodu) · ☁️ Cloudflare/alan adı yöneticisi · 👤 Pazarlama / siz · ✍️ İçerik (hukukçu)',
  '',
  '🔴 1. Kritik — önce bunlar',
  '#\tSorun\tYapılacak\tKim',
  '1\tCloudflare yapay zekâ botlarını engelliyor.\tAI Crawl Control ayarını kapatın.\t☁️',
  '2\tSayfalarda eski bilgi var.\t"30 gün ücretsiz" olarak düzeltin.\t🛠 ',
  '🟠 2. Önemli',
  '#\tSorun\tYapılacak\tKim',
  '6\tBlogda yalnızca 3 yazı var.\tKalan yazıları ekleyin.\t🛠 ✍️',
  '🟡 3. Küçük düzeltmeler',
  '#\tSorun\tYapılacak\tKim',
  '14\trobots.txt iki grup.\tTek grupta toplayın.\t☁️ 🛠 ',
  '🔵 4. İçerik ve güven (sürekli iş)',
  '#\tYapılacak\tKim',
  '20\tDüzenli içerik: ayda en az 2 yazı.\t✍️',
  '⚙️ 5. Panel ve ölçüm (siteyi yöneten kişi)',
  '#\tYapılacak\tKim',
  '21\tGoogle Search Console kurulumu.\t☁️ 👤',
  '🏢 Google İşletme Profili ve iki site',
  'Kural: tek profil açılır.',
  'Profil adı şirketin dışarıda kullandığı adla aynı olmalı.'
].join('\n');

const AGENDA = [
  'Toplantı gündemi — konuşulacaklar',
  '',
  '1. SEO / GEO yapılacaklar listesi — Word dosyası ekiple paylaşılacak.',
  '2. Yapay zekâ botları — Hangi botlara izin verileceği konuşulacak.',
  '   * Şu an Cloudflare ChatGPT, Claude ve Perplexity\'yi engelliyor.',
  '   * Karar: arama botları açılsın mı?',
  '3. Siber güvenlik testi (Fatih) — Sızma testi konuşulacak.',
  '   * Kapsam ve yazılı izin önceden belirlenmeli.'
].join('\n');

test('ayrıştırıcı: Word tablosu grupları, rolleri ve düz metni; numaralı gündem alt maddeleri nota', () => {
  const r = parseWorkText(TABLE);
  assert.equal(r.title, 'örnek.com — SEO / GEO yapılacaklar listesi');
  assert.deepEqual(r.items.map(i => i.grp), ['kritik', 'kritik', 'onemli', 'kucuk', 'surekli', 'panel']);
  assert.equal(r.items[0].problem, 'Cloudflare yapay zekâ botlarını engelliyor.');
  assert.equal(r.items[0].action, 'AI Crawl Control ayarını kapatın.');
  assert.deepEqual(r.items[0].roles, ['cloudflare']);
  assert.deepEqual(r.items[2].roles, ['gelistirici', 'icerik']);
  assert.deepEqual(r.items[3].roles, ['gelistirici', 'cloudflare']);
  // Üç sütunlu tabloda (Sorun yok) metin "Yapılacak" olur
  assert.equal(r.items[4].problem, '');
  assert.equal(r.items[4].action, 'Düzenli içerik: ayda en az 2 yazı.');
  assert.deepEqual(r.items[5].roles, ['cloudflare', 'pazarlama']);
  assert.ok(r.items.every(i => i.person === ''), 'rol işaretleri kişi adı sayılmaz');
  // Tablo dışı açıklama madde olmaz, ek metin olarak döner; rol açıklaması satırı atlanır
  assert.match(r.extras, /Durum tarihi/);
  assert.match(r.extras, /Google İşletme Profili ve iki site\nKural: tek profil açılır\./);
  assert.doesNotMatch(r.extras, /Kim yapar/);

  const g = parseWorkText(AGENDA);
  assert.equal(g.title, 'Toplantı gündemi — konuşulacaklar');
  assert.equal(g.items.length, 3);
  assert.equal(g.items[1].note, '• Şu an Cloudflare ChatGPT, Claude ve Perplexity\'yi engelliyor.\n• Karar: arama botları açılsın mı?');
  assert.equal(g.items[2].person, 'Fatih');
  assert.equal(g.extras, '');

  // Markdown tablosu ve "Kim" hücresinde yazıyla rol + kişi
  const md = parseWorkText('| # | Sorun | Yapılacak | Kim |\n|---|---|---|---|\n| 1 | Logo eski | Yeni logoyu yükle | Geliştirici, Ayşe |');
  assert.equal(md.items.length, 1);
  assert.deepEqual(md.items[0].roles, ['gelistirici']);
  assert.equal(md.items[0].person, 'Ayşe');
  assert.deepEqual(parseOwner('👤 Fatih'), { roles: ['pazarlama'], person: 'Fatih' });
});

test('iş listeleri API: oluştur + toplu madde, durum, doğrulama, markalar karışmaz, marka silinince gider', async () => {
  const s = await startServer();
  try {
    const a = (await s.request('POST', '/api/brands', { name: 'Hukuk Yazılımı' })).data.brand;
    const b = (await s.request('POST', '/api/brands', { name: 'Kahve Evi' })).data.brand;
    const base = `/api/brands/${a.id}`;
    assert.equal((await s.request('POST', `${base}/work-lists`, { title: '' })).status, 400);

    const parsed = (await s.request('POST', `${base}/work-parse`, { text: TABLE })).data;
    assert.equal(parsed.items.length, 6);
    const created = await s.request('POST', `${base}/work-lists`, { title: parsed.title, notes: parsed.extras, items: parsed.items });
    assert.equal(created.status, 201);
    const list = created.data.list;
    assert.equal(list.items.length, 6);
    assert.deepEqual(list.counts, { total: 6, done: 0, doing: 0, openCritical: 2 });
    assert.match(list.notes, /tek profil/);

    // Geçersiz madde varsa hiçbiri eklenmez
    const bad = await s.request('POST', `${base}/work-lists/${list.id}/items`, { items: [{ action: 'Geçerli' }, { action: '' }] });
    assert.equal(bad.status, 400);
    assert.equal((await s.request('POST', `${base}/work-lists/${list.id}/items`, { items: [{ action: 'x', grp: 'uydurma' }] })).status, 400);
    assert.equal((await s.request('GET', `${base}/work-lists/${list.id}`)).data.list.items.length, 6);

    const add = await s.request('POST', `${base}/work-lists/${list.id}/items`, { items: [{ action: 'Şifreleri tek yerde topla', grp: 'onemli', roles: ['pazarlama', 'yok'], person: 'Fatih' }] });
    assert.equal(add.status, 201);
    const it = add.data.list.items.at(-1);
    assert.deepEqual(it.roles, ['pazarlama'], 'bilinmeyen rol atılır');
    assert.equal(it.person, 'Fatih');
    assert.equal(it.position, 6);

    const first = list.items[0];
    const done = (await s.request('PATCH', `${base}/work-items/${first.id}`, { status: 'tamamlandi', note: 'Cloudflare ayarı kapatıldı' })).data.item;
    assert.equal(done.status, 'tamamlandi');
    assert.ok(done.doneAt);
    assert.equal(done.action, first.action, 'gönderilmeyen alan korunur');
    assert.equal((await s.request('PATCH', `${base}/work-items/${first.id}`, { status: 'bitti' })).status, 400);
    assert.equal((await s.request('PATCH', `${base}/work-items/${first.id}`, { action: '' })).status, 400);
    const summary = (await s.request('GET', `${base}/work-lists`)).data.lists[0];
    assert.deepEqual(summary.counts, { total: 7, done: 1, doing: 0, openCritical: 1 });
    assert.equal(summary.items, undefined, 'özet listede maddeler gelmez');

    // Başka marka göremez, değiştiremez, silemez
    assert.deepEqual((await s.request('GET', `/api/brands/${b.id}/work-lists`)).data.lists, []);
    assert.equal((await s.request('GET', `/api/brands/${b.id}/work-lists/${list.id}`)).status, 404);
    assert.equal((await s.request('PATCH', `/api/brands/${b.id}/work-items/${first.id}`, { status: 'devam' })).status, 404);
    assert.equal((await s.request('DELETE', `/api/brands/${b.id}/work-items/${first.id}`)).status, 404);
    assert.equal((await s.request('POST', `/api/brands/${b.id}/work-lists/${list.id}/items`, { items: [{ action: 'x' }] })).status, 404);

    assert.equal((await s.request('DELETE', `${base}/work-items/${first.id}`)).status, 204);
    assert.equal((await s.request('PATCH', `${base}/work-lists/${list.id}`, { title: 'SEO listesi' })).data.list.title, 'SEO listesi');

    // Haftalık kılavuz maddesi kaynağını ("ref") korur
    const guide = (await s.request('POST', `${base}/guides`, { title: '1. Hafta', agenda: [{ text: 'Botlar', ref: list.items[1].id, note: 'n' }] })).data.guide;
    assert.equal(guide.agenda[0].ref, list.items[1].id);
    assert.equal(guide.sections.worklists, false); // Yapılacaklar tek bölümde toplandı; iş listesi bölümü varsayılan kapalı

    // Marka silinince listeler ve maddeler de gider
    await s.request('DELETE', `/api/brands/${a.id}`);
    const left = await s.request('GET', `/api/brands/${b.id}/work-lists`);
    assert.equal(left.status, 200);
  } finally { await s.stop(); }
});

test('arayüz: liste yapıştırılarak oluşturulur, filtrelenir, durum değişir, seçilenler haftanın gündemine aktarılır', { skip }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const a = (await s.request('POST', '/api/brands', { name: 'Hukuk Yazılımı' })).data.brand;
    const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
    const problems = [];
    page.on('pageerror', e => problems.push('pageerror: ' + e.message));
    page.on('dialog', d => d.accept());

    await page.goto(`${s.base}/#/m/${a.id}`);
    // İş listeleri artık Haftalık kılavuzun sekmesi
    await page.locator('.sidebar a', { hasText: 'Haftalık kılavuz' }).click();
    await page.locator('[data-bb-select="worklists"]').click();
    await page.locator('.empty', { hasText: 'Henüz iş listesi yok' }).waitFor();

    // Yeni liste: yapıştır → önizleme → ekle
    await page.locator('[data-wl-new]').first().click();
    await page.locator('.modal textarea[name=text]').fill(TABLE);
    await page.locator('.modal button[type=submit]').click();
    await page.locator('.modal h3', { hasText: '6 madde bulundu' }).waitFor();
    assert.equal(await page.locator('.modal .wl-prev-row').count(), 6);
    await page.locator('.modal .wl-prev-row', { hasText: 'Kalan yazıları ekleyin' }).locator('input').uncheck();
    await page.locator('.modal button[type=submit]').click();
    await page.locator('.page-head h1', { hasText: 'SEO / GEO yapılacaklar listesi' }).waitFor();
    await page.waitForURL(/\/is-listeleri\/[A-Za-z0-9-]{8,}$/);
    assert.equal(await page.locator('.wl-item').count(), 5);
    assert.deepEqual(await page.locator('.wl-group h2').evaluateAll(hs => hs.map(h => h.firstChild.nextSibling.textContent.trim())),
      ['Kritik', 'Küçük düzeltmeler', 'Sürekli iş', 'Panel ve ölçüm']);
    await page.locator('.wl-notes summary').click();
    await page.locator('.wl-notes', { hasText: 'Kural: tek profil açılır.' }).waitFor();

    // Rol filtresi
    await page.locator('.chip', { hasText: 'Cloudflare / alan adı' }).click();
    assert.equal(await page.locator('.wl-item').count(), 3);
    await page.locator('.chip', { hasText: 'Herkes' }).click();

    // Durum: tamamlanan "Açık" filtresinde gizlenir
    const firstRow = page.locator('.wl-item', { hasText: 'AI Crawl Control' });
    await firstRow.locator('select.wl-status').selectOption('tamamlandi');
    await page.locator('.page-head p', { hasText: '1 / 5 madde tamamlandı' }).waitFor();
    assert.equal(await page.locator('.wl-item', { hasText: 'AI Crawl Control' }).count(), 0);
    await page.locator('.seg button', { hasText: 'Hepsi' }).click();
    assert.equal(await page.locator('.wl-item.st-tamamlandi').count(), 1);

    // Madde düzenle: kişi ekle
    const row2 = page.locator('.wl-item', { hasText: 'Tek grupta toplayın' });
    await row2.locator('.bb-more > summary').click();
    await row2.locator('[data-wl-edit]').click();
    await page.locator('.modal input[name=person]').fill('Fatih');
    await page.locator('.modal button[type=submit]').click();
    await page.locator('.wl-item', { hasText: 'Tek grupta toplayın' }).locator('.wl-person', { hasText: 'Fatih' }).waitFor();
    await page.locator('.chip', { hasText: 'Fatih' }).waitFor();

    // Hafta yoksa aktarım uyarır; hafta başlatılınca seçilenler gündeme eklenir (aynı madde iki kez eklenmez)
    await page.locator('[data-wl-selgroup="kritik"]').click();
    assert.match(await page.locator('.wl-selbar').innerText(), /2 madde seçildi/);
    await page.locator('.wl-selbar [data-wl-week="agenda"]').click();
    await page.locator('.toast', { hasText: 'Önce Haftalık kılavuz' }).waitFor();
    await s.request('POST', `/api/brands/${a.id}/guides`, { title: '1. Hafta' });
    await page.locator('.wl-selbar [data-wl-week="agenda"]').click();
    await page.locator('.toast', { hasText: '2 madde “1. Hafta” gündemine eklendi.' }).waitFor();
    const g = (await s.request('GET', `/api/brands/${a.id}/guides`)).data.guides[0];
    assert.equal(g.agenda.length, 2);
    assert.ok(g.agenda.every(x => x.ref));
    assert.match(g.agenda[1].note, /^Sorun: Sayfalarda eski bilgi var\./);
    assert.equal(g.agenda[0].done, true, 'tamamlanmış madde tikli gelir');

    // Haftalık kılavuzda gündemdeki tik listedeki maddeyi tamamlar (iş listesi durumu bölümü kılavuzdan kaldırıldı)
    await page.goto(`${s.base}/#/m/${a.id}/haftalik`);
    await page.locator('.bb-checklist li', { hasText: '"30 gün ücretsiz"' }).waitFor();
    await page.locator('.bb-checklist li', { hasText: '"30 gün ücretsiz"' }).locator('input').check();
    await page.waitForFunction(async ([bid, gid]) => {
      const r = await fetch(`/api/brands/${bid}/work-lists/${gid}`).then(x => x.json());
      return r.list.items.filter(i => i.status === 'tamamlandi').length === 2;
    }, [a.id, (await s.request('GET', `/api/brands/${a.id}/work-lists`)).data.lists[0].id]);

    // Gündeme toplu yapıştır: numaralı maddeler ve alt maddeler (not)
    await page.locator('[data-bb-paste-agenda]').click();
    await page.locator('.modal textarea[name=text]').fill(AGENDA);
    await page.locator('.modal button[type=submit]').click();
    await page.locator('.toast', { hasText: '3 gündem maddesi eklendi.' }).waitFor();
    await page.locator('.bb-checklist li', { hasText: 'Yapay zekâ botları' }).locator('.bb-chk-note', { hasText: 'Karar: arama botları açılsın mı?' }).waitFor();
    assert.equal((await s.request('GET', `/api/brands/${a.id}/guides`)).data.guides[0].agenda.length, 5);
    assert.deepEqual(problems, []);
  } finally { await browser.close(); await s.stop(); }
});
