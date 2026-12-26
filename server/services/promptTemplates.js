// Şablondan görsel prompt: post, reklam ve ürün görselleri için yapay zekâ kullanmadan, sabit kemik (promptSkeleton) ve
// marka bilgileriyle (renkler, sektör, hedef kitle, prompt kimliği) Türkçe prompt kurar. Kullanıcının yazdığı metne ek getirilmez;
// bu yüzden her bilgi "Ad: değer" cümlesiyle girer. Kaydetme ve kalite kontrolü prompts.js'tedir.
import { text, badRequest, oneOf } from '../lib/http.js';
import { NEGATIVE_TAIL_TR } from './promptSkeleton.js';
import { ASPECTS, DEFAULT_ASPECT } from './promptTools.js';

const STYLES = {
  gercekci: ['Gerçekçi fotoğraf', 'gerçekçi, doğal dokulu fotoğraf'], sinematik: ['Sinematik film karesi', 'sinematik film karesi'],
  '3d': ['3D animasyon', '3D animasyon tarzında, yumuşak hatlı render'], '2d': ['2D çizim', '2D illüstrasyon, temiz çizgiler'], minimal: ['Minimal grafik', 'minimal ve sade grafik çizim, az öğe']
};
const LIGHTS = {
  dogal: ['Doğal gün ışığı', 'yandan gelen yumuşak, doğal gün ışığı; hafif gölgeler'], altin: ['Altın saat', 'sıcak altın saat ışığı; uzun, yumuşak gölgeler'],
  dramatik: ['Dramatik', 'tek yönden gelen kontrastlı ışık; belirgin gölgeler'], studyo: ['Stüdyo', 'iki yandan dengeli stüdyo ışığı; temiz, yumuşak gölgeler'], neon: ['Gece, neon', 'gece ortamında neon ışık; renkli yansımalar']
};
// Çekim: [ad, plan ve açı, lens]
const SHOTS = {
  yakin: ['Yakın plan', 'yakın plan, göz hizasından', '85mm lens, sığ alan derinliği'], orta: ['Orta plan', 'orta plan, göz hizasından', '50mm lens, hafif alan derinliği'],
  genis: ['Geniş plan', 'geniş plan, göz hizasından; mekân da görünür', '24mm lens, derin netlik'], ustten: ['Tepeden', 'tepeden, kuş bakışı düzenleme', '35mm lens, bütün kare net'],
  detay: ['Yakın detay', 'makro detay çekimi, dokular belirgin', '100mm makro lens, çok sığ alan derinliği']
};
const MOODS = { samimi: 'Samimi', enerjik: 'Enerjik', sakin: 'Sakin', luks: 'Lüks', eglenceli: 'Eğlenceli', profesyonel: 'Profesyonel', nostaljik: 'Nostaljik' };
const SPACES = { ust: ['Üstte', 'karenin üst üçte biri'], alt: ['Altta', 'karenin alt üçte biri'], sol: ['Solda', 'karenin sol yarısı'], sag: ['Sağda', 'karenin sağ yarısı'], yok: ['Boşluk gerekmez', ''] };
// Ürün sahnesi (prompt kimliğindeki "ürün fotoğrafları" sorusuyla aynı anahtarlar): [ad, ortam, çekim]
const SCENES = {
  studyo: ['Düz zemin, stüdyo', 'düz ve temiz stüdyo zemini, sade arka plan', 'orta'], ortam: ['Kullanılırken', 'ürünün doğal kullanım ortamı, sade arka plan', 'orta'],
  elde: ['Elde tutulurken', 'bir el ürünü tutuyor, arka plan sade ve bulanık', 'yakin'], flatlay: ['Üstten düzenleme', 'düz bir masa yüzeyi; ürün ortada, çevresinde az sayıda tamamlayıcı öğe', 'ustten'],
  detay: ['Yakın detay', 'nötr arka plan önünde ürünün ayrıntısı', 'detay']
};
const FORMATS = { '1:1': 'Kare 1:1', '4:5': 'Dikey 4:5', '9:16': 'Dikey 9:16', '16:9': 'Yatay 16:9', '3:2': 'Yatay 3:2', '2:3': 'Dikey 2:3' };

