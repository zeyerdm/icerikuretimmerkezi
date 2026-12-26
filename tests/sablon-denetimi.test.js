// Tasarımcı'nın şablon denetimi: kurallar doğru yakalar, hazır şablonlarda boşuna uyarmaz, yapay zekâ çağrılmaz, şablon değişmez
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';
import { POST_FORMATS } from '../server/services/posts.js';
const { chromium } = await import('playwright').catch(() => ({ chromium: null }));
const skip = !chromium && 'Playwright yok';

const T = (id, text, x, y, w, size, color, extra = {}) => ({ id, type: 'text', role: 'title', text, x, y, w, size, color, font: 'Inter', weight: 700, align: 'left', ...extra });
const R = (id, x, y, w, h, color, extra = {}) => ({ id, type: 'shape', shape: 'rect', x, y, w, h, color, radius: 0, ...extra });
const FULL = R('dolu', 80, 500, 920, 760, '#7c3aed');

test('denetim kuralları: soluk ve küçük yazı, taşma, üst üste binme, boş alan; fotoğraf üstü, zemin şekli ve seri kareleri', { skip }, async () => {
  const s = await startServer(); const browser = await chromium.launch();
  try {
    const page = await browser.newPage(); await page.goto(`${s.base}/#/`);
    const run = (slides, format = '4:5') => page.evaluate(async ({ slides, F }) => { const { auditTemplate } = await import('/js/templateAudit.js'); return (await auditTemplate({ data: { slides } }, F)).map(i => i.code); }, { slides, F: POST_FORMATS[format] });
    const title = T('a', 'Yeni sezon ürünleri', 80, 120, 920, 100, '#111111');
    assert.deepEqual(await run([{ bg: '#ffffff', layers: [title, FULL] }]), [], 'temiz sayfa');
    assert.deepEqual(await run([{ bg: '#f7e27a', layers: [{ ...title, color: '#ffffff' }, FULL] }]), ['contrast']);
    assert.deepEqual(await run([{ bg: '#ffffff', layers: [title, FULL, T('k', 'Küçük not', 80, 1290, 900, 14, '#111111')] }]), ['small']);
    assert.deepEqual(await run([{ bg: '#ffffff', layers: [title, FULL, T('t', 'Uzun metin '.repeat(20), 80, 1200, 900, 60, '#111111', { maxH: 80 })] }]), ['overflow']);
    assert.deepEqual(await run([{ bg: '#ffffff', layers: [title, T('b', 'Alt başlık', 80, 150, 900, 60, '#111111'), FULL] }]), ['stacked']);
    assert.deepEqual(await run([{ bg: '#ffffff', layers: [title] }]), ['empty']);
    assert.deepEqual(await run([{ bg: '#ffffff', layers: [R('z', 0, 0, 1080, 1350, '#fdf6ee'), title] }]), ['empty'], 'sayfayı kaplayan düz renk içerik sayılmaz');
    assert.deepEqual(await run([{ bg: '#ffffff', bgImage: { src: '/img/ornek-gorsel/doga-isik.webp' }, layers: [title] }]), [], 'görsel zemin dolu sayılır');
    assert.deepEqual(await run([{ bg: '#ffffff', layers: [{ id: 'f', type: 'image', src: '/img/ornek-gorsel/konferans-sahne.webp', x: 0, y: 0, w: 1080, h: 1350, fit: 'cover' }, { ...title, color: '#ffffff' }] }]), [], 'fotoğraf üstündeki yazıya kesin hüküm verilmez');
    const board = [0, 1, 2].flatMap(c => [T(`b${c}`, 'Kare başlığı', c * 1080 + 80, 100, 900, 90, '#111111'), ...(c === 1 ? [] : [R(`s${c}`, c * 1080 + 80, 400, 920, 850, '#7c3aed')])]);
    const r = await page.evaluate(async ({ layers, F }) => (await import('/js/designCheck.js')).layoutIssues({ slides: [{ bg: '#ffffff', layers }] }, F).map(i => i.msg), { layers: board, F: POST_FORMATS.S1x3 });
    assert.equal(r.length, 1); assert.match(r[0], /^2\. karenin %\d+ kadarı boş/);
  } finally { await browser.close(); await s.stop(); }
});

