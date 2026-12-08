# Kreatifhane tanıtım sitesi

Statik, tek sayfalık tanıtım sitesi. Tasarım Lexonomi sitesinin yapısından (sinematik video girişi, katman yığını, fark sayıları, modül sekmeleri, paketler, SSS) uyarlandı; renkler uygulama logosundan (gece laciverti, mor, turkuaz).

- `index.html`: sayfa
- `styles.css`: Lexonomi tasarım sistemi, Kreatifhane renkleriyle
- `kreatifhane.css`: siteye özel küçük eklemeler (logo, modül videoları, paket kartları)
- `app.js`: menü, kaydırma efektleri, modül sekmeleri, videolar
- `site-config.js`: **yalnız bunu düzenleyin**: açılış videosu, slogan, "Giriş Yap / Betaya katıl" adresleri, sosyal medya hesapları
- `assets/`: uygulamanın gerçek ekranlarından kurgulanmış videolar (açılış 13 sn, dört modül klibi)

Videolardaki yapay zekâ yanıtları örnek markada temsilîdir; ekranlar ve akışlar gerçektir.

## Yerelde açma

```
npx serve site
```

## Yayınlama

Herhangi bir statik barındırmaya (GitHub Pages, Netlify, Cloudflare Pages) `site/` klasörünü olduğu gibi yükleyin. Uygulama adresi belli olunca `site-config.js` içindeki `KH_LINKS` alanını doldurun; boşken "Giriş Yap" gizlenir, "Betaya katıl" sayfadaki Beta bölümüne gider.
