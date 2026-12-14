// Bülten şablonları: aylık / haftalık bülteni Instagram'da kaydırmalı post olarak yayınlamak için kurumsal-editoryal düzenler.
// Dergi künyesi (marka adı, sayı, tarih), ince çizgiler, numaralı bölümler, serif başlık + sade gövde yazısı.
// Varsayılan renkler Lexonomi paletidir (lacivert, petrol, altın, kâğıt); rol işaretleri (colorRole / bgRole / fontRole;
// koyu sayfalarda 'dark' zemin + o zeminde okunan 'accent' vurgu)
// hedef markanın kimliğine çevrilir. Fotoğraf yerleri markanın "site" / "stok" görselleriyle dolar, yoksa yer tutucu kalır.
let n = 0;
const id = () => `nl${(n++).toString(36)}`;
const W = 1080;
const M = 84; // kenar boşluğu
const CW = W - 2 * M; // içerik genişliği (912)

const NAVY = '#142d3a';
const TEAL = '#2b7a8a';
const GOLD = '#c4a879';
const PAPER = '#f7f6f2';
const INK2 = '#5f6d75';
const SERIF = 'DM Serif Display';
const SANS = 'Inter';

const T = (role, text, x, y, w, size, color, font, extra = {}) => Object.assign({ id: id(), type: 'text', role, text, x, y, w, size, color, font, weight: 700, align: 'left' }, extra);
const R = (x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'shape', shape: 'rect', x, y, w, h, color, radius: 0 }, extra);
const C = (x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'shape', shape: 'circle', x, y, w, h, color, radius: 0 }, extra);
const V = (svg, x, y, w, h, color, extra = {}) => Object.assign({ id: id(), type: 'vector', svg, x, y, w, h, color, recolor: true }, extra);
const PH = (x, y, w, h, extra = {}) => Object.assign({ id: id(), type: 'image', imageRole: 'image', x, y, w, h, fit: 'cover' }, extra);
const LOGO = (x, y, w, h, extra = {}) => Object.assign({ id: id(), type: 'image', imageRole: 'logo', role: 'logo', x, y, w, h, align: 'left' }, extra);

const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IC = {
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  doc: svg('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h4"/>'),
  alert: svg('<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>'),
  target: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>'),
  quote: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 18v-5c0-4 2-7 6-8l1 2c-2 1-3 2-3 4h3v7zm9 0v-5c0-4 2-7 6-8l1 2c-2 1-3 2-3 4h3v7z"/></svg>'
};

// Dergi künyesi: solda marka adı, sağda bülten adı + sayı, altında tam genişlik çizgi
function masthead({ dark = false, right = 'BÜLTEN · SAYI 12', y = 72 } = {}) {
  const ink = dark ? '#ffffff' : NAVY;
  return [
    T('text', '{{BRAND}}', M, y, 560, 26, ink, SANS, { weight: 800, letterSpacing: 6, upper: true, fixed: true, ...(dark ? {} : { colorRole: 'primary' }) }),
    T('topic', right, M + 420, y + 2, CW - 420, 22, dark ? GOLD : TEAL, SANS, { weight: 700, letterSpacing: 4, align: 'right', upper: true, colorRole: dark ? 'accent' : 'secondary:0', maxH: 30 }),
    R(M, y + 50, CW, 2, ink, dark ? { opacity: 45 } : { colorRole: 'primary' })
  ];
}
// Alt bilgi: sayfa numarası + "kaydır"
const folio = (num, { dark = false, swipe = true } = {}) => [
  R(M, 1262, CW, 1, dark ? '#ffffff' : NAVY, { opacity: dark ? 30 : 25 }),
  T('num', num, M, 1284, 200, 22, dark ? '#c9d2d6' : INK2, SANS, { weight: 600, letterSpacing: 3 }),
  ...(swipe ? [T('text', 'KAYDIR', W - M - 220, 1284, 170, 22, dark ? '#c9d2d6' : INK2, SANS, { weight: 600, letterSpacing: 3, align: 'right', fixed: true }),
    V(IC.arrow, W - M - 34, 1280, 32, 32, dark ? GOLD : TEAL, { colorRole: dark ? 'accent' : 'secondary:0' })] : [])
];
const kicker = (text, x, y, { dark = false, w = 700 } = {}) =>
  T('topic', text, x, y, w, 24, dark ? GOLD : TEAL, SANS, { weight: 700, letterSpacing: 5, upper: true, colorRole: dark ? 'accent' : 'secondary:0', maxH: 34 });

