// E-posta gönderimi (Resend). Anahtar yalnız sunucunun ortam değişkenindedir: RESEND_API_KEY.
// Gönderen adres MAIL_FROM, alan adı Resend'de doğrulanmış olmalı (ör. "Zanvas <hesap@alanadiniz.com>").
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function createMailer({ apiKey = process.env.RESEND_API_KEY || '', from = process.env.MAIL_FROM || '', fetchImpl = globalThis.fetch } = {}) {
  const configured = Boolean(apiKey && from);
  async function send({ to, subject, text, html }) {
    if (!configured) throw new Error('E-posta servisi ayarlanmadı (RESEND_API_KEY ve MAIL_FROM).');
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) throw new Error(`E-posta gönderilemedi (Resend ${res.status}).`);
  }
  return {
    configured,
    send,
    sendReset(to, link) {
      return send({
        to,
        subject: 'Zanvas şifre sıfırlama',
        text: `Zanvas hesabının şifresini sıfırlamak için bu bağlantıyı aç (1 saat geçerli):\n\n${link}\n\nBu isteği sen yapmadıysan bu e-postayı yok sayabilirsin; şifren değişmez.`,
        html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#0F1733;max-width:520px">
<p style="font-size:13px;letter-spacing:.2em;font-weight:700;color:#5B55E6">ZANVAS</p>
<p>Zanvas hesabının şifresini sıfırlamak için aşağıdaki düğmeye bas. Bağlantı 1 saat geçerli.</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#0F1733;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none">Şifremi sıfırla</a></p>
<p style="font-size:13px;color:#5d6380">Düğme açılmazsa bu adresi tarayıcına yapıştır:<br>${esc(link)}</p>
<p style="font-size:13px;color:#5d6380">Bu isteği sen yapmadıysan bu e-postayı yok sayabilirsin; şifren değişmez.</p></div>`
      });
    }
  };
}
