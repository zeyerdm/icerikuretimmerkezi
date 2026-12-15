// Haberden story: markanın yer aldığı bir haber / blog yazısının (ör. üniversitenin duyurusu) adresinden 9:16 duyuru story'si.
// Yazı sunucuda güvenli okuyucuyla okunur (Open Graph, JSON-LD, <time>), alanlar kullanıcıya düzenlenebilir gelir;
// haberin görseli markanın görsellerine eklenir ve şablonun fotoğraf yerine oturur. Yapay zekâ kullanılmaz.
import { badRequest, now, oneOf } from '../lib/http.js';
import { NEWS_STORY_TEMPLATES as STORY_TEMPLATES, STORY_TEMPLATE_IDS, storyHasPhoto } from './storyTemplates.js';

const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
// "2026-11-20" → "20 Kasım 2026"; başka biçimde yazılmışsa olduğu gibi kalır
export function trDate(v) {
  const s = String(v || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m || +m[2] < 1 || +m[2] > 12) return s;
  return `${+m[3]} ${AYLAR[+m[2] - 1]} ${m[1]}`;
}

const parseJson = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const field = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

// Pencerede gösterilen ad ve kısa tarif: "Story · Anlar (tam fotoğraf, ...)" → Anlar / tam fotoğraf, ...
export const STORY_NEWS_TEMPLATES = STORY_TEMPLATES.map(t => { const m = /^Story · (.+?)(?: \((.+)\))?$/.exec(t.name) || []; return { id: t.id, name: m[1] || t.name, hint: m[2] || '' }; });

export function createStoryNewsService({ db, brands, assets, shared, siteReader }) {
  // Son okunan haberin görseli (önizleme sunucu üzerinden gelir; sunucu herkese açık vekil olmaz)
  const lastImage = new Map();
  async function read(brandId, url) {
    const a = await siteReader.article(url);
    if (a.image) { lastImage.set(brandId, a.image); if (lastImage.size > 50) lastImage.delete(lastImage.keys().next().value); }
    return { article: Object.assign({}, a, { dateText: trDate(a.date), preview: a.image ? `/api/brands/${encodeURIComponent(brandId)}/story-news/image?t=${Date.now()}` : '' }), templates: STORY_NEWS_TEMPLATES };
  }
  async function preview(brandId) {
    const u = lastImage.get(brandId);
    return u ? siteReader.fetchImage(u) : null;
  }

  async function create(brandId, body = {}) {
    if (!shared) throw badRequest('Şablon servisi yok.');
    const tid = oneOf(body.templateId || STORY_TEMPLATE_IDS[0], STORY_TEMPLATE_IDS, 'Story şablonu');
    const org = field(body.org, 120);
    const title = field(body.title, 240);
    if (!title) throw badRequest('Haber başlığını yaz.');
    const url = field(body.url, 1000);
    if (url && !/^https?:\/\//i.test(url)) throw badRequest('Haber adresi http(s) ile başlamalı.');
    const fill = {
      org: org || 'Üniversite Adı',
      title: tid === 'hazir-story-haber-alinti' ? `“${title.replace(/^["“”']+|["“”']+$/g, '')}”` : title,
      date: trDate(field(body.date, 40)),
      kicker: field(body.kicker, 60),
      cta: field(body.cta, 60),
      desc: field(body.desc, 300)
    };

    // Haberin görseli: markanın görsellerine "haber" etiketiyle eklenir
    let asset = null; let imageError = '';
    const imageUrl = field(body.imageUrl, 2000);
    if (body.useImage !== false && imageUrl && storyHasPhoto(tid)) {
      try {
        if (!/^https?:\/\//i.test(imageUrl)) throw badRequest('Görsel adresi geçersiz.');
        const f = await siteReader.fetchImage(imageUrl);
        asset = assets.create(brandId, { buffer: f.buffer, category: 'brand_image', label: `Haber: ${org || title}`.slice(0, 80), tags: 'haber' });
      } catch (err) { imageError = err.message || 'Görsel indirilemedi.'; }
    }

    const post = shared.use(brandId, tid, { title: `Story · ${org || title}`.slice(0, 120) });
    const pr = db.prepare('SELECT data FROM posts WHERE id = ? AND brand_id = ?').get(post.id, brandId);
    const data = parseJson(pr.data, {});
    const tplPhoto = STORY_TEMPLATES.find(t => t.id === tid).data.slides[0].layers.find(l => l.id === 'hs-photo');
    let filled = 0;
    for (const s of data.slides || []) {
      const layers = [];
      for (const l of s.layers || []) {
        const id = String(l.id || '');
        if (asset && (id === 'hs-photoi' || id === 'hs-photot')) continue;
        if (asset && id === 'hs-photo') {
          const img = { id, type: 'image', src: asset.url, assetId: asset.id, x: tplPhoto.x, y: tplPhoto.y, w: tplPhoto.w, h: tplPhoto.h, fit: 'cover' };
          if (tplPhoto.radius != null) img.radius = tplPhoto.radius;
          layers.push(img);
          continue;
        }
        const m = /^hs-([a-z]+)$/.exec(id);
        if (l.type === 'text' && m && fill[m[1]]) {
          // Şablonun süsü korunur: "/ Üniversite Adı /" → "/ Kurum /"
          l.text = /^\/ .+ \/$/.test(String(l.text)) ? `/ ${fill[m[1]]} /` : fill[m[1]];
          filled++;
        }
        layers.push(l);
      }
      s.layers = layers;
    }
    const cap = [`${org || 'Bir kurum'} bizden bahsetti: ${title}`, '', body.desc ? field(body.desc, 600) : '', url ? `Haberin tamamı: ${url}` : '']
      .filter((x, i) => i < 2 || x).join('\n').trim();
    data.caption = cap.slice(0, 2200);
    data.storyNews = { url, org };
    db.prepare('UPDATE posts SET data = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(data), now(), post.id);
    if (brands && brands.logActivity) brands.logActivity(brandId, 'post.created', `Haberden story hazırlandı: ${org || title}`);
    return { post, filled, image: asset ? { id: asset.id, url: asset.url } : null, imageError };
  }

  return { read, preview, create };
}
