# Zanvas tanıtım sitesi

Statik, tek sayfalık tanıtım sitesi. Tasarım Lexonomi sitesinin yapısından (sinematik video girişi, katman yığını, fark sayıları, modül sekmeleri, paketler, SSS) uyarlandı; renkler uygulama logosundan (gece laciverti, mor, turkuaz).

- `index.html`: sayfa
- `styles.css`: Lexonomi tasarım sistemi, Zanvas renkleriyle
- `zanvas.css`: siteye özel küçük eklemeler (logo, paket kartları)
- `app.js`: menü, kaydırma efektleri, akış şeması
- `site-config.js`: **yalnız bunu düzenleyin**: açılış videosu, slogan, "Giriş Yap / Betaya katıl" adresleri, sosyal medya hesapları
- `assets/`: açılış animasyonu (12 sn döngü: pikseller Z logosuna toplanır ve dağılır), poster ve logo

Açılış animasyonu uygulamadan değil, kodla üretildi; isim yazısı içermez.

## Yerelde açma

```
npx serve site
```

## Yayınlama

Herhangi bir statik barındırmaya (GitHub Pages, Netlify, Cloudflare Pages) `site/` klasörünü olduğu gibi yükleyin. Uygulama adresi belli olunca `site-config.js` içindeki `KH_LINKS` alanını doldurun; boşken "Giriş Yap" gizlenir, "Betaya katıl" sayfadaki Beta bölümüne gider.

## Sayfalar

- `index.html`: ana sayfa
- `moduller/index.html`: modüllerin ayrıntılı sayfası (üst menüdeki "Modüller")
- `iletisim/index.html`: iletişim sayfası (e-posta ve konu başlıklı e-posta bağlantıları)
