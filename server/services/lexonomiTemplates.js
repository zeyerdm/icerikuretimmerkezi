// A4 afiş şablonları (1080×1528): 12 farklı düzen, her markanın renk, yazı ve logosuyla gelir.
// "field" alanları (ITEM_1, STAT_1, FOOTER_NOTE…) konu yazılınca yapay zekâyla, bilgi girilince kullanıcının metniyle dolar;
// alan adları değişmez (kayıtlı şablonlar ve üretim akışı bunlara bağlı). Bir kartın yazısı boş bırakılırsa kart da kalkar (posts.js).
import { kit, make, hl, LOW, MID, CEN, RIGHT, RING, BURST } from './templateKit.js';

const { R, C, D, I, PH, txt, title, body, F, pill, sign, tag, use } = kit('lx');
const W = 1080; const H = 1528; const M = 72; const CW = W - 2 * M;
const poster = (id, name, role, ...layers) => make(id, name, 'afis', 'A4', [[role, layers]]);
const FEATURES = [['Hızlı teslimat', 'Siparişin kısa sürede kapında', 'truck'], ['Güvenli ödeme', 'Bilgilerin her zaman güvende', 'shield-check'], ['Kolay iade', 'Memnun kalmazsan geri gönder', 'rotate-ccw'], ['Canlı destek', 'Soruların hemen yanıtlanır', 'headset']];
const STEPS = [['Keşfet', 'Sana uyanı bul', 'search'], ['Seç', 'Tek dokunuşla ekle', 'check'], ['Sipariş ver', 'Adresini yaz, bitti', 'package'], ['Tadını çıkar', 'Gerisi bizde', 'heart']];
const item = (i, on, text, x, y, w, h, size, extra) => F(`ITEM_${i}`, `${i}. özellik başlığı (2-3 kelime)`, on, text, x, y, w, h, size, extra);
const desc = (i, on, text, x, y, w, h, size, extra) => F(`ITEM_${i}_DESC`, `${i}. özellik kısa açıklaması (en fazla 6 kelime)`, on, text, x, y, w, h, size, { weight: 500, ...extra });
const stat = (i, on, value, label, x, y, w, size, extra = {}) => [
  F(`STAT_${i}`, `${i}. istatistik (kısa, ör. 10 bin+)`, on, value, x, y, w, Math.round(size * 1.1), size, { font: 'Outfit', fontRole: 'heading', weight: 800, lineHeight: 1, ...extra }),
  F(`STAT_${i}_LABEL`, `${i}. istatistik açıklaması (2-3 kelime)`, on, label, x, y + Math.round(size * 1.12), w, 42, 30, { weight: 600, ...extra })];
const footer = (on, x, y, w, extra) => F('FOOTER_NOTE', 'Alt bilgi (site ya da iletişim)', on, 'markan.com', x, y, w, 48, 34, extra);
const audience = (on, text, x, y, w, h = 84, extra) => F('AUDIENCE', 'Kimler için (en fazla 8 kelime)', on, text, x, y, w, h, 34, { weight: 600, ...extra });
// Dört dikey kart: simge üstte, başlık altta
const four = (list, role, x, y, w, h, gap = 20) => { const cw = Math.round((w - gap * 3) / 4); return list.map(([t, , ic], k) => { const cx = x + k * (cw + gap); return [R(role, cx, y, cw, h, { radius: 32 }), I(ic, role, cx + cw / 2 - 34, y + 30, 68), item(k + 1, role, t, cx + 14, y + 110, cw - 28, h - 126, 32, CEN)]; }); };

// 1) Dev başlık, alttaki renkli panele taşan kemerli fotoğraf, iki büyük sayı
const statement = () => poster('hazir-afis-tokmak', 'Afiş · Vurgu paneli ve istatistik', 'bg:0',
  D(RING, 'secondary:1', 850, -210, 440, 440), R('primary', 0, 930, W, 598), D(BURST, 'secondary:1', 420, 1300, 300, 300, { on: 'primary' }),
  PH(540, 540, 468, 790, { radius: 234, scene: 'yaprak' }), sign('bg:0', M, 64, 560),
  title('bg:0', 'Bugün *fark yarat*', M, 178, CW, 320, 150, hl('secondary:0')), body('bg:0', 'Çözümünü sade ve güven veren bir dille anlat. Ana faydayı iki cümlede söyle.', M, 530, 430, 220, 38),
  pill('primary', 'Hemen keşfet', M, 780, 400), stat(1, 'primary', '10 bin+', 'mutlu müşteri', M, 980, 430, 104), stat(2, 'primary', '4,9', 'ortalama puan', M, 1160, 430, 104),
  footer('primary', M, 1420, 360));

