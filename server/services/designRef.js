// Tasarım referansı analizi: yüklenen örnek tasarımı görseli okuyabilen bir modelle inceler; renk paleti, font önerisi,
// ruh hâli ve yerleşimi (metin blokları, şekiller, görsel alanları) çıkarır ve Post stüdyosunda düzenlenebilir bir
// şablona çevirir. Referanstaki metinler kopyalanmaz; yer tutucu yazılar konur. Görsel alanlarına markanın kendi logosu,
// maskotu ya da görseli yerleştirilir; uygun dosya yoksa alan açık renkli bir kutu olarak bırakılır.
import fs from 'node:fs';
import { newId, now, badRequest, HEX } from '../lib/http.js';
import { FONT_OPTIONS } from './brands.js';
import { POST_FORMATS, POST_KINDS } from './posts.js';
import { polish } from './reels/rules.js';
import { reflowCollidingStack } from './layoutEngine.js';

const clamp = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const hex = (v, d) => (HEX.test(String(v || '')) ? String(v).toLowerCase() : d);
const font = (v, d) => FONT_OPTIONS.find(f => f.toLowerCase() === String(v || '').toLowerCase()) || d;

// Referansın tasarım türü: carousel 3 slayt (kapak, içerik, kapanış), diğerleri tek tasarım
export const REF_TYPES = {
  carousel: { label: 'Carousel / çoklu gönderi', format: '4:5', kind: 'carousel' },
  tekli: { label: 'Tekli Instagram gönderisi', format: '4:5', kind: 'post' },
  kapak: { label: 'Reels kapağı', format: '9:16', kind: 'kapak' },
  story: { label: 'Story tasarımı', format: '9:16', kind: 'story' },
  diger: { label: 'Diğer', format: null, kind: 'post' }
};
const TYPE_TASK = {
  carousel: 'Bir carousel için 3 slayt yerleşimi üret: "kapak" (güçlü giriş, kaydırma isteği uyandıran merak ettirici hook, net görsel hiyerarşi; büyük vurucu başlık, kısa alt başlık), "icerik" (ana bilginin aktarıldığı, kolay okunan, görsel-metin dengesi kurulmuş ve bütün ara slaytlarda aynen tekrar edecek düzen: slayt numarası, başlık, açıklama; okuyucuyu bir sonraki slayta taşıyan akış) ve "kapanis" (içeriği tamamlayan güçlü sonuç ya da özet; istenirse soru veya harekete çağrı). Üçü aynı zemini, renkleri, fontları, logo yerini ve maskot yerleşimini paylaşsın; kopuk değil, tek bir hikâyenin bölümleri gibi görünsün. Görselde yalnızca kapak varsa iç ve kapanış slaytlarını aynı dille sen tasarla.',
  tekli: 'Tek bir Instagram gönderisi (4:5) için TEK slayt yerleşimi üret (part: "tek"): güçlü başlık, kısa açıklama, gerekiyorsa görsel alanı ve harekete çağrı; tek bakışta anlaşılır görsel hiyerarşi.',
  kapak: 'Bir Reels kapağı (9:16) için TEK slayt yerleşimi üret (part: "tek"): profil ızgarasında da okunacak çok büyük, kısa başlık; üst %14 ve alt %20 boş (arayüz) kalsın; karakter/görsel alanı ortada.',
  story: 'Bir Instagram story (9:16) için TEK slayt yerleşimi üret (part: "tek"): üst %14 ve alt %18 boş; etkileşim (anket/soru) için alan bırak; kısa başlık ve tek mesaj.',
  diger: 'Görseldeki tasarımın türüne uygun TEK slayt yerleşimi üret (part: "tek"); oranı görselden çıkar.'
};
function analysisPrompt(brand, count = 1, type = 'carousel', combine = true, ocrHints = []) {
  const c = brand.colors || {};
  const f = brand.fonts || {};
  const paletteHint = [
    c.primary && `ana:${c.primary}`,
    ...(c.secondary || []).slice(0, 2).map((x, i) => `ikincil${i + 1}:${x}`),
    ...(c.backgrounds || []).slice(0, 2).map((x, i) => `zemin${i + 1}:${x}`)
  ].filter(Boolean).join(', ');
  const fontHint = [f.heading && `başlık:${f.heading}`, f.body && `gövde:${f.body}`].filter(Boolean).join(', ');
  return [
    'TASARIM REFERANSI ANALİZİ',
    count > 1 && combine
      ? `Ekte ${count} görsel var: beğenilen sosyal medya tasarımı örnekleri (bazıları aynı carousel'in slaytları olabilir). '${brand.name}' markası için hepsinin ORTAK tasarım dilini analiz et ve en iyi yaklaşımı sentezle; hiçbirini doğrudan kopyalama, farklı tasarım kararlarını karıştırıp dağınık bir sonuç üretme.`
      : `Ekteki görsel bir sosyal medya tasarımı örneği. '${brand.name}' markası için bu tasarımın görsel dilini ve yerleşimini çıkar; kopyalama, uyarla.`,
    TYPE_TASK[type] || TYPE_TASK.carousel,
    paletteHint || fontHint ? `Hedef marka kimliği — ${[paletteHint && `renkler (${paletteHint})`, fontHint && `fontlar (${fontHint})`].filter(Boolean).join(' · ')}. Referansın kompozisyonunu koru ama mümkünse markanın renk/font diline yaklaştır; katmanlara colorRole (primary, secondary:0, accent, bg:0, dark, heading, body) ve bgRole (bg:0, primary, dark) verebilirsin.` : '',
    'Maskot/karakter varsa image role "mascot" ver; yanına konuşma balonu (shape role "bubble": köşeleri belirgin yuvarlak kutu, rengi referanstaki balonun rengi, çoğunlukla beyaz; "tail" alanına kuyruğun maskota bakan köşesini yaz: bl, br, tl ya da tr) ve içine text role "speech" koy. Balonu ASLA köşeli koyu bir kutu olarak verme; yazısı balon rengiyle zıt (okunur) olsun.',
    'Metin rolleri: title (ana başlık), subtitle (kısa alt başlık), body (açıklama), speech (maskot konuşması), num (slayt numarası, ör. "02"), page (ör. "/ 06"), topic (konu/rozet etiketi), stat (büyük istatistik/rakam), cta (buton yazısı), closing (kapanış cümlesi), text (sabit yazı). Başlıkta vurgulanacak kelimeyi *yıldız* içine al ve "highlight" alanına vurgu rengini yaz.',
    'Görseldeki yazıları ve başka markaya ait logo/isimleri KOPYALAMA; metin bloklarına yalnızca rolünü anlatan kısa Türkçe yer tutucu yaz (ör. "Başlık buraya", "Kısa açıklama").',
    'Koordinatlar tasarımın genişliğine/yüksekliğine göre 0 ile 1 arasında oran olsun (x, y sol üst köşe; metinde h, yazının sığması gereken kutu yüksekliği). Yazı boyutu "size" tasarım genişliğinin oranı (ör. 0.08). Metin kutuları asla üst üste binmesin, kenarlardan en az 0.05 boşluk bırak; tüm metinler altındaki zeminle yüksek kontrastta olsun.',
    'Kart/rozet şekillerinde (shape) gerekirse opacity (5-100), shadow (0-40) ve radius (0-0.5) ver. Fotoğraf/görsel alanlarında (image) köşe yuvarlatması için radius (ör. 0.025) verebilirsin.',
    `Fontları şu listeden en yakın olanlarla eşle: ${FONT_OPTIONS.join(', ')}.`,
    ocrHints.length ? `Referans görselde OCR ile tespit edilen gerçek metin bölgeleri (0-1 oranlı): ${JSON.stringify(ocrHints.slice(0, 8))}. Metin kutularını mümkünse bu gerçek bölgelere oturt.` : '',
    'Her slaytta en fazla 14 blok; arka plandaki büyük renk alanlarını veya dekoratif daireleri shape (gerekirse düşük opacity ile), fotoğraf/illüstrasyon/maskot/logo alanlarını image olarak ver.',
    '',
    'Sadece şu JSON biçiminde yanıt ver:',
    JSON.stringify({
      summary: 'Tasarımın 1-2 cümlelik Türkçe özeti', mood: 'Ruh hâli (ör. enerjik, sade, lüks)', format: '4:5',
      palette: [{ hex: '#ff6b35', role: 'vurgu' }], fonts: { heading: 'Poppins', body: 'Inter' },
      slides: [
        { part: 'kapak', background: '#0b1020', blocks: [
          { type: 'image', role: 'logo', x: 0.06, y: 0.05, w: 0.25, h: 0.07 },
          { type: 'text', role: 'title', text: '*Vurgulu* başlık buraya', x: 0.06, y: 0.15, w: 0.88, h: 0.38, size: 0.1, weight: 900, align: 'left', color: '#ffffff', highlight: '#ff6b00' },
          { type: 'text', role: 'body', text: 'Kısa alt başlık', x: 0.06, y: 0.58, w: 0.8, h: 0.08, size: 0.035, weight: 500, align: 'left', color: '#c7cbd6' },
          { type: 'shape', role: 'bubble', shape: 'rect', x: 0.2, y: 0.66, w: 0.38, h: 0.07, color: '#ffffff', radius: 0.03, tail: 'br' },
          { type: 'text', role: 'speech', text: 'Kaydırarak incele', x: 0.23, y: 0.68, w: 0.33, h: 0.04, size: 0.03, weight: 800, align: 'left', color: '#0b132b' },
          { type: 'image', role: 'mascot', x: 0.6, y: 0.62, w: 0.4, h: 0.38 }
        ] },
        { part: 'icerik', background: '#0b1020', blocks: [{ type: 'text', role: 'num', text: '02', x: 0.06, y: 0.16, w: 0.08, size: 0.03, weight: 800, color: '#ffffff' }, { type: 'text', role: 'title', text: 'Başlık', x: 0.06, y: 0.25, w: 0.88, h: 0.12, size: 0.055, weight: 800, color: '#ffffff' }] },
        { part: 'kapanis', background: '#0b1020', blocks: [{ type: 'text', role: 'title', text: 'Kapanış başlığı', x: 0.06, y: 0.15, w: 0.88, h: 0.3, size: 0.09, weight: 900, color: '#ffffff' }] }
      ],
      tips: ['Bu tasarım dilini markaya uygularken dikkat edilecek 2-3 öneri']
    })
  ].join('\n');
}

