// Bülten şablonları: aylık / haftalık bülteni Instagram'da kaydırmalı post olarak yayınlamak için hazır düzenler.
// "xx-alan" kimlikli kutular bülten dökümünden dolar (bulletins.js fillPlan): am- aylık, hw- haftalık, fa- ferah aylık, ad- duyuru.
// Satır grupları "xx-s1v" / "xx-e1t" biçimindedir: dökümde karşılığı olmayan satır, kartı ve simgesiyle birlikte kalkar.
// Renkler, yazı ve logo markadan gelir; fotoğraf yoksa yerinde marka renginde çizim durur.
import { kit, make, hl, MID, LOW, CEN, RIGHT, RING, BURST, QUOTE } from './templateKit.js';

const { T, R, C, V, D, I, PH, txt, title, body, small, big, pill, sign, tag, use } = kit('nl', 'Playfair Display');
const W = 1080; const M = 84; const CW = W - 2 * M;
const carousel = (id, name, slides) => make(id, name, 'carousel', '4:5', slides);
const at = id => ({ id });
// Künye: solda logo ya da marka adı, sağda bülten adı ve sayısı
const mast = (on, right, rid) => [sign(on, M, 60, 390, 76), txt('topic', on, right, 490, 60, W - M - 490, 76, 32, { ...RIGHT, ...MID, ...(rid ? at(rid) : {}) })];
// Alt bilgi: sayfa numarası ve kaydırma işareti
const folio = (on, num, swipe = true) => [txt('num', on, num, M, 1262, 220, 44, 32, MID), ...(swipe ? [small(on, 'Kaydır', 780, 1262, 150, { ...RIGHT, fixed: true }), I('arrow-right', on, 944, 1258, 52)] : [])];
// İç sayfa başlığı bütün sayfalarda aynı yerde ve boydadır
const head = (on, text, extra = {}) => title(on, text, M, 176, CW, 190, 88, { ...MID, ...extra });

