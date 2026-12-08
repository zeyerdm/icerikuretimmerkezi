# Zanvas çevrimiçi kurulum (hesaplı sürüm)

Uygulamanın iki çalışma biçimi var:

| | Bilgisayarda (tek kişi) | Çevrimiçi (hesaplı) |
|---|---|---|
| Başlatma | `npm start` ya da Baslat dosyası | `npm run start:hosted` ya da Dockerfile |
| Giriş | yok | e-posta + şifre |
| Veri | `data/` | `HOSTED_DIR/hesaplar/<hesap>/` (her hesap ayrı) |

## Giriş biçimi: kodla (beta için önerilen)

`ACCESS_CODES` ayarlanırsa e-posta, şifre, kayıt ve şifre sıfırlama tamamen kapanır. Giriş
sayfasında yalnız **Giriş kodu** kutusu olur; kodu sen verirsin.

```
ACCESS_CODES=zeynep=Uzun-Gizli-Kod-1;ayse=Baska-Gizli-Kod-2
```

- Her satır `etiket=kod`, satırlar `;` ile ayrılır. Etiket: küçük harf, rakam, tire.
- Kod en az 10 karakter olmalı; tahmin edilemeyecek uzunlukta seç.
- Her etiket ayrı bir hesaptır, verileri birbirinden ayrıdır.
- Birinin kodunu değiştirmek: etiketi aynı bırakıp kodu değiştir; verileri korunur.
- Birinin erişimini kapatmak: satırını sil; açık oturumu da hemen kapanır.
- Ayar değişince sunucu yeniden başlatılmalı (barındırma servisleri bunu kendisi yapar).
- Yanlış kodda IP başına 15 dakikada 10 deneme sınırı vardır.

`ACCESS_CODES` boşsa e-posta + şifre ile açık kayıt çalışır (aşağıdaki Resend ayarı gerekir).

## Nasıl çalışır

- Hesaplar `HOSTED_DIR/accounts.db` dosyasındadır: e-posta, şifre özeti (scrypt), oturumlar.
  Şifreler ve oturum anahtarları düz saklanmaz.
- Her hesabın içerik verisi kendi klasöründedir: kendi `app.db`'si, kendi şifreli yapay zekâ
  anahtarları, kendi yüklenen dosyaları ve günlük yedekleri. Hesaplar birbirinin verisini göremez.
- Yapay zekâ kullanımı hesabın kendi anahtarıyladır (BYOK); sunucuda ortak anahtar yoktur.
- Çevrimiçi sürümde kapalı olanlar: kendini güncelleme / yeniden başlatma, telefondan erişim
  tüneli, yedeği sunucuda başka klasöre kopyalama.
- Güvenlik: oturum çerezi HttpOnly + SameSite=Lax + Secure; başka siteden gelen değiştirici
  istekler reddedilir; yanlış girişte 15 dakikalık kilit; kayıtta ağ başına saatlik sınır;
  şifre sıfırlama bağlantısı 1 saat geçerli ve tek kullanımlık.

## Sayfalar

- `/hesap/kayit`: hesap oluştur (herkese açık)
- `/hesap/giris`: giriş
- `/hesap/sifremi-unuttum` → e-postaya bağlantı → `/hesap/sifre-yenile`
- `/hesap/sifre-degistir`: giriş yapmışken şifre değiştirme
- Uygulamada **Ayarlar → Hesap** kartı: e-posta, şifre değiştir, çıkış

Tanıtım sitesindeki düğmeler için `site/site-config.js`:
`giris: 'https://UYGULAMA-ADRESI/hesap/giris'`, `kayit: 'https://UYGULAMA-ADRESI/hesap/kayit'`.

## Ortam değişkenleri

| Ad | Gerekli | Açıklama |
|---|---|---|
| `PORT` | hayır | varsayılan 3000 |
| `HOSTED_DIR` | evet | hesap verilerinin klasörü; **kalıcı disk** olmalı (Dockerfile'da `/data`) |
| `ACCESS_CODES` | kod modu için | yukarıya bak |
| `PUBLIC_URL` | e-posta modunda | uygulamanın adresi, ör. `https://app.zanvas.com` (sıfırlama bağlantısı bununla kurulur) |
| `RESEND_API_KEY` | e-posta modunda | şifre sıfırlama e-postası için Resend anahtarı |
| `MAIL_FROM` | e-posta modunda | ör. `Zanvas <hesap@zanvas.com>`; alan adı Resend'de doğrulanmış olmalı |
| `TRUST_PROXY` | barındırmaya göre | Railway/Render/Nginx arkasında `1` (Dockerfile'da açık) |
| `COOKIE_SECURE` | hayır | yalnız https'siz yerel denemede `0` |

Anahtarları koda ya da depoya yazma; barındırma servisinin "Variables / Environment" ekranına gir.

## Resend kurulumu (şifre sıfırlama e-postası)

1. resend.com'da hesap aç (aylık 3.000 e-posta ücretsiz).
2. **Domains** → alan adını ekle, verilen DNS kayıtlarını alan adı sağlayıcına gir, doğrulanmasını bekle.
3. **API Keys** → "Sending access" yetkili anahtar oluştur → `RESEND_API_KEY` olarak barındırmaya gir.
4. `MAIL_FROM` = `Zanvas <hesap@alanadin.com>`.

E-posta ayarlanmadıysa "Şifremi unuttum" sayfası bunu açıkça söyler; giriş ve kayıt yine çalışır.

## Barındırma (örnek: Railway ya da Render)

1. GitHub deposunu bağla; Dockerfile kendiliğinden kullanılır.
2. **Kalıcı disk (Volume)** ekle ve `/data` klasörüne bağla. Disk yoksa her yeniden başlatmada
   bütün hesaplar silinir.
3. Yukarıdaki ortam değişkenlerini gir.
4. Alan adını bağla (ör. `app.zanvas.com`), https açık olsun.
5. `/saglik` adresi `{"ok":true}` dönmeli.

## Yerel deneme

```
COOKIE_SECURE=0 HOSTED_DIR=./data-hosted npm run start:hosted
```

http://localhost:3000 → giriş sayfası açılır.

## Bilgisayardaki verileri çevrimiçi hesaba taşıma

1. Bilgisayardaki uygulamada **Ayarlar → Yedekler → Şimdi yedek al**, sonra yedeğin yanındaki **İndir**.
   (Bilgisayardaki veriler silinmez; yedek yalnız kopyadır.)
2. Çevrimiçi uygulamada kodla gir → **Ayarlar → Yedekler → Yedek dosyasından geri yükle** → indirdiğin `.zip`.
3. Markalar, içerikler, fikirler, takvim, görevler, notlar ve yüklenen dosyalar gelir.
   Yapay zekâ anahtarları güvenlik için yedeğe girmez: **Ayarlar → Yapay zekâ**'dan yeniden ekle.

Yedek dosyası 100 MB'tan büyükse Cloudflare'in ücretsiz planı yüklemeyi keser: yükleme süresince
Cloudflare DNS'te uygulama adresinin bulutunu gri (DNS only) yap ya da barındırma servisinin kendi
adresini (ör. `*.up.railway.app`) kullan.
