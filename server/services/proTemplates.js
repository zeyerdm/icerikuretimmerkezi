// Kurumsal hesap şablonları: az öğe, tek büyük başlık, tek görsel. Ekran görüntüsü kartları, fotoğraf üstü başlıklar,
// alıntı, rakam, vaka anlatımı ve Reels kapakları. Renkler, yazı ve logo markadan gelir (templateKit.js).
import { kit, make, hl, MID, CEN, RING, BURST, QUOTE } from './templateKit.js';

const { R, C, V, D, I, PH, txt, title, body, small, pill, sign, tag, fade } = kit('p');
const W = 1080; const H = 1350; const M = 80; const CW = W - 2 * M;
const one = (id, name, role, ...layers) => make(id, name, 'post', '4:5', [[role, layers]]);
const cover = (id, name, role, ...layers) => make(id, name, 'kapak', '9:16', [[role, layers]]); // Reels kapağı: profil ızgarasında görünen bölüm y 420–1500
// Tarayıcı penceresi: ekran görüntüsü için çerçeve
const browser = (x, y, w, h, scene, r = 40) => [R('bg:0', x, y, w, h, { radius: r, shadow: 34, shadowColor: '#0000003d' }), ['primary', 'secondary:1', 'secondary:0'].map((c, i) => C(c, x + 34 + i * 40, y + 28, 24)), PH(x + 20, y + 78, w - 40, h - 98, { radius: r - 16, scene })];

const uiDark = () => one('hazir-pro-arayuz-koyu', 'Arayüz kartı · koyu zemin', 'dark',
  C('primary', 90, 620, 900, { locked: true }), D(BURST, 'secondary:1', 830, 470, 320, 320), sign('dark', 240, 60, 600, 76, CEN), title('dark', 'Tüm süreç *tek ekranda*', M, 158, CW, 260, 122, { ...CEN, ...MID, ...hl('secondary:1') }),
  body('dark', 'Ekibin ne yaptığını, neyin beklediğini bir bakışta gör.', 130, 430, 820, 110, 40, CEN), browser(M, 590, CW, 680, 'geo'));

const uiLight = () => one('hazir-pro-arayuz-acik', 'Arayüz kartı · açık zemin', 'bg:0',
  R('primary', 420, 560, 660, 790, { locked: true }), D(RING, 'secondary:1', -190, 930, 520, 520), sign('bg:0', M, 60, 600), title('bg:0', 'İşini *kolaylaştıran* görünüm', M, 158, CW, 270, 124, { ...MID, ...hl('primary') }),
  body('bg:0', 'Aradığın her şey artık tek adım uzağında.', M, 440, CW, 60, 40, MID), browser(170, 540, 1010, 900, 'tepe'));

const uiColor = () => one('hazir-pro-arayuz-renkli', 'Arayüz kartı · marka rengi', 'primary',
  R('secondary:1', 130, 440, 820, 740, { radius: 60, rot: -5, deco: true }), R('secondary:0', 130, 440, 820, 740, { radius: 60, rot: 4, deco: true }), title('primary', 'Her şey tek yerde', M, 90, CW, 270, 136, { ...CEN, ...MID }),
  R('bg:0', 130, 440, 820, 740, { radius: 60, shadow: 30, shadowColor: '#0000003d' }), PH(156, 466, 768, 688, { radius: 40, scene: 'kemer' }), sign('primary', 240, 1236, 600, 76, CEN));

const photoBottom = () => one('hazir-pro-foto-alt', 'Foto üstü başlık · altta', 'dark',
  PH(0, 0, W, H, { scene: 'tepe' }), fade(0, 560, W, 790), tag(M, 64), R('primary', M, 830, 320, 76, { radius: 38 }), txt('topic', 'primary', 'Perde arkası', M + 24, 840, 272, 56, 34, { ...CEN, ...MID }),
  title('dark', 'Ekibimiz bu işi nasıl yapıyor?', M, 926, CW, 260, 118, MID), body('dark', 'Kaydır, birlikte bakalım.', M, 1204, 800, 70, 40, MID));

