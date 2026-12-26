// Ortak şablon kütüphanesi: bir markada tasarlanan şablon bütün markalarda kullanılır.
// Kaydederken katmanların rolü kaynak markanın kimliğiyle karşılaştırılarak çıkarılır (ana renk, ikincil renk, zemin,
// başlık/gövde rengi, başlık/gövde fontu, logo, maskot, görsel). Uygulanırken bu roller hedef markanın kimliğiyle
// değiştirilir; hedef markada karşılığı olmayan görsel alanı "Görsel alanı" kutusuna döner (başka markanın dosyası taşınmaz).
import { newId, now, text, notFound, parseJson, HEX } from '../lib/http.js';
import { POST_KINDS, POST_FORMATS, TEMPLATE_BG_SRC, cleanData } from './posts.js';
import { BUILTIN_TEMPLATES, isBuiltin } from './builtinTemplates.js';
import { badRequest } from '../lib/http.js';

// Zemin görseli: markanın dosyası başka markaya taşınmaz, uygulamayla gelen şablon zemini korunur
const keepBg = s => (s.bgImage && TEMPLATE_BG_SRC.test(String(s.bgImage.src)) ? { bgImage: s.bgImage } : {});
const norm = c => String(c || '').toLowerCase();

// Kaynak markanın kimliğinden renk → rol eşlemesi
function colorRoles(b) {
  const c = b.colors || {};
  const m = new Map();
  const put = (hex, role) => { if (HEX.test(hex || '') && !m.has(norm(hex))) m.set(norm(hex), role); };
  put(c.primary, 'primary');
  (c.secondary || []).forEach((h, i) => put(h, `secondary:${i}`));
  (c.backgrounds || []).forEach((h, i) => put(h, `bg:${i}`));
  put(c.heading, 'heading');
  put(c.body, 'body');
  return m;
}

function readableOn(hex) {
  const n = parseInt(String(hex || '#ffffff').slice(1), 16);
  const [r, g, bb] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * bb > 0.45 ? '#1b1f3b' : '#ffffff';
}

// Hedef markada rolün rengi (yoksa makul yedek)
const lumOf = hex => { const n = parseInt(String(hex).slice(1), 16); const [r, g, bb] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * bb; };
const satOf = hex => { const n = parseInt(String(hex).slice(1), 16); const v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; const mx = Math.max(...v); const mn = Math.min(...v); return mx ? (mx - mn) / mx : 0; };
// Karşıtlık rolleri (seri şablonları): zemin markanın en koyu rengi, vurgu o zeminde en iyi okunan canlı renk, açık zemin en açık renk.
// Markada uygun renk yoksa şablonun kendi rengi kalır (açık zemine açık renk gelmez).
function contrastRole(b, k, fallback, fresh) {
  const c = b.colors || {};
  const main = [c.primary, ...(c.secondary || [])].filter(h => HEX.test(h || ''));
  const all = [...main, c.heading, c.body, ...(c.backgrounds || [])].filter(h => HEX.test(h || ''));
  if (!all.length) return fallback;
  const dark = [...all].sort((x, y) => lumOf(x) - lumOf(y))[0];
  const darkOk = lumOf(dark) <= 0.2;
  if (k === 'dark') return darkOk ? dark : fallback;
  if (k === 'light') { const l = [...all].sort((x, y) => lumOf(y) - lumOf(x))[0]; return lumOf(l) >= 0.75 ? l : fallback; }
  const base = darkOk ? dark : fresh ? '#1b1f3b' : fallback; // markada koyu renk yoksa vurgu, koyu zeminde aranır
  const ratio = h => (Math.max(lumOf(h), lumOf(base)) + 0.05) / (Math.min(lumOf(h), lumOf(base)) + 0.05);
  const ok = main.filter(h => norm(h) !== norm(base) && ratio(h) >= 3 && satOf(h) >= 0.2).sort((x, y) => satOf(y) - satOf(x))[0];
  return ok || fallback;
}
function roleColor(b, role, fallback, fresh) {
  const c = b.colors || {};
  const [k, i] = String(role).split(':');
  if (k === 'dark' || k === 'accent' || k === 'light') return contrastRole(b, k, fallback, fresh);
  const pick = k === 'primary' ? c.primary : k === 'secondary' ? (c.secondary || [])[Number(i)] || (c.secondary || [])[0] || c.primary
    : k === 'bg' ? (c.backgrounds || [])[Number(i)] || (c.backgrounds || [])[0] : k === 'heading' ? c.heading : k === 'body' ? c.body : null;
  return HEX.test(pick || '') ? pick : fallback;
}

