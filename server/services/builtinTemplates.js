// Uygulamayla gelen hazır tasarımlar: her markaya açık, ortak şablon kütüphanesinde görünür.
// Biçim ortak şablonlarla aynı (rol işaretli): colorRole/fontRole markanın kimliğine çevrilir, imageRole logo/maskot
// markanın dosyasıyla dolar. Yazı kutuları şablon rolüyle işaretlidir; post üretilince yalnızca metin değişir.
import { CAROUSEL_TEMPLATES } from './carouselTemplates.js';
import { LEXONOMI_POSTER_TEMPLATES } from './lexonomiTemplates.js';
import { SERIES_TEMPLATES } from './seriesTemplates.js';
import { PRO_TEMPLATES } from './proTemplates.js';
import { NEWSLETTER_TEMPLATES } from './newsletterTemplates.js';
import { STORY_TEMPLATES } from './storyTemplates.js';
import { YEAR_END_TEMPLATES } from './yearEndTemplates.js';

export const BUILTIN_TEMPLATES = [...NEWSLETTER_TEMPLATES, ...YEAR_END_TEMPLATES, ...STORY_TEMPLATES, ...PRO_TEMPLATES, ...CAROUSEL_TEMPLATES, ...LEXONOMI_POSTER_TEMPLATES, ...SERIES_TEMPLATES];
export const isBuiltin = tid => String(tid || '').startsWith('hazir-');
