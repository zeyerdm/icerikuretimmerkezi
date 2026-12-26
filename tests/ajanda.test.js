// 11.22 Koordinatör sayfasındaki takvim (eski Ajanda): menü adı ve eski adresler; hafta, ay, liste; "+n içerik"; marka dağılımı; tarihsizler; Çalışma alanım paneli
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer } from './helpers.js';

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* playwright yoksa atlanır */ }
const skip = chromium ? false : 'playwright kurulu değil';

// Bu haftanın pazartesisinden gün kaydırarak (haftanın hangi günü çalıştırılırsa çalıştırılsın aynı hafta)
const inWeek = (day, h) => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate() - (n.getDay() + 6) % 7 + day, h).toISOString(); };

test('11.22 Ajanda: takvim, marka dağılımı, tarihsizler ve çalışma alanı', { skip, timeout: 90000 }, async () => {
  const srv = await startServer();
  const add = async (path, body) => (await srv.request('POST', path, body)).data;
  const a = (await add('/api/brands', { name: 'Zeytin', colors: { primary: '#9aac3c' } })).brand;
  const b = (await add('/api/brands', { name: 'Deniz' })).brand;
  for (let i = 0; i < 5; i++) await add('/api/contents', { brandId: a.id, title: `Zeytin ${i}`, type: i ? 'post' : 'linkedin', scheduledAt: inWeek(2, 9 + i) });
  await add('/api/contents', { brandId: b.id, title: 'Deniz yazısı', type: 'post', scheduledAt: inWeek(4, 10) });
  await add('/api/contents', { brandId: b.id, title: 'Günü belli değil', type: 'post' });
  await add('/api/tasks', { title: 'Görselleri hazırla', brandId: a.id });
  await add('/api/notes', { title: 'Çekim notu', body: 'Gün ışığı gerekiyor' });

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const problems = [];
    page.on('pageerror', e => problems.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/ERR_|fonts\./.test(m.text())) problems.push(m.text()); });

    // Eski adres açılır, menüde Koordinatör seçili görünür, sayfada tek başlık vardır
    await page.goto(srv.base + '/#/masa');
    await page.locator('.aj-week').waitFor();
    assert.equal((await page.locator('.nav a.active').textContent()).trim(), 'Koordinatör');
    assert.deepEqual(await page.locator('h1').allTextContents(), ['Koordinatör']);

    // Günde ilk 3 içerik; kalanı açılır ve geri kapanır
    assert.equal(await page.locator('.aj-item').count(), 4);
    assert.equal(await page.locator('.aj-item .pf-linkedin').count(), 1);
    await page.getByRole('button', { name: '+2 içerik' }).click();
    await page.getByRole('button', { name: 'Daha az göster' }).waitFor();
    assert.equal(await page.locator('.aj-item').count(), 6);
    await page.getByRole('button', { name: 'Daha az göster' }).click();
    await page.getByRole('button', { name: '+2 içerik' }).waitFor();

    // Alt satır gerçek sayıları verir (gizli içerikler dahil); markaya tıklayınca süzülür, yeniden tıklayınca döner
    assert.match(await page.locator('.aj-foot').innerText(), /Zeytin\s*· 5 içerik[\s\S]*Deniz\s*· 1 içerik[\s\S]*1 tarihsiz[\s\S]*Toplam 6 içerik/);
    await page.locator('.aj-lg', { hasText: 'Deniz' }).click();
    await page.locator('.aj-total', { hasText: 'Toplam 1 içerik' }).waitFor();
    assert.equal(await page.locator('#cal-brand').inputValue(), b.id);
    await page.locator('.aj-lg', { hasText: 'Deniz' }).click();
    await page.locator('.aj-total', { hasText: 'Toplam 6 içerik' }).waitFor();

    // Tarihsiz içerik listeden açılır
    await page.locator('[data-unsched]').click();
    await page.getByRole('dialog').locator('[data-pick]', { hasText: 'Günü belli değil' }).click();
    await page.locator('#c-status').waitFor();
    assert.equal(await page.getByLabel('Başlık *').inputValue(), 'Günü belli değil');
    await page.getByRole('button', { name: 'Vazgeç' }).click();

    // Liste görünümü: aynı ayın içerikleri; seçim hatırlanır
    await page.getByRole('tab', { name: 'Liste' }).click();
    await page.locator('.aj-row').first().waitFor();
    const month = [...Array(5).fill(2), 4].filter(d => new Date(inWeek(d, 12)).getMonth() === new Date().getMonth()).length;
    assert.equal(await page.locator('.aj-row').count(), month);

    // Görev: tamamla, geri aç; hızlı ekle
    const task = page.locator('.aj-task', { hasText: 'Görselleri hazırla' });
    await task.locator('[data-done]').click();
    await page.locator('.aj-task.done', { hasText: 'Görselleri hazırla' }).waitFor();
    assert.equal((await srv.request('GET', '/api/tasks')).data.tasks[0].status, 'tamamlandi');
    await task.locator('[data-done]').click();
    await page.locator('.aj-task:not(.done)', { hasText: 'Görselleri hazırla' }).waitFor();
    await page.locator('[data-quick]').click();
    await page.getByLabel('Hızlı görev').fill('Metni yaz');
    await page.keyboard.press('Enter');
    await page.locator('.aj-task', { hasText: 'Metni yaz' }).waitFor();

    // Notlar sekmesi ve daraltma hatırlanır
    await page.getByRole('tab', { name: 'Notlar' }).click();
    await page.locator('.aj-task', { hasText: 'Çekim notu' }).waitFor();
    await page.getByRole('button', { name: 'Çalışma alanını daralt' }).click();
    assert.equal(await page.locator('#aj-list').isVisible(), false);
    await page.reload();
    await page.locator('.aj-row').first().waitFor();
    assert.equal(await page.locator('#aj-list').isVisible(), false);
    await page.getByRole('button', { name: 'Çalışma alanını aç' }).click();
    await page.locator('.aj-task', { hasText: 'Çekim notu' }).waitFor();

    // Panel daralmışken de çalışan ana düğme: içerik planlama penceresi
    await page.getByRole('button', { name: 'İçerik planla', exact: true }).click();
    await page.getByRole('dialog').waitFor();
    assert.deepEqual(problems, []);
  } finally { await browser.close(); await srv.stop(); }
});