const ratioOf = (x, y) => (HEX.test(x || '') && HEX.test(y || '') ? (Math.max(lumOf(x), lumOf(y)) + 0.05) / (Math.min(lumOf(x), lumOf(y)) + 0.05) : 21);
// Yazının zeminini belirleyen şekil: saydam kutu ve ışıma (tamamı yarı saydam gradyan) zemin sayılmaz
const solid = x => (x.opacity == null || x.opacity >= 50) && !(x.gradient && (x.gradient.stops || []).every(st => st.a != null && st.a < 50));
// Simge rengi için şablonların kendi paleti (marka rengi boşsa)
const SUB = { 'secondary:0': '#2f5d62', 'secondary:1': '#f2b880' };

const PH_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.5" cy="10" r="1.6"/><path d="M21 15.5l-5-5-8 9"/></svg>';
export function createSharedTemplateService({ db, ownerId, brands, assets }) {
  // Uygulamayla gelen hazır tasarımlar (silinmez; her markada o markanın kimliğiyle)
  const builtinRow = id => { const t = BUILTIN_TEMPLATES.find(x => x.id === id); return t ? { id: t.id, name: t.name, kind: t.kind, data: JSON.stringify(t.data), source_brand_id: null, created_at: '2026-01-01T00:00:00.000Z', builtin: true } : null; };
  const row = id => {
    if (isBuiltin(id)) { const b0 = builtinRow(String(id)); if (!b0) throw notFound('Şablon bulunamadı.'); return b0; }
    const r = db.prepare('SELECT * FROM shared_templates WHERE id = ? AND owner_id = ?').get(String(id), ownerId);
    if (!r) throw notFound('Şablon bulunamadı.');
    return r;
  };

  // Bir markanın tasarımını rollere çevirir (dosyalar yerine rol işaretleri)
  function abstract(data, b) {
    const roles = colorRoles(b);
    const f = b.fonts || {};
    const assetCat = new Map(assets.list(b.id).map(a => [a.id, a.category]));
    return {
      format: data.format,
      slides: data.slides.map(s => ({
        bg: s.bg, bgRole: roles.get(norm(s.bg)) || null, ...keepBg(s),
        layers: s.layers.map(l => {
          const o = Object.assign({}, l);
          if (l.color && roles.has(norm(l.color))) o.colorRole = roles.get(norm(l.color));
          if (l.type === 'text') o.fontRole = l.font === f.heading ? 'heading' : l.font === f.body ? 'body' : null;
          if (l.type === 'image') {
            const cat = assetCat.get(l.assetId) || 'brand_image';
            o.imageRole = cat === 'logo' ? 'logo' : cat === 'mascot' ? 'mascot' : cat === 'sticker' ? 'sticker' : 'image';
            delete o.src; delete o.assetId; // başka markanın dosyası şablona girmez
          }
          return o;
        })
      }))
    };
  }

  // Rolleri hedef markanın kimliğiyle doldurur
  function theme(tpl, b) {
    const f = b.fonts || {};
    const pick = cat => assets.list(b.id, cat)[0] || null;
    // Fotoğraf alanı markanın rastgele bir görseliyle doldurulmaz (alakasız görsel tasarımı bozar): her markada aynı
    // "Görsel alanı" yer tutucusu gelir, kullanıcı kendi görselini koyar. Logo, maskot ve sticker markadan gelir.
    const files = { logo: pick('logo'), mascot: pick('mascot'), sticker: pick('sticker'), image: null };
    // Fotoğraf alanları markanın stoktan indirdiği görsellerle dolar ("stok" etiketli; markanın konusuna göre aranmış).
    // Her alana sıradaki fotoğraf gelir; hiç stok görsel yoksa "Görsel alanı" yer tutucusu kalır.
    const own = assets.list(b.id, 'brand_image');
    const bgs = assets.list(b.id, 'background');
    // Her tasarımda aynı fotoğraf gelmesin: markanın tasarımlarında en az kullanılmış görseller (site, stok ve kütüphane arka planları) öne alınır
    const cand = [...bgs, ...own.filter(a => (a.tags || []).includes('site')), ...own.filter(a => (a.tags || []).includes('stok'))].slice(0, 40);
    const used = new Map(cand.map(a => [a.id, 0]));
    if (cand.length > 1) for (const r of db.prepare('SELECT data FROM posts WHERE brand_id = ?').all(b.id)) for (const a of cand) if (String(r.data).includes(a.id)) used.set(a.id, used.get(a.id) + 1);
    const stockPool = cand.map((a, i) => [a, i]).sort((x, y) => used.get(x[0].id) - used.get(y[0].id) || x[1] - y[1]).map(x => x[0]).slice(0, 12);
    let stockAt = 0;
    // Yenilenen şablonlar (fresh): saydam ışıma yazı zemini sayılmaz, okunmayan vurgu yazının renginde kalır. Diğerlerinin görünümü değişmez.
    const fresh = !!tpl.fresh; const role = (r, fb) => roleColor(b, r, fb, fresh); const ground = x => !fresh || solid(x);
    const slides = tpl.slides.map(s => {
      const bg = s.bgRole ? role(s.bgRole, s.bg) : s.bg;
      const layers = [];
      for (const l of s.layers) {
        // Markada maskot/logo yoksa: isteğe bağlı görsel atlanır, yerine şablonun kendi çizimi gelir
        if ((l.ifMissing && files[l.ifMissing]) || (l.ifHas && !files[l.ifHas]) || (l.optional && !files[l.imageRole])) continue;
        const o = Object.assign({}, l);
        if (o.colorRole) o.color = role(o.colorRole, o.color);
        // Süs, zeminle aynı renge düşerse (markanın tek rengi varsa) görünür bir tona çekilir
        const floor = o.on ? role(o.on, SUB[o.on] || bg) : bg;
        if (o.deco && ratioOf(o.color, floor) < 1.25) {
          const lum = lumOf(floor);
          o.color = lum > 0.8 ? '#1b1f3b' : '#ffffff'; o.opacity = Math.min(o.opacity || 100, lum > 0.8 ? 14 : lum > 0.45 ? 48 : 22); delete o.gradient;
        }
        // Renkli şeklin üstündeki simge, o rengin üstünde okunan tonda çizilir
        if (o.auto) o.color = readableOn(role(o.auto, SUB[o.auto] || '#1b1f3b'));
        if (o.highlightRole) o.highlight = role(o.highlightRole, o.highlight);
        if (o.bgColorRole) o.bgColor = role(o.bgColorRole, o.bgColor);
        if (o.strokeColorRole) o.strokeColor = role(o.strokeColorRole, o.strokeColor);
        if (o.gradient && Array.isArray(o.gradient.stops)) {
          o.gradient = Object.assign({}, o.gradient, {
            stops: o.gradient.stops.map(st => st.colorRole ? Object.assign({ c: role(st.colorRole, st.c), p: st.p }, st.a != null ? { a: st.a } : {}) : st)
          });
        }
        // Rolsüz beyaz/koyu yazı, altındaki yeni renkte (en üstteki şekil ya da slayt zemini) okunmaz kaldıysa okunur renge çekilir
        if (o.type === 'text' && !o.colorRole && !o.bgColor && ['#ffffff', '#1b1f3b', '#000000'].includes(norm(o.color))) {
          const cx = o.x + (o.w || 0) / 2;
          const cy = o.y + (o.size || 40) / 2;
          const under = [...layers].reverse().find(x => x.type === 'shape' && ground(x) && cx >= x.x && cx <= x.x + x.w && cy >= x.y && cy <= x.y + x.h);
          const behind = under ? under.color : bg;
          const want = readableOn(behind);
          if ((norm(o.color) === '#ffffff') !== (want === '#ffffff')) o.color = want;
        }
        // Marka rengine boyanan yazı, altındaki renkte kayboluyorsa (açık zeminde açık renk gibi) okunur renge çekilir
        if (o.type === 'text' && o.colorRole && !o.bgColor && HEX.test(o.color || '')) {
          const cx = o.x + (o.w || 0) / 2; const cy = o.y + (o.size || 40) / 2;
          const under = [...layers].reverse().find(x => x.type === 'shape' && HEX.test(x.color || '') && (x.opacity == null || x.opacity >= 50) && ground(x) && cx >= x.x && cx <= x.x + x.w && cy >= x.y && cy <= x.y + x.h);
          const behind = under ? under.color : bg;
          if (HEX.test(behind || '')) { const a = lumOf(o.color); const c2 = lumOf(behind); if ((Math.max(a, c2) + 0.05) / (Math.min(a, c2) + 0.05) < 2.4) o.color = readableOn(behind); }
        }
        // Vurgulu kelime zeminde kayboluyorsa yazının kendi renginde kalır
        if (fresh && o.type === 'text' && o.highlight) {
          const cx = o.x + (o.w || 0) / 2; const cy = o.y + (o.maxH || o.size || 40) / 2;
          const under = [...layers].reverse().find(x => x.type === 'shape' && HEX.test(x.color || '') && solid(x) && cx >= x.x && cx <= x.x + x.w && cy >= x.y && cy <= x.y + x.h);
          if (ratioOf(o.highlight, under ? under.color : bg) < 2.2) o.highlight = o.color;
        }
        if (o.type === 'text' && o.fontRole) o.font = (o.fontRole === 'heading' ? f.heading : f.body) || o.font;
        if (o.type === 'text' && typeof o.text === 'string' && o.text.includes('{{BRAND}}')) {
          const brandLabel = o.upper ? String(b.name || '').toLocaleUpperCase('tr-TR') : String(b.name || '');
          o.text = o.text.replace(/\{\{BRAND\}\}/g, brandLabel);
        }
        if (o.type === 'image') {
          const a = o.imageRole === 'image' && stockPool.length ? stockPool[stockAt++ % stockPool.length] : files[o.imageRole];
          if (a) { o.src = a.url; o.assetId = a.id; } else {
            // Yer tutucu şablondaki biçimi korur (daire, kemer köşesi)
            layers.push({ id: o.id, type: 'shape', shape: o.circle ? 'circle' : 'rect', x: o.x, y: o.y, w: o.w, h: o.h, color: '#e5e7eb', radius: o.radius != null ? o.radius : 16, gradient: { type: 'linear', angle: 135, stops: [{ c: '#eef0f3', p: 0 }, { c: '#d5d9df', p: 100 }] } });
            const label = o.imageRole === 'logo' ? 'Logo alanı' : o.imageRole === 'mascot' ? 'Maskot alanı' : 'Görsel alanı';
            // Etiket ve simge kutunun ortasında durur; seri panosunda kutu birkaç kareye yayılıyorsa en çok yer kapladığı karede
            const FM = POST_FORMATS[tpl.format]; let bx = { x: o.x, y: o.y, w: o.w, h: o.h };
            if (FM && FM.cols) {
              const tw = FM.w / FM.cols; const th = FM.h / FM.rows; let best = 0;
              for (let r = 0; r < FM.rows; r++) for (let c = 0; c < FM.cols; c++) {
                const x0 = Math.max(o.x, c * tw); const y0 = Math.max(o.y, r * th); const x1 = Math.min(o.x + o.w, (c + 1) * tw); const y1 = Math.min(o.y + o.h, (r + 1) * th);
                if (x1 > x0 && y1 > y0 && (x1 - x0) * (y1 - y0) > best) { best = (x1 - x0) * (y1 - y0); bx = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; }
              }
            }
            const lsize = FM && FM.cols ? 40 : 32;
            const isz = Math.min(bx.w, bx.h) >= 240 ? Math.round(Math.max(56, Math.min(120, Math.min(bx.w, bx.h) * 0.2))) : 0;
            const top = Math.round(bx.y + bx.h / 2 - (isz + (isz ? 14 : 0) + lsize) / 2);
            if (isz) layers.push({ id: o.id + 'i', type: 'vector', svg: PH_ICON, x: Math.round(bx.x + bx.w / 2 - isz / 2), y: top, w: isz, h: isz, color: '#9aa1ad', recolor: true });
            layers.push({ id: o.id + 't', type: 'text', role: 'label', text: label, x: Math.round(bx.x), y: top + isz + (isz ? 14 : 0), w: Math.round(bx.w), size: lsize, color: '#6b7280', font: f.body || 'Inter', weight: 600, align: 'center' });
            continue;
          }
        }
        delete o.optional; delete o.ifMissing; delete o.ifHas; delete o.deco; delete o.on; delete o.auto;
        delete o.colorRole; delete o.fontRole; delete o.imageRole; delete o.highlightRole; delete o.bgColorRole; delete o.strokeColorRole;
        layers.push(o);
      }
      return { bg, ...keepBg(s), layers };
    });
    return cleanData({ format: POST_FORMATS[tpl.format] ? tpl.format : '4:5', slides, caption: '', hashtags: [] }, b.id);
  }

  const toItem = (r, b) => {
    const data = parseJson(r.data, {});
    return { id: r.id, name: r.name, kind: r.kind, kindLabel: POST_KINDS[r.kind] || r.kind, createdAt: r.created_at,
      sourceBrandId: r.source_brand_id, sourceBrandName: r.source_brand_id ? (() => { try { return brands.get(r.source_brand_id).name; } catch { return ''; } })() : '',
      data: b ? theme(data, b) : null, builtin: Boolean(r.builtin) };
  };

  return {
    // Hedef markanın kimliğiyle önizlemeli liste
    list(brandId) {
      const b = brandId ? brands.get(brandId) : null;
      return [...db.prepare('SELECT * FROM shared_templates WHERE owner_id = ? ORDER BY created_at DESC').all(ownerId), ...BUILTIN_TEMPLATES.map(t => builtinRow(t.id))].map(r => toItem(r, b));
    },
    saveFromPost(brandId, postId, { name } = {}) {
      const b = brands.get(brandId);
      const p = db.prepare('SELECT * FROM posts WHERE id = ? AND brand_id = ?').get(String(postId), b.id);
      if (!p) throw notFound('Tasarım bulunamadı.');
      const data = cleanData(parseJson(p.data, {}), b.id);
      const id = newId();
      db.prepare('INSERT INTO shared_templates (id, owner_id, name, kind, data, source_brand_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, ownerId, text(name, { field: 'Şablon adı', max: 80 }) || p.title, p.kind, JSON.stringify(abstract(data, b)), b.id, now());
      brands.logActivity(b.id, 'template.shared', `Ortak şablon kütüphanesine eklendi: ${name || p.title}`);
      return toItem(row(id), b);
    },
    // Hedef markanın kimliğine çevrilmiş şablon verisi (adım adım tasarım akışında bilgilerle doldurulur)
    themed(brandId, id) {
      const b = brands.get(brandId);
      const r = row(id);
      return { id: r.id, name: r.name, kind: r.kind, data: theme(parseJson(r.data, {}), b) };
    },
    // Hedef markada yeni tasarım olarak açar
    use(brandId, id, { title } = {}) {
      const b = brands.get(brandId);
      const r = row(id);
      const data = theme(parseJson(r.data, {}), b);
      const pid = newId();
      const t = now();
      const name = text(title, { field: 'Ad', max: 120 }) || r.name;
      db.prepare("INSERT INTO posts (id, brand_id, title, kind, data, model, created_at, updated_at) VALUES (?, ?, ?, ?, ?, '', ?, ?)").run(pid, b.id, name, r.kind, JSON.stringify(data), t, t);
      return { id: pid, title: name };
    },
    // Markanın şablonlarına ekler: "Tasarım" seçiminde görünür, post üretilirken yalnızca metin değişir
    toBrandTemplate(brandId, id, { name } = {}) {
      const b = brands.get(brandId);
      const r = row(id);
      const data = theme(parseJson(r.data, {}), b);
      const tid = newId();
      const nm = text(name, { field: 'Şablon adı', max: 80 }) || r.name;
      db.prepare('INSERT INTO post_templates (id, brand_id, name, kind, data, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(tid, b.id, nm, r.kind, JSON.stringify(data), now());
      return { id: tid, name: nm, kind: r.kind };
    },
    remove(id) {
      if (isBuiltin(id)) throw badRequest('Uygulamayla gelen hazır tasarımlar silinemez.');
      db.prepare('DELETE FROM shared_templates WHERE id = ?').run(row(id).id);
    }
  };
}