const photoCenter = () => one('hazir-pro-foto-orta', 'Foto üstü başlık · ortada', 'dark',
  PH(0, 0, W, H, { scene: 'geo' }), C('secondary:1', 66, 201, 948, { locked: true }), C('primary', 90, 225, 900, { locked: true }), D(BURST, 'secondary:1', 770, 180, 260, 260), sign('primary', 340, 330, 400, 76, CEN), title('primary', 'Yılın buluşması', 170, 430, 740, 330, 144, { ...CEN, ...MID }),
  body('primary', 'İstanbul · 12 Mart', 230, 780, 620, 64, 44, { ...CEN, ...MID, weight: 700 }), pill('bg:0', 'Yerini ayır', 350, 890, 380, 108));

const person = () => one('hazir-pro-foto-kisi', 'Kişi kartı · müşteri hikâyesi', 'secondary:0',
  C('secondary:1', 330, -60, 920, { deco: true, locked: true }), PH(380, -10, 820, 820, { circle: true, scene: 'kisi' }), sign('secondary:0', M, 64, 330), C('primary', M, 560, 210), V(QUOTE, M + 45, 605, 120, 120, '#ffffff', { auto: 'primary' }),
  title('secondary:0', 'İşimi nasıl kolaylaştırdı?', M, 840, CW, 250, 114, MID), R('bg:0', M, 1120, CW, 156, { radius: 48 }), body('bg:0', 'Ad Soyad', M + 44, 1138, CW - 88, 62, 46, { weight: 700, ...MID }), small('bg:0', 'Unvan, kurum', M + 44, 1204, CW - 88, { weight: 500, size: 34 }));

const quote = () => one('hazir-pro-alinti', 'Alıntı · müşteri sözü', 'secondary:1',
  C('primary', 640, 860, 700, { deco: true, locked: true }), sign('secondary:1', M, 64, 600), C('primary', M, 180, 190), V(QUOTE, M + 41, 221, 108, 108, '#ffffff', { auto: 'primary' }),
  title('secondary:1', 'Günler süren iş artık bir öğleden sonrada bitiyor.', M, 400, CW, 520, 112, { lineHeight: 1.1, ...MID }), C('bg:0', M, 1010, 240), PH(M + 14, 1024, 212, 212, { circle: true, scene: 'kisi' }),
  body('secondary:1', 'Ad Soyad', M + 276, 1064, 330, 62, 46, { weight: 700, ...MID }), small('secondary:1', 'Unvan, kurum', M + 276, 1132, 330, { weight: 500, size: 34 }));

const stat = () => one('hazir-pro-rakam', 'Rakam · tek çarpıcı veri', 'primary',
  D(BURST, 'secondary:1', 730, -190, 500, 500), C('secondary:0', -220, 880, 760, { deco: true, locked: true }), sign('primary', M, 64, 520), title('primary', '3 kat', M, 300, CW, 360, 320, { ...MID, lineHeight: 1 }), body('primary', 'daha hızlı sonuç. Aynı işi daha az adımda tamamla.', M, 680, 860, 220, 60, { weight: 700, lineHeight: 1.2 }),
  R('bg:0', 440, 1180, 560, 96, { radius: 48 }), txt('text', 'bg:0', 'Kaynak: kendi ölçümümüz', 470, 1196, 500, 64, 34, { ...CEN, ...MID }));

