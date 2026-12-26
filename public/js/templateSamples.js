// Şablon galerisi önizleme fotoğrafları: markanın henüz fotoğrafı yokken önizleme kartlarında
// yer tutucu (gri kutu ya da marka renginde çizim) ve "Görsel alanı" etiketi yerine gerçek örnek fotoğraflar gösterilir.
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

// Şablonun konusuna uyan ilk fotoğraf; kalan alanlara sıradakiler gelir. Yan yana kartlar aynı fotoğrafla dolmaz.
const FIRST = {
  'doga-isik': ['story-haber-alinti', 'story-haber-dusunce', 'story-haber-olcek', 'afis-tokmak', 'seri-leke-kemer', 'seri-editoryal'],
  'editoryal-masa': ['bulten-aylik', 'story-haber-devam', 'pro-kapak-foto', 'pro-arayuz-koyu', 'afis-editoryal', 'afis-onden-ekran', 'seri-kolaj', 'seri-avukat-paketi'],
  'kampus-etkinlik': ['bulten-gundem', 'story-haber-kart', 'story-haber-gece', 'story-kampus-gece', 'afis-koyu-bant', 'pro-arayuz-acik', 'seri-gradyan', 'seri-ortak-baslik'],
  'konferans-sahne': ['story-haber-koyu', 'story-haber-anlar', 'story-haber-rozet', 'pro-foto-orta', 'pro-foto-kisi', 'pro-kapak-konuk', 'seri-cesur-sari'],
  'ofis-ekip': ['bulten-ferah-aylik', 'bulten-ferah-duyuru', 'story-haber-kolaj', 'pro-foto-alt', 'pro-vaka', 'afis-modul-listesi', 'afis-kavisli', 'seri-kurdele', 'seri-bordo-hukuk'],
  'urun-studyo': ['pro-arayuz-renkli', 'afis-uygulama-karti', 'afis-once-sonra', 'afis-yay', 'afis-urun', 'seri-gecis-daireleri', 'seri-tek-hat', 'seri-kampanya']
};
// Küçük portre alanları: eşya ya da manzara fotoğrafı kişi yerine geçmez, marka renginde kişi çizimi kalır
const PORTRAITS = new Set(['hazir-story-duyuru-ekip', 'hazir-pro-alinti']);
export function sampleOrder(templateId = '') {
  const ids = TEMPLATE_SAMPLES.map(s => s.id); const k = String(templateId).replace(/^hazir-/, '');
  let at = ids.findIndex(id => FIRST[id].includes(k));
  if (at < 0) at = [...k].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) % ids.length;
  return [...ids.slice(at), ...ids.slice(0, at)];
}

const NON_PHOTO_ROLES = new Set(['logo', 'mascot', 'sticker']);
const isBrandPhotoLayer = l => l.type === 'image' && !NON_PHOTO_ROLES.has(l.role) && /^\/api\/brands\//.test(String(l.src || ''));

// Önizleme slaydındaki "Görsel alanı" yer tutucularını gerçek örnek fotoğrafla değiştirir (orijinal slaydı bozmaz).
// forceSamples: true ise (ör. markada 3'ten az farklı fotoğraf olup bütün kartlara aynı fotoğraf tekrarlanıyorsa)
// marka fotoğraf katmanları da galeri önizlemesinde çeşitli örnek fotoğraflarla gösterilir.
export function previewSlideWithSamples(slide, templateId = '', { forceSamples = false } = {}) {
  if (!slide || !Array.isArray(slide.layers) || PORTRAITS.has(templateId)) return slide;
  const phKeys = new Set(
    slide.layers
      .filter(l => l.type === 'text' && l.text === 'Görsel alanı' && typeof l.id === 'string' && l.id.endsWith('t'))
      .map(l => l.id.slice(0, -1))
  );
  const hasBrandPhotos = forceSamples && slide.layers.some(isBrandPhotoLayer);
  if (!phKeys.size && !hasBrandPhotos) return slide;

  const order = sampleOrder(templateId);
  let idx = 0;
  const nextSrc = () => BY_ID[order[idx++ % order.length]] || TEMPLATE_SAMPLES[0].src;
  const layers = [];
  for (const l of slide.layers) {
    if (l.type === 'text' && l.text === 'Görsel alanı' && typeof l.id === 'string' && phKeys.has(l.id.slice(0, -1))) continue;
    if (l.type === 'vector' && typeof l.id === 'string' && l.id.endsWith('i') && phKeys.has(l.id.slice(0, -1))) continue;
    if (l.type === 'shape' && phKeys.has(l.id)) {
      layers.push({
        id: l.id,
        type: 'image',
        src: nextSrc(),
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
    if (forceSamples && isBrandPhotoLayer(l)) {
      layers.push(Object.assign({}, l, { src: nextSrc() }));
      continue;
    }
    layers.push(l);
  }
  return Object.assign({}, slide, { layers });
}
