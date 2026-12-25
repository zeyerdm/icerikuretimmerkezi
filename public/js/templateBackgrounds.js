// Uygulamayla gelen zemin görselleri (public/img/sablon-zemin): yıl sonu şablonlarında ve düzenleyicinin Zemin panelinde
export const TEMPLATE_BACKGROUNDS = [
  ['kitap', 'Açık kitap'], ['kapi', 'Açılan kapı'], ['kartlar', 'Cam kartlar'], ['paylasim', 'Paylaşım kartları'], ['sohbet', 'Sohbet balonları'],
  ['cam-dalga', 'Cam ve dalga (koyu)'], ['nokta-harita', 'Noktalı Türkiye haritası (koyu)'], ['il-haritasi', 'Türkiye il haritası (koyu)'], ['gun-dogumu', 'Gün doğumu (koyu)']
].map(([key, name]) => ({ key, name, src: `/img/sablon-zemin/${key}.webp` }));