// 2) Solda simgeli kart listesi, sağda boydan boya görsel
const listing = () => poster('hazir-afis-modul-listesi', 'Afiş · Modül listesi ve rozetler', 'bg:0',
  PH(690, 0, 390, H, { scene: 'geo' }), sign('bg:0', M, 60, 520), title('bg:0', 'Neden *biz?*', M, 160, 570, 250, 124, hl('primary')),
  body('bg:0', 'İhtiyacın olan her şeyi tek yerde, özenle sunuyoruz.', M, 420, 560, 140, 36),
  FEATURES.map(([t, d, ic], k) => { const y = 580 + k * 152; return [R('secondary:1', M, y, 570, 134, { radius: 32 }), C('primary', M + 20, y + 19, 96), I(ic, 'primary', M + 44, y + 43, 48), item(k + 1, 'secondary:1', t, M + 138, y + 16, 412, 50, 36), desc(k + 1, 'secondary:1', d, M + 138, y + 66, 412, 52, 28)]; }),
  pill('primary', 'Ücretsiz dene', M, 1206, 570, 112),
  [['Güvenli altyapı', 'lock'], ['Yerli üretim', 'heart'], ['7/24 destek', 'clock']].map(([t, ic], k) => { const x = M + k * 192; return [I(ic, 'bg:0', x + 70, 1346, 46), F(`BADGE_${k + 1}`, `${k + 1}. güven rozeti (2-3 kelime)`, 'bg:0', t, x, 1400, 186, 76, 28, CEN)]; }),
  R('bg:0', 730, 1396, 310, 84, { radius: 42 }), footer('bg:0', 754, 1414, 262, CEN));

// 3) Dikey renkli şerit ve şeridin üstüne taşan dev sembol; fotoğrafsız
const symbol = () => poster('hazir-afis-terazi', 'Afiş · Dikey şerit ve sembol', 'bg:0',
  R('primary', 640, 0, 440, H, { locked: true }), D(BURST, 'secondary:1', 470, 420, 700, 700), C('dark', 650, 600, 340), I('sparkles', 'dark', 725, 675, 190),
  sign('bg:0', M, 64, 520), title('bg:0', 'Yeni nesil *çözüm*', M, 190, 540, 400, 124, hl('primary')),
  ['Tek adımda sonuç', 'Zaman kazandıran yapı', 'Her an yanında destek'].map((t, k) => { const y = 640 + k * 112; return [C('primary', M, y, 72), I('check', 'primary', M + 16, y + 16, 40), item(k + 1, 'bg:0', t, M + 94, y - 4, 330, 80, 34)]; }),
  body('bg:0', 'İşini büyütmek isteyenler için modern ve hızlı iş ortağı.', M, 1010, 400, 200, 36), pill('primary', 'Keşfet', M, 1230, 340),
  audience('bg:0', 'Her ölçekten ekip için', M, 1390, 520, 72), footer('primary', 664, 1402, 392, CEN));

// 4) Üstte görsel, altta koyu bant: başlık, dört özellik, üç değer
const darkBand = () => poster('hazir-afis-koyu-bant', 'Afiş · Koyu bant ve özellik listesi', 'dark',
  PH(0, 0, W, 610, { scene: 'tepe' }), D(RING, 'primary', 830, 330, 370, 370), tag(M, 56),
  title('dark', 'İşte *yeni bir* yaklaşım', M, 664, 900, 230, 112, hl('secondary:1')), body('dark', 'Daha hızlı, daha düzenli ve daha verimli çalış.', M, 908, 860, 104, 38),
  STEPS.map(([t, , ic], k) => { const x = M + (k % 2) * 478; const y = 1036 + Math.floor(k / 2) * 116; return [R('primary', x, y, 458, 98, { radius: 30 }), I(ic, 'primary', x + 28, y + 24, 50), item(k + 1, 'primary', t, x + 104, y + 12, 334, 74, 38)]; }),
  ['Güvenli işlem', 'Hızlı kurulum', 'Sana özel çözüm'].map((t, k) => { const x = M + k * 318; return [I('check', 'dark', x, 1296, 36), F(`BADGE_${k + 1}`, `${k + 1}. alt değer (2-3 kelime)`, 'dark', t, x + 50, 1276, 246, 76, 30)]; }),
  pill('bg:0', 'Hemen başla', M, 1378, 420, 100), footer('dark', 560, 1404, 448, RIGHT));

