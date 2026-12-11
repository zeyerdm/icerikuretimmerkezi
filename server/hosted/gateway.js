// Çok hesaplı sunucu: giriş katmanı + hesap başına ayrı uygulama.
// Her hesabın verisi <dir>/hesaplar/<hesapId>/ klasöründedir (kendi app.db'si, kendi şifreli
// anahtarları, kendi dosyaları). Oturum çerezi doğrulanınca istek o hesabın uygulamasına geçer;
// hesaplar birbirinin verisine hiçbir yoldan ulaşamaz.
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../app.js';
import { createAccountStore, AccountError } from './accounts.js';
import { createMailer } from './mailer.js';
import { loginPage, codeLoginPage, registerPage, forgotPage, resetPage, changePage, incidentsPage, agreementPage, kvkkPage, privacyPage, consentPage, consentGiven, CONSENT_ERROR, STYLE } from './pages.js';
import { TERMS_VERSION, operator } from './legal.js';
import { createIncidentLog } from './incidents.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LOGO = fs.readFileSync(path.join(HERE, 'logo.svg'));
const ICON = fs.readFileSync(path.join(HERE, 'icon.svg'));
export const COOKIE = 'zv_oturum';

// Basit hız sınırı (bellekte): anahtar başına pencere içinde en çok n deneme
function limiter(max, windowMs, clock) {
  const hits = new Map();
  return {
    hit(key) {
      const t = clock();
      const h = hits.get(key);
      if (!h || h.until <= t) { hits.set(key, { n: 1, until: t + windowMs }); return true; }
      h.n++;
      if (hits.size > 50000) for (const [k, v] of hits) if (v.until <= t) hits.delete(k);
      return h.n <= max;
    },
    reset(key) { hits.delete(key); }
  };
}

function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const safeNext = v => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') && !v.startsWith('/hesap/')) ? v : '/';

function pageHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
}

// ACCESS_CODES="zeynep=UzunGizliKod1;ayse=BaskaKod2": her satır bir kişi (etiket = hesap).
// Kod değişse de etiket aynı kaldıkça veriler korunur; satır silinince o kişi giremez.
export const MIN_CODE = 10;
export function parseAccessCodes(raw, warn = () => {}) {
  const out = [];
  const seen = new Set();
  for (const part of String(raw || '').split(/[;\n,]+/)) {
    const i = part.indexOf('=');
    if (i < 0) { if (part.trim()) warn('  ACCESS_CODES: "etiket=kod" biçiminde olmayan satır atlandı.'); continue; }
    const label = part.slice(0, i).trim().toLowerCase();
    const code = part.slice(i + 1).trim();
    if (!/^[a-z0-9-]{1,40}$/.test(label)) { warn(`  ACCESS_CODES: geçersiz etiket atlandı (yalnız küçük harf, rakam, tire).`); continue; }
    if (code.length < MIN_CODE) { warn(`  ACCESS_CODES: "${label}" kodu ${MIN_CODE} karakterden kısa, atlandı.`); continue; }
    if (seen.has(label)) { warn(`  ACCESS_CODES: "${label}" iki kez yazılmış, ikincisi atlandı.`); continue; }
    seen.add(label);
    out.push({ label, digest: crypto.createHash('sha256').update(code).digest() });
  }
  return out;
}

