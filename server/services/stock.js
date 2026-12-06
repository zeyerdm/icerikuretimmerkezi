// Stok görsel ve ikon araması: Pexels ve Pixabay (ücretsiz fotoğraf; kullanıcının kendi ücretsiz anahtarıyla) ile
// Iconify (açık kaynak ikon; anahtarsız). Tarayıcı dışarıya hiç bağlanmaz (CSP: connect-src/img-src 'self'):
// arama, küçük resim ve indirme sunucudan geçer. İstemci adres göndermez; yalnız sağlayıcı ve kayıt kimliği gönderir,
// adres sunucunun kendi arama önbelleğinden okunur (başka bir adrese istek yaptırılamaz).
// Seçilen fotoğraf markanın kütüphanesine indirilir (Pixabay kalıcı uzak bağlantıyı yasaklar; ikisi de buna izin verir).
// İkonlarda lisans süzgeci: yalnız atıf gerektirmeyen ya da atfı üründe (Lisanslar sayfası) karşılanabilen lisanslar.
import { badRequest, notFound, HttpError } from '../lib/http.js';

export const STOCK_PROVIDERS = {
  pexels: { label: 'Pexels', kind: 'photo', keyUrl: 'https://www.pexels.com/api/', site: 'https://www.pexels.com' },
  pixabay: { label: 'Pixabay', kind: 'photo', keyUrl: 'https://pixabay.com/api/docs/', site: 'https://pixabay.com' }
};
// Tasarımda görünür atıf istemeyen ikon lisansları (CC BY yayınlanan görselde atıf ister: alınmaz)
const ICON_LICENSES = ['MIT', 'Apache-2.0', 'ISC', 'CC0-1.0', 'OFL-1.1'];
const HOSTS = { pexels: ['pexels.com'], pixabay: ['pixabay.com'], iconify: ['api.iconify.design'] };
const CACHE_MS = 24 * 60 * 60 * 1000; // Pixabay arama sonuçlarının 24 saat önbelleklenmesini ister
const MAX_IMAGE = 10 * 1024 * 1024;
const MAX_THUMB = 600 * 1024;
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const okHost = (url, provider) => {
  try { const u = new URL(url); return u.protocol === 'https:' && HOSTS[provider].some(h => u.hostname === h || u.hostname.endsWith('.' + h)); } catch { return false; }
};
const upstream = (status, name) => {
  if (status === 401 || status === 403) return badRequest(`${name} anahtarı kabul edilmedi. Anahtarı kontrol edip yeniden gir.`);
  if (status === 429) return new HttpError(429, 'RATE_LIMITED', `${name} istek sınırı doldu. Biraz sonra yeniden dene.`);
  return new HttpError(502, 'UPSTREAM_ERROR', `${name} şu an yanıt vermiyor (${status}).`);
};