// 1) Aylık sayı · dergi düzeni (6 sayfa): kapak, bu sayıda, öne çıkan yazı, ayın rakamları, alıntı, kapanış
function monthly() {
  const toc = [
    ['01', 'Ayın öne çıkan gelişmesi', 'Bu ay sektörde neler değişti, kısa ve net.'],
    ['02', 'Rakamlarla ay', 'Takip ettiğimiz üç göstergenin özeti.'],
    ['03', 'Uzman görüşü', 'Ekibimizden bir yorum ve öneri.'],
    ['04', 'Gelecek ay', 'Takvimde neler var, nelere hazırlanmalı?']
  ];
  return {
    id: 'hazir-bulten-aylik', name: 'Bülten · Aylık sayı (dergi düzeni)', kind: 'carousel', data: { format: '4:5', slides: [
      { bg: PAPER, bgRole: 'bg:0', layers: [
        ...masthead({ right: 'AYLIK BÜLTEN · SAYI 12' }),
        T('title', 'Yılın *son sayısı*: neler değişti?', M, 160, CW, 92, NAVY, SERIF, { weight: 400, highlight: TEAL, highlightRole: 'secondary:0', colorRole: 'primary', fontRole: 'heading', lineHeight: 1.04, maxH: 210 }),
        T('text', 'ARALIK 2026', M, 392, 400, 22, INK2, SANS, { weight: 600, letterSpacing: 4, fontRole: 'body' }),
        PH(M, 440, CW, 600),
        ...toc.slice(0, 3).flatMap(([num, t], i) => { const x = M + i * 312; return [
          R(x, 1080, 288, 2, TEAL, { colorRole: 'secondary:0' }),
          T('num', num, x, 1100, 120, 40, TEAL, SERIF, { weight: 400, colorRole: 'secondary:0', fontRole: 'heading' }),
          T('body', t, x, 1156, 280, 24, NAVY, SANS, { weight: 600, colorRole: 'primary', fontRole: 'body', lineHeight: 1.3, maxH: 66 })]; }),
        ...folio('01 / 06')
      ] },
      { bg: PAPER, bgRole: 'bg:0', layers: [
        ...masthead({ right: 'AYLIK BÜLTEN · SAYI 12' }),
        kicker('Bu sayıda', M, 176),
        ...toc.flatMap(([num, t, d], i) => { const y = 250 + i * 245; return [
          T('num', num, M, y, 170, 96, TEAL, SERIF, { weight: 400, colorRole: 'secondary:0', fontRole: 'heading', lineHeight: 1 }),
          T('title', t, M + 200, y + 6, CW - 200, 44, NAVY, SERIF, { weight: 400, colorRole: 'primary', fontRole: 'heading', maxH: 60 }),
          T('body', d, M + 200, y + 70, CW - 200, 26, INK2, SANS, { weight: 500, fontRole: 'body', lineHeight: 1.4, maxH: 76 }),
          R(M, y + 192, CW, 1, NAVY, { opacity: 25 })]; }),
        ...folio('02 / 06')
      ] },
      { bg: PAPER, bgRole: 'bg:0', layers: [
        ...masthead({ right: 'AYLIK BÜLTEN · SAYI 12' }),
        kicker('01 · Öne çıkan', M, 170),
        T('title', 'Ayın en önemli gelişmesi tek cümlede', M, 214, CW, 58, NAVY, SERIF, { weight: 400, colorRole: 'primary', fontRole: 'heading', lineHeight: 1.08, maxH: 140 }),
        PH(M, 380, CW, 440),
        T('body', 'Gelişmenin ne olduğunu ve kimleri etkilediğini iki üç cümleyle anlatın. Okuru tarihe, kuruma ya da belgeye yönlendirin.', M, 856, 436, 25, '#2f3e46', SANS, { weight: 400, fontRole: 'body', lineHeight: 1.5, maxH: 370 }),
        R(M + 456, 856, 1, 360, NAVY, { opacity: 25 }),
        T('body', 'İkinci sütunda neden önemli olduğunu ve okurun ne yapması gerektiğini yazın. Kısa paragraflar dergi düzenini korur.', M + 476, 856, 436, 25, '#2f3e46', SANS, { weight: 400, fontRole: 'body', lineHeight: 1.5, maxH: 370 }),
        ...folio('03 / 06')
      ] },
      { bg: NAVY, bgRole: 'dark', layers: [
        ...masthead({ dark: true, right: 'AYLIK BÜLTEN · SAYI 12' }),
        kicker('02 · Rakamlarla ay', M, 170, { dark: true }),
        T('title', 'Bu ay *üç* göstergede neler oldu?', M, 214, CW, 58, '#ffffff', SERIF, { weight: 400, highlight: GOLD, highlightRole: 'accent', fontRole: 'heading', lineHeight: 1.08, maxH: 140 }),
        R(M, 430, CW, 1, '#ffffff', { opacity: 30 }),
        ...[['%38', 'Bir önceki aya göre artış'], ['1.240', 'Yeni kayıt ya da başvuru'], ['12 gün', 'Ortalama sonuçlanma süresi']].flatMap(([num, label], i) => { const y = 470 + i * 260; return [
          T('title', num, M, y, 520, 110, GOLD, SERIF, { weight: 400, colorRole: 'accent', fontRole: 'heading', lineHeight: 1, maxH: 120 }),
          T('body', label, M + 560, y + 30, CW - 560, 28, '#d5dde0', SANS, { weight: 500, fontRole: 'body', lineHeight: 1.4, maxH: 80 }),
          R(M, y + 220, CW, 1, '#ffffff', { opacity: 30 })]; }),
        ...folio('04 / 06', { dark: true })
      ] },
      { bg: PAPER, bgRole: 'bg:0', layers: [
        ...masthead({ right: 'AYLIK BÜLTEN · SAYI 12' }),
        kicker('03 · Uzman görüşü', M, 170),
        V(IC.quote, M, 250, 110, 110, TEAL, { colorRole: 'secondary:0' }),
        T('title', 'Değişikliği erken okuyan ekipler, yılın geri kalanında bir adım önde olacak.', M, 400, CW, 62, NAVY, SERIF, { weight: 400, colorRole: 'primary', fontRole: 'heading', lineHeight: 1.2, maxH: 470 }),
        R(M, 960, 80, 3, TEAL, { colorRole: 'secondary:0' }),
        PH(M, 1010, 150, 150, { circle: true }),
        T('body', 'Ad Soyad', M + 180, 1040, 640, 32, NAVY, SANS, { weight: 700, colorRole: 'primary', fontRole: 'body', maxH: 44 }),
        T('text', 'Unvan, Ekip', M + 180, 1090, 640, 24, INK2, SANS, { weight: 500, fontRole: 'body', maxH: 36 }),
        ...folio('05 / 06')
      ] },
      { bg: NAVY, bgRole: 'dark', layers: [
        ...masthead({ dark: true, right: 'AYLIK BÜLTEN · SAYI 12' }),
        kicker('04 · Gelecek ay', M, 200, { dark: true }),
        T('title', 'Ocak sayısında *takvimdeki* yenilikler', M, 250, CW, 76, '#ffffff', SERIF, { weight: 400, highlight: GOLD, highlightRole: 'accent', fontRole: 'heading', lineHeight: 1.06, maxH: 250 }),
        T('body', 'Bülteni kaçırmamak için hesabı takip edin, bu sayıyı kaydedin ve ekibinizle paylaşın.', M, 560, 760, 30, '#d5dde0', SANS, { weight: 400, fontRole: 'body', lineHeight: 1.5, maxH: 150 }),
        R(M, 760, 440, 92, GOLD, { radius: 46, colorRole: 'accent' }),
        T('cta', 'Takip et, kaçırma  →', M, 788, 440, 30, NAVY, SANS, { weight: 700, align: 'center', fontRole: 'body' }),
        LOGO(M, 1060, 220, 90),
        T('text', 'markan.com', M + 400, 1096, CW - 400, 24, '#c9d2d6', SANS, { weight: 500, align: 'right', fontRole: 'body' }),
        ...folio('06 / 06', { dark: true, swipe: false })
      ] }
    ] }
  };
}