// 5) Renkli zeminde beyaz çerçeveli ekran, altında dört kart
const frontScreen = () => poster('hazir-afis-onden-ekran', 'Afiş · Önden ekran ve 4 sütun', 'primary',
  D(RING, 'secondary:1', -250, 700, 560, 560), D(BURST, 'secondary:1', 830, 440, 340, 340), sign('primary', M, 64, 560),
  title('primary', 'İşini büyütmenin kolay yolu', M, 176, CW, 270, 128), body('primary', 'İhtiyacın olan bütün araçlar tek yerde.', M, 458, 760, 60, 38, { vAlign: 'middle' }),
  R('bg:0', M, 560, CW, 520, { radius: 44, shadow: 30, shadowColor: '#0000002e' }), PH(M + 22, 582, CW - 44, 476, { radius: 28, scene: 'tepe' }),
  four(FEATURES, 'bg:0', M, 1112, CW, 212), audience('primary', 'Ekipler, uzmanlar ve kurumlar için', M, 1352, 520, 100), R('dark', 640, 1360, 368, 92, { radius: 46 }), footer('dark', 664, 1382, 320, CEN));

// 6) Telefon çerçevesinde görsel, yanında dört adım
const appPhone = () => poster('hazir-afis-uygulama-karti', 'Afiş · Uygulama kartı ve 4 sütun', 'secondary:1',
  C('primary', 420, 330, 900, { locked: true }), R('dark', 0, 1330, W, 198), R('dark', 590, 210, 430, 1010, { radius: 70, shadow: 34, shadowColor: '#00000038' }), PH(612, 232, 386, 966, { radius: 50, scene: 'kemer' }),
  sign('secondary:1', M, 64, 480), title('secondary:1', 'Hepsi cebinde', M, 200, 490, 400, 128), body('secondary:1', 'Ara, seç, sipariş ver. Hepsi tek uygulamada.', M, 610, 350, 170, 36),
  STEPS.map(([t, , ic], k) => { const y = 810 + k * 122; return [R('bg:0', M, y, 480, 104, { radius: 34, fixed: true }), C('primary', M + 14, y + 14, 76), I(ic, 'primary', M + 31, y + 31, 42), item(k + 1, 'bg:0', t, M + 112, y + 12, 350, 80, 38)]; }),
  audience('dark', 'Her gün binlerce kişi kullanıyor', M, 1384, 520, 90), footer('dark', 620, 1404, 388, RIGHT));

// 7) İkiye bölünmüş zemin: solda sorun, sağda çözüm; ortada görsel
const beforeAfter = () => poster('hazir-afis-once-sonra', 'Afiş · Önce / Sonra karşılaştırma', 'bg:0',
  R('dark', 0, 0, 540, 1010, { locked: true }), R('secondary:1', 540, 0, 540, 1010, { locked: true }), R('primary', 0, 1010, W, 518),
  txt('text', 'dark', 'Önce', 60, 60, 420, 120, 108, { font: 'Outfit', weight: 800, fontRole: 'heading', fixed: true, lineHeight: 1.05 }), F('BEFORE_SUB', 'Önce alt etiketi (2-3 kelime)', 'dark', 'Dağınık süreç', 60, 184, 420, 50, 36, { weight: 600 }),
  txt('text', 'secondary:1', 'Sonra', 600, 60, 420, 120, 108, { font: 'Outfit', weight: 800, fontRole: 'heading', fixed: true, lineHeight: 1.05 }), F('AFTER_SUB', 'Sonra alt etiketi (2-3 kelime)', 'secondary:1', 'Tek yerden yönetim', 600, 184, 420, 50, 36, { weight: 600 }),
  ['Kaybolan dosyalar', 'Boşa giden zaman', 'Tekrarlayan işler'].map((t, k) => { const y = 270 + k * 112; return [R('primary', 60, y, 420, 94, { radius: 28 }), I('x', 'primary', 84, y + 27, 40), F(`BEFORE_${k + 1}`, `Önce ${k + 1}. sorun (2-3 kelime)`, 'primary', t, 142, y + 10, 322, 74, 32)]; }),
  ['Her şey elinin altında', 'Düzenli rapor, tam kontrol'].map((t, k) => { const y = 270 + k * 168; return [R('bg:0', 600, y, 420, 150, { radius: 32 }), C('primary', 622, y + 39, 72), I('check', 'primary', 638, y + 55, 40), F(`AFTER_${k + 1}`, `Sonra ${k + 1}. kazanım (3-5 kelime)`, 'bg:0', t, 714, y + 14, 288, 122, 34)]; }),
  C('bg:0', 336, 620, 408), PH(356, 640, 368, 368, { circle: true, scene: 'kemer' }),
  title('primary', 'Dağınıklıktan *net sonuca*', M, 1058, CW, 210, 108, hl('secondary:1')), body('primary', 'Bütün süreçlerin tek merkezde, hızlı ve düzenli.', M, 1280, CW, 60, 38, { vAlign: 'middle' }),
  sign('primary', M, 1392, 440, 84), pill('bg:0', 'Hemen dene', 640, 1384, 368, 100));

