// Çevrimiçi (çok hesaplı) sunucu: npm run start:hosted
// Bilgisayardaki tek kişilik kullanım için server/index.js (npm start) aynen kalır.
//
// Ortam değişkenleri:
//   PORT            dinlenecek port (varsayılan 3000)
//   HOSTED_DIR      bütün hesap verilerinin klasörü (kalıcı disk olmalı; varsayılan ./data-hosted)
//   ACCESS_CODES    kodla giriş: "zeynep=UzunGizliKod1;ayse=BaskaKod2". Ayarlıysa e-posta/şifre
//                   kaydı kapanır, yalnız bu kodlarla girilir (her etiket ayrı hesap)
//   PUBLIC_URL      uygulamanın dışarıdan adresi, ör. https://app.zanvas.com (şifre sıfırlama bağlantısı için)
//   RESEND_API_KEY  şifre sıfırlama e-postaları için Resend anahtarı
//   MAIL_FROM       gönderen, ör. "Zanvas <hesap@zanvas.com>" (alan adı Resend'de doğrulanmış olmalı)
//   OPERATOR_NAME   sözleşme ve KVKK metninde hizmeti sunan kişinin adı (varsayılan legal.js'te)
//   OPERATOR_EMAIL  aynı metinlerdeki iletişim adresi
//   ALERT_EMAIL     hata uyarılarının gideceği adres (varsayılan OPERATOR_EMAIL; e-posta ayarlıysa çalışır)
//   ADMIN_ACCOUNTS  /hesap/hatalar sayfasını görebilen hesaplar: kod etiketi ya da e-posta, ör. "zeynep"
//   TRUST_PROXY=1   sunucu bir ters vekilin (Railway, Render, Nginx) arkasındaysa
//   COOKIE_SECURE=0 yalnız https olmadan yerel denemede
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Node.js ${process.versions.node} eski; 22.13 veya üstü gerekli.`);
  process.exit(1);
}

const { createGateway } = await import('./hosted/gateway.js');
const gw = createGateway();
const port = Number(process.env.PORT) || 3000;
const server = gw.app.listen(port, '0.0.0.0', () => {
  console.log(`\n  Zanvas (çevrimiçi) çalışıyor: port ${port} · ${gw.accounts.count()} hesap`);
  if (gw.codeMode) console.log(`  Giriş: kodla (${gw.codeCount} kod tanımlı). Kayıt ve e-posta adımları kapalı.`);
  else if (!process.env.PUBLIC_URL) console.log('  UYARI: PUBLIC_URL ayarlanmadı; şifre sıfırlama e-postası gönderilmez.');
  else if (!gw.mailReady) console.log('  UYARI: RESEND_API_KEY / MAIL_FROM ayarlanmadı; şifre sıfırlama e-postası gönderilmez.');
});

const stop = () => { server.close(); gw.close(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