// 2) Haftalık özet · koyu (5 sayfa): kapak + başlık listesi, iki haber, haftanın rakamı, kapanış
function weekly() {
  const heads = ['Gündemdeki ilk başlık', 'Sektörden kısa bir haber', 'Ekipten bir duyuru', 'Haftanın rakamı', 'Haftaya ne var?'];
  const news = (num, title, body, page) => ({ bg: NAVY, bgRole: 'dark', layers: [
    PH(0, 0, W, 600),
    R(0, 600, W, 6, GOLD, { colorRole: 'accent' }),
    kicker(`Gündem · ${num}`, M, 660, { dark: true }),
    T('title', title, M, 710, CW, 60, '#ffffff', SERIF, { weight: 400, fontRole: 'heading', lineHeight: 1.1, maxH: 150 }),
    T('body', body, M, 890, CW, 28, '#d5dde0', SANS, { weight: 400, fontRole: 'body', lineHeight: 1.5, maxH: 300 }),
    ...folio(page, { dark: true })
  ] });
  return {
    id: 'hazir-bulten-haftalik', name: 'Bülten · Haftalık özet (koyu)', kind: 'carousel', data: { format: '4:5', slides: [
      { bg: NAVY, bgRole: 'dark', layers: [
        ...masthead({ dark: true, right: 'HAFTALIK BÜLTEN' }),
        T('title', 'Haftanın *özeti*', M, 170, CW, 120, '#ffffff', SERIF, { weight: 400, highlight: GOLD, highlightRole: 'accent', fontRole: 'heading', lineHeight: 1, maxH: 150 }),
        T('text', '15–19 ARALIK 2026', M, 320, 600, 24, '#c9d2d6', SANS, { weight: 600, letterSpacing: 5, fontRole: 'body' }),
        ...heads.flatMap((h, i) => { const y = 430 + i * 150; return [
          R(M, y, CW, 1, '#ffffff', { opacity: 30 }),
          T('num', `0${i + 1}`, M, y + 36, 110, 44, GOLD, SERIF, { weight: 400, colorRole: 'accent', fontRole: 'heading' }),
          T('body', h, M + 130, y + 42, CW - 130, 34, '#ffffff', SANS, { weight: 600, fontRole: 'body', maxH: 46 })]; }),
        ...folio('01 / 05', { dark: true })
      ] },
      news('01', 'Gündemdeki ilk başlık burada yer alır', 'Haberin özünü üç cümlede verin: ne oldu, kimi etkiliyor, okur ne yapmalı. Ayrıntı için kaynağı belirtin.', '02 / 05'),
      news('02', 'Sektörden kısa bir haber', 'Kısa ve tarafsız bir özet yazın. Gerekirse ekipten tek cümlelik bir yorum ekleyin.', '03 / 05'),
      { bg: NAVY, bgRole: 'dark', layers: [
        ...masthead({ dark: true, right: 'HAFTALIK BÜLTEN' }),
        kicker('Haftanın rakamı', M, 300, { dark: true, w: CW }),
        T('title', '%38', M, 380, CW, 260, GOLD, SERIF, { weight: 400, colorRole: 'accent', fontRole: 'heading', lineHeight: 1, maxH: 280 }),
        R(M, 720, 120, 4, GOLD, { colorRole: 'accent' }),
        T('body', 'Rakamın ne anlattığını tek cümlede açıklayın ve kaynağını yazın.', M, 770, 820, 34, '#ffffff', SANS, { weight: 500, fontRole: 'body', lineHeight: 1.45, maxH: 150 }),
        T('text', 'Kaynak: kurum adı, tarih', M, 960, 820, 22, '#9fb0b7', SANS, { weight: 500, fontRole: 'body' }),
        ...folio('04 / 05', { dark: true })
      ] },
      { bg: NAVY, bgRole: 'dark', layers: [
        ...masthead({ dark: true, right: 'HAFTALIK BÜLTEN' }),
        T('title', 'Haftaya *görüşmek* üzere', M, 360, CW, 96, '#ffffff', SERIF, { weight: 400, highlight: GOLD, highlightRole: 'accent', fontRole: 'heading', lineHeight: 1.05, maxH: 230 }),
        T('body', 'Her cuma kısa bir özetle buradayız. Kaydet, ekibinle paylaş.', M, 640, 780, 30, '#d5dde0', SANS, { weight: 400, fontRole: 'body', lineHeight: 1.5, maxH: 100 }),
        R(M, 800, 420, 92, GOLD, { radius: 46, colorRole: 'accent' }),
        T('cta', 'Takip et  →', M, 828, 420, 30, NAVY, SANS, { weight: 700, align: 'center', fontRole: 'body' }),
        LOGO(M, 1080, 220, 90),
        ...folio('05 / 05', { dark: true, swipe: false })
      ] }
    ] }
  };
}

