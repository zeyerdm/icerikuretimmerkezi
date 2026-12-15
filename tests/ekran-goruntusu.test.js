// Ekran görüntüleri: iş listesi maddelerine ve haftalık kılavuz maddelerine görsel eklenir, açılır, silinir;
// yalnız görsel kabul edilir; madde/kılavuz silinince dosya da kalkar; önceki haftaya aktarılan maddenin görseli kopyalanır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startServer, PNG_1PX } from './helpers.js';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { chromium = null; }
const skip = !chromium && 'Playwright yok';

const shotFiles = (s, bid) => { try { return fs.readdirSync(path.join(s.dataDir, 'uploads', 'brand-guides', bid)); } catch { return []; } };

test('iş listesi maddesine ekran görüntüsü eklenir, açılır ve silinir', async () => {
  const s = await startServer();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Görsel Marka' });
    const bid = brand.id;
    const { data: { list } } = await s.request('POST', `/api/brands/${bid}/work-lists`, { title: 'Site', items: [{ action: 'Menüyü düzelt' }] });
    const item = list.items[0];
    assert.deepEqual(item.shots, []);

    const bad = await s.request('POST', `/api/brands/${bid}/work-items/${item.id}/shots`, Buffer.from('bu bir görsel değil'));
    assert.equal(bad.status, 400);

    const up = await s.request('POST', `/api/brands/${bid}/work-items/${item.id}/shots`, PNG_1PX, { 'Content-Type': 'image/png' });
    assert.equal(up.status, 201);
    assert.equal(up.data.item.shots.length, 1);
    const ekg = up.data.item.shots[0];
    assert.match(ekg.url, new RegExp(`/api/brands/${bid}/work-items/${item.id}/shots/${ekg.id}$`));

    const file = await s.request('GET', ekg.url);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get('content-type'), 'image/png');
    assert.ok(file.data.equals(PNG_1PX));

    // Liste okunurken de görsel görünür; PATCH ile görsel listesi değiştirilemez
    const got = await s.request('GET', `/api/brands/${bid}/work-lists/${list.id}`);
    assert.equal(got.data.list.items[0].shots.length, 1);
    await s.request('PATCH', `/api/brands/${bid}/work-items/${item.id}`, { status: 'devam', shots: [] });
    assert.equal((await s.request('GET', `/api/brands/${bid}/work-lists/${list.id}`)).data.list.items[0].shots.length, 1);

    const del = await s.request('DELETE', `/api/brands/${bid}/work-items/${item.id}/shots/${ekg.id}`);
    assert.equal(del.data.item.shots.length, 0);
    assert.equal(shotFiles(s, bid).length, 0, 'dosya diskten silinir');

    // Madde silinince görseli de silinir
    await s.request('POST', `/api/brands/${bid}/work-items/${item.id}/shots`, PNG_1PX, { 'Content-Type': 'image/png' });
    assert.equal(shotFiles(s, bid).length, 1);
    await s.request('DELETE', `/api/brands/${bid}/work-items/${item.id}`);
    assert.equal(shotFiles(s, bid).length, 0);

    // Başka markanın maddesine erişilemez
    const { data: { brand: other } } = await s.request('POST', '/api/brands', { name: 'Diğer' });
    const { data: { list: l2 } } = await s.request('POST', `/api/brands/${bid}/work-lists`, { title: 'İki', items: [{ action: 'X' }] });
    const cross = await s.request('POST', `/api/brands/${other.id}/work-items/${l2.items[0].id}/shots`, PNG_1PX, { 'Content-Type': 'image/png' });
    assert.equal(cross.status, 404);
  } finally { await s.stop(); }
});