// 1) Aylık sayı · dergi düzeni (6 sayfa)
function monthly() {
  const toc = [['Ayın öne çıkan gelişmesi', 'Bu ay neler değişti, kısa ve net.'], ['Rakamlarla ay', 'Üç göstergede ayın özeti.'], ['Uzman görüşü', 'Ekibimizden bir yorum.'], ['Gelecek ay', 'Takvimde neler var?']];
  const issue = 'Aylık bülten · Sayı 12';
  return carousel('hazir-bulten-aylik', 'Bülten · Aylık sayı (dergi düzeni)', [
    ['bg:0', [D(RING, 'secondary:1', 880, 150, 380, 380), R('primary', 0, 930, W, 420, { locked: true }), mast('bg:0', issue, 'am-issue-1'),
      title('bg:0', 'Yılın *son sayısı* yayında', M, 166, 800, 300, 132, { ...at('am-cover'), ...MID, ...hl('primary') }),
      R('secondary:0', M, 492, 360, 76, { radius: 38 }), txt('text', 'secondary:0', 'Aralık 2026', M + 24, 502, 312, 56, 34, { ...CEN, ...MID, ...at('am-date') }),
      PH(M, 600, CW, 430, { radius: 48, scene: 'tepe' }),
      toc.slice(0, 3).map(([t], i) => { const x = M + i * 312; return [big('primary', `0${i + 1}`, x, 1058, 120, 64, 56, { role: 'text' }), txt('text', 'primary', t, x, 1128, 288, 104, 34, { lineHeight: 1.2, ...(i === 0 ? at('am-toc1') : {}) })]; }), folio('primary', '01 / 06')]],
    ['secondary:0', [D(BURST, 'secondary:1', 790, 130, 420, 420), mast('secondary:0', issue, 'am-issue-2'), head('secondary:0', 'Bu sayıda', { w: 640 }),
      toc.map(([t, d], i) => { const y = 400 + i * 206; return [R('bg:0', M, y, CW, 186, { radius: 44 }), C('primary', M + 32, y + 33, 120), big('primary', String(i + 1), M + 32, y + 53, 120, 80, 66, CEN),
        txt('text', 'bg:0', t, M + 184, y + 26, CW - 216, 58, 44, MID), txt('item', 'bg:0', d, M + 184, y + 88, CW - 216, 78, 32, { weight: 500, lineHeight: 1.2, ...at(`am-tocd${i + 1}`) })]; }), folio('secondary:0', '02 / 06')]],
    ['bg:0', [mast('bg:0', issue, 'am-issue-3'), head('bg:0', 'Ayın en önemli gelişmesi', at('am-f1t')), PH(M, 400, CW, 380, { radius: 48, scene: 'geo' }),
      body('bg:0', 'Gelişmenin ne olduğunu ve kimleri etkilediğini iki üç cümleyle anlat. Okuru tarihe ya da belgeye yönlendir.', M, 806, CW, 186, 38, at('am-f1a')),
      R('secondary:1', M, 1010, CW, 230, { radius: 44 }), txt('text', 'secondary:1', 'Neden önemli? Okurun ne yapması gerektiğini bu kutuda bir iki cümleyle söyle.', M + 40, 1030, CW - 80, 190, 36, { weight: 600, lineHeight: 1.28, ...MID, ...at('am-f1b') }), folio('bg:0', '03 / 06')]],
    ['dark', [mast('dark', issue, 'am-issue-4'), head('dark', 'Ay *rakamlarla*', { ...at('am-st'), ...hl('secondary:1') }),
      [['%38', 'Geçen aya göre artış', 'primary'], ['1.240', 'Yeni kayıt', 'secondary:0'], ['12 gün', 'Ortalama süre', 'secondary:1']].map(([v, l, role], i) => { const y = 400 + i * 278; return [R(role, M, y, CW, 256, { radius: 56, id: `am-s${i + 1}c` }),
        big(role, v, M + 48, y + 40, 450, 176, 140, at(`am-s${i + 1}v`)), txt('text', role, l, M + 530, y + 48, 340, 160, 42, { ...MID, lineHeight: 1.2, ...at(`am-s${i + 1}l`) })]; }), folio('dark', '04 / 06')]],
    ['primary', [C('secondary:0', 620, 620, 600, { deco: true, locked: true }), mast('primary', issue, 'am-issue-5'), title('primary', 'Erken okuyan ekipler yılın geri kalanında bir adım önde olacak.', M, 176, CW, 560, 88, { lineHeight: 1.12 }),
      C('secondary:1', M, 800, 330, { deco: true }), PH(M + 15, 815, 300, 300, { circle: true, scene: 'kisi' }), C('secondary:1', 800, 760, 170), V(QUOTE, 836, 796, 98, 98, '#ffffff', { auto: 'secondary:1' }),
      small('primary', 'Ad Soyad', M, 1142, 460, { size: 44, maxH: 58 }), small('primary', 'Unvan, ekip', M, 1200, 460, { weight: 500 }), folio('primary', '05 / 06')]],
    ['dark', [D(BURST, 'primary', 560, 760, 720, 720), mast('dark', issue, 'am-issue-6'), title('dark', 'Gelecek ay *neler var?*', M, 200, CW, 330, 140, { ...at('am-nt'), ...MID, ...hl('secondary:1') }),
      body('dark', 'Bülteni kaçırmamak için takip et, bu sayıyı kaydet ve ekibinle paylaş.', M, 570, 800, 260, 44, at('am-nb')), pill('secondary:1', 'Takip et, kaçırma', M, 880, 520, 116), small('dark', 'markan.com', M, 1040, 500, { size: 36 }), folio('dark', '06 / 06', false)]]
  ]);
}

