// Hesap sayfaları: giriş, kayıt, şifremi unuttum, şifre yenileme, şifre değiştirme.
// Sunucuda üretilir, betik içermez (CSP: script-src 'self'); stil /hesap/stil.css'ten gelir.
import { MIN_PASSWORD } from './accounts.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function layout({ title, lead, body, error, notice }) {
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)} · Zanvas</title>
<link rel="icon" href="/hesap/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/hesap/stil.css">
</head>
<body>
<main class="zv-auth">
  <a class="zv-brand" href="/hesap/giris"><img src="/hesap/logo.svg" alt="Zanvas" width="112" height="40"></a>
  <section class="zv-card">
    <h1>${esc(title)}</h1>
    ${lead ? `<p class="zv-lead">${lead}</p>` : ''}
    ${error ? `<p class="zv-msg zv-err" role="alert">${esc(error)}</p>` : ''}
    ${notice ? `<p class="zv-msg zv-ok" role="status">${esc(notice)}</p>` : ''}
    ${body}
  </section>
  <p class="zv-foot">Bir kez kur, yüzlerce kez üret.</p>
</main>
</body>
</html>`;
}

const emailField = (v = '', autofocus = true) => `<label>E-posta<input type="email" name="email" required maxlength="254" autocomplete="email" value="${esc(v)}"${autofocus ? ' autofocus' : ''}></label>`;
const passField = (name, label, auto, hint = '') => `<label>${label}<input type="password" name="${name}" required minlength="${name === 'password' && auto === 'current-password' ? 1 : MIN_PASSWORD}" maxlength="200" autocomplete="${auto}">${hint ? `<small>${hint}</small>` : ''}</label>`;

export const loginPage = ({ email, error, notice, next } = {}) => layout({
  title: 'Giriş yap',
  error, notice,
  body: `<form method="post" action="/hesap/giris" class="zv-form">
    ${emailField(email)}
    ${passField('password', 'Şifre', 'current-password')}
    <input type="hidden" name="next" value="${esc(next || '')}">
    <button type="submit">Giriş yap</button>
  </form>
  <p class="zv-links"><a href="/hesap/sifremi-unuttum">Şifremi unuttum</a> · <a href="/hesap/kayit">Hesap oluştur</a></p>`
});

// Kodla giriş (ACCESS_CODES ayarlıysa): e-posta ve şifre yok, yalnız verilen kod
export const codeLoginPage = ({ error, notice, next } = {}) => layout({
  title: 'Giriş yap',
  lead: 'Sana verilen giriş kodunu yaz.',
  error, notice,
  body: `<form method="post" action="/hesap/giris" class="zv-form">
    <label>Giriş kodu<input type="password" name="code" required maxlength="200" autocomplete="current-password" autofocus></label>
    <input type="hidden" name="next" value="${esc(next || '')}">
    <button type="submit">Giriş yap</button>
  </form>
  <p class="zv-links">Kodun yok mu? <a href="https://zanvas.com.tr/iletisim/">Bize yaz</a></p>`
});

export const registerPage =({ email, error } = {}) => layout({
  title: 'Hesap oluştur',
  lead: 'Beta ücretsiz. Yapay zekâ özelliklerini kendi API anahtarınla kullanırsın; anahtarı giriş yaptıktan sonra Ayarlar\'dan eklersin.',
  error,
  body: `<form method="post" action="/hesap/kayit" class="zv-form">
    ${emailField(email)}
    ${passField('password', 'Şifre', 'new-password', `En az ${MIN_PASSWORD} karakter`)}
    ${passField('password2', 'Şifre (tekrar)', 'new-password')}
    <button type="submit">Hesabı oluştur</button>
  </form>
  <p class="zv-links">Hesabın var mı? <a href="/hesap/giris">Giriş yap</a></p>`
});

export const forgotPage = ({ email, error, notice, mailReady = true } = {}) => layout({
  title: 'Şifremi unuttum',
  lead: 'Hesabının e-postasını yaz; şifreni yenilemen için bir bağlantı gönderelim.',
  error, notice,
  body: (mailReady ? '' : '<p class="zv-msg zv-err">E-posta gönderimi henüz ayarlanmadı; şifre sıfırlama için yöneticiye yaz.</p>') +
    `<form method="post" action="/hesap/sifremi-unuttum" class="zv-form">
    ${emailField(email)}
    <button type="submit">Bağlantı gönder</button>
  </form>
  <p class="zv-links"><a href="/hesap/giris">Girişe dön</a></p>`
});

export const resetPage = ({ token, error, valid = true } = {}) => layout({
  title: 'Yeni şifre',
  error: valid ? error : 'Bu bağlantının süresi dolmuş ya da kullanılmış. Yeni bağlantı iste.',
  body: valid ? `<form method="post" action="/hesap/sifre-yenile" class="zv-form">
    <input type="hidden" name="t" value="${esc(token)}">
    ${passField('password', 'Yeni şifre', 'new-password', `En az ${MIN_PASSWORD} karakter`)}
    ${passField('password2', 'Yeni şifre (tekrar)', 'new-password')}
    <button type="submit">Şifreyi kaydet</button>
  </form>` : '<p class="zv-links"><a href="/hesap/sifremi-unuttum">Yeni bağlantı iste</a></p>'
});

export const changePage = ({ email, error, notice } = {}) => layout({
  title: 'Şifre değiştir',
  lead: `Hesap: <b>${esc(email)}</b>. Şifre değişince diğer cihazlardaki oturumlar kapanır.`,
  error, notice,
  body: `<form method="post" action="/hesap/sifre-degistir" class="zv-form">
    ${passField('old', 'Mevcut şifre', 'current-password')}
    ${passField('password', 'Yeni şifre', 'new-password', `En az ${MIN_PASSWORD} karakter`)}
    ${passField('password2', 'Yeni şifre (tekrar)', 'new-password')}
    <button type="submit">Şifreyi değiştir</button>
  </form>
  <p class="zv-links"><a href="/">Uygulamaya dön</a></p>`
});

export const STYLE = `
:root { --navy:#0F1733; --primary:#5B55E6; --teal:#2DD4BF; --muted:#5d6380; --line:#e3e5f0; --bg:#f5f6fb; }
* { box-sizing: border-box; }
body { margin:0; min-height:100vh; background: radial-gradient(1200px 600px at 50% -10%, #e9e8ff 0%, var(--bg) 60%); color: var(--navy); font: 15px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
.zv-auth { max-width: 420px; margin: 0 auto; padding: 48px 16px; display: flex; flex-direction: column; align-items: center; gap: 22px; }
.zv-brand { display:flex; align-items:center; gap:10px; text-decoration:none; color: var(--primary); font-weight:700; letter-spacing:.28em; font-size:14px; }
.zv-brand img { display:block; height:40px; width:auto; }
.zv-card { width:100%; background:#fff; border:1px solid var(--line); border-radius: 20px; padding: 28px 24px; box-shadow: 0 20px 50px -30px rgba(15,23,51,.35); }
h1 { font-size: 26px; margin: 0 0 6px; font-weight: 600; letter-spacing: -.01em; }
.zv-lead { color: var(--muted); margin: 0 0 14px; font-size: 14px; }
.zv-form { display:flex; flex-direction:column; gap: 14px; margin-top: 14px; }
label { display:flex; flex-direction:column; gap:6px; font-size: 13px; font-weight: 600; }
input { font: inherit; font-weight: 400; padding: 11px 13px; border: 1px solid var(--line); border-radius: 12px; background: #fafbff; color: var(--navy); }
input:focus { outline: 2px solid var(--primary); outline-offset: 1px; border-color: transparent; }
small { font-weight: 400; color: var(--muted); font-size: 12px; }
button { font: inherit; font-weight: 600; margin-top: 4px; padding: 12px 18px; border: 0; border-radius: 999px; background: var(--navy); color: #fff; cursor: pointer; }
button:hover { background: var(--primary); }
.zv-links { margin: 18px 0 0; font-size: 14px; color: var(--muted); text-align:center; }
.zv-links a { color: var(--primary); text-decoration: none; font-weight: 600; }
.zv-msg { padding: 10px 12px; border-radius: 12px; font-size: 14px; margin: 10px 0 0; }
.zv-err { background: #fdecef; color: #9b1c3a; }
.zv-ok { background: #e6faf6; color: #0d6b5c; }
.zv-foot { color: var(--muted); font-size: 13px; margin: 0; }
`;