test('haftalık kılavuz maddesine ekran görüntüsü: ekle, koru, aktar, sil', async () => {
  const s = await startServer();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Kılavuz Marka' });
    const bid = brand.id;
    const { data: { guide } } = await s.request('POST', `/api/brands/${bid}/guides`, {
      title: 'Hafta 1', agenda: [{ id: 'g1', text: 'Ana sayfa banner' }], todos: [{ id: 't1', text: 'Logo düzelt' }]
    });
    const base = `/api/brands/${bid}/guides/${guide.id}`;

    const up = await s.request('POST', `${base}/items/g1/shots`, PNG_1PX, { 'Content-Type': 'image/png' });
    assert.equal(up.status, 201);
    const ekg = up.data.guide.agenda[0].shots[0];
    assert.ok(ekg.url.endsWith(`/items/g1/shots/${ekg.id}`));
    assert.equal((await s.request('GET', ekg.url)).status, 200);
    await s.request('POST', `${base}/items/t1/shots`, PNG_1PX, { 'Content-Type': 'image/png' });
    assert.equal((await s.request('POST', `${base}/items/yok/shots`, PNG_1PX)).status, 404);

    // İstemci maddeyi tik atarken görseli korunur; sahte görsel listesi kabul edilmez
    const patched = await s.request('PATCH', base, { agenda: [{ id: 'g1', text: 'Ana sayfa banner', done: false, shots: [{ id: 'x', file: '../../etc.png' }] }] });
    assert.equal(patched.data.guide.agenda[0].shots.length, 1);
    assert.equal(patched.data.guide.agenda[0].shots[0].id, ekg.id);

    // Yeni hafta: biten olmayan maddeler görselleriyle aktarılır (dosya kopyalanır)
    const { data: { guide: next } } = await s.request('POST', `/api/brands/${bid}/guides`, { title: 'Hafta 2', carryOverFromId: guide.id });
    assert.equal(next.agenda[0].shots.length, 1);
    assert.equal(shotFiles(s, bid).length, 4);
    assert.equal((await s.request('GET', next.agenda[0].shots[0].url)).status, 200);

    // Madde silinince (PATCH ile listeden çıkınca) görseli silinir
    await s.request('PATCH', base, { todos: [] });
    assert.equal(shotFiles(s, bid).length, 3);
    // Görsel tek tek silinir
    const rm = await s.request('DELETE', `${base}/items/g1/shots/${ekg.id}`);
    assert.equal(rm.data.guide.agenda[0].shots, undefined);
    assert.equal(shotFiles(s, bid).length, 2);
    // Kılavuz silinince yalnız kendi görselleri (aktarılan kopyalar) silinir
    await s.request('DELETE', `/api/brands/${bid}/guides/${next.id}`);
    assert.equal(shotFiles(s, bid).length, 0);
    assert.equal((await s.request('GET', `/api/brands/${bid}/guides/${guide.id}`)).status, 200);
  } finally { await s.stop(); }
});

test('arayüz: iş listesinde Ctrl+V ile, haftalık kılavuzda dosya seçerek ekran görüntüsü eklenir, büyütülür, kaldırılır', { skip }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Arayüz Marka' });
    const bid = brand.id;
    const { data: { list } } = await s.request('POST', `/api/brands/${bid}/work-lists`, { title: 'Site işleri', items: [{ action: 'Menü taşıyor', grp: 'kritik' }, { action: 'Logo bulanık' }] });
    const { data: { guide } } = await s.request('POST', `/api/brands/${bid}/guides`, { title: 'Bu hafta', agenda: [{ id: 'g1', text: 'Ana sayfa banner' }], todos: [{ id: 't1', text: 'Formu düzelt' }] });

    const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
    const problems = [];
    page.on('pageerror', e => problems.push('pageerror: ' + e.message));
    page.on('dialog', d => d.accept());

    // İş listesi: düğme → hedef → Ctrl+V (yapıştırma olayı)
    await page.goto(`${s.base}/#/m/${bid}/is-listeleri/${list.id}`);
    const row = page.locator('.wl-item', { hasText: 'Menü taşıyor' });
    await row.locator('[data-shot-add]').click();
    await row.locator('.ekg-hint', { hasText: 'Ctrl' }).waitFor();
    await page.evaluate(b64 => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
    }, PNG_1PX.toString('base64'));
    await row.locator('.ekg img').waitFor();
    assert.equal(await page.locator('.wl-item', { hasText: 'Logo bulanık' }).locator('.ekg').count(), 0);
    // Metin kutusuna yazı yapıştırmak etkilenmez; hedef yeniden çizimden sonra da sürer
    await row.locator('.ekg-hint').waitFor();
    await row.locator('.ekg-open').click();
    await page.locator('dialog.ekg-lightbox[open] img').waitFor();
    await page.locator('dialog.ekg-lightbox').click();
    await row.locator('.ekg').hover();
    await row.locator('[data-shot-del]').click();
    await page.waitForFunction(() => !document.querySelector('.wl-item .ekg'));

    // Haftalık kılavuz: dosya seçerek
    await page.goto(`${s.base}/#/m/${bid}/haftalik/${guide.id}`);
    const li = page.locator('.bb-checklist li', { hasText: 'Ana sayfa banner' });
    await li.locator('[data-shot-add]').click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), li.locator('[data-shot-pick]').click()]);
    await chooser.setFiles({ name: 'ekran.png', mimeType: 'image/png', buffer: PNG_1PX });
    await li.locator('.ekg img').waitFor();
    const stored = (await s.request('GET', `/api/brands/${bid}/guides/${guide.id}`)).data.guide;
    assert.equal(stored.agenda[0].shots.length, 1);
    // Tik atınca görsel kaybolmaz
    await li.locator('input[type=checkbox]').check();
    await page.locator('.bb-checklist li.is-done', { hasText: 'Ana sayfa banner' }).locator('.ekg img').waitFor();
    assert.equal((await s.request('GET', `/api/brands/${bid}/guides/${guide.id}`)).data.guide.agenda[0].shots.length, 1);

    assert.deepEqual(problems, []);
  } finally { await browser.close(); await s.stop(); }
});