// 2) Haftalık özet · koyu (5 sayfa)
function weekly() {
  use('Space Grotesk');
  const heads = ['Gündemdeki ilk başlık', 'Sektörden kısa bir haber', 'Ekipten bir duyuru', 'Haftanın rakamı', 'Haftaya ne var?'];
  const news = (on, tone, num, scene, t, b, page) => [on, [PH(0, 0, W, 590, { scene }), R(tone, M, 540, 330, 92, { radius: 46 }), txt('text', tone, `Gündem ${num}`, M + 24, 554, 282, 64, 38, { ...CEN, ...MID, fixed: true }),
    title(on, t, M, 668, CW, 190, 80, { ...MID, ...at(`hw-n${num}t`) }), body(on, b, M, 884, CW, 340, 42, at(`hw-n${num}b`)), folio(on, page)]];
  const t = carousel('hazir-bulten-haftalik', 'Bülten · Haftalık özet (koyu)', [
    ['dark', [D(RING, 'primary', 740, 150, 460, 460), mast('dark', 'Haftalık bülten'), title('dark', 'Haftanın *özeti*', M, 170, 760, 290, 140, { ...at('hw-cover'), ...MID, ...hl('secondary:1') }), txt('text', 'dark', '15–19 Aralık 2026', M, 470, 600, 50, 36, { ...at('hw-date'), ...MID }),
      R('bg:0', M, 560, CW, 670, { radius: 56 }), heads.map((h, i) => { const y = 588 + i * 124; return [C(i % 2 ? 'secondary:0' : 'primary', M + 34, y + 16, 88), big(i % 2 ? 'secondary:0' : 'primary', String(i + 1), M + 34, y + 30, 88, 60, 48, CEN), txt('item', 'bg:0', h, M + 154, y + 12, CW - 194, 96, 40, { ...MID, lineHeight: 1.15, ...at(`hw-h${i + 1}`) })]; }), folio('dark', '01 / 05')]],
    news('dark', 'secondary:1', 1, 'tepe', 'Gündemdeki ilk başlık burada', 'Haberin özünü üç cümlede ver: ne oldu, kimi etkiliyor, okur ne yapmalı. Ayrıntı için kaynağı belirt.', '02 / 05'),
    news('secondary:0', 'secondary:1', 2, 'geo', 'Sektörden kısa bir haber', 'Kısa ve tarafsız bir özet yaz. Gerekirse ekipten tek cümlelik bir yorum ekle.', '03 / 05'),
    ['dark', [C('primary', 110, 190, 860, { locked: true }), D(BURST, 'secondary:1', 800, 120, 300, 300), mast('dark', 'Haftalık bülten'), txt('text', 'primary', 'Haftanın rakamı', 240, 370, 600, 60, 44, { ...CEN, fixed: true }),
      T('stat', '%38', 190, 440, 700, 270, '#ffffff', { ...at('hw-rv'), font: 'Space Grotesk', weight: 800, ...CEN, lineHeight: 1.02, maxH: 290, vAlign: 'middle', auto: 'primary', fontRole: 'heading' }),
      txt('body', 'primary', 'Rakamın ne anlattığını tek cümlede söyle.', 230, 750, 620, 160, 44, { ...CEN, weight: 600, lineHeight: 1.22, ...at('hw-rl') }), small('dark', 'Kaynak: kurum adı, tarih', M, 1120, CW, { ...CEN, weight: 500, ...at('hw-rs') }), folio('dark', '04 / 05')]],
    ['primary', [D(RING, 'secondary:1', 560, 740, 700, 700), mast('primary', 'Haftalık bülten'), title('primary', 'Haftaya *görüşmek* üzere', M, 230, CW, 380, 150, { ...MID, ...hl('secondary:1') }),
      body('primary', 'Her cuma kısa bir özetle buradayız. Kaydet, ekibinle paylaş.', M, 640, 800, 190, 44, at('hw-cb')), pill('bg:0', 'Takip et', M, 870, 380, 116), small('primary', 'markan.com', M, 1040, 500, { size: 36 }), folio('primary', '05 / 05', false)]]
  ]);
  return t;
}