// Markaya göre arama önerileri (AI'sız): sektör ve açıklamadaki anahtar kelimeler, stok sitelerinde iyi sonuç veren
// somut, fotoğraflanabilir arama ifadelerine çevrilir. Soyut kelimeler ("analitiği", "kaynakları") öneri olmaz.
const SUGGEST = [
  [/teknoloji|yazılım|bilişim|saas|platform|uygulama|dijital|yapay zek|veri|analiti/, ['laptop', 'yazılım kod', 'veri analizi', 'modern ofis', 'teknoloji soyut', 'akıllı telefon']],
  [/hukuk|avukat|adalet|mevzuat|dava|noter/, ['adalet terazisi', 'avukat', 'sözleşme imza', 'hukuk kitapları', 'mahkeme salonu', 'tokmak']],
  [/zeytin/, ['zeytin', 'zeytinyağı', 'zeytin ağacı', 'zeytin hasadı', 'akdeniz sofrası']],
  [/kahve|kafe|cafe/, ['kahve', 'kahve çekirdeği', 'barista', 'kafe', 'latte']],
  [/gıda|yemek|restoran|lokanta|mutfak|pasta|fırın|tatlı/, ['yemek', 'mutfak', 'şef', 'sofra', 'taze sebze', 'tatlı']],
  [/moda|giyim|tekstil|butik|takı|ayakkabı/, ['moda', 'giyim mağazası', 'kumaş', 'gardırop', 'takı']],
  [/güzellik|kozmetik|kuaför|cilt|bakım|estetik/, ['cilt bakımı', 'kozmetik', 'makyaj', 'kuaför', 'spa']],
  [/sağlık|klinik|hastane|doktor|diş|eczane|psikolo/, ['doktor', 'klinik', 'sağlık', 'stetoskop', 'diş hekimi']],
  [/eğitim|okul|kurs|öğren|akademi|üniversite/, ['öğrenci', 'sınıf', 'kitaplar', 'ders çalışma', 'online eğitim']],
  [/emlak|gayrimenkul|inşaat|mimar|yapı|dekorasyon|mobilya/, ['modern ev', 'iç mekan', 'mimari', 'inşaat', 'anahtar teslim']],
  [/finans|muhasebe|sigorta|banka|yatırım|danışman/, ['finans', 'hesap makinesi', 'grafik büyüme', 'iş toplantısı', 'el sıkışma']],
  [/spor|fitness|yoga|pilates|salon/, ['fitness', 'yoga', 'koşu', 'spor salonu', 'antrenman']],
  [/turizm|otel|seyahat|tatil|tur /, ['otel', 'seyahat', 'plaj', 'valiz', 'manzara']],
  [/otomotiv|araba|oto |servis|lastik/, ['araba', 'oto servis', 'direksiyon', 'yol']],
  [/tarım|çiftlik|organik|bahçe|bitki|çiçek/, ['çiftlik', 'tarla', 'hasat', 'bitki', 'çiçek']],
  [/ajans|reklam|pazarlama|tasarım|kreatif|sosyal medya/, ['yaratıcı ekip', 'tasarım masası', 'beyin fırtınası', 'sosyal medya', 'renk paleti']],
  [/e-?ticaret|mağaza|perakende|kargo|lojistik/, ['online alışveriş', 'kargo paketi', 'depo', 'mağaza', 'teslimat']],
  [/çocuk|bebek|oyuncak|anne/, ['çocuk oyun', 'bebek', 'oyuncak', 'aile']],
  [/evcil|veteriner|kedi|köpek|pet/, ['köpek', 'kedi', 'veteriner', 'evcil hayvan']]
];
const GENERIC = ['ekip toplantısı', 'el sıkışma', 'modern ofis', 'soyut arka plan', 'şehir manzarası'];
export function stockSuggest(brand) {
  const hay = `${brand.sector || ''} ${brand.description || ''} ${brand.audience || ''}`.toLocaleLowerCase('tr-TR');
  const groups = SUGGEST.filter(([re]) => re.test(hay)).map(x => x[1]);
  const out = [];
  // Eşleşen alanlar sırayla birer öneri verir (ör. hukuk + teknoloji markasında ikisi de üstte görünür)
  for (let i = 0; i < 6; i++) for (const g of groups) if (g[i] && !out.includes(g[i])) out.push(g[i]);
  for (const g of GENERIC) if (out.length < 12 && !out.includes(g)) out.push(g);
  return out.slice(0, 12);
}