test('maddelere dosya eklenir: PDF / Office / metin kabul, belge indirme olarak sunulur, tanınmayan tür reddedilir', async () => {
  const s = await startServer();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Dosya Marka' });
    const bid = brand.id;
    const { data: { guide } } = await s.request('POST', `/api/brands/${bid}/guides`, { title: 'Bu hafta', agenda: [{ id: 'g1', text: 'LinkedIn premium', note: 'Uzun açıklama' }] });
    const up = (buf, name, type = 'application/octet-stream') => s.request('POST', `/api/brands/${bid}/guides/${guide.id}/items/g1/shots`, buf, { 'Content-Type': type, 'X-File-Name': encodeURIComponent(name) });

    const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
    let r = await up(pdf, 'LinkedIn teklif ğüş.pdf', 'application/pdf');
    assert.equal(r.status, 201);
    let shot = r.data.guide.agenda[0].shots[0];
    assert.equal(shot.name, 'LinkedIn teklif ğüş.pdf');
    assert.equal(shot.mime, 'application/pdf');
    assert.equal(shot.image, false);
    const file = await s.request('GET', shot.url);
    assert.equal(file.status, 200);
    assert.match(file.headers.get('content-disposition'), /^attachment;/);
    assert.match(file.headers.get('content-disposition'), /filename\*=UTF-8''LinkedIn%20teklif%20%C4%9F%C3%BC%C5%9F\.pdf/);
    assert.ok(file.data.equals(pdf));

    // Word (ZIP kabuğu) ad uzantısıyla, CSV metin olarak
    const docx = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(40)]);
    assert.equal((await up(docx, 'rapor.docx')).status, 201);
    r = await up(Buffer.from('ad;sayı\nLinkedIn;12\n'), 'veriler.csv', 'text/csv');
    assert.equal(r.status, 201);
    const csv = r.data.guide.agenda[0].shots.find(x => x.name === 'veriler.csv');
    assert.equal(csv.mime, 'text/csv');
    assert.match((await s.request('GET', csv.url)).headers.get('content-type'), /text\/csv; charset=utf-8/);

    // Görsel yine sayfada açılır (indirme zorlanmaz)
    r = await up(PNG_1PX, 'ekran.png', 'image/png');
    const img = r.data.guide.agenda[0].shots.find(x => x.name === 'ekran.png');
    assert.equal(img.image, true);
    assert.equal((await s.request('GET', img.url)).headers.get('content-disposition'), null);

    // Çalıştırılabilir / tanınmayan dosya ve uzantısı tutmayan içerik reddedilir
    assert.equal((await up(Buffer.from('MZ\x90\x00binary'), 'kur.exe')).status, 400);
    assert.equal((await up(Buffer.from([0, 1, 2, 3, 0, 0]), 'sahte.txt')).status, 400);
    assert.equal((await up(Buffer.from('düz yazı'), 'belge.docx')).status, 400);
    assert.equal((await s.request('GET', `/api/brands/${bid}/guides/${guide.id}`)).data.guide.agenda[0].shots.length, 4);
  } finally { await s.stop(); }
});

test('arayüz: kılavuz maddesine dosya seçilir, belge kartı görünür; yalnız items içinde gelen yapıştırma da eklenir', { skip }, async () => {
  const s = await startServer();
  const browser = await chromium.launch();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Ek Marka' });
    const bid = brand.id;
    const { data: { guide } } = await s.request('POST', `/api/brands/${bid}/guides`, { title: 'Bu hafta', agenda: [{ id: 'g1', text: 'linkedin premium meselesi', note: 'Lexonomi için en değerli özellikler' }] });
    const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
    const problems = [];
    page.on('pageerror', e => problems.push('pageerror: ' + e.message));
    await page.goto(`${s.base}/#/m/${bid}/haftalik/${guide.id}`);
    const li = page.locator('.bb-checklist li', { hasText: 'linkedin premium meselesi' });
    await li.locator('[data-shot-add]').click();
    await li.locator('.ekg-hint', { hasText: 'PDF' }).waitFor();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), li.locator('[data-shot-pick]').click()]);
    await chooser.setFiles({ name: 'premium-teklif.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
    await li.locator('.ekg-doc', { hasText: 'premium-teklif.pdf' }).waitFor();
    assert.match(await li.locator('.ekg-doc').textContent(), /PDF/);

    // Ekran görüntüsü araçlarının bazıları dosyayı yalnız clipboardData.items içinde verir
    await page.evaluate(b64 => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const file = new File([bytes], 'image.png', { type: 'image/png' });
      const cd = { files: [], items: [{ kind: 'file', getAsFile: () => file }], types: ['Files'], getData: () => '' };
      const ev = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'clipboardData', { value: cd });
      document.dispatchEvent(ev);
    }, PNG_1PX.toString('base64'));
    await li.locator('.ekg img').waitFor();
    const stored = (await s.request('GET', `/api/brands/${bid}/guides/${guide.id}`)).data.guide.agenda[0].shots;
    assert.equal(stored.length, 2);
    assert.match(stored[1].name, /^ekran-goruntusu-\d+-0\.png$/);
    assert.deepEqual(problems, []);
  } finally { await browser.close(); await s.stop(); }
});