// 3) Gündem notu · kart düzeni (4 sayfa): ne değişti, neden önemli, ne yapmalı
function brief() {
  use('Outfit');
  const note = 'Gündem notu · No 7';
  return carousel('hazir-bulten-gundem', 'Bülten · Gündem notu (kart düzeni)', [
    ['bg:0', [R('secondary:0', 0, 860, W, 490, { locked: true }), D(BURST, 'secondary:1', 840, 540, 380, 380), mast('bg:0', note), R('primary', M, 176, 350, 76, { radius: 38 }), txt('topic', 'primary', 'Yeni düzenleme', M + 24, 186, 302, 56, 34, { ...CEN, ...MID }),
      title('bg:0', 'Bu *değişiklik* seni nasıl etkiler?', M, 278, CW, 270, 122, { ...MID, ...hl('primary') }), small('bg:0', 'Yürürlük: 1 Ocak 2027', M, 562, CW, { size: 36, weight: 600 }), PH(M, 640, CW, 580, { radius: 56, scene: 'geo' }), folio('secondary:0', '01 / 04')]],
    ['secondary:1', [mast('secondary:1', note), head('secondary:1', 'Üç soruda değişiklik'),
      [['Ne değişti?', 'Düzenlemenin özünü bir iki cümlede, sade bir dille anlat.', 'file-text', 'primary'], ['Neden önemli?', 'Kimleri ve hangi süreçleri etkilediğini yaz.', 'triangle-alert', 'secondary:0'], ['Ne yapmalı?', 'Okurun atacağı ilk adımı net bir çağrıyla ver.', 'target', 'dark']].map(([q, a, ic, role], i) => { const y = 400 + i * 280; return [R('bg:0', M, y, CW, 256, { radius: 52 }), C(role, M + 40, y + 58, 140), I(ic, role, M + 76, y + 94, 68),
        txt('text', 'bg:0', q, M + 220, y + 34, CW - 260, 62, 48, { ...MID, fixed: true }), txt('item', 'bg:0', a, M + 220, y + 104, CW - 260, 126, 36, { weight: 500, lineHeight: 1.25 })]; }), folio('secondary:1', '02 / 04')]],
    ['secondary:0', [D(BURST, 'secondary:1', 860, 160, 300, 300), mast('secondary:0', note), head('secondary:0', 'Kontrol listesi'), R('bg:0', M, 400, CW, 820, { radius: 56 }),
      ['Etkilenen belgeleri listele', 'Sorumlu kişiyi ve son tarihi belirle', 'Ekibi kısa bir notla bilgilendir', 'İlk ayın sonunda gözden geçir'].map((t, i) => { const y = 430 + i * 195; return [C('primary', M + 44, y + 34, 104), I('check', 'primary', M + 66, y + 56, 60), txt('item', 'bg:0', t, M + 190, y + 20, CW - 240, 132, 42, { ...MID, lineHeight: 1.2 }), ...(i < 3 ? [R('dark', M + 44, y + 180, CW - 88, 3, { opacity: 15 })] : [])]; }), folio('secondary:0', '03 / 04')]],
    ['primary', [C('secondary:0', 640, 880, 720, { deco: true, locked: true }), mast('primary', note), C('secondary:1', M, 200, 180), V(QUOTE, M + 39, 239, 102, 102, '#ffffff', { auto: 'secondary:1' }), title('primary', 'Sorunu yoruma yaz, yanıtlayalım', M, 430, CW, 380, 130, MID),
      pill('bg:0', 'Kaydet ve paylaş', M, 860, 480, 116), small('primary', 'Genel bilgilendirme amaçlıdır.', M, 1030, 500, { weight: 500, maxH: 90 }), folio('primary', '04 / 04', false)]]
  ]);
}

// 4) Yeni sayı duyurusu · tek görsel
const announce = () => make('hazir-bulten-duyuru', 'Bülten · Yeni sayı duyurusu', 'post', '4:5', [['primary', [D(BURST, 'secondary:1', 560, 150, 620, 620), C('dark', 690, 280, 360), txt('text', 'dark', 'Sayı', 720, 330, 300, 60, 44, { ...CEN, fixed: true }), T('stat', '12', 710, 390, 320, 180, '#ffffff', { font: 'Outfit', weight: 800, ...CEN, lineHeight: 1, maxH: 190, vAlign: 'middle', auto: 'dark', fontRole: 'heading' }),
  mast('primary', 'Aylık bülten', 'ad-issue'), title('primary', 'Yeni sayı *yayında*', M, 200, 500, 380, 128, { ...MID, ...hl('secondary:1') }), txt('text', 'primary', 'Aralık 2026', M, 610, 460, 56, 40, { ...MID, ...at('ad-date') }),
  R('bg:0', M, 720, CW, 420, { radius: 56 }), ['Ayın öne çıkan gelişmesi', 'Rakamlarla ay', 'Uzman görüşü'].map((t, i) => { const y = 744 + i * 124; const role = ['primary', 'secondary:0', 'dark'][i]; return [C(role, M + 36, y + 16, 92), big(role, String(i + 1), M + 36, y + 32, 92, 60, 50, CEN), txt('item', 'bg:0', t, M + 162, y + 12, CW - 202, 100, 42, { ...MID, lineHeight: 1.15, ...at(`ad-toc${i + 1}`) })]; }),
  pill('dark', 'Bağlantı profilde', M, 1180, 480, 110), small('primary', 'markan.com', 600, 1214, 396, { ...RIGHT, size: 36 })]]]);

