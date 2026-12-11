// Demo sürüme hazırlık: giriş öncesi sözleşme/KVKK onayı, herkes kendi AI anahtarını bağlar (BYOK),
// işletmeciye merkezi hata kaydı + e-posta uyarısı, hazır örnek marka (post, haftalık kılavuz, iş listesi)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createGateway, COOKIE } from '../server/hosted/gateway.js';
import { createAccountStore } from '../server/hosted/accounts.js';
import { TERMS_VERSION } from '../server/hosted/legal.js';
import { startServer } from './helpers.js';

const FAKE_KEY = 'AIzaSyTEST-sunucu-anahtari-0123456789abcd';
let gw, server, base, dir, savedKey;
const mails = [];
const mailer = { configured: true, async sendReset() {}, async send(m) { mails.push(m); } };

before(async () => {
  savedKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = FAKE_KEY; // sunucuda anahtar olsa bile hesaplara verilmemeli
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-demo-'));
  // Sözleşme sürümü gelmeden önce açılmış bir hesap (eski oturum): onay sayfasına düşmeli
  const pre = createAccountStore(path.join(dir, 'accounts.db'));
  pre.register('eski@ornek.com', 'gizli-sifre-1');
  pre.close();
  gw = createGateway({ dir, publicUrl: 'https://app.ornek.com', secureCookie: false, mailer, log: () => {}, admins: 'yonetici@ornek.com', alertTo: 'uyari@ornek.com',
    appOptions: { queueAutostart: false, aiRetryDelays: [0, 0] } });
  server = await new Promise(r => { const s = gw.app.listen(0, '127.0.0.1', () => r(s)); });
  base = `http://localhost:${server.address().port}`;
});
after(async () => {
  if (savedKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = savedKey;
  await new Promise(r => { server.close(r); server.closeAllConnections(); });
  gw.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const cookieOf = res => { const m = /zv_oturum=([^;]*)/.exec(res.headers.get('set-cookie') || ''); return m ? m[1] : null; };
async function req(method, url, { form, json, cookie } = {}) {
  const init = { method, redirect: 'manual', headers: {} };
  if (cookie) init.headers.Cookie = `${COOKIE}=${cookie}`;
  if (form) { init.body = new URLSearchParams(form).toString(); init.headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
  if (json) { init.body = JSON.stringify(json); init.headers['Content-Type'] = 'application/json'; }
  const res = await fetch(base + url, init);
  const type = res.headers.get('content-type') || '';
  return { status: res.status, body: type.includes('json') ? await res.json() : await res.text(), location: res.headers.get('location'), cookie: cookieOf(res), headers: res.headers };
}
const OK = { terms: '1', abroad: '1' };
const register = email => req('POST', '/hesap/kayit', { form: Object.assign({ email, password: 'gizli-sifre-1', password2: 'gizli-sifre-1' }, OK) });

test('sözleşme, KVKK ve gizlilik metinleri giriş yapmadan okunur', async () => {
  for (const [url, title] of [['/hesap/sozlesme', /Demo Kullanım ve Gizlilik Sözleşmesi/], ['/hesap/kvkk', /KVKK Aydınlatma Metni/], ['/hesap/gizlilik', /Gizlilik ve Çerez Politikası/]]) {
    const r = await req('GET', url);
    assert.equal(r.status, 200, url);
    assert.match(r.body, title);
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
    assert.doesNotMatch(r.body, /<script/i);
  }
  const agreement = (await req('GET', '/hesap/sozlesme')).body;
  assert.match(agreement, /Deneme sürümüdür, veriler silinebilir, garanti yoktur/);
  assert.match(agreement, /kopyalamamak/);
  assert.match(agreement, /gerçek kişi/);
  assert.match(agreement, /ortak kullandığı bir yapay zekâ anahtarı <b>yoktur<\/b>/);
  const kvkk = (await req('GET', '/hesap/kvkk')).body;
  assert.match(kvkk, /Veri sorumlusu/);
  assert.match(kvkk, /yurt dışında/);
  assert.match(kvkk, /KVKK m\. 9/);
  // Giriş sayfası: ilk uyarı (kendi anahtarın) + iki zorunlu onay kutusu + metinlere bağlantı
  const login = (await req('GET', '/hesap/giris')).body;
  assert.match(login, /ortak bir yapay zekâ anahtarı yok/);
  assert.equal((login.match(/type="checkbox"[^>]*required/g) || []).length, 2);
  assert.match(login, /href="\/hesap\/sozlesme"/);
  assert.match(login, /href="\/hesap\/kvkk"/);
});

test('onay kutuları işaretlenmeden hesap açılmaz ve giriş yapılmaz; onay hesapta saklanır', async () => {
  const noTerms = await req('POST', '/hesap/kayit', { form: { email: 'onaysiz@ornek.com', password: 'gizli-sifre-1', password2: 'gizli-sifre-1', terms: '1' } });
  assert.equal(noTerms.status, 400);
  assert.equal(noTerms.cookie, null);
  assert.match(noTerms.body, /onaylaman gerekiyor/);

  const ok = await register('onayli@ornek.com');
  assert.equal(ok.status, 303);
  const noLogin = await req('POST', '/hesap/giris', { form: { email: 'onayli@ornek.com', password: 'gizli-sifre-1' } });
  assert.equal(noLogin.status, 400);
  assert.equal(noLogin.cookie, null);
  const login = await req('POST', '/hesap/giris', { form: Object.assign({ email: 'onayli@ornek.com', password: 'gizli-sifre-1' }, OK) });
  assert.equal(login.status, 303);
  assert.equal(gw.accounts.fromSession(login.cookie).termsVersion, TERMS_VERSION);
});

test('sözleşmeden önce açılmış oturum önce onay sayfasına gider', async () => {
  const store = createAccountStore(path.join(dir, 'accounts.db'));
  const s = store.login('eski@ornek.com', 'gizli-sifre-1').session; // onaysız oturum (eski kayıt gibi)
  store.close();
  const page = await req('GET', '/', { cookie: s.token });
  assert.equal(page.status, 302);
  assert.equal(page.location, '/hesap/onay');
  const api = await req('GET', '/api/brands', { cookie: s.token });
  assert.equal(api.status, 403);
  assert.equal(api.body.error.code, 'TERMS_REQUIRED');
  const form = await req('GET', '/hesap/onay', { cookie: s.token });
  assert.match(form.body, /Onayla ve devam et/);
  assert.equal((await req('POST', '/hesap/onay', { cookie: s.token, form: { terms: '1' } })).status, 400);
  const done = await req('POST', '/hesap/onay', { cookie: s.token, form: Object.assign({ next: '/' }, OK) });
  assert.equal(done.status, 303);
  assert.equal((await req('GET', '/api/brands', { cookie: s.token })).status, 200);
});

test('çevrimiçi sürümde sunucunun AI anahtarı hiçbir hesaba verilmez (herkes kendi anahtarını bağlar)', async () => {
  const a = await register('anahtar@ornek.com');
  const st = await req('GET', '/api/settings', { cookie: a.cookie });
  assert.equal(st.status, 200);
  assert.notEqual(st.body.ai.source, 'env');
  assert.equal(st.body.ai.keyHint, null);
  const ov = await req('GET', '/api/ai', { cookie: a.cookie });
  assert.equal(ov.status, 200);
  const gem = ov.body.providers.find(p => p.id === 'gemini');
  assert.equal(gem.configured, false, 'sunucu anahtarı hesaba geçti');
  assert.notEqual(gem.source, 'env');
  assert.doesNotMatch(JSON.stringify(ov.body), /abcd/);
  // Kendi anahtarını kaydedince yalnız onunki kullanılır (eski uç nokta denemeden kaydeder)
  const put = await req('PUT', '/api/settings/ai', { cookie: a.cookie, json: { apiKey: 'AIzaSyKULLANICI-kendi-anahtari-9876543210zz' } });
  assert.equal(put.status, 200);
  assert.equal(put.body.ai.source, 'settings');
  assert.equal(put.body.ai.keyHint, '••••10zz');

  // Bilgisayardaki tek kişilik kullanımda ortam değişkeni hâlâ geçerli
  const local = await startServer();
  try {
    const ls = await local.request('GET', '/api/settings');
    assert.equal(ls.data.ai.source, 'env');
  } finally { await local.stop(); }
});

test('hesaplardaki hatalar işletmecinin kaydına düşer, e-posta uyarısı seyrek gider, sayfayı yalnız yönetici görür', async () => {
  const u = await register('hata@ornek.com');
  const before = mails.length;
  const e1 = await req('POST', '/api/errors/client', { cookie: u.cookie, json: { message: `Bir şey bozuldu ${FAKE_KEY}`, source: '/#/takvim' } });
  assert.equal(e1.status, 201);
  await req('POST', '/api/errors/client', { cookie: u.cookie, json: { message: 'İkinci hata', source: '/#/notlar' } });
  await new Promise(r => setTimeout(r, 50));

  const lines = fs.readFileSync(path.join(dir, 'hatalar.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  const mine = lines.filter(l => l.kind === 'arayuz');
  assert.ok(mine.length >= 2);
  assert.doesNotMatch(JSON.stringify(mine), /0123456789abcd/, 'anahtar kayda yazıldı');
  assert.match(mine[0].message, /\[gizlendi\]/);
  assert.equal(mine[0].account.length, 8);

  assert.equal(mails.length - before, 1, 'yarım saat içinde tek uyarı gitmeli');
  const m = mails[mails.length - 1];
  assert.equal(m.to, 'uyari@ornek.com');
  assert.match(m.text, /Bir şey bozuldu/);
  assert.match(m.text, /https:\/\/app\.ornek\.com\/hesap\/hatalar/);

  const other = await req('GET', '/hesap/hatalar', { cookie: u.cookie });
  assert.doesNotMatch(String(other.body), /Hata kaydı/);
  const admin = await register('yonetici@ornek.com');
  const page = await req('GET', '/hesap/hatalar', { cookie: admin.cookie });
  assert.equal(page.status, 200);
  assert.match(page.body, /Hata kaydı/);
  assert.match(page.body, /İkinci hata/);
});

test('örnek marka: kurgusal kahve markası; logo, renkler, postlar, haftalık kılavuz ve iş listesi hazır gelir', async () => {
  const s = await startServer();
  try {
    const b = (await s.request('POST', '/api/brands/demo')).data.brand;
    assert.equal(b.name, 'Ders Arası Kahve');
    assert.equal(b.colors.primary, '#c2410c');
    const posts = (await s.request('GET', `/api/brands/${b.id}/posts`)).data.posts;
    assert.equal(posts.length, 3);
    const guides = (await s.request('GET', `/api/brands/${b.id}/guides`)).data.guides;
    assert.equal(guides.length, 1);
    const g = guides[0];
    assert.equal(g.title, 'Vize haftası planı');
    assert.ok(g.agenda.length >= 3 && g.todos.length >= 3);
    assert.deepEqual(g.posts.map(p => p.decision), ['onay', 'duzelt', '']);
    assert.ok(g.posts.every(p => posts.some(x => x.id === p.postId) && p.feedback.length === 1));
    const lists = (await s.request('GET', `/api/brands/${b.id}/work-lists`)).data.lists;
    assert.equal(lists.length, 1);
    assert.equal(lists[0].counts.total, 6);
    // İkinci tıklama yeni marka açmaz
    const again = (await s.request('POST', '/api/brands/demo')).data;
    assert.equal(again.created, false);
    assert.equal((await s.request('GET', `/api/brands/${b.id}/guides`)).data.guides.length, 1);
  } finally { await s.stop(); }
});