// 8) Köşeden taşan dev yuvarlak fotoğraf, dört kart, sayı bandı
const curved = () => poster('hazir-afis-kavisli', 'Afiş · Kavisli fotoğraf ve 4 modül', 'secondary:0',
  C('secondary:1', 380, -230, 900, { deco: true, locked: true }), PH(420, -190, 820, 820, { circle: true, scene: 'tepe' }), sign('secondary:0', M, 64, 320),
  txt('subtitle', 'secondary:0', 'Profesyonel çözüm', M, 420, 330, 110, 40, LOW), title('secondary:0', 'Aradığın çözüm *elinde*', M, 660, CW, 240, 118, hl('secondary:1')),
  body('secondary:0', 'Sorunlarını hızlıca çöz, bütün adımları tek yerden yönet.', M, 912, CW, 106, 38), four(STEPS, 'bg:0', M, 1036, CW, 196), R('primary', 0, 1262, W, 266),
  [['10 bin+', 'müşteri'], ['4,9', 'puan'], ['30 gün', 'deneme']].map(([v, l], k) => stat(k + 1, 'primary', v, l, [M, 312, 462][k], 1318, [224, 140, 236][k], 60)), pill('bg:0', 'Hemen başla', 724, 1340, 284, 104));

// 9) Koyu zeminde dev daire, ortada telefon, iki yanda kartlar
const orbit = () => poster('hazir-afis-yay', 'Afiş · Gece teması ve yay modüller', 'dark',
  C('primary', 90, 560, 900, { locked: true }), D(RING, 'secondary:1', 0, 470, 1080, 1080, { on: 'dark', opacity: 60 }), R('dark', 0, 1290, W, 238, { locked: true }),
  sign('dark', 240, 56, 600, 76, CEN), txt('subtitle', 'dark', 'Akıllı alışverişin', M, 148, CW, 56, 40, CEN), title('dark', 'Gücünü *keşfet*', M, 208, CW, 170, 148, { ...CEN, ...MID, ...hl('secondary:1') }),
  F('SUB_2', 'Alt başlık (2-3 kelime)', 'dark', 'tek platformda', M, 382, CW, 56, 40, CEN),
  R('dark', 366, 560, 348, 690, { radius: 58, shadow: 30, shadowColor: '#00000055' }), PH(384, 578, 312, 654, { radius: 42, scene: 'yaprak' }),
  STEPS.map(([t, d, ic], k) => { const x = k % 2 ? 740 : 40; const y = 640 + Math.floor(k / 2) * 290; return [R('bg:0', x, y, 300, 254, { radius: 40 }), C('secondary:1', x + 106, y + 22, 88), I(ic, 'secondary:1', x + 128, y + 44, 44), item(k + 1, 'bg:0', t, x + 18, y + 120, 264, 48, 36, CEN), desc(k + 1, 'bg:0', d, x + 18, y + 170, 264, 72, 28, CEN)]; }),
  F('FOOTER_STATS', 'Alt özet satırı (en fazla 8 kelime)', 'dark', '10 bin+ müşteri · 30 gün ücretsiz', M, 1300, CW, 52, 34, CEN), pill('secondary:1', 'Hemen başla', 330, 1376, 420, 104));