// --- Ferah seri: açık zemin, yuvarlak köşeli beyaz kartlar, büyük daireler; kurum içi / kariyer bülteni
const airy = () => [C('primary', 640, -330, 760, { deco: true, opacity: 14, locked: true }), C('secondary:0', -300, 960, 640, { deco: true, opacity: 12, locked: true })];
const card = (x, y, w, h, extra = {}) => R('#ffffff', x, y, w, h, { radius: 48, shadow: 26, shadowColor: '#0d2b4e1f', ...extra });
const onCard = 'bg:0';
const dots = (on, i, n) => Array.from({ length: n }, (_, k) => R(on === 'bg:0' ? 'primary' : '#ffffff', M + (k > i ? 32 : 0) + k * 32, 1278, k === i ? 52 : 20, 14, { radius: 7, fixed: true, ...(k === i ? {} : { opacity: 35 }) }));
const foot = (on, i, n) => [dots(on, i, n), txt('num', on, `0${i + 1} / 0${n}`, W - M - 220, 1262, 220, 44, 32, { ...RIGHT, ...MID })];

// 5) Kurum içi aylık · ferah (6 sayfa)
function airyMonthly() {
  const N = 6; const issue = 'Aylık bülten · Sayı 12';
  const lead = (on, text, id) => title(on, text, M, 170, CW, 190, 88, { ...MID, ...(on === 'bg:0' ? hl('primary') : hl('secondary:1')), ...(id ? at(id) : {}) });
  return carousel('hazir-bulten-ferah-aylik', 'Bülten · Kurum içi aylık (ferah mavi)', [
    ['bg:0', [airy(), mast('bg:0', issue, 'fa-issue'), title('bg:0', 'Bu ay *birlikte* neler başardık?', M, 160, CW, 300, 128, { ...at('fa-cover'), ...MID, ...hl('primary') }),
      PH(M, 500, CW, 560, { radius: 64, scene: 'tepe' }), R('primary', M + 36, 536, 340, 80, { radius: 40 }), txt('text', 'primary', 'Aralık 2026', M + 60, 548, 292, 56, 34, { ...CEN, ...MID, ...at('fa-date') }),
      card(M + 40, 940, CW - 80, 290), [['Ayın haberleri', 'newspaper'], ['Bizden biri', 'users'], ['Rakamlarla ay', 'trending-up'], ['Etkinlikler', 'calendar']].map(([t, ic], i) => { const x = M + 76 + (i % 2) * 390; const y = 966 + Math.floor(i / 2) * 122; return [C('primary', x, y + 8, 96), I(ic, 'primary', x + 23, y + 31, 50), txt('text', onCard, t, x + 116, y + 14, 256, 84, 36, { ...MID, lineHeight: 1.1 })]; }), foot('bg:0', 0, N)]],
    ['bg:0', [airy(), lead('bg:0', 'Ayın öne çıkan haberi', 'fa-n1t'), sign('bg:0', M, 60, 420, 76), PH(M, 390, CW, 530, { radius: 64, scene: 'geo' }), card(M + 40, 830, CW - 80, 400),
      R('primary', M + 80, 796, 290, 76, { radius: 38 }), txt('topic', 'primary', 'Ayın haberi', M + 100, 806, 250, 56, 34, { ...CEN, ...MID }), body(onCard, 'Ne oldu, kimler katıldı, ekiplere ne kazandırdı? İki üç cümleyle anlat; ayrıntı için iç portala yönlendir.', M + 84, 896, CW - 168, 300, 40, at('fa-n1b')), foot('bg:0', 1, N)]],
    ['primary', [C('secondary:0', 680, 560, 600, { deco: true, locked: true }), sign('primary', M, 60, 420, 76), title('primary', 'Burada her gün yeni bir şey öğreniyorum', M, 170, CW, 300, 88, { ...MID, lineHeight: 1.1 }), C('secondary:1', 230, 510, 620, { deco: true }), PH(260, 540, 560, 560, { circle: true, scene: 'kisi' }),
      card(200, 1030, 680, 190), small(onCard, 'Ad Soyad', 230, 1056, 620, { ...CEN, size: 48, maxH: 64 }), small(onCard, 'Ekip · 4 yıldır bizimle', 230, 1132, 620, { ...CEN, weight: 500, size: 34 }), foot('primary', 2, N)]],
    ['bg:0', [airy(), lead('bg:0', 'Bu ay *rakamlarla*', 'fa-st'), sign('bg:0', M, 60, 420, 76),
      [['120+', 'Eğitime katılan', 'primary'], ['8', 'Yeni arkadaşımız', 'secondary:0'], ['3', 'Tamamlanan proje', 'secondary:1'], ['%96', 'Memnuniyet', 'dark']].map(([v, l, role], i) => { const x = M + (i % 2) * 468; const y = 390 + Math.floor(i / 2) * 428; const k = `fa-s${i + 1}`; return [R(role, x, y, 444, 404, { radius: 60, id: `${k}g` }),
        big(role, v, x + 30, y + 60, 384, 160, 138, { ...CEN, ...at(`${k}v`) }), R('#ffffff', x + 182, y + 232, 80, 8, { radius: 4, opacity: 45, id: `${k}r` }), txt('text', role, l, x + 30, y + 256, 384, 116, 40, { ...CEN, ...MID, lineHeight: 1.2, ...at(`${k}l`) })]; }), foot('bg:0', 3, N)]],
    ['bg:0', [airy(), lead('bg:0', 'Bizi *neler* bekliyor?', 'fa-et'), sign('bg:0', M, 60, 420, 76),
      [['08', 'Yeni yıl buluşması', 'Genel müdürlük · 10.00'], ['15', 'Liderlik eğitimi', 'Çevrim içi · 14.00'], ['22', 'Kariyer günü', 'Kampüs · tüm gün'], ['29', 'Gönüllülük günü', 'Şehir dışı · 09.00']].map(([d, t, w], i) => { const y = 390 + i * 214; const k = `fa-e${i + 1}`; return [card(M, y, CW, 192, { id: `${k}g` }), R('primary', M + 22, y + 21, 150, 150, { radius: 40, id: `${k}b` }),
        big('primary', d, M + 22, y + 34, 150, 76, 72, { ...CEN, ...at(`${k}d`) }), txt('text', 'primary', 'OCA', M + 22, y + 114, 150, 42, 32, { ...CEN, ...MID, ...at(`${k}m`) }), txt('text', onCard, t, M + 206, y + 24, CW - 246, 84, 44, { ...LOW, lineHeight: 1.05, ...at(`${k}t`) }), txt('text', onCard, w, M + 206, y + 116, CW - 246, 48, 34, { ...MID, weight: 500, ...at(`${k}w`) })]; }), foot('bg:0', 4, N)]],
    ['primary', [D(BURST, 'secondary:1', 660, 730, 500, 500), sign('primary', M, 60, 420, 76), title('primary', 'Gelecek sayıda *görüşmek* üzere', M, 220, CW, 380, 140, { ...MID, ...hl('secondary:1') }), body('primary', 'Önerilerini ve haberlerini bize ilet; bir sonraki sayıda sen ol.', M, 630, 760, 180, 44), pill('bg:0', 'Bize yaz', M, 850, 380, 116), foot('primary', 5, N)]]
  ]);
}