const caseStudy = () => {
  const row = (i, role, h, t, ic) => { const y = 400 + i * 290; return [R(role, M, y, CW, 266, { radius: 56 }), C('bg:0', M + 40, y + 63, 140), I(ic, 'bg:0', M + 76, y + 99, 68), txt('text', role, h, M + 220, y + 36, CW - 264, 66, 52, { ...MID, fixed: true, fontRole: 'heading', font: 'Outfit', weight: 800 }), txt('item', role, t, M + 220, y + 108, CW - 264, 130, 38, { weight: 500, lineHeight: 1.25 })]; };
  return make('hazir-pro-vaka', 'Vaka · sorun, çözüm, sonuç', 'carousel', '4:5', [
    ['dark', [PH(0, 0, W, 760, { scene: 'kemer' }), D(RING, 'primary', 820, 470, 340, 340), tag(M, 64), R('secondary:1', M, 712, 380, 92, { radius: 46 }), txt('topic', 'secondary:1', 'Müşteri hikâyesi', M + 24, 726, 332, 64, 36, { ...CEN, ...MID }), title('dark', 'Küçük bir ekip nasıl *hızlandı?*', M, 840, 860, 340, 124, { ...MID, ...hl('secondary:1') }), txt('cta', 'dark', 'Kaydır', M, 1230, 170, 56, 40, MID), I('arrow-right', 'dark', M + 160, 1230, 56)]],
    ['bg:0', [sign('bg:0', M, 60, 600), title('bg:0', 'Üç adımda *değişim*', M, 160, CW, 210, 104, { ...MID, ...hl('primary') }), row(0, 'dark', 'Sorun', 'Aynı işi her seferinde baştan yapmak saatler alıyordu.', 'clock'), row(1, 'primary', 'Çözüm', 'Bütün adımlar tek ekranda toplandı.', 'layers'), row(2, 'secondary:1', 'Sonuç', 'Ekip asıl işine daha çok zaman ayırdı.', 'trending-up')]],
    ['primary', [D(BURST, 'secondary:1', 190, 760, 700, 700), sign('primary', 240, 70, 600, 76, CEN), title('primary', 'Sıradaki hikâye *senin* olsun', M, 190, CW, 400, 142, { ...CEN, ...MID, ...hl('secondary:1') }), body('primary', 'Nasıl çalıştığını birlikte görelim.', 130, 610, 820, 110, 44, CEN), pill('bg:0', 'Bize yaz', 320, 1010, 440, 124), small('secondary:1', 'markan.com', 340, 1200, 400, { ...CEN, size: 38 })]]
  ]);
};

const coverPhoto = () => cover('hazir-pro-kapak-foto', 'Reels kapağı · foto üstü başlık', 'dark',
  PH(0, 0, W, 1920, { scene: 'tepe' }), fade(0, 640, W, 1280, [[0, 0], [28, 80], [60, 100], [100, 100]]), tag(375, 900), title('dark', 'Ofiste *bir gün*', M, 1010, CW, 330, 164, { ...CEN, ...MID, ...hl('secondary:1') }), body('dark', 'Ekibimizle perde arkası', M, 1360, CW, 70, 48, { ...CEN, ...MID }));

const coverPlain = () => cover('hazir-pro-kapak-duz', 'Reels kapağı · düz zemin', 'primary',
  D(BURST, 'secondary:1', 680, 60, 600, 600), C('secondary:0', 420, 1480, 900, { deco: true, locked: true }), R('dark', M, 560, 300, 92, { radius: 46 }), txt('topic', 'dark', 'Bölüm 1', M + 20, 574, 260, 64, 42, { ...CEN, ...MID }),
  title('primary', 'Sık yapılan *üç hata*', M, 720, CW, 430, 196, { ...MID, lineHeight: 1, ...hl('secondary:1') }), body('primary', 've nasıl önlenir', M, 1170, CW, 80, 56, { weight: 700, ...MID }), sign('primary', M, 1390, 520, 90));

const coverGuest = () => cover('hazir-pro-kapak-konuk', 'Reels kapağı · konuk / röportaj', 'secondary:0',
  C('secondary:1', 110, 230, 860, { deco: true }), PH(150, 270, 780, 780, { circle: true, scene: 'kisi' }), R('primary', 340, 990, 400, 96, { radius: 48 }), txt('topic', 'primary', 'Konuğumuz var', 364, 1004, 352, 68, 40, { ...CEN, ...MID }),
  title('secondary:0', 'Bu işe nasıl başladın?', M, 1110, CW, 240, 116, { ...CEN, ...MID }), body('secondary:0', 'Ad Soyad', M, 1366, CW, 62, 48, { weight: 700, ...CEN, ...MID }), small('secondary:0', 'Unvan, kurum', M, 1430, CW, { ...CEN, weight: 500, size: 36, maxH: 50 }), sign('secondary:0', 280, 110, 520, 84, CEN));

export const PRO_TEMPLATES = [uiDark(), uiLight(), uiColor(), photoBottom(), photoCenter(), person(), quote(), stat(), caseStudy(), coverPhoto(), coverPlain(), coverGuest()];
