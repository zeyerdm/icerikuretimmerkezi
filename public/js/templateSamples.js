// Şablon galerisi önizleme fotoğrafları: markanın henüz fotoğrafı yokken önizleme kartlarında
// gri kutu ve "Görsel alanı" etiketi yerine tasarımla uyumlu gerçek örnek fotoğraflar gösterilir.
// Düzenleyicide açıldığında yer tutucu yapısı korunur; kullanıcı tek tıkla kendi görselini koyar.
export const TEMPLATE_SAMPLES = [
  { id: 'ofis-ekip', src: '/img/ornek-gorsel/ofis-ekip.webp', label: 'Ofis ve ekip' },
  { id: 'kampus-etkinlik', src: '/img/ornek-gorsel/kampus-etkinlik.webp', label: 'Kampüs ve mimari' },
  { id: 'konferans-sahne', src: '/img/ornek-gorsel/konferans-sahne.webp', label: 'Konferans ve etkinlik' },
  { id: 'editoryal-masa', src: '/img/ornek-gorsel/editoryal-masa.webp', label: 'Çalışma masası' },
  { id: 'urun-studyo', src: '/img/ornek-gorsel/urun-studyo.webp', label: 'Stüdyo ve ürün' },
  { id: 'doga-isik', src: '/img/ornek-gorsel/doga-isik.webp', label: 'Doğa ve gün ışığı' }
];

const BY_ID = Object.fromEntries(TEMPLATE_SAMPLES.map(s => [s.id, s.src]));

// Şablon kimliğine göre en uygun örnek fotoğraf sırası
function sampleOrder(templateId = '') {
  const k = String(templateId).toLowerCase();
  if (/kampus|haber-kart/.test(k)) return ['kampus-etkinlik', 'konferans-sahne', 'ofis-ekip', 'doga-isik', 'editoryal-masa', 'urun-studyo'];
  if (/bulten|gundem|haftalik|aylik/.test(k)) return ['ofis-ekip', 'editoryal-masa', 'konferans-sahne', 'kampus-etkinlik', 'urun-studyo', 'doga-isik'];
  if (/alinti|dusunce|hikaye|dogal|zeytin/.test(k)) return ['doga-isik', 'editoryal-masa', 'urun-studyo', 'kampus-etkinlik', 'ofis-ekip', 'konferans-sahne'];
  if (/haber-koyu|anlar|rozet|sahne|duyuru/.test(k)) return ['konferans-sahne', 'kampus-etkinlik', 'ofis-ekip', 'urun-studyo', 'doga-isik', 'editoryal-masa'];
  if (/urun|vitrin|kampanya|seri|reklam/.test(k)) return ['urun-studyo', 'editoryal-masa', 'ofis-ekip', 'doga-isik', 'kampus-etkinlik', 'konferans-sahne'];
  return ['editoryal-masa', 'ofis-ekip', 'urun-studyo', 'doga-isik', 'kampus-etkinlik', 'konferans-sahne'];
}

// Önizleme slaydındaki "Görsel alanı" yer tutucularını gerçek örnek fotoğrafla değiştirir (orijinal slaydı bozmaz)
export function previewSlideWithSamples(slide, templateId = '') {
  if (!slide || !Array.isArray(slide.layers)) return slide;
  const phKeys = new Set(
    slide.layers
      .filter(l => l.type === 'text' && l.text === 'Görsel alanı' && typeof l.id === 'string' && l.id.endsWith('t'))
      .map(l => l.id.slice(0, -1))
  );
  if (!phKeys.size) return slide;

  const order = sampleOrder(templateId);
  let idx = 0;
  const layers = [];
  for (const l of slide.layers) {
    if (l.type === 'text' && l.text === 'Görsel alanı' && typeof l.id === 'string' && phKeys.has(l.id.slice(0, -1))) continue;
    if (l.type === 'vector' && typeof l.id === 'string' && l.id.endsWith('i') && phKeys.has(l.id.slice(0, -1))) continue;
    if (l.type === 'shape' && phKeys.has(l.id)) {
      const src = BY_ID[order[idx++ % order.length]] || TEMPLATE_SAMPLES[0].src;
      layers.push({
        id: l.id,
        type: 'image',
        src,
        x: l.x,
        y: l.y,
        w: l.w,
        h: l.h,
        fit: 'cover',
        circle: l.shape === 'circle',
        radius: l.radius || 0
      });
      continue;
    }
    layers.push(l);
  }
  return Object.assign({}, slide, { layers });
}