export function createDesignRefService({ db, ai, brands, assets, ocr = null }) {
  // Analiz çıktısını 1080 px tuval katmanlarına çevirir
  function toPostData(a, b) {
    const format = POST_FORMATS[a.format] ? a.format : '4:5';
    const F = POST_FORMATS[format];
    const mascots = assets.list(b.id, 'mascot');
    const photoPool = [
      ...assets.list(b.id, 'brand_image'),
      ...assets.list(b.id, 'product'),
      ...assets.list(b.id, 'background'),
      ...assets.list(b.id, 'ai_image'),
      ...assets.list(b.id, 'site')
    ];
    const own = { logo: assets.list(b.id, 'logo')[0], mascot: mascots[0], photo: photoPool[0] };
    const fonts = { heading: font(a.fonts && a.fonts.heading, b.fonts.heading || 'Poppins'), body: font(a.fonts && a.fonts.body, b.fonts.body || 'Inter') };
    let k = 0;
    const id = () => `r${(k++).toString(36)}${newId().slice(0, 5)}`;
    const TEXT_ROLES = ['title', 'subtitle', 'body', 'cta', 'label', 'speech', 'num', 'page', 'topic', 'stat', 'item', 'closing', 'text'];
    const FILL = ['title', 'subtitle', 'body', 'cta', 'speech', 'stat', 'item', 'closing'];
    const COLOR_ROLES = new Set(['primary', 'accent', 'dark', 'light', 'heading', 'body', 'bg:0', 'bg:1', 'secondary:0', 'secondary:1']);
    // Marka maskotsuz kurulduysa (ve kütüphanede maskot yoksa) maskot, balon ve konuşma blokları şablona alınmaz
    const skipMascot = (b.scope || {}).hasMascot === false && !mascots.length;
    const relLum = c => {
      const n = parseInt(String(c || '#ffffff').slice(1), 16);
      const [r, g, bb] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * bb;
    };
    const contrast = (c1, c2) => {
      const l1 = relLum(c1); const l2 = relLum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const slideOf = (blocks, bg, bgRole, mi) => {
      const layers = [];
      let mascotBox = null;
      let photoIdx = 0;
      for (const bl of (Array.isArray(blocks) ? blocks : []).slice(0, 14)) {
        if (skipMascot && (bl.role === 'mascot' || bl.role === 'bubble' || bl.role === 'speech')) continue;
        if (bl.type === 'image' && bl.role === 'mascot') mascotBox = { x: clamp(bl.x, -0.2, 1, 0) * F.w, y: clamp(bl.y, -0.2, 1, 0) * F.h, w: clamp(bl.w, 0.02, 1.2, 0.5) * F.w, h: clamp(bl.h, 0.02, 1.2, 0.2) * F.h };
        const x = Math.round(clamp(bl.x, -0.2, 1, 0) * F.w);
        const y = Math.round(clamp(bl.y, -0.2, 1, 0) * F.h);
        const w = Math.round(clamp(bl.w, 0.02, 1.2, 0.5) * F.w);
        const h = Math.round(clamp(bl.h, 0.02, 1.2, 0.2) * F.h);
        if (bl.type === 'text') {
          const role = TEXT_ROLES.includes(bl.role) ? bl.role : 'text';
          const size = Math.round(clamp(bl.size, 0.015, 0.2, 0.05) * F.w);
          const isHead = ['title', 'cta', 'speech', 'num', 'stat'].includes(role);
          const l = { id: id(), type: 'text', role, text: polish(bl.text).slice(0, 200) || 'Metin', x, y, w: Math.max(80, w), size,
            color: hex(bl.color, '#1b1f3b'), font: isHead ? fonts.heading : fonts.body, fontRole: isHead ? 'heading' : 'body',
            weight: [400, 500, 600, 700, 800, 900].includes(Number(bl.weight)) ? Number(bl.weight) : (role === 'title' ? 800 : 500),
            align: ['left', 'center', 'right'].includes(bl.align) ? bl.align : 'left' };
          if (hex(bl.highlight, null)) l.highlight = hex(bl.highlight, null);
          if (COLOR_ROLES.has(bl.colorRole)) l.colorRole = bl.colorRole;
          if (bl.lineHeight != null) l.lineHeight = Number(clamp(bl.lineHeight, 0.9, 2.0, 1.2).toFixed(2));
          if (bl.letterSpacing != null) l.letterSpacing = Math.round(clamp(bl.letterSpacing, -2, 12, 0));
          // Doldurulacak kutular: uzun metin kutu yüksekliğine sığdırılır
          if (FILL.includes(role)) l.maxH = Math.max(Math.round(size * 1.3), bl.h != null ? h : Math.round(size * 2.4));
          layers.push(l);
        } else if (bl.type === 'shape') {
          const l = { id: id(), type: 'shape', shape: bl.shape === 'circle' ? 'circle' : 'rect', x, y, w, h, color: hex(bl.color, '#e5e7eb'), radius: Math.round(clamp(bl.radius, 0, 0.5, 0) * F.w) };
          if (bl.role === 'bubble') l.role = 'bubble';
          if (['bl', 'br', 'tl', 'tr'].includes(bl.tail)) l.tail = bl.tail;
          if (COLOR_ROLES.has(bl.colorRole)) l.colorRole = bl.colorRole;
          if (bl.opacity != null) l.opacity = Math.round(clamp(bl.opacity, 5, 100, 100));
          if (bl.shadow != null && Number(bl.shadow) > 0) l.shadow = Math.round(clamp(bl.shadow, 0, 60, 0));
          if (bl.locked) l.locked = true;
          layers.push(l);
        } else if (bl.type === 'image') {
          const role = ['logo', 'mascot'].includes(bl.role) ? bl.role : 'photo';
          // Her slaytta farklı maskot pozu veya fotoğraf (varsa); post üretilirken konuya göre de seçilir
          const asset = role === 'mascot' && mascots.length
            ? mascots[mi % mascots.length]
            : role === 'photo' && photoPool.length
              ? photoPool[(mi + photoIdx++) % photoPool.length]
              : own[role];
          const rad = bl.radius != null ? Math.round(clamp(bl.radius, 0, 0.5, 0) * F.w) : (role === 'photo' && w < F.w * 0.96 ? 20 : 0);
          if (asset) {
            const imgLayer = { id: id(), type: 'image', src: asset.url, assetId: asset.id, x, y, w, h, imageRole: role === 'photo' ? 'image' : role };
            if (role !== 'photo') imgLayer.role = role;
            if (rad > 0) imgLayer.radius = rad;
            layers.push(imgLayer);
          } else {
            // Markada uygun görsel yok: alan açıkça "görsel alanı" olarak işaretlenir (sahte görsel konmaz)
            layers.push({ id: id(), type: 'shape', shape: 'rect', x, y, w, h, color: '#e5e7eb', radius: Math.max(16, rad) });
            layers.push({ id: id(), type: 'text', role: 'label', text: role === 'logo' ? 'Logo alanı' : role === 'mascot' ? 'Maskot alanı' : 'Görsel alanı', x, y: y + Math.round(h / 2) - 20, w, size: 32, color: '#6b7280', font: fonts.body, weight: 600, align: 'center' });
          }
        }
      }
      const slideBg = hex(bg, '#ffffff');
      // Konuşma balonu düzeltmesi: model balonu çoğu zaman rolsüz, köşeli (ve koyu) bir kutu olarak veriyor.
      // Konuşma yazısını içine alan kutu balon sayılır; köşeleri yuvarlanır, kuyruğu maskota bakar, yazısı okunur olur.
      for (const sp of layers.filter(l => l.type === 'text' && l.role === 'speech')) {
        const cx = sp.x + sp.w / 2; const cy = sp.y + (sp.maxH || sp.size * 1.3) / 2;
        let bub = layers.filter(l => l.type === 'shape' && l.shape === 'rect' && l.w < F.w * 0.95 && l.h < F.h * 0.6 && cx >= l.x && cx <= l.x + l.w && cy >= l.y && cy <= l.y + l.h).sort((p, q) => p.w * p.h - q.w * q.h)[0];
        if (!bub) {
          // Balon hiç verilmemiş: yazının çevresine beyaz balon konur (yazının hemen altına, yani ondan önceki sıraya)
          const pad = Math.round(sp.size * 0.7);
          bub = { id: id(), type: 'shape', shape: 'rect', x: sp.x - pad, y: sp.y - pad, w: sp.w + pad * 2, h: Math.round(sp.maxH || sp.size * 1.3) + pad * 2, color: '#ffffff', radius: 0 };
          layers.splice(layers.indexOf(sp), 0, bub);
        }
        bub.role = 'bubble';
        bub.radius = Math.max(bub.radius || 0, Math.round(Math.min(bub.w, bub.h) * 0.3));
        if (!bub.tail && mascotBox) {
          const mx = mascotBox.x + mascotBox.w / 2; const my = mascotBox.y + mascotBox.h / 2;
          bub.tail = (my < bub.y + bub.h / 2 ? 't' : 'b') + (mx < bub.x + bub.w / 2 ? 'l' : 'r');
        }
        if (contrast(sp.color, bub.color) < 3.0) sp.color = contrast('#ffffff', bub.color) >= contrast('#111827', bub.color) ? '#ffffff' : '#111827';
      }
      for (const l of layers) if (l.role === 'bubble' && l.type === 'shape') l.radius = Math.max(l.radius || 0, Math.round(Math.min(l.w, l.h) * 0.3));

      // Yerleşim ve kontrast denetimi: tuval içi metin kutularının çakışmasını Yoga Flexbox ile çözer ve düşük kontrastı düzeltir
      reflowCollidingStack(layers, { canvasW: F.w, canvasH: F.h });
      for (const l of layers) {
        if (l.type !== 'text' || l.role === 'label' || l.role === 'speech') continue;
        if (l.y >= 0 && l.y < F.h && l.maxH && l.y + l.maxH > F.h - 24) {
          l.maxH = Math.max(Math.round(l.size * 1.3), F.h - 24 - l.y);
        }
        const idx = layers.indexOf(l);
        const cx = l.x + l.w / 2;
        const cy = l.y + (l.maxH || l.size * 1.2) / 2;
        const under = layers.slice(0, idx).filter(s => s.type === 'shape' && (s.opacity == null || s.opacity >= 45) && cx >= s.x && cx <= s.x + s.w && cy >= s.y && cy <= s.y + s.h).pop();
        const surface = under ? under.color : slideBg;
        if (contrast(l.color, surface) < 3.0) {
          l.color = contrast('#ffffff', surface) >= contrast('#1b1f3b', surface) ? '#ffffff' : '#1b1f3b';
        }
      }

      const out = { bg: slideBg, layers };
      if (COLOR_ROLES.has(bgRole)) out.bgRole = bgRole;
      return out;
    };
    // Yeni biçim: kapak / içerik / kapanış; eski biçim (tek blok listesi) de okunur
    const order = { kapak: 0, icerik: 1, kapanis: 2 };
    const raw = Array.isArray(a.slides) && a.slides.length
      ? a.slides.slice(0, 3).sort((x, y) => (order[x && x.part] ?? 9) - (order[y && y.part] ?? 9))
      : [{ background: a.background, bgRole: a.bgRole, blocks: a.blocks }];
    const slides = raw.map((sl, i) => slideOf(sl && sl.blocks, (sl && sl.background) || a.background, sl && sl.bgRole, i)).filter(sl => sl.layers.length);
    if (!slides.length) throw badRequest('Model yerleşim çıkaramadı; başka bir model ya da daha net bir görsel dene.');
    return { format, slides, caption: '', hashtags: [], fonts };
  }

  return {
    async analyze(brandId, { assetId, assetIds, modelRef = null, name = '', type = null, combine = true } = {}) {
      const b = brands.get(brandId);
      // Tür seçilmediyse (eski istemci ya da API) biçim ve tür modelin okuduğu orandan gelir
      const many = Array.isArray(assetIds) && new Set(assetIds.filter(Boolean)).size > 1;
      const tp = REF_TYPES[type] ? type : many ? 'carousel' : 'diger';
      // Toplu referans: en fazla 6 görsel birlikte incelenir; tekli gönderide "tek referanstan" seçilirse yalnız ilki
      let ids = [...new Set((Array.isArray(assetIds) && assetIds.length ? assetIds : [assetId]).filter(Boolean).map(String))].slice(0, 6);
      if (tp !== 'carousel' && !combine) ids = ids.slice(0, 1);
      if (!ids.length) throw badRequest('Önce bir referans görsel seç.');
      const images = ids.map(x => {
        const f = assets.visionFile(b.id, x);
        if (!/^image\/(png|jpeg|webp|gif)$/.test(f.mime)) throw badRequest('Bu dosya türü okunamıyor.');
        return { mime: f.mime, data: fs.readFileSync(f.path) };
      });
      let ocrHints = [];
      if (ocr && typeof ocr.readBoxes === 'function' && images[0] && images[0].data && images[0].data.length > 256) {
        try {
          ocrHints = await Promise.race([
            ocr.readBoxes(images[0].data),
            new Promise(resolve => setTimeout(() => resolve([]), 4000))
          ]);
        } catch { ocrHints = []; }
      }
      const r = await ai.run({ task: 'yazim', brandId: b.id, prompt: analysisPrompt(b, images.length, tp, combine !== false, ocrHints), json: true, modelRef, temperature: 0.3, images });
      const o = r.output || {};
      // Oran türe göre sabitlenir (koordinatlar bu orana göre hesaplanır); tek tasarım türlerinde yalnız ilk slayt
      if (REF_TYPES[tp].format) o.format = REF_TYPES[tp].format;
      const data = toPostData(o, b);
      if (tp !== 'carousel') data.slides = data.slides.slice(0, 1);
      const analysis = {
        summary: polish(o.summary).slice(0, 400), mood: polish(o.mood).slice(0, 80),
        palette: (Array.isArray(o.palette) ? o.palette : []).map(p => ({ hex: hex(p && p.hex, null), role: polish(p && p.role).slice(0, 20) })).filter(p => p.hex).slice(0, 8),
        fonts: data.fonts, format: data.format, background: data.slides[0].bg,
        tips: (Array.isArray(o.tips) ? o.tips : []).map(t => polish(t).slice(0, 240)).filter(Boolean).slice(0, 4)
      };
      delete data.fonts;
      // Şablon olarak kaydedilir; Post stüdyosunda "Bu şablonla başla" ile düzenlenir
      const tplId = newId();
      // 11.10: ad verilmezse sıradaki "Şablon N"
      const tplName = polish(name).slice(0, 80) || `Şablon ${db.prepare('SELECT COUNT(*) AS n FROM post_templates WHERE brand_id = ?').get(b.id).n + 1}`;
      // Kapak + içerik + kapanış → carousel şablonu (ara slayt istenen sayıda tekrar eder)
      const kind = tp === 'carousel' ? (data.slides.length > 1 ? 'carousel' : 'post') : tp === 'diger' ? (data.format === '9:16' ? 'story' : data.slides.length > 1 ? 'carousel' : 'post') : REF_TYPES[tp].kind;
      db.prepare('INSERT INTO post_templates (id, brand_id, name, kind, data, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(tplId, b.id, tplName, kind, JSON.stringify(Object.assign({ reference: { assetId: ids[0], assetIds: ids, type: tp, analysis } }, data)), now());
      brands.logActivity(b.id, 'design.analyzed', `Tasarım referansı şablona çevrildi: ${tplName}`);
      return { analysis, template: { id: tplId, name: tplName, kind, kindLabel: POST_KINDS[kind], slides: data.slides.length }, ai: { model: r.servedRef || r.ref, modelLabel: ai.labelOf(r.servedRef || r.ref), cost: r.cost, ms: r.ms, fallbackUsed: Boolean(r.fallbackUsed) } };
    }
  };
}