export function createGateway({
  dir = process.env.HOSTED_DIR || path.join(process.cwd(), 'data-hosted'),
  publicUrl = process.env.PUBLIC_URL || '',
  secureCookie = process.env.COOKIE_SECURE !== '0',
  mailer = createMailer(),
  clock = () => Date.now(),
  appOptions = {},
  log = (...a) => console.log(...a),
  accessCodes = process.env.ACCESS_CODES,
  alertTo = process.env.ALERT_EMAIL || operator().email,
  admins = process.env.ADMIN_ACCOUNTS || ''
} = {}) {
  // Kod modu: ACCESS_CODES ayarlıysa e-posta/şifre kapanır, yalnız verilen kodlarla girilir
  const codes = accessCodes ? parseAccessCodes(accessCodes, log) : null;
  const codeMode = Boolean(codes);
  const findCode = code => {
    const d = crypto.createHash('sha256').update(String(code || '').trim()).digest();
    let hit = null;
    for (const c of codes) if (crypto.timingSafeEqual(c.digest, d)) hit = c; // hepsi karşılaştırılır (süre sabit)
    return hit;
  };
  const labelOf = acc => acc && acc.email.endsWith('@kod.zanvas') ? acc.email.slice(0, -'@kod.zanvas'.length) : null;
  fs.mkdirSync(path.join(dir, 'hesaplar'), { recursive: true });
  const accounts = createAccountStore(path.join(dir, 'accounts.db'), { clock });
  const base = publicUrl.replace(/\/+$/, '');
  const mailReady = Boolean(mailer.configured && base);
  const loginLimit = limiter(10, 15 * 6e4, clock);
  const signupLimit = limiter(10, 60 * 6e4, clock);
  const resetLimit = limiter(5, 60 * 6e4, clock);
  // Bütün hesaplardaki beklenmeyen hatalar işletmecinin tek kaydında (+ e-posta uyarısı)
  const incidents = createIncidentLog({ file: path.join(dir, 'hatalar.log'), mailer, alertTo, publicUrl: base, clock, log });
  // ADMIN_ACCOUNTS="zeynep,ben@ornek.com": /hesap/hatalar sayfasını görebilen hesaplar (kod etiketi ya da e-posta)
  const adminSet = new Set(String(admins).split(/[;,\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean));

  // Hesap uygulamaları ilk istekte açılır ve bellekte tutulur
  const tenants = new Map();
  function tenant(id) {
    let t = tenants.get(id);
    if (!t) {
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('Geçersiz hesap kimliği');
      t = createApp(Object.assign({}, appOptions, { dataDir: path.join(dir, 'hesaplar', id), hosted: true, remoteAccess: false, restart: () => {}, onError: e => incidents.record(Object.assign({ account: id }, e)) }));
      tenants.set(id, t);
      try { t.backups.ensureDaily(); } catch (err) { log(`  Yedek alınamadı (${id}): ${err.message}`); }
    }
    return t;
  }

  // Giriş ve çıkışta tarayıcı önbelleği temizlenir: güncellemeden sonra eski uygulama dosyaları kalmaz
  const freshCache = res => res.setHeader('Clear-Site-Data', '"cache"');
  const setSession = (res, s) => { freshCache(res); res.setHeader('Set-Cookie', `${COOKIE}=${s.token}; Path=/; Max-Age=${s.maxAge}; HttpOnly; SameSite=Lax${secureCookie ? '; Secure' : ''}`); };
  const clearSession = res => { freshCache(res); res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secureCookie ? '; Secure' : ''}`); };
  const ip = req => String(req.ip || req.socket.remoteAddress || '');
  const html = (res, body, status = 200) => { pageHeaders(res); res.status(status).type('html').send(body); };

  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

  // Başka siteden gönderilen değiştirici istekler reddedilir (çerez SameSite=Lax'a ek önlem)
  app.use((req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    const origin = req.headers.origin;
    if (origin && origin !== 'null') {
      let host = '';
      try { host = new URL(origin).host; } catch { /* geçersiz */ }
      if (host !== req.headers.host) return res.status(403).json({ error: { code: 'CROSS_SITE', message: 'İstek başka bir siteden geldi.' } });
    }
    next();
  });

  app.get('/saglik', (req, res) => res.json({ ok: true }));
  app.get('/hesap/stil.css', (req, res) => { res.setHeader('Cache-Control', 'public, max-age=3600'); res.type('css').send(STYLE); });
  app.get('/hesap/logo.svg', (req, res) => { res.setHeader('Cache-Control', 'public, max-age=86400'); res.type('image/svg+xml').send(LOGO); });
  app.get('/hesap/icon.svg', (req, res) => { res.setHeader('Cache-Control', 'public, max-age=86400'); res.type('image/svg+xml').send(ICON); });

  // Hukuki metinler giriş yapmadan okunur
  app.get('/hesap/sozlesme', (req, res) => html(res, agreementPage()));
  app.get('/hesap/kvkk', (req, res) => html(res, kvkkPage()));
  app.get('/hesap/gizlilik', (req, res) => html(res, privacyPage()));

  const form = express.urlencoded({ extended: false, limit: '8kb' });
  const current = req => {
    const acc = accounts.fromSession(cookies(req)[COOKIE]);
    if (!acc || !codeMode) return acc;
    // Kod modunda yalnız hâlâ listede olan kodların hesapları açık kalır
    const label = labelOf(acc);
    return label && codes.some(c => c.label === label) ? Object.assign({}, acc, { email: label, code: true }) : null;
  };

  // Kod modunda e-posta adımları yok
  if (codeMode) {
    app.use(['/hesap/kayit', '/hesap/sifremi-unuttum', '/hesap/sifre-yenile', '/hesap/sifre-degistir'], (req, res) => res.redirect(303, '/hesap/giris'));
  }

  app.get('/hesap/giris', (req, res) => {
    if (current(req)) return res.redirect(303, safeNext(req.query.next));
    const notice = req.query.durum === 'cikis' ? 'Çıkış yaptın.' : req.query.durum === 'yenilendi' ? 'Şifren değişti; yeni şifrenle giriş yapabilirsin.' : '';
    html(res, codeMode ? codeLoginPage({ notice: req.query.durum === 'cikis' ? notice : '', next: safeNext(req.query.next) }) : loginPage({ notice, next: safeNext(req.query.next) }));
  });
  app.post('/hesap/giris', form, (req, res) => {
    const b = req.body || {};
    if (codeMode) {
      const key = `kod|${ip(req)}`;
      if (!loginLimit.hit(key)) return html(res, codeLoginPage({ error: 'Çok fazla yanlış deneme. 15 dakika sonra tekrar dene.' }), 429);
      if (!consentGiven(b)) return html(res, codeLoginPage({ error: CONSENT_ERROR, next: safeNext(b.next) }), 400);
      const hit = findCode(b.code);
      if (!hit) return html(res, codeLoginPage({ error: 'Kod yanlış.', next: safeNext(b.next) }), 401);
      loginLimit.reset(key);
      const r = accounts.loginLabel(hit.label);
      accounts.acceptTerms(r.account.id, TERMS_VERSION);
      tenant(r.account.id);
      setSession(res, r.session);
      if (!r.account.lastLoginAt) log(`  Yeni kod hesabı: ${hit.label}`);
      return res.redirect(303, safeNext(b.next));
    }
    const key = `${ip(req)}|${String(b.email || '').trim().toLowerCase()}`;
    if (!loginLimit.hit(key)) return html(res, loginPage({ email: b.email, error: 'Çok fazla yanlış deneme. 15 dakika sonra tekrar dene.' }), 429);
    if (!consentGiven(b)) return html(res, loginPage({ email: b.email, error: CONSENT_ERROR, next: safeNext(b.next) }), 400);
    try {
      const r = accounts.login(b.email, b.password);
      loginLimit.reset(key);
      accounts.acceptTerms(r.account.id, TERMS_VERSION);
      setSession(res, r.session);
      res.redirect(303, safeNext(b.next));
    } catch (err) {
      if (!(err instanceof AccountError)) throw err;
      html(res, loginPage({ email: b.email, error: err.message, next: safeNext(b.next) }), 401);
    }
  });

  app.get('/hesap/kayit', (req, res) => {
    if (current(req)) return res.redirect(303, '/');
    html(res, registerPage());
  });
  app.post('/hesap/kayit', form, (req, res) => {
    const b = req.body || {};
    if (!signupLimit.hit(ip(req))) return html(res, registerPage({ email: b.email, error: 'Bu ağdan çok fazla hesap açıldı. Bir saat sonra tekrar dene.' }), 429);
    if (String(b.password || '') !== String(b.password2 || '')) return html(res, registerPage({ email: b.email, error: 'İki şifre aynı değil.' }), 400);
    if (!consentGiven(b)) return html(res, registerPage({ email: b.email, error: CONSENT_ERROR }), 400);
    try {
      const r = accounts.register(b.email, b.password);
      accounts.acceptTerms(r.account.id, TERMS_VERSION);
      tenant(r.account.id); // veri klasörü hemen kurulur
      setSession(res, r.session);
      log(`  Yeni hesap: ${r.account.id}`);
      res.redirect(303, '/');
    } catch (err) {
      if (!(err instanceof AccountError)) throw err;
      html(res, registerPage({ email: b.email, error: err.message }), err.code === 'EXISTS' ? 409 : 400);
    }
  });

  app.get('/hesap/sifremi-unuttum', (req, res) => html(res, forgotPage({ mailReady })));
  app.post('/hesap/sifremi-unuttum', form, async (req, res, next) => {
    const b = req.body || {};
    const done = forgotPage({ mailReady, notice: 'Bu e-postayla bir hesap varsa şifre yenileme bağlantısı gönderildi. Gelen kutunu (ve gereksiz klasörünü) kontrol et.' });
    try {
      if (!resetLimit.hit(`${ip(req)}|${String(b.email || '').trim().toLowerCase()}`)) return html(res, forgotPage({ mailReady, email: b.email, error: 'Çok fazla istek. Bir saat sonra tekrar dene.' }), 429);
      if (!mailReady) return html(res, forgotPage({ mailReady, email: b.email }), 503);
      const r = accounts.createReset(b.email);
      // Hesap olsun olmasın aynı yanıt: e-postanın kayıtlı olup olmadığı buradan öğrenilemez
      if (r) {
        try { await mailer.sendReset(r.email, `${base}/hesap/sifre-yenile?t=${encodeURIComponent(r.token)}`); } catch (err) { log(`  Sıfırlama e-postası gönderilemedi: ${err.message}`); }
      }
      html(res, done);
    } catch (err) { next(err); }
  });

  app.get('/hesap/sifre-yenile', (req, res) => {
    const t = String(req.query.t || '');
    html(res, resetPage({ token: t, valid: accounts.resetValid(t) }));
  });
  app.post('/hesap/sifre-yenile', form, (req, res) => {
    const b = req.body || {};
    if (String(b.password || '') !== String(b.password2 || '')) return html(res, resetPage({ token: b.t, error: 'İki şifre aynı değil.', valid: accounts.resetValid(b.t) }), 400);
    try {
      const r = accounts.useReset(b.t, b.password);
      setSession(res, r.session);
      res.redirect(303, '/');
    } catch (err) {
      if (!(err instanceof AccountError)) throw err;
      html(res, resetPage({ token: b.t, error: err.message, valid: err.code !== 'RESET' }), 400);
    }
  });

  app.post('/hesap/cikis', (req, res) => {
    accounts.logout(cookies(req)[COOKIE]);
    clearSession(res);
    res.redirect(303, '/hesap/giris?durum=cikis');
  });

  // Buradan sonrası giriş ister
  app.use((req, res, next) => {
    const acc = current(req);
    if (!acc) {
      if (req.path.startsWith('/api/')) return res.status(401).json({ error: { code: 'LOGIN_REQUIRED', message: 'Oturumun kapandı; yeniden giriş yap.', login: '/hesap/giris' } });
      if (req.method !== 'GET') return res.redirect(303, '/hesap/giris');
      return res.redirect(302, `/hesap/giris${req.originalUrl && req.originalUrl !== '/' ? `?next=${encodeURIComponent(req.originalUrl)}` : ''}`);
    }
    req.zvAccount = acc;
    next();
  });

  // Güncel sözleşmeyi onaylamamış oturum (metin değişti ya da onaydan önce açılmış): önce onay
  app.get('/hesap/onay', (req, res) => {
    if (req.zvAccount.termsVersion === TERMS_VERSION) return res.redirect(303, safeNext(req.query.next));
    html(res, consentPage({ next: safeNext(req.query.next) }));
  });
  app.post('/hesap/onay', form, (req, res) => {
    const b = req.body || {};
    if (!consentGiven(b)) return html(res, consentPage({ error: CONSENT_ERROR, next: safeNext(b.next) }), 400);
    accounts.acceptTerms(req.zvAccount.id, TERMS_VERSION);
    res.redirect(303, safeNext(b.next));
  });
  app.use((req, res, next) => {
    if (req.zvAccount.termsVersion === TERMS_VERSION) return next();
    if (req.path.startsWith('/api/')) return res.status(403).json({ error: { code: 'TERMS_REQUIRED', message: 'Devam etmek için güncel sözleşmeyi onaylaman gerekiyor.', login: '/hesap/onay' } });
    if (req.method !== 'GET') return res.redirect(303, '/hesap/onay');
    res.redirect(302, `/hesap/onay${req.originalUrl && req.originalUrl !== '/' ? `?next=${encodeURIComponent(req.originalUrl)}` : ''}`);
  });

  app.get('/hesap/sifre-degistir', (req, res) => html(res, changePage({ email: req.zvAccount.email })));
  app.post('/hesap/sifre-degistir', form, (req, res) => {
    const b = req.body || {};
    const acc = req.zvAccount;
    if (!loginLimit.hit(`degistir|${acc.id}`)) return html(res, changePage({ email: acc.email, error: 'Çok fazla deneme. 15 dakika sonra tekrar dene.' }), 429);
    if (String(b.password || '') !== String(b.password2 || '')) return html(res, changePage({ email: acc.email, error: 'İki yeni şifre aynı değil.' }), 400);
    try {
      setSession(res, accounts.changePassword(acc.id, b.old, b.password));
      html(res, changePage({ email: acc.email, notice: 'Şifren değişti. Diğer cihazlardaki oturumlar kapatıldı.' }));
    } catch (err) {
      if (!(err instanceof AccountError)) throw err;
      html(res, changePage({ email: acc.email, error: err.message }), 400);
    }
  });

  // İşletmecinin hata sayfası (yalnız ADMIN_ACCOUNTS'taki hesaplar; diğerleri için yok gibi davranır)
  app.get('/hesap/hatalar', (req, res, next) => {
    if (!adminSet.has(String(req.zvAccount.email).toLowerCase())) return next();
    html(res, incidentsPage({ entries: incidents.list(200), total: incidents.total, mail: Boolean(mailer.configured && alertTo) }));
  });

  app.use((req, res, next) => tenant(req.zvAccount.id).app(req, res, next));

  app.use((err, req, res, _next) => {
    console.error(err);
    incidents.record({ account: req.zvAccount ? req.zvAccount.id : '', kind: 'giris', source: `${req.method} ${req.path}`, message: err && err.message ? err.message : String(err), detail: err && err.stack ? String(err.stack).split('\n').slice(0, 4).join('\n') : '' });
    if (res.headersSent) return;
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Beklenmeyen bir sunucu hatası oluştu.' } });
  });

  // Saatte bir: süresi dolan oturumlar silinir, açık hesapların günlük yedeği alınır
  const timer = setInterval(() => {
    try { accounts.purgeExpired(); } catch { /* sonraki turda */ }
    try { incidents.prune(); } catch { /* sonraki turda */ }
    for (const [id, t] of tenants) { try { t.backups.ensureDaily(); } catch (err) { log(`  Yedek alınamadı (${id}): ${err.message}`); } }
  }, 60 * 6e4);
  timer.unref();

  return {
    app, accounts, incidents, mailReady, codeMode, codeCount: codes ? codes.length : 0,
    close() { clearInterval(timer); for (const t of tenants.values()) { try { t.close(); } catch { /* kapanıyor */ } } tenants.clear(); accounts.close(); }
  };
}