export function createStockService({ settings, assets, elements, fetchImpl = (...a) => fetch(...a) }) {
  const keyOf = id => settings.get(`stock.${id}.apiKey`) || '';
  const searches = new Map(); // "sağlayıcı|sorgu|sayfa" → { at, items }
  const items = new Map(); // "sağlayıcı:kimlik" → kayıt (küçük resim ve asıl dosya adresi sunucuda kalır)
  const remember = it => { items.set(`${it.provider}:${it.id}`, it); if (items.size > 4000) items.delete(items.keys().next().value); };
  const cached = (k, fn) => {
    const hit = searches.get(k);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.items;
    return fn().then(list => { searches.set(k, { at: Date.now(), items: list }); if (searches.size > 300) searches.delete(searches.keys().next().value); return list; });
  };
  async function get(url, { headers = {}, name, max = MAX_IMAGE, json = false } = {}) {
    let r;
    try { r = await fetchImpl(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(20000) }); } catch { throw new HttpError(502, 'UPSTREAM_ERROR', `${name} sunucusuna ulaşılamadı. İnternet bağlantını kontrol et.`); }
    if (!r.ok) throw upstream(r.status, name);
    if (json) return r.json();
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > max) throw badRequest('Dosya çok büyük.');
    return { buffer: buf, mime: String(r.headers.get('content-type') || '').split(';')[0] };
  }
  const pub = it => ({ provider: it.provider, id: it.id, thumb: `/api/stock/thumb/${it.provider}/${encodeURIComponent(it.id)}`, w: it.w, h: it.h, author: it.author, page: it.page, name: it.name, license: it.license });

  const PHOTO = {
    async pexels(q, page, key) {
      const d = await get(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=30&page=${page}&locale=tr-TR`, { headers: { Authorization: key }, name: 'Pexels', json: true });
      return (Array.isArray(d.photos) ? d.photos : []).map(p => ({ provider: 'pexels', id: String(p.id), w: p.width, h: p.height, author: String(p.photographer || '').slice(0, 80), page: String(p.url || ''), name: String(p.alt || '').slice(0, 80), thumbUrl: p.src && (p.src.medium || p.src.small), fullUrl: p.src && (p.src.large2x || p.src.large || p.src.original) }));
    },
    async pixabay(q, page, key) {
      const d = await get(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&lang=tr&image_type=photo&safesearch=true&per_page=30&page=${page}`, { name: 'Pixabay', json: true });
      return (Array.isArray(d.hits) ? d.hits : []).map(p => ({ provider: 'pixabay', id: String(p.id), w: p.imageWidth, h: p.imageHeight, author: String(p.user || '').slice(0, 80), page: String(p.pageURL || ''), name: String(p.tags || '').slice(0, 80), thumbUrl: p.webformatURL || p.previewURL, fullUrl: p.largeImageURL || p.webformatURL }));
    }
  };

  return {
    status() {
      return { providers: Object.entries(STOCK_PROVIDERS).map(([id, p]) => ({ id, label: p.label, keyUrl: p.keyUrl, site: p.site, connected: Boolean(keyOf(id)) })), icons: { label: 'Iconify', site: 'https://iconify.design', licenses: ICON_LICENSES } };
    },
    // Anahtar hemen denenir: çalışmıyorsa kaydedilmez
    async setKey(id, key) {
      if (!STOCK_PROVIDERS[id]) throw notFound('Sağlayıcı bulunamadı.');
      await PHOTO[id]('nature', 1, key);
      settings.set(`stock.${id}.apiKey`, key);
      return this.status();
    },
    clearKey(id) { if (!STOCK_PROVIDERS[id]) throw notFound('Sağlayıcı bulunamadı.'); settings.remove(`stock.${id}.apiKey`); return this.status(); },

    async searchPhotos(query, { page = 1, provider = '' } = {}) {
      const q = String(query || '').replace(/[\/|,;&+]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
      if (q.length < 2) throw badRequest('Aramak için en az iki harf yaz.');
      const pg = Math.min(20, Math.max(1, Number(page) || 1));
      const ids = Object.keys(STOCK_PROVIDERS).filter(id => keyOf(id) && (!provider || provider === id));
      if (!ids.length) throw badRequest('Fotoğraf aramak için önce Pexels ya da Pixabay anahtarı gir (ücretsiz).');
      const errors = [];
      const lists = await Promise.all(ids.map(id => Promise.resolve().then(() => cached(`${id}|${q.toLocaleLowerCase('tr')}|${pg}`, () => PHOTO[id](q, pg, keyOf(id)))).catch(err => { errors.push(err.message); return []; })));
      if (errors.length === ids.length) throw new HttpError(502, 'UPSTREAM_ERROR', errors[0]);
      // Sağlayıcılar sırayla karıştırılır (biri hep üstte kalmasın)
      const out = [];
      for (let i = 0; i < Math.max(...lists.map(l => l.length), 0); i++) for (const l of lists) if (l[i] && okHost(l[i].thumbUrl, l[i].provider) && okHost(l[i].fullUrl, l[i].provider)) { remember(l[i]); out.push(pub(l[i])); }
      return { items: out, page: pg, more: lists.some(l => l.length >= 30), notes: errors };
    },
    async searchIcons(query) {
      const q = String(query || '').trim().slice(0, 60);
      if (q.length < 2) throw badRequest('Aramak için en az iki harf yaz.');
      const list = await cached(`iconify|${q.toLowerCase()}|1`, async () => {
        const d = await get(`https://api.iconify.design/search?query=${encodeURIComponent(q)}&limit=96`, { name: 'Iconify', json: true });
        const cols = d.collections || {};
        return (Array.isArray(d.icons) ? d.icons : []).map(full => {
          const [prefix, name] = String(full).split(':');
          const c = cols[prefix] || {};
          const spdx = c.license && c.license.spdx;
          if (!NAME.test(prefix || '') || !NAME.test(name || '') || !ICON_LICENSES.includes(spdx)) return null;
          return { provider: 'iconify', id: `${prefix}:${name}`, w: 24, h: 24, name: name.replace(/-/g, ' '), author: String((c.author && c.author.name) || c.name || prefix).slice(0, 100), license: spdx, page: `https://icon-sets.iconify.design/${prefix}/`, set: String(c.name || prefix).slice(0, 60), thumbUrl: `https://api.iconify.design/${prefix}/${name}.svg`, fullUrl: `https://api.iconify.design/${prefix}/${name}.svg?height=256` };
        }).filter(Boolean);
      });
      list.forEach(remember);
      return { items: list.map(pub) };
    },
    async thumb(provider, id) {
      const it = items.get(`${provider}:${id}`);
      if (!it || !okHost(it.thumbUrl, provider)) throw notFound('Önizleme bulunamadı; aramayı yenile.');
      if (!it.thumbData) it.thumbData = await get(it.thumbUrl, { name: provider, max: MAX_THUMB });
      return { buffer: it.thumbData.buffer, mime: provider === 'iconify' ? 'image/svg+xml' : (/^image\/(jpeg|png|webp)$/.test(it.thumbData.mime) ? it.thumbData.mime : 'image/jpeg'), svg: provider === 'iconify' };
    },
    // Fotoğraf markanın kütüphanesine iner (tür içerikten doğrulanır); kaynak ve fotoğrafçı etikette saklanır
    async importPhoto(brandId, provider, id) {
      const it = items.get(`${provider}:${id}`);
      if (!it || !STOCK_PROVIDERS[provider]) throw notFound('Bu fotoğraf artık listede yok; aramayı yenile.');
      const f = await get(it.fullUrl, { name: STOCK_PROVIDERS[provider].label });
      return assets.create(brandId, { buffer: f.buffer, category: 'brand_image', label: `${STOCK_PROVIDERS[provider].label}${it.author ? ' · ' + it.author : ''}`.slice(0, 80), tags: ['stok', STOCK_PROVIDERS[provider].label.toLowerCase(), ...String(it.name || '').split(/[,\s]+/).filter(Boolean).slice(0, 5)].join(',') });
    },
    // İkon ortak öğe kütüphanesine lisans bilgisiyle eklenir (aynı ikon ikinci kez eklenmez)
    async importIcon(id) {
      const it = items.get(`iconify:${id}`);
      if (!it) throw notFound('Bu ikon artık listede yok; aramayı yenile.');
      const sourceUrl = `https://api.iconify.design/${id.replace(':', '/')}.svg`;
      const old = elements.list({ all: true }).find(e => e.sourceUrl === sourceUrl);
      if (old) return old;
      const f = await get(it.fullUrl, { name: 'Iconify', max: 300 * 1024 });
      return elements.create(f.buffer, { name: it.name.slice(0, 60), category: 'ikonlar', tags: `${it.name}, ${it.set}`, pack: `Iconify · ${it.set}`.slice(0, 60), published: '1', license: it.license, author: it.author, sourceUrl });
    }
  };
}
