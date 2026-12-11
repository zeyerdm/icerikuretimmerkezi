// Bilgisayardaki verilerin çevrimiçi hesaba taşınması: yerelde yedek al, kodla giriş yapılan hesaba yükle
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, PNG_1PX } from './helpers.js';
import { createGateway, COOKIE } from '../server/hosted/gateway.js';

test('yerel yedek çevrimiçi hesaba yüklenince markalar, içerikler ve dosyalar gelir', async () => {
  const local = await startServer({ queueAutostart: false });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-tasi-'));
  const gw = createGateway({ dir, secureCookie: false, log: () => {}, accessCodes: 'zeynep=Tasima-Kodu-12345', appOptions: { queueAutostart: false } });
  const srv = await new Promise(r => { const s = gw.app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://localhost:${srv.address().port}`;
  try {
    // Bilgisayardaki uygulama: 3 marka, bir fikir, bir logo
    const ids = [];
    for (const name of ['Birinci Şirket', 'İkinci Şirket', 'Üçüncü Şirket']) ids.push((await local.request('POST', '/api/brands', { name })).data.brand.id);
    assert.equal((await local.request('POST', `/api/brands/${ids[0]}/ideas`, { title: 'Bahar kampanyası', category: 'egitici' })).status, 201);
    const up = await local.request('POST', `/api/brands/${ids[1]}/assets?category=logo&label=Logo`, PNG_1PX, { 'Content-Type': 'image/png' });
    assert.equal(up.status, 201, JSON.stringify(up.data));
    const backup = (await local.request('POST', '/api/backups')).data.backup;
    const zip = (await local.request('GET', `/api/backups/${encodeURIComponent(backup.name)}`)).data;
    assert.ok(Buffer.isBuffer(zip) && zip.length > 100);

    // Çevrimiçi: kodla gir, yedeği yükle
    const login = await fetch(base + '/hesap/giris', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'code=Tasima-Kodu-12345&terms=1&abroad=1' });
    const cookie = `${COOKIE}=${/zv_oturum=([^;]*)/.exec(login.headers.get('set-cookie'))[1]}`;
    const res = await fetch(base + '/api/backups/restore-upload', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/zip' }, body: zip });
    assert.equal(res.status, 200, await res.clone().text());

    const brands = await (await fetch(base + '/api/brands', { headers: { Cookie: cookie } })).json();
    assert.deepEqual(brands.brands.map(b => b.name).sort(), ['Birinci Şirket', 'Üçüncü Şirket', 'İkinci Şirket'].sort());
    const ideas = await (await fetch(base + `/api/brands/${ids[0]}/ideas`, { headers: { Cookie: cookie } })).json();
    assert.ok(JSON.stringify(ideas).includes('Bahar kampanyası'));
    const assets = await (await fetch(base + `/api/brands/${ids[1]}/assets`, { headers: { Cookie: cookie } })).json();
    const logo = (assets.assets || []).find(a => a.category === 'logo');
    assert.ok(logo, 'logo taşınmadı');
    const file = await fetch(base + `/api/brands/${ids[1]}/assets/${logo.id}/file`, { headers: { Cookie: cookie } });
    assert.equal(file.status, 200);
  } finally {
    await new Promise(r => { srv.close(r); srv.closeAllConnections(); });
    gw.close();
    await local.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
