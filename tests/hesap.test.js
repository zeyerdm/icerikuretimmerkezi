// Çevrimiçi sürüm: hesap açma, giriş, oturum, şifre sıfırlama ve hesaplar arası veri ayrımı
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createGateway, COOKIE } from '../server/hosted/gateway.js';
import { createAccountStore, hashPassword, verifyPassword } from '../server/hosted/accounts.js';
import { createMailer } from '../server/hosted/mailer.js';

let gw, server, base, dir;
const sent = [];
const mailer = { configured: true, async sendReset(to, link) { sent.push({ to, link }); } };

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-hesap-'));
  gw = createGateway({ dir, publicUrl: 'https://app.ornek.com', secureCookie: false, mailer, log: () => {}, appOptions: { queueAutostart: false, aiRetryDelays: [0, 0] } });
  server = await new Promise(r => { const s = gw.app.listen(0, '127.0.0.1', () => r(s)); });
  base = `http://localhost:${server.address().port}`;
});
after(async () => {
  await new Promise(r => { server.close(r); server.closeAllConnections(); });
  gw.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const cookieOf = res => { const m = /zv_oturum=([^;]*)/.exec(res.headers.get('set-cookie') || ''); return m ? m[1] : null; };
async function req(method, url, { form, json, cookie, headers = {} } = {}) {
  const init = { method, redirect: 'manual', headers: Object.assign({}, headers) };
  if (cookie) init.headers.Cookie = `${COOKIE}=${cookie}`;
  // Formlar varsayılan olarak sözleşme ve aydınlatma metni onayıyla gider (onaysız durumu sınamak için terms: '' verilir)
  if (form) { init.body = new URLSearchParams(Object.assign({ terms: '1', abroad: '1' }, form)).toString(); init.headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
  if (json) { init.body = JSON.stringify(json); init.headers['Content-Type'] = 'application/json'; }
  const res = await fetch(base + url, init);
  const type = res.headers.get('content-type') || '';
  const body = type.includes('json') ? await res.json() : await res.text();
  return { status: res.status, body, location: res.headers.get('location'), cookie: cookieOf(res), headers: res.headers };
}
const register = (email, password = 'gizli-sifre-1') => req('POST', '/hesap/kayit', { form: { email, password, password2: password } });

test('girişsiz istek giriş sayfasına gider, API 401 döner', async () => {
  const page = await req('GET', '/');
  assert.equal(page.status, 302);
  assert.equal(page.location, '/hesap/giris');
  const deep = await req('GET', '/index.html');
  assert.equal(deep.location, '/hesap/giris?next=%2Findex.html');
  const api = await req('GET', '/api/brands');
  assert.equal(api.status, 401);
  assert.equal(api.body.error.code, 'LOGIN_REQUIRED');
  const login = await req('GET', '/hesap/giris');
  assert.equal(login.status, 200);
  assert.match(login.body, /Giriş yap/);
  assert.match(login.headers.get('content-security-policy'), /default-src 'self'/);
});

test('hesap açılır; her hesabın verisi ayrı klasörde ve birbirine kapalı', async () => {
  const a = await register('Ayse@Ornek.com');
  assert.equal(a.status, 303);
  assert.equal(a.location, '/');
  assert.ok(a.cookie, 'oturum çerezi verilmedi');
  assert.match(a.headers.get('set-cookie'), /HttpOnly/);
  assert.match(a.headers.get('set-cookie'), /SameSite=Lax/);

  const brand = await req('POST', '/api/brands', { cookie: a.cookie, json: { name: 'Ayşe Kafe' } });
  assert.equal(brand.status, 201);
  const sys = await req('GET', '/api/system', { cookie: a.cookie });
  assert.equal(sys.body.hosted, true);
  assert.equal(sys.body.account.email, 'ayse@ornek.com');
  assert.equal(sys.body.instance, undefined, 'sunucu klasörü dışarı verildi');

  const b = await register('mehmet@ornek.com');
  const list = await req('GET', '/api/brands', { cookie: b.cookie });
  assert.equal(list.status, 200);
  assert.equal(list.body.brands.length, 0, 'başka hesabın markası göründü');
  const peek = await req('GET', `/api/brands/${brand.body.brand.id}`, { cookie: b.cookie });
  assert.equal(peek.status, 404);

  const folders = fs.readdirSync(path.join(dir, 'hesaplar'));
  assert.equal(folders.length, 2);
  for (const f of folders) assert.ok(fs.existsSync(path.join(dir, 'hesaplar', f, 'app.db')));
});

test('kayıt doğrulaması: aynı e-posta, kısa şifre, uyuşmayan şifre', async () => {
  assert.equal((await register('ayse@ornek.com')).status, 409);
  assert.equal((await register('kisa@ornek.com', '1234')).status, 400);
  assert.equal((await register('gecersiz')).status, 400);
  const mismatch = await req('POST', '/hesap/kayit', { form: { email: 'x@ornek.com', password: 'gizli-sifre-1', password2: 'baska-sifre-2' } });
  assert.equal(mismatch.status, 400);
  assert.match(mismatch.body, /aynı değil/);
});

test('giriş, yönlendirme güvenliği, çıkış', async () => {
  const bad = await req('POST', '/hesap/giris', { form: { email: 'ayse@ornek.com', password: 'yanlis-sifre' } });
  assert.equal(bad.status, 401);
  assert.equal(bad.cookie, null);
  const none = await req('POST', '/hesap/giris', { form: { email: 'yok@ornek.com', password: 'gizli-sifre-1' } });
  assert.equal(none.status, 401);
  assert.equal(bad.body.match(/E-posta ya da şifre yanlış/)[0], none.body.match(/E-posta ya da şifre yanlış/)[0], 'hesap var/yok ayırt edildi');

  const ok = await req('POST', '/hesap/giris', { form: { email: ' AYSE@ornek.com ', password: 'gizli-sifre-1', next: '//kotu.com' } });
  assert.equal(ok.status, 303);
  assert.equal(ok.location, '/', 'başka siteye yönlendirme açığı');
  const deep = await req('POST', '/hesap/giris', { form: { email: 'ayse@ornek.com', password: 'gizli-sifre-1', next: '/#/fikirler' } });
  assert.equal(deep.location, '/#/fikirler');
  assert.equal((await req('GET', '/api/brands', { cookie: ok.cookie })).body.brands.length, 1);

  const out = await req('POST', '/hesap/cikis', { cookie: ok.cookie });
  assert.equal(out.status, 303);
  assert.equal((await req('GET', '/api/brands', { cookie: ok.cookie })).status, 401, 'çıkıştan sonra oturum açık kaldı');
  assert.equal((await req('GET', '/api/brands', { cookie: deep.cookie })).status, 200, 'diğer cihazdaki oturum kapandı');
});

test('çok fazla yanlış girişte kilit', async () => {
  await register('kilit@ornek.com');
  let last;
  for (let i = 0; i < 11; i++) last = await req('POST', '/hesap/giris', { form: { email: 'kilit@ornek.com', password: 'yanlis-' + i } });
  assert.equal(last.status, 429);
  const right = await req('POST', '/hesap/giris', { form: { email: 'kilit@ornek.com', password: 'gizli-sifre-1' } });
  assert.equal(right.status, 429, 'kilitliyken doğru şifre de beklemeli');
});

test('şifre sıfırlama: e-posta bağlantısı bir kez ve süreli çalışır, eski oturumlar kapanır', async () => {
  const old = await req('POST', '/hesap/giris', { form: { email: 'mehmet@ornek.com', password: 'gizli-sifre-1' } });
  sent.length = 0;
  const ask = await req('POST', '/hesap/sifremi-unuttum', { form: { email: 'mehmet@ornek.com' } });
  assert.equal(ask.status, 200);
  const unknown = await req('POST', '/hesap/sifremi-unuttum', { form: { email: 'kimse@ornek.com' } });
  assert.equal(unknown.status, 200);
  assert.match(unknown.body, /bir hesap varsa/, 'kayıtsız e-posta için farklı yanıt');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'mehmet@ornek.com');
  assert.ok(sent[0].link.startsWith('https://app.ornek.com/hesap/sifre-yenile?t='), 'bağlantı PUBLIC_URL ile kurulmadı');
  const t = new URL(sent[0].link).searchParams.get('t');

  assert.match((await req('GET', `/hesap/sifre-yenile?t=${encodeURIComponent(t)}`)).body, /Şifreyi kaydet/);
  const done = await req('POST', '/hesap/sifre-yenile', { form: { t, password: 'yeni-sifre-22', password2: 'yeni-sifre-22' } });
  assert.equal(done.status, 303);
  assert.ok(done.cookie);
  assert.equal((await req('GET', '/api/brands', { cookie: old.cookie })).status, 401, 'eski oturum açık kaldı');
  const again = await req('POST', '/hesap/sifre-yenile', { form: { t, password: 'baska-sifre-33', password2: 'baska-sifre-33' } });
  assert.equal(again.status, 400, 'bağlantı ikinci kez kullanıldı');
  assert.equal((await req('POST', '/hesap/giris', { form: { email: 'mehmet@ornek.com', password: 'gizli-sifre-1' } })).status, 401);
  assert.equal((await req('POST', '/hesap/giris', { form: { email: 'mehmet@ornek.com', password: 'yeni-sifre-22' } })).status, 303);
});

test('sıfırlama bağlantısının süresi dolar; oturum 30 gün sonra kapanır', () => {
  let now = Date.parse('2026-01-01T00:00:00Z');
  const store = createAccountStore(':memory:', { clock: () => now });
  const r = store.register('saat@ornek.com', 'gizli-sifre-1');
  const reset = store.createReset('saat@ornek.com');
  assert.equal(store.createReset('yok@ornek.com'), null);
  now += 61 * 60 * 1000;
  assert.equal(store.resetValid(reset.token), false);
  assert.throws(() => store.useReset(reset.token, 'yeni-sifre-22'), /süresi dolmuş/);
  assert.ok(store.fromSession(r.session.token));
  now += 30 * 86400 * 1000;
  assert.equal(store.fromSession(r.session.token), null);
  store.close();
});

test('şifreler düz saklanmaz; oturum anahtarı veritabanında yok', () => {
  const h = hashPassword('gizli-sifre-1');
  assert.ok(h.startsWith('scrypt$'));
  assert.ok(!h.includes('gizli'));
  assert.equal(verifyPassword('gizli-sifre-1', h), true);
  assert.equal(verifyPassword('gizli-sifre-2', h), false);
  const raw = fs.readFileSync(path.join(dir, 'accounts.db')).toString('latin1');
  assert.ok(!raw.includes('gizli-sifre-1'));
});

test('şifre değiştirme', async () => {
  const s = await register('degis@ornek.com');
  const wrong = await req('POST', '/hesap/sifre-degistir', { cookie: s.cookie, form: { old: 'yanlis-olan', password: 'yeni-sifre-22', password2: 'yeni-sifre-22' } });
  assert.equal(wrong.status, 400);
  const ok = await req('POST', '/hesap/sifre-degistir', { cookie: s.cookie, form: { old: 'gizli-sifre-1', password: 'yeni-sifre-22', password2: 'yeni-sifre-22' } });
  assert.equal(ok.status, 200);
  assert.ok(ok.cookie, 'bu cihaza yeni oturum verilmedi');
  assert.equal((await req('GET', '/api/brands', { cookie: s.cookie })).status, 401);
  assert.equal((await req('GET', '/api/brands', { cookie: ok.cookie })).status, 200);
});

test('sunucuya dokunan işlemler kapalı; başka siteden istek reddedilir', async () => {
  const s = await req('POST', '/hesap/giris', { form: { email: 'ayse@ornek.com', password: 'gizli-sifre-1' } });
  for (const [m, u, body] of [['POST', '/api/system/restart', {}], ['POST', '/api/system/check', {}], ['PUT', '/api/settings/update-token', { token: 'x'.repeat(30) }], ['PUT', '/api/settings/backup', { copyDir: '/etc' }], ['PUT', '/api/remote', { enabled: true }]]) {
    const r = await req(m, u, { cookie: s.cookie, json: body });
    assert.equal(r.status, 403, `${m} ${u} açık`);
  }
  const remote = await req('GET', '/api/remote', { cookie: s.cookie });
  assert.equal(remote.body.available, false);
  const cross = await req('POST', '/api/brands', { cookie: s.cookie, json: { name: 'X' }, headers: { Origin: 'https://kotu.com' } });
  assert.equal(cross.status, 403);
  const same = await req('POST', '/api/brands', { cookie: s.cookie, json: { name: 'Y' }, headers: { Origin: base } });
  assert.equal(same.status, 201);
});

test('e-posta servisi: Resend isteği doğru kurulur, anahtar yoksa gönderilmez', async () => {
  const calls = [];
  const m = createMailer({ apiKey: 're_test', from: 'Zanvas <hesap@ornek.com>', fetchImpl: async (url, init) => { calls.push({ url, init }); return new Response('{}', { status: 200 }); } });
  await m.sendReset('a@ornek.com', 'https://app.ornek.com/hesap/sifre-yenile?t=abc');
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer re_test');
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body.to, ['a@ornek.com']);
  assert.match(body.text, /t=abc/);
  const off = createMailer({ apiKey: '', from: '' });
  assert.equal(off.configured, false);
  await assert.rejects(() => off.sendReset('a@ornek.com', 'x'));
});

test('kodla giriş: e-posta adımı yok, her kod ayrı hesap, listeden çıkan kod kapanır', async () => {
  const { parseAccessCodes } = await import('../server/hosted/gateway.js');
  const warns = [];
  const parsed = parseAccessCodes('zeynep=Kod-Zeynep-123;Ayse = Kod-Ayse-4567\nkisa=123;bozuk satır;zeynep=Kod-Iki-Kez-99', w => warns.push(w));
  assert.deepEqual(parsed.map(c => c.label), ['zeynep', 'ayse']);
  assert.equal(warns.length, 3);

  const kdir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-kod-'));
  const mk = codes => createGateway({ dir: kdir, secureCookie: false, mailer, log: () => {}, accessCodes: codes, appOptions: { queueAutostart: false } });
  let g = mk('zeynep=Kod-Zeynep-123;ayse=Kod-Ayse-4567');
  let s = await new Promise(r => { const x = g.app.listen(0, '127.0.0.1', () => r(x)); });
  let kb = `http://localhost:${s.address().port}`;
  const kreq = async (method, url, { form, json, cookie } = {}) => {
    const init = { method, redirect: 'manual', headers: {} };
    if (cookie) init.headers.Cookie = `${COOKIE}=${cookie}`;
    if (form) { init.body = new URLSearchParams(Object.assign({ terms: '1', abroad: '1' }, form)).toString(); init.headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
    if (json) { init.body = JSON.stringify(json); init.headers['Content-Type'] = 'application/json'; }
    const res = await fetch(kb + url, init);
    const type = res.headers.get('content-type') || '';
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.text(), location: res.headers.get('location'), cookie: cookieOf(res) };
  };
  try {
    const page = await kreq('GET', '/hesap/giris');
    assert.match(page.body, /Giriş kodu/);
    assert.doesNotMatch(page.body, /name="email"/);
    assert.equal((await kreq('GET', '/hesap/kayit')).location, '/hesap/giris');
    assert.equal((await kreq('POST', '/hesap/kayit', { form: { email: 'a@b.com', password: 'gizli-sifre-1', password2: 'gizli-sifre-1' } })).location, '/hesap/giris');
    assert.equal((await kreq('GET', '/hesap/sifremi-unuttum')).location, '/hesap/giris');

    const bad = await kreq('POST', '/hesap/giris', { form: { code: 'yanlis-kod-000' } });
    assert.equal(bad.status, 401);
    const z = await kreq('POST', '/hesap/giris', { form: { code: ' Kod-Zeynep-123 ' } });
    assert.equal(z.status, 303);
    assert.ok(z.cookie);
    const sys = await kreq('GET', '/api/system', { cookie: z.cookie });
    assert.deepEqual(sys.body.account, { email: 'zeynep', code: true });
    const brand = await kreq('POST', '/api/brands', { cookie: z.cookie, json: { name: 'Zeynep Marka' } });
    assert.equal(brand.status, 201);

    const a = await kreq('POST', '/hesap/giris', { form: { code: 'Kod-Ayse-4567' } });
    assert.equal((await kreq('GET', '/api/brands', { cookie: a.cookie })).body.brands.length, 0, 'kod hesapları ayrı değil');

    const z2 = await kreq('POST', '/hesap/giris', { form: { code: 'Kod-Zeynep-123' } });
    assert.equal((await kreq('GET', '/api/brands', { cookie: z2.cookie })).body.brands.length, 1, 'aynı kodla aynı hesaba girilmedi');
  } finally {
    await new Promise(r => { s.close(r); s.closeAllConnections(); });
    g.close();
  }

  // Ayşe listeden çıkarıldı, Zeynep'in kodu değişti: Ayşe'nin oturumu kapanır, Zeynep verisini korur
  g = mk('zeynep=Yeni-Zeynep-Kodu-1');
  s = await new Promise(r => { const x = g.app.listen(0, '127.0.0.1', () => r(x)); });
  kb = `http://localhost:${s.address().port}`;
  try {
    assert.equal((await kreq('POST', '/hesap/giris', { form: { code: 'Kod-Ayse-4567' } })).status, 401);
    assert.equal((await kreq('POST', '/hesap/giris', { form: { code: 'Kod-Zeynep-123' } })).status, 401, 'eski kod çalıştı');
    const z = await kreq('POST', '/hesap/giris', { form: { code: 'Yeni-Zeynep-Kodu-1' } });
    assert.equal((await kreq('GET', '/api/brands', { cookie: z.cookie })).body.brands[0].name, 'Zeynep Marka');
  } finally {
    await new Promise(r => { s.close(r); s.closeAllConnections(); });
    g.close();
    fs.rmSync(kdir, { recursive: true, force: true });
  }
});

test('alan adıyla (vekil sunucu arkasından) gelen istek 403 almaz', async () => {
  const http = await import('node:http');
  const r = await register('alanadi@ornek.com');
  const call = (method, p, body) => new Promise((resolve, reject) => {
    const q = http.request({ host: '127.0.0.1', port: server.address().port, method, path: p, headers: { Host: 'app.ornek.com', Cookie: `${COOKIE}=${r.cookie}`, 'Content-Type': 'application/json', Origin: 'https://app.ornek.com', 'X-Forwarded-Proto': 'https' } }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => resolve({ status: res.statusCode, body: d })); });
    q.on('error', reject); if (body) q.write(JSON.stringify(body)); q.end();
  });
  assert.equal((await call('GET', '/')).status, 200);
  assert.equal((await call('GET', '/api/brands')).status, 200);
  assert.equal((await call('POST', '/api/brands', { name: 'Alan Adı Markası' })).status, 201);
});

test('giriş ve çıkış tarayıcı önbelleğini temizletir (güncelleme sonrası eski dosya kalmaz)', async () => {
  const r = await register('onbellek@ornek.com');
  assert.equal(r.headers.get('clear-site-data'), '"cache"');
  const out = await req('POST', '/hesap/cikis', { cookie: r.cookie });
  assert.equal(out.status, 303);
  assert.equal(out.headers.get('clear-site-data'), '"cache"');
});