// 10) Dergi düzeni: serif başlık, geniş görsel, dört sütun, sayı bandı
const editorial = () => { use('Playfair Display'); const p = poster('hazir-afis-editoryal', 'Afiş · Editoryal ve istatistik bandı', 'bg:0',
  sign('bg:0', M, 56, 440), txt('subtitle', 'bg:0', 'Yeni sezon', 560, 56, 448, 76, 34, { ...RIGHT, ...MID }), R('primary', M, 150, CW, 6),
  title('bg:0', 'Yeni bir *başlangıç* için', M, 184, CW, 280, 132, hl('primary')), body('bg:0', 'Aradığını yaz; sana en uygun çözümü birlikte bulalım.', M, 480, 800, 106, 38),
  PH(0, 610, W, 390, { scene: 'tepe' }),
  FEATURES.map(([t, , ic], k) => { const x = M + k * 238; return [I(ic, 'bg:0', x, 1030, 52), item(k + 1, 'bg:0', t, x, 1092, 218, 74, 32, { vAlign: 'top' }), desc(k + 1, 'bg:0', ['Aynı gün kargo', 'Korumalı işlem', '14 gün içinde', 'Her gün açık'][k], x, 1172, 218, 72, 28, { vAlign: 'top' })]; }),
  R('primary', 0, 1262, W, 266), [['10 bin+', 'müşteri'], ['36', 'şehir'], ['4,9', 'puan'], ['7/24', 'destek']].map(([v, l], k) => stat(k + 1, 'primary', v, l, M + k * 238, 1288, 226, 54)),
  pill('bg:0', 'İncele', M, 1414, 300, 84), footer('primary', 560, 1432, 448, RIGHT)); use('Outfit'); return p; };

// 11) Koyu zemin: renkli sayı kartları ve 2×2 özellik
const night = () => poster('hazir-afis-gece', 'Afiş · Gece teması ve 2×2 modül kartı', 'dark',
  D(RING, 'primary', 700, -200, 620, 620), D(BURST, 'secondary:1', 880, 300, 260, 260), sign('dark', M, 64, 520), txt('subtitle', 'dark', 'Yeni dönem başladı', M, 186, 600, 56, 40),
  title('dark', 'Aradığın çözüm *burada*', M, 250, 780, 260, 124, hl('secondary:1')), body('dark', 'Bütün araçlar tek yerde, kullanıma hazır.', M, 526, 760, 106, 38),
  [['10 bin+', 'müşteri', 'primary'], ['36', 'şehir', 'secondary:0'], ['4,9', 'puan', 'secondary:1']].map(([v, l, role], k) => { const x = M + k * 318; return [R(role, x, 660, 300, 200, { radius: 40 }), stat(k + 1, role, v, l, x + 20, 688, 260, 84, CEN)]; }),
  FEATURES.map(([t, d, ic], k) => { const x = M + (k % 2) * 478; const y = 884 + Math.floor(k / 2) * 190; return [R('bg:0', x, y, 458, 170, { radius: 40 }), C('primary', x + 24, y + 39, 92), I(ic, 'primary', x + 46, y + 61, 48), item(k + 1, 'bg:0', t, x + 136, y + 24, 302, 50, 36), desc(k + 1, 'bg:0', d, x + 136, y + 76, 302, 76, 28)]; }),
  audience('dark', 'Uzmanlar · Ekipler · Kurumlar', M, 1278, CW, 60), pill('primary', 'Hemen başla', M, 1372, 440, 104), footer('dark', 560, 1400, 448, RIGHT));

// 12) Ürün vitrini: ışınlı rozetin önünde yuvarlak görsel, köşede sayı rozeti
const showcase = () => poster('hazir-afis-urun', 'Afiş · Ürün vitrini ve vurgu rozeti', 'bg:0',
  D(BURST, 'secondary:1', 150, 420, 780, 780), PH(230, 500, 620, 620, { circle: true, scene: 'yaprak' }), sign('bg:0', M, 60, 440), R('secondary:0', 620, 60, 388, 76, { radius: 38 }), txt('subtitle', 'secondary:0', 'Yeni ürün', 644, 70, 340, 56, 34, { ...CEN, ...MID }),
  title('bg:0', 'Her gün *daha iyi*', M, 166, CW, 160, 128, { ...CEN, ...MID, ...hl('primary') }), body('bg:0', 'Özenle seçildi, senin için hazırlandı.', M, 336, CW, 60, 38, { ...CEN, vAlign: 'middle' }),
  C('primary', 720, 900, 270), stat(1, 'primary', '%30', 'indirim', 750, 964, 210, 90, CEN), four(FEATURES, 'secondary:1', M, 1200, CW, 190),
  audience('bg:0', 'Kendine iyi bakan herkes için', M, 1408, 480, 84), pill('primary', 'Hemen al', 640, 1408, 368, 92));

export const LEXONOMI_POSTER_TEMPLATES = [statement(), listing(), symbol(), darkBand(), frontScreen(), appPhone(), beforeAfter(), curved(), orbit(), editorial(), night(), showcase()];