// 3) Gündem notu · kart düzeni (4 sayfa): mevzuat / sektör değişikliği; ne değişti, neden önemli, ne yapmalı, kontrol listesi
function brief() {
  const card = (x, y, w, h) => R(x, y, w, h, '#ffffff', { radius: 22, shadow: 24, shadowColor: '#142d3a14' });
  const block = (icon, label, text, y) => [
    card(M, y, CW, 250),
    C(M + 36, y + 36, 76, 76, TEAL, { colorRole: 'secondary:0', opacity: 14 }),
    V(icon, M + 54, y + 54, 40, 40, TEAL, { colorRole: 'secondary:0' }),
    T('topic', label, M + 140, y + 46, CW - 180, 22, TEAL, SANS, { weight: 700, letterSpacing: 4, upper: true, colorRole: 'secondary:0', maxH: 30 }),
    T('body', text, M + 140, y + 92, CW - 180, 27, NAVY, SANS, { weight: 500, colorRole: 'primary', fontRole: 'body', lineHeight: 1.45, maxH: 130 })
  ];
  return {
    id: 'hazir-bulten-gundem', name: 'Bülten · Gündem notu (kart düzeni)', kind: 'carousel', data: { format: '4:5', slides: [
      { bg: PAPER, bgRole: 'bg:0', layers: [
        ...masthead({ right: 'GÜNDEM NOTU · NO 07' }),
        R(M, 200, 300, 60, TEAL, { radius: 30, colorRole: 'secondary:0' }),
        T('topic', 'YENİ DÜZENLEME', M, 217, 300, 22, '#ffffff', SANS, { weight: 700, letterSpacing: 3, align: 'center', upper: true, maxH: 30 }),
        T('title', 'Yürürlüğe giren *değişiklik* sizi nasıl etkiler?', M, 300, CW, 84, NAVY, SERIF, { weight: 400, highlight: TEAL, highlightRole: 'secondary:0', colorRole: 'primary', fontRole: 'heading', lineHeight: 1.06, maxH: 290 }),
        T('text', 'YAYIM: 12 ARALIK 2026  ·  YÜRÜRLÜK: 1 OCAK 2027', M, 640, CW, 22, INK2, SANS, { weight: 600, letterSpacing: 3, fontRole: 'body', maxH: 32 }),
        card(M, 720, CW, 470),
        PH(M + 24, 744, CW - 48, 422, { radius: 14 }),
        ...folio('01 / 04')
      ] },
      { bg: PAPER, bgRole: 'bg:0', layers: [
        ...masthead({ right: 'GÜNDEM NOTU · NO 07' }),
        T('title', 'Üç soruda değişiklik', M, 168, CW, 56, NAVY, SERIF, { weight: 400, colorRole: 'primary', fontRole: 'heading', maxH: 80 }),
        ...block(IC.doc, 'Ne değişti?', 'Düzenlemenin özünü bir iki cümlede, teknik terimleri sadeleştirerek anlatın.', 280),
        ...block(IC.alert, 'Neden önemli?', 'Kimleri, hangi süreçleri ve hangi tarihten itibaren etkilediğini yazın.', 590),
        ...block(IC.target, 'Ne yapmalısınız?', 'Okurun atması gereken ilk adımı net bir çağrıyla verin.', 900),
        ...folio('02 / 04')
      ] },
      { bg: PAPER, bgRole: 'bg:0', layers: [
        ...masthead({ right: 'GÜNDEM NOTU · NO 07' }),
        kicker('Kontrol listesi', M, 176),
        T('title', 'Yürürlük tarihinden önce', M, 220, CW, 56, NAVY, SERIF, { weight: 400, colorRole: 'primary', fontRole: 'heading', maxH: 80 }),
        card(M, 330, CW, 860),
        ...['Etkilenen sözleşme ve belgeleri listeleyin', 'Sorumlu kişiyi ve son tarihi belirleyin', 'Ekibi kısa bir notla bilgilendirin', 'Uygulamayı ilk ayın sonunda gözden geçirin'].flatMap((t, i) => { const y = 380 + i * 200; return [
          R(M + 40, y, 64, 64, TEAL, { radius: 16, colorRole: 'secondary:0' }),
          V(IC.check, M + 54, y + 14, 36, 36, '#ffffff'),
          T('body', t, M + 140, y + 14, CW - 190, 30, NAVY, SANS, { weight: 600, colorRole: 'primary', fontRole: 'body', lineHeight: 1.35, maxH: 90 }),
          ...(i < 3 ? [R(M + 40, y + 140, CW - 80, 1, NAVY, { opacity: 15 })] : [])]; }),
        ...folio('03 / 04')
      ] },
      { bg: NAVY, bgRole: 'dark', layers: [
        ...masthead({ dark: true, right: 'GÜNDEM NOTU · NO 07' }),
        V(IC.quote, M, 280, 90, 90, GOLD, { colorRole: 'accent' }),
        T('title', 'Sorularınızı yorumlara yazın, bir sonraki notta yanıtlayalım.', M, 410, CW, 66, '#ffffff', SERIF, { weight: 400, fontRole: 'heading', lineHeight: 1.15, maxH: 320 }),
        R(M, 800, 440, 92, GOLD, { radius: 46, colorRole: 'accent' }),
        T('cta', 'Kaydet ve paylaş  →', M, 828, 440, 30, NAVY, SANS, { weight: 700, align: 'center', fontRole: 'body' }),
        T('text', 'Bu not genel bilgilendirme amaçlıdır.', M, 1000, CW, 22, '#9fb0b7', SANS, { weight: 500, fontRole: 'body' }),
        LOGO(M, 1100, 220, 90),
        ...folio('04 / 04', { dark: true, swipe: false })
      ] }
    ] }
  };
}