// 6) Duyuru · ferah (tek görsel)
const airyAnnounce = () => make('hazir-bulten-ferah-duyuru', 'Bülten · Duyuru (ferah mavi)', 'post', '4:5', [['primary', [PH(0, 0, W, 860, { scene: 'tepe' }), C('primary', -260, 640, 1600, { locked: true, fixed: true }), tag(M, 60), C('secondary:1', 760, 560, 250), T('stat', '12', 780, 600, 210, 110, '#ffffff', { font: 'Outfit', weight: 800, ...CEN, lineHeight: 1, maxH: 116, vAlign: 'middle', auto: 'secondary:1', fontRole: 'heading' }), txt('text', 'secondary:1', 'Sayı', 790, 716, 190, 50, 36, { ...CEN, fixed: true }),
  title('primary', 'Aralık bülteni *yayında*', M, 800, CW, 260, 116, { ...MID, ...hl('secondary:1') }), body('primary', 'Ayın haberleri, bizden hikâyeler ve etkinlik takvimi bu sayıda.', M, 1080, CW, 106, 38), pill('bg:0', 'Hemen oku', M, 1204, 360, 100), small('primary', 'markan.com', 560, 1232, 436, { ...RIGHT, size: 36 })]]]);

export const NEWSLETTER_TEMPLATES = [monthly(), weekly(), brief(), announce(), airyMonthly(), airyAnnounce()];