test('hazır şablonlar açık, koyu, tek renkli ve renksiz markada temiz çıkar', { skip }, async () => {
  const s = await startServer(); const browser = await chromium.launch();
  try {
    const page = await browser.newPage(); await page.goto(`${s.base}/#/`);
    for (const colors of [{ primary: '#6cc5d0', secondary: ['#142c3c', '#c9a876'], backgrounds: ['#f4f1ea'] }, { primary: '#7c3aed', backgrounds: ['#111111'] }, { primary: '#ffd23f' }, {}]) {
      const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Renk', colors });
      const { data: { templates } } = await s.request('GET', `/api/brands/${brand.id}/shared-templates`);
      const bad = await page.evaluate(async ({ templates, F }) => { const { auditTemplate } = await import('/js/templateAudit.js'); const out = []; for (const t of templates) for (const i of await auditTemplate(t, F[t.data.format])) out.push(`${t.id} ${i.slide + 1} ${i.msg}`); return out; }, { templates, F: POST_FORMATS });
      assert.deepEqual(bad, [], JSON.stringify(colors));
    }
  } finally { await browser.close(); await s.stop(); }
});

test('Tasarımcı → Şablonları denetle: bulguları gösterir, yalnız okur, Düzenle Kontrol panelini açar; telefonda taşmaz', { skip }, async () => {
  const s = await startServer(); const browser = await chromium.launch();
  try {
    const { data: { brand } } = await s.request('POST', '/api/brands', { name: 'Denetim', colors: { primary: '#7c3aed' } });
    await s.request('POST', '/api/brands', { name: 'Temiz marka', colors: { primary: '#0f766e' } });
    const P = `/api/brands/${brand.id}`;
    const { data: { post } } = await s.request('POST', `${P}/posts`, { blank: true, kind: 'post', format: '4:5', title: 'Soluk duyuru' });
    assert.equal((await s.request('PUT', `${P}/posts/${post.id}`, { data: { ...post.data, slides: [{ bg: '#f7e27a', layers: [T('a', 'İndirim <b>başladı</b>', 80, 80, 900, 90, '#ffffff'), FULL] }] } })).status, 200);
    await s.request('POST', `${P}/posts/${post.id}/template`, { name: 'Soluk şablon' });
    const before = (await s.request('GET', `${P}/post-templates`)).data.templates;
    const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); page.setDefaultTimeout(15000);
    const problems = []; page.on('pageerror', e => problems.push(e.message)); const sent = [];
    page.on('request', r => { const p = new URL(r.url()).pathname; if (p.startsWith('/api/') && r.method() !== 'GET') sent.push(`${r.method()} ${p}`); });
    await page.goto(`${s.base}/#/`); await page.locator('[data-team="tasarimci"]').click();
    sent.length = 0; await page.locator('[data-crew="denetle"]').click();
    await page.locator('#ta-brand').selectOption(brand.id);
    await page.locator('.ta-sum.is-bad').waitFor();
    assert.match(await page.locator('.ta-sum').innerText(), /66 şablonun 1 tanesinde/);
    assert.match(await page.locator('.ta-row').innerText(), /Soluk şablon\s+Markanın şablonu\s+"İndirim <b>başladı<\/b>": Yazı zeminde zor okunuyor/);
    // Marka değişince yeniden ölçülür
    await page.locator('#ta-brand').selectOption({ label: 'Temiz marka' }); await page.locator('.ta-sum.is-ok').waitFor();
    assert.match(await page.locator('.ta-sum').innerText(), /65 şablon denetlendi, sorun bulunmadı/);
    assert.deepEqual(sent, [], 'denetim yalnız okur');
    assert.deepEqual((await s.request('GET', `${P}/post-templates`)).data.templates, before, 'şablon değişmez');
    await page.locator('#ta-brand').selectOption(brand.id); await page.getByRole('button', { name: 'Düzenle: Soluk şablon' }).click();
    await page.locator('.ck-list').waitFor(); assert.match(await page.locator('.ck-list').innerText(), /Yazı zeminde zor okunuyor/);
    await page.locator('[data-ck-fix]').first().click(); await page.getByText('Önemli bir sorun yok').waitFor();
    // Post stüdyosundan o markayla açılır; telefonda sayfa yana taşmaz, Kapat düğmesi örtülmez
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage(); phone.setDefaultTimeout(15000);
    await phone.goto(`${s.base}/#/m/${brand.id}/post`); await phone.locator('#sh-audit').click(); await phone.locator('.ta-sum.is-bad').waitFor();
    assert.equal(await phone.locator('#ta-brand').inputValue(), brand.id);
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.ta *')].every(e => e.getBoundingClientRect().right <= innerWidth)));
    await phone.locator('.ta-modal [type=submit]').click(); await phone.locator('.ta-modal').waitFor({ state: 'detached' });
    assert.deepEqual(problems, []);
  } finally { await browser.close(); await s.stop(); }
});