const F = (key, label, hint, extra) => Object.assign({ key, label, hint, max: 300 }, extra);
export const VISUAL_TEMPLATES = {
  post: { label: 'Post görseli', what: 'sosyal medya görseli', space: 'ust', light: 'dogal', mood: 'samimi', fields: [
    F('konu', 'Görsel ne anlatsın?', 'Ör. vize haftasında verimli çalışma', { required: true }), F('sahne', 'Karede ne görünsün?', 'Ör. masada açık defter ve kahve fincanı'), F('ortam', 'Nerede?', 'Ör. kütüphane, pencere kenarı')] },
  reklam: { label: 'Reklam görseli', what: 'reklam görseli', space: 'ust', light: 'studyo', mood: 'enerjik', fields: [
    F('konu', 'Neyin reklamı?', 'Ör. soğuk kahve serisi', { required: true }), F('fayda', 'Öne çıkan fayda ne?', 'Ör. sıcak günde ferahlatır'), F('sahne', 'Karede ne görünsün?', 'Ör. buz gibi bardak, taze nane'), F('ortam', 'Nerede?', 'Ör. güneşli teras')] },
  urun: { label: 'Ürün görseli', what: 'ürün fotoğrafı', space: 'yok', light: 'studyo', mood: 'profesyonel', scene: 'studyo', fields: [
    F('konu', 'Hangi ürün?', 'Ör. 250 ml cam şişe zeytinyağı', { required: true }), F('ayrinti', 'Hangi ayrıntısı görünsün?', 'Ör. mat siyah kapak, kabartmalı etiket'), F('ortam', 'Zemin ya da ortam', 'Ör. açık renk ahşap masa')] }
};
const pairs = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
export const templateMeta = () => ({
  kinds: Object.fromEntries(Object.entries(VISUAL_TEMPLATES).map(([k, t]) => [k, { label: t.label, fields: t.fields, aspect: DEFAULT_ASPECT[k], scene: Boolean(t.scene) }])),
  options: { stil: pairs(STYLES), isik: pairs(LIGHTS), cekim: pairs(SHOTS), his: MOODS, bosluk: pairs(SPACES), kurgu: pairs(SCENES) }, aspects: FORMATS
});

