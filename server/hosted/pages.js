// Hesap sayfaları: giriş, kayıt, şifremi unuttum, şifre yenileme, şifre değiştirme.
// Sunucuda üretilir, betik içermez (CSP: script-src 'self'); stil /hesap/stil.css'ten gelir.
import { MIN_PASSWORD } from './accounts.js';
import { agreementHtml, kvkkHtml, privacyHtml } from './legal.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function layout({ title, lead, body, error, notice, wide = false }) {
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
<main class="zv-auth${wide ? ' zv-wide' : ''}">
  <a class="zv-brand" href="/hesap/giris"><img src="/hesap/logo.svg" alt="Zanvas" width="112" height="40"></a>
  <section class="zv-card${wide ? ' zv-doc' : ''}">
    <h1>${esc(title)}</h1>
    ${lead ? `<p class="zv-lead">${lead}</p>` : ''}
    ${error ? `<p class="zv-msg zv-err" role="alert">${esc(error)}</p>` : ''}
    ${notice ? `<p class="zv-msg zv-ok" role="status">${esc(notice)}</p>` : ''}
    ${body}
  </section>
  <p class="zv-foot">Deneme sürümü · <a href="/hesap/sozlesme">Sözleşme</a> · <a href="/hesap/kvkk">KVKK</a> · <a href="/hesap/gizlilik">Gizlilik</a></p>
</main>
</body>
</html>`;
}

const emailField = (v = '', autofocus = true) => `<label>E-posta<input type="email" name="email" required maxlength="254" autocomplete="email" value="${esc(v)}"${autofocus ? ' autofocus' : ''}></label>`;
const passField = (name, label, auto, hint = '') => `<label>${label}<input type="password" name="${name}" required minlength="${name === 'password' && auto === 'current-password' ? 1 : MIN_PASSWORD}" maxlength="200" autocomplete="${auto}">${hint ? `<small>${hint}</small>` : ''}</label>`;

// Giriş öncesi ilk uyarı: ortak AI anahtarı yok, herkes kendi anahtarını bağlar; deneme sürümü uyarısı
const byokNote = `<div class="zv-note"><b>Deneme sürümü.</b> Zanvas'ta ortak bir yapay zekâ anahtarı yok: giriş yaptıktan sonra kendi API anahtarını (ör. Google Gemini) bağlarsın, üretimler senin hesabından ücretlendirilir. Veriler silinebilir, garanti yoktur.</div>`;

// Zorunlu onaylar: sözleşme (gizli tutma dahil) + aydınlatma metni ve yurt dışına aktarım için ayrı açık rıza
export const consentFields = () => `<fieldset class="zv-consent">
    <legend>Devam etmeden önce</legend>
    <label class="zv-check"><input type="checkbox" name="terms" value="1" required><span><a href="/hesap/sozlesme" target="_blank" rel="noopener">Demo Kullanım ve Gizlilik Sözleşmesi</a>'ni okudum; sistemi kopyalamayacağımı, paylaşmayacağımı ve deneme sürümünde verilerin silinebileceğini kabul ediyorum.</span></label>
    <label class="zv-check"><input type="checkbox" name="abroad" value="1" required><span><a href="/hesap/kvkk" target="_blank" rel="noopener">KVKK Aydınlatma Metni</a>'ni okudum; yapay zekâ özellikleri için verilerimin yurt dışındaki sağlayıcılara aktarılmasına açık rıza veriyorum.</span></label>
  </fieldset>`;
export const consentGiven = b => Boolean(b && b.terms && b.abroad);
export const CONSENT_ERROR = 'Devam etmek için sözleşmeyi ve aydınlatma metnini onaylaman gerekiyor.';