// 4) Yeni sayı duyurusu · tek görsel: profil ızgarasında bültenin kapağı gibi durur
function announce() {
  return { id: 'hazir-bulten-duyuru', name: 'Bülten · Yeni sayı duyurusu', kind: 'post', data: { format: '4:5', slides: [
    { bg: NAVY, bgRole: 'dark', layers: [
      ...masthead({ dark: true, right: 'AYLIK BÜLTEN' }),
      T('text', 'SAYI', M, 200, 300, 26, '#c9d2d6', SANS, { weight: 600, letterSpacing: 8, fontRole: 'body', fixed: true }),
      T('title', '12', M, 230, 520, 330, GOLD, SERIF, { weight: 400, colorRole: 'accent', fontRole: 'heading', lineHeight: 1, maxH: 340 }),
      T('text', 'ARALIK 2026', M + 520, 300, CW - 520, 26, '#ffffff', SANS, { weight: 700, letterSpacing: 5, align: 'right', fontRole: 'body' }),
      T('body', 'Yeni sayı yayında', M + 420, 350, CW - 420, 40, '#ffffff', SERIF, { weight: 400, align: 'right', fontRole: 'heading', maxH: 110 }),
      R(M, 640, CW, 1, '#ffffff', { opacity: 35 }),
      ...['Ayın öne çıkan gelişmesi', 'Rakamlarla ay', 'Uzman görüşü'].flatMap((t, i) => { const y = 680 + i * 130; return [
        T('num', `0${i + 1}`, M, y + 10, 100, 40, GOLD, SERIF, { weight: 400, colorRole: 'accent', fontRole: 'heading' }),
        T('body', t, M + 120, y + 16, CW - 120, 34, '#ffffff', SANS, { weight: 600, fontRole: 'body', maxH: 46 }),
        R(M, y + 100, CW, 1, '#ffffff', { opacity: 20 })]; }),
      R(M, 1110, 440, 88, GOLD, { radius: 44, colorRole: 'accent' }),
      T('cta', 'Okumak için kaydır  →', M, 1137, 440, 28, NAVY, SANS, { weight: 700, align: 'center', fontRole: 'body' }),
      LOGO(W - M - 220, 1110, 220, 88, { align: 'right' })
    ] }
  ] } };
}

export const NEWSLETTER_TEMPLATES = [monthly(), weekly(), brief(), announce()];