// Renk adı: görsel araçları HEX kodunu değil adı anlar
export function colorName(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(String(hex).slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const l = (max + min) / 2; const d = max - min;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  if (l > 0.96) return 'beyaz';
  if (l < 0.07) return 'siyah';
  if (s < 0.12) return l > 0.8 ? 'açık gri' : l < 0.3 ? 'antrasit' : 'gri';
  const h = ((max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
  if (h >= 15 && h < 70 && l > 0.85) return 'krem';
  if (h >= 10 && h < 28 && s >= 0.45 && l >= 0.3 && l < 0.5) return 'kiremit';
  if (h >= 10 && h < 45 && (l < 0.36 || (s < 0.45 && l < 0.6))) return l < 0.2 ? 'koyu kahverengi' : 'kahverengi';
  if (h >= 205 && h < 250 && l < 0.25) return 'lacivert';
  if ((h < 12 || h >= 335) && l < 0.38) return 'bordo';
  if (h >= 60 && h < 100 && l < 0.4) return 'zeytin yeşili';
  const base = h < 15 || h >= 345 ? 'kırmızı' : h < 42 ? 'turuncu' : h < 68 ? 'sarı' : h < 165 ? 'yeşil' : h < 192 ? 'turkuaz' : h < 245 ? 'mavi' : h < 290 ? 'mor' : 'pembe';
  return l > 0.75 ? `açık ${base}` : l < 0.28 ? `koyu ${base}` : base;
}

const line = v => String(v || '').replace(/\s+/g, ' ').trim().replace(/[\s.,;:]+$/, '');
const list = a => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} ve ${a.at(-1)}`);
const lower = s => s.toLocaleLowerCase('tr-TR');
// Uzun marka açıklamalarından yalnız ilk cümle; o da uzunsa prompta girmez
const firstLine = (v, max = 140) => { const t = line(String(v || '').split(/(?<=[.!?])\s|\n/)[0]); return t.length <= max ? t : ''; };

// input: { kind, fields:{…}, stil, isik, cekim, his, bosluk, kurgu, aspect }; idt: markanın prompt kimliği
export function buildVisualPrompt(brand, idt = {}, input = {}) {
  const kind = oneOf(input.kind, Object.keys(VISUAL_TEMPLATES), 'Görsel türü');
  const t = VISUAL_TEMPLATES[kind];
  const raw = input.fields && typeof input.fields === 'object' ? input.fields : {};
  const f = Object.fromEntries(t.fields.map(x => [x.key, line(text(raw[x.key], { field: x.label, max: x.max, required: x.required }))]));
  if (!f.konu) throw badRequest(`${t.fields[0].label} alanını doldur.`);
  const aspect = input.aspect ? oneOf(input.aspect, ASPECTS, 'Oran') : DEFAULT_ASPECT[kind];
  const used = [];     // markadan alınanlar: [{ label, value }]
  const defaults = []; // markada bulunmadığı için genel tercih kullanılanlar
  const fromBrand = (label, value) => { used.push({ label, value }); };
  // Seçim sırası: kullanıcının seçimi → marka kimliği → şablonun tercihi
  const pick = (key, label, options, mine, fallback) => {
    if (input[key]) return oneOf(input[key], Object.keys(options), label);
    if (mine && options[mine]) { fromBrand(label, pairs(options)[mine]); return mine; }
    if (label) defaults.push(label);
    return fallback;
  };
  const scene = t.scene ? pick('kurgu', 'Ürün çekimi', SCENES, idt.productStyle, t.scene) : null;
  const style = pick('stil', 'Görsel stil', STYLES, idt.visualStyle, 'gercekci');
  const light = pick('isik', 'Işık', LIGHTS, idt.lighting, t.light);
  const shot = scene ? (input.cekim ? oneOf(input.cekim, Object.keys(SHOTS), 'Çekim') : SCENES[scene][2]) : pick('cekim', 'Kamera', SHOTS, idt.camera, 'orta');
  const space = input.bosluk ? oneOf(input.bosluk, Object.keys(SPACES), 'Yazı boşluğu') : t.space;
  let moods;
  if (input.his) moods = [oneOf(input.his, Object.keys(MOODS), 'His')];
  else if (Array.isArray(idt.mood) && idt.mood.length) { moods = idt.mood.filter(m => MOODS[m]).slice(0, 3); fromBrand('His', moods.map(m => MOODS[m]).join(', ')); }
  else { moods = [t.mood]; defaults.push('His'); }

  const c = brand.colors || {};
  const colors = [...new Set([c.primary, ...(c.secondary || []).slice(0, 2)].filter(Boolean).map(colorName))].slice(0, 3);
  let palette = 'doğal, dengeli ve birbiriyle uyumlu tonlar';
  if (idt.colors === 'yok') fromBrand('Renkler', 'doğal renkler');
  else if (colors.length) {
    const main = idt.colors === 'baskin';
    palette = main ? `${list(colors)} baskın; diğer öğeler nötr` : `${list(colors)} yalnız küçük vurgularda; zemin nötr`;
    fromBrand('Renkler', `${list(colors)} (${main ? 'baskın' : 'vurgu'})`);
  } else defaults.push('Renkler');

  const person = kind !== 'urun' || scene === 'ortam' || scene === 'elde' ? line(idt.people) : '';
  if (person) fromBrand('İnsanlar', person);
  const sector = line(brand.sector); if (sector) fromBrand('Sektör', sector);
  const audience = kind === 'urun' ? '' : firstLine(brand.audience); if (audience) fromBrand('Hedef kitle', audience);
  const avoid = (idt.avoid || []).map(line).filter(Boolean); if (avoid.length) fromBrand('Olmasın', avoid.join(', '));
  let place = f.ortam;
  if (!place && scene) place = SCENES[scene][1];
  else if (!place && idt.places && idt.places.length) { place = line(idt.places[0]); fromBrand('Mekân', place); }
  const setting = !place ? 'konuya uygun, sade bir arka plan' : f.ortam && scene && scene !== 'studyo' ? `${place}; ${SCENES[scene][1]}` : f.ortam || !scene ? `${place}; arka plan sade` : place;
  const flat = style === '2d' || style === 'minimal';

  const out = [
    `${FORMATS[aspect]} oranında ${t.what}.${sector ? ` Sektör: ${sector}.` : ''}`,
    kind === 'urun' ? `Ana özne: ${f.konu}. Ürün karede tek odak; biçimi, oranları ve malzemesi gerçeğe uygun.` : kind === 'reklam' ? `Reklamı yapılan: ${f.konu}.` : `Konu: ${f.konu}. Konuyu yazıyla değil, görüntüyle anlat.`,
    f.fayda && `Görselin hissettirmesi gereken fayda: ${f.fayda}.`,
    f.sahne ? `Karede görünen: ${f.sahne}.` : kind === 'urun' ? '' : 'Karede konuyu tek bakışta anlatan, somut bir ana öğe var.',
    f.ayrinti && `Görünmesi gereken ayrıntı: ${f.ayrinti}.`,
    person && `İnsan görünüyorsa: ${person}.`,
    audience && `Hedef kitle: ${audience}.`,
    `Ortam: ${setting}.`,
    `Çekim: ${SHOTS[shot][1]}.`,
    `Işık: ${LIGHTS[light][1]}.`,
    flat ? 'Derinlik: alan derinliği yok, öğeler net ve düz.' : `Lens: ${SHOTS[shot][2]}.`,
    `Renk paleti: ${palette}.`,
    `Atmosfer: ${lower(moods.map(m => MOODS[m]).join(', '))}.`,
    `Stil: ${STYLES[style][1]}.`,
    SPACES[space][1] && `Kompozisyon: ${SPACES[space][1]} sonradan eklenecek yazı için boş ve sade kalsın.`,
    avoid.length && `Görselde bulunmasın: ${avoid.join(', ')}.`,
    idt.noRealPeople && 'Gerçek ya da ünlü kişi yok; kişiler kurgusal.',
    `${NEGATIVE_TAIL_TR[0].toLocaleUpperCase('tr-TR')}${NEGATIVE_TAIL_TR.slice(1)}.`
  ].filter(Boolean);
  const title = f.konu.length > 60 ? `${f.konu.slice(0, 59).trim()}…` : f.konu;
  return { kind, aspect, title, brief: t.fields.map(x => f[x.key] && `${x.label} ${f[x.key]}`).filter(Boolean).join('\n').slice(0, 2000), text: out.join(' '), used, defaults };
}