export const loginPage = ({ email, error, notice, next } = {}) => layout({
  title: 'Giriş yap',
  error, notice,
  body: `${byokNote}<form method="post" action="/hesap/giris" class="zv-form">
    ${emailField(email)}
    ${passField('password', 'Şifre', 'current-password')}
    ${consentFields()}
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
  body: `${byokNote}<form method="post" action="/hesap/giris" class="zv-form">
    <label>Giriş kodu<input type="password" name="code" required maxlength="200" autocomplete="current-password" autofocus></label>
    ${consentFields()}
    <input type="hidden" name="next" value="${esc(next || '')}">
    <button type="submit">Giriş yap</button>
  </form>
  <p class="zv-links">Kodun yok mu? <a href="https://zanvas.com.tr/iletisim/">Bize yaz</a></p>`
});

export const registerPage =({ email, error } = {}) => layout({
  title: 'Hesap oluştur',
  error,
  body: `${byokNote}<form method="post" action="/hesap/kayit" class="zv-form">
    ${emailField(email)}
    ${passField('password', 'Şifre', 'new-password', `En az ${MIN_PASSWORD} karakter`)}
    ${passField('password2', 'Şifre (tekrar)', 'new-password')}
    ${consentFields()}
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

// İşletmecinin hata sayfası: bütün hesaplardaki son hatalar (en yenisi üstte)
export const incidentsPage = ({ entries = [], total = 0, mail = false } = {}) => layout({
  title: 'Hata kaydı',
  wide: true,
  lead: `Bütün hesaplardaki son ${entries.length} hata. Sunucu yeniden başladığından beri ${total} yeni kayıt. ${mail ? 'Yeni hatalarda e-posta uyarısı gidiyor (en fazla yarım saatte bir).' : 'E-posta uyarısı kapalı: RESEND_API_KEY ve MAIL_FROM ayarlanınca açılır.'}`,
  body: entries.length ? `<div class="zv-table-wrap"><table class="zv-table">
    <thead><tr><th>Zaman</th><th>Hesap</th><th>Tür</th><th>Yer ve hata</th></tr></thead>
    <tbody>${entries.map(e => `<tr><td class="zv-nowrap">${esc(e.at.replace('T', ' ').slice(0, 19))}</td><td><code>${esc(e.account)}</code></td><td>${esc(e.kind)}</td>
      <td><b>${esc(e.message)}</b>${e.source ? `<br><small>${esc(e.source)}</small>` : ''}${e.detail ? `<details><summary>Ayrıntı</summary><pre>${esc(e.detail)}</pre></details>` : ''}</td></tr>`).join('')}</tbody>
  </table></div>` : '<p class="zv-msg zv-ok">Kayıtlı hata yok.</p>'
});

// Hukuki metinler: giriş yapmadan okunur
const docLinks = `<p class="zv-links"><a href="/hesap/sozlesme">Sözleşme</a> · <a href="/hesap/kvkk">KVKK Aydınlatma Metni</a> · <a href="/hesap/gizlilik">Gizlilik ve Çerezler</a> · <a href="/hesap/giris">Girişe dön</a></p>`;
export const agreementPage = () => layout({ title: 'Demo Kullanım ve Gizlilik Sözleşmesi', wide: true, body: agreementHtml() + docLinks });
export const kvkkPage = () => layout({ title: 'KVKK Aydınlatma Metni', wide: true, body: kvkkHtml() + docLinks });
export const privacyPage = () => layout({ title: 'Gizlilik ve Çerez Politikası', wide: true, body: privacyHtml() + docLinks });

// Metin güncellendiyse ya da onaydan önce açılmış bir oturumsa: uygulamaya geçmeden yeniden onay
export const consentPage = ({ error, next } = {}) => layout({
  title: 'Sözleşme güncellendi',
  lead: 'Devam etmek için güncel metinleri okuyup onaylaman gerekiyor.',
  error,
  body: `${byokNote}<form method="post" action="/hesap/onay" class="zv-form">
    ${consentFields()}
    <input type="hidden" name="next" value="${esc(next || '')}">
    <button type="submit">Onayla ve devam et</button>
  </form>
  <form method="post" action="/hesap/cikis" class="zv-links"><button type="submit" class="zv-linkbtn">Onaylamadan çık</button></form>`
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
.zv-foot { color: var(--muted); font-size: 13px; margin: 0; text-align: center; }
.zv-foot a { color: var(--muted); }
.zv-note { margin: 6px 0 4px; padding: 11px 13px; border-radius: 12px; background: #fff6e5; color: #5c3a00; font-size: 13px; line-height: 1.5; }
.zv-consent { border: 0; margin: 2px 0 0; padding: 0; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.zv-consent legend { font-size: 13px; font-weight: 600; padding: 0; margin-bottom: 8px; }
label.zv-check { flex-direction: row; align-items: flex-start; gap: 10px; font-weight: 400; font-size: 13px; line-height: 1.45; color: var(--navy); }
label.zv-check input { flex: none; width: 18px; height: 18px; margin: 1px 0 0; padding: 0; accent-color: var(--primary); }
label.zv-check a, .zv-doc a { color: var(--primary); font-weight: 600; }
.zv-linkbtn { background: none; color: var(--muted); padding: 4px; margin: 0; font-weight: 600; text-decoration: underline; }
.zv-linkbtn:hover { background: none; color: var(--primary); }
.zv-auth.zv-wide { max-width: 780px; }
.zv-table-wrap { overflow-x: auto; margin-top: 12px; }
.zv-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.zv-table th, .zv-table td { text-align: left; vertical-align: top; padding: 8px 6px; border-bottom: 1px solid var(--line); }
.zv-table pre { white-space: pre-wrap; word-break: break-word; font-size: 12px; background: #f6f7fb; padding: 8px; border-radius: 8px; }
.zv-nowrap { white-space: nowrap; }
.zv-doc { padding: 32px 28px; }
.zv-doc h2 { font-size: 17px; margin: 24px 0 6px; }
.zv-doc p, .zv-doc li { font-size: 14.5px; color: #2a3050; }
.zv-doc ul { padding-left: 20px; margin: 6px 0; }
.zv-doc li { margin: 4px 0; }
.zv-doc code { background: #f0f1f8; padding: 1px 6px; border-radius: 6px; font-size: 13px; }
.zv-doc .zv-doc-meta { color: var(--muted); font-size: 13px; margin: 0 0 10px; }
.zv-doc .zv-callout { padding: 12px 14px; border-radius: 12px; background: #fff6e5; color: #5c3a00; }
@media (max-width: 520px) { .zv-doc { padding: 22px 16px; } h1 { font-size: 22px; } }
`;
