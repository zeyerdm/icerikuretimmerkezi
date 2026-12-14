// Bülten dökümü: markada o hafta neler yapıldığını sistemden toplar (tamamlanan içerik, iş, görev, kılavuz maddeleri, rakamlar,
// gelecek haftanın planı). Kullanıcı maddeleri düzenler, çıkarır, sistem dışında yaptıklarını elle ekler; kayıt haftanın
// pazartesisiyle tutulur. Aylık görünüm ayın haftalarını (perşembesi o ayda olan haftalar) bir arada gösterir.
// "Bültene aktar" seçilen bülten şablonundan bir tasarım açar ve metin kutularını dökümle doldurur (yapay zekâ kullanılmaz).
import { badRequest, newId, now, text, oneOf } from '../lib/http.js';
import { CONTENT_TYPES, DONE_STATUSES } from './workspace.js';

export const BULLETIN_CATS = {
  haber: 'Haber / duyuru',
  basari: 'Başarı',
  icerik: 'Yayınlanan içerik',
  gorev: 'Tamamlanan iş',
  rakam: 'Rakam',
  etkinlik: 'Etkinlik',
  plan: 'Sıradaki plan',
  diger: 'Diğer'
};
const SOURCES = ['sistem', 'elle'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const DAY = 86400000;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const YM = /^\d{4}-\d{2}$/;
const MAX_ITEMS = 200;

const parseJson = (raw, fallback) => { try { return JSON.parse(raw); } catch { return fallback; } };
const ymd = ms => new Date(ms).toISOString().slice(0, 10);
const ms = d => Date.parse(d + 'T00:00:00Z');
const addDays = (d, n) => ymd(ms(d) + n * DAY);
// Kayıtlardaki zaman damgası UTC (…Z) ya da saat dilimsiz yerel saat olabilir; gün Türkiye saatine (UTC+3) göre alınır
export function dayOf(v) {
  const s = String(v || '');
  if (!s) return '';
  if (/(Z|[+-]\d{2}:\d{2})$/.test(s)) { const t = Date.parse(s); return Number.isFinite(t) ? ymd(t + 3 * 3600000) : ''; }
  return YMD.test(s.slice(0, 10)) ? s.slice(0, 10) : '';
}
export function mondayOf(d) {
  const t = ms(d);
  const wd = (new Date(t).getUTCDay() + 6) % 7; // pazartesi = 0
  return ymd(t - wd * DAY);
}
function cleanWeek(v) {
  const s = String(v || '');
  if (!YMD.test(s) || !Number.isFinite(ms(s))) throw badRequest('Hafta tarihi geçersiz (YYYY-AA-GG).');
  return mondayOf(s);
}
function cleanMonth(v) {
  const s = String(v || '');
  if (!YM.test(s) || Number(s.slice(5)) < 1 || Number(s.slice(5)) > 12) throw badRequest('Ay geçersiz (YYYY-AA).');
  return s;
}
const dm = d => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
export function weekLabel(ws) {
  const we = addDays(ws, 6);
  const y = we.slice(0, 4);
  return ws.slice(5, 7) === we.slice(5, 7) ? `${Number(ws.slice(8))}–${dm(we)} ${y}` : `${dm(ws)} – ${dm(we)} ${y}`;
}
export const monthLabel = m => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
// Ayın haftaları: perşembesi o ayda olan pazartesiler (her hafta tek bir aya düşer)
export function weeksOfMonth(m) {
  const first = `${m}-01`;
  let ws = mondayOf(first);
  if (addDays(ws, 3).slice(0, 7) !== m) ws = addDays(ws, 7);
  const out = [];
  while (addDays(ws, 3).slice(0, 7) === m) { out.push(ws); ws = addDays(ws, 7); }
  return out;
}
const fmtNum = n => Number(n).toLocaleString('tr-TR');

function cleanItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = text(raw.title, { max: 200 });
  if (!title) return null;
  const source = SOURCES.includes(raw.source) ? raw.source : 'elle';
  const ref = source === 'sistem' ? text(raw.ref, { max: 100 }) : '';
  if (source === 'sistem' && !ref) return null;
  const date = YMD.test(String(raw.date || '')) ? String(raw.date) : '';
  return {
    id: source === 'sistem' ? ref : (text(raw.id, { max: 60 }) || newId()),
    source, ...(ref ? { ref } : {}),
    cat: Object.hasOwn(BULLETIN_CATS, raw.cat) ? raw.cat : 'diger',
    title, text: text(raw.text, { max: 1000 }), date, value: text(raw.value, { max: 40 }),
    include: raw.include !== false
  };
}
const sameAsAuto = (it, a) => ['cat', 'title', 'text', 'date', 'value'].every(k => String(it[k] || '') === String(a[k] || ''));

export function createBulletinService({ db, brands = null, shared = null }) {
  // --- Sistemden toplama ---
  function collect(brandId, ws) {
    const we = addDays(ws, 6);
    const lo = addDays(ws, -1); const hi = addDays(we, 2); // kaba aralık; kesin gün Türkiye saatine göre süzülür
    const inWeek = v => { const d = dayOf(v); return d >= ws && d <= we ? d : ''; };
    const items = [];
    const stats = { contents: 0, posts: 0, reels: 0, tasks: 0, workItems: 0, guideItems: 0, ideas: 0 };

    // Kılavuzun "Bu hafta neler yaptık?" özeti ve tamamlanan gündem / yapılacak maddeleri
    const guides = db.prepare('SELECT id, title, agenda, todos, done_summary, updated_at FROM brand_guides WHERE brand_id = ? AND week_start = ?').all(brandId, ws);
    for (const g of guides) {
      const sum = String(g.done_summary || '').trim();
      if (sum) items.push({ ref: `ozet:${g.id}`, cat: 'basari', title: 'Haftanın özeti', text: sum.slice(0, 1000), date: '', value: '' });
    }

    const pq = (sql, ...args) => db.prepare(sql).all(...args);
    const done = DONE_STATUSES.map(() => '?').join(', ');
    const metrics = {};
    for (const c of pq(`SELECT id, title, type, status, completed_at, scheduled_at, updated_at, metrics, published_url FROM contents WHERE brand_id = ? AND status IN (${done})
      AND COALESCE(completed_at, scheduled_at, updated_at) >= ? AND COALESCE(completed_at, scheduled_at, updated_at) < ? ORDER BY COALESCE(completed_at, scheduled_at, updated_at)`, brandId, ...DONE_STATUSES, lo, hi)) {
      const d = inWeek(c.completed_at || c.scheduled_at || c.updated_at);
      if (!d) continue;
      stats.contents++;
      items.push({ ref: `icerik:${c.id}`, cat: 'icerik', title: c.title, text: [CONTENT_TYPES[c.type] || '', c.status === 'yayinlandi' ? 'yayınlandı' : 'tamamlandı'].filter(Boolean).join(' · '), date: d, value: '' });
      const m = parseJson(c.metrics || 'null', null);
      if (m && typeof m === 'object') for (const k of ['reach', 'views', 'likes', 'follows']) if (Number(m[k]) > 0) metrics[k] = (metrics[k] || 0) + Number(m[k]);
    }

    for (const t of pq(`SELECT id, title, description, completed_at FROM tasks WHERE brand_id = ? AND status = 'tamamlandi' AND completed_at >= ? AND completed_at < ? ORDER BY completed_at`, brandId, lo, hi)) {
      const d = inWeek(t.completed_at);
      if (!d) continue;
      stats.tasks++;
      items.push({ ref: `gorev:${t.id}`, cat: 'gorev', title: t.title, text: String(t.description || '').slice(0, 300), date: d, value: '' });
    }

    for (const w of pq(`SELECT i.id, i.action, i.problem, i.done_at, l.title AS list FROM work_items i JOIN work_lists l ON l.id = i.list_id
      WHERE i.brand_id = ? AND i.status = 'tamamlandi' AND i.done_at >= ? AND i.done_at < ? ORDER BY i.done_at`, brandId, lo, hi)) {
      const d = inWeek(w.done_at);
      if (!d) continue;
      stats.workItems++;
      items.push({ ref: `is:${w.id}`, cat: 'gorev', title: w.action, text: w.list ? `İş listesi: ${w.list}` : '', date: d, value: '' });
    }

    // Kılavuzdaki tamamlanan maddeler (iş listesinden aktarılanlar yukarıda zaten sayıldı)
    for (const g of guides) {
      for (const [kind, label] of [['agenda', 'Gündem'], ['todos', 'Yapılacak']]) {
        for (const it of parseJson(g[kind] || '[]', [])) {
          if (!it || !it.done || it.ref || !String(it.text || '').trim()) continue;
          stats.guideItems++;
          items.push({ ref: `kilavuz:${g.id}:${it.id}`, cat: 'gorev', title: String(it.text).slice(0, 200), text: `Haftalık kılavuz · ${label}`, date: '', value: '' });
        }
      }
    }

    const count = (sql, ...a) => pq(sql, ...a).filter(r => inWeek(r.created_at)).length;
    stats.posts = count('SELECT created_at FROM posts WHERE brand_id = ? AND archived = 0 AND created_at >= ? AND created_at < ?', brandId, lo, hi);
    stats.reels = count('SELECT created_at FROM reels WHERE brand_id = ? AND created_at >= ? AND created_at < ?', brandId, lo, hi);
    stats.ideas = count('SELECT created_at FROM ideas WHERE brand_id = ? AND created_at >= ? AND created_at < ?', brandId, lo, hi);

    // Rakamlar: yalnız sıfırdan büyük olanlar
    const nums = [
      ['rakam:icerik', 'Tamamlanan / yayınlanan içerik', stats.contents],
      ['rakam:is', 'Tamamlanan iş', stats.tasks + stats.workItems + stats.guideItems],
      ['rakam:tasarim', 'Hazırlanan tasarım', stats.posts],
      ['rakam:reels', 'Hazırlanan Reels senaryosu', stats.reels],
      ['rakam:fikir', 'Yeni içerik fikri', stats.ideas],
      ['rakam:erisim', 'Toplam erişim', metrics.reach || 0],
      ['rakam:izlenme', 'Toplam izlenme', metrics.views || 0],
      ['rakam:begeni', 'Toplam beğeni', metrics.likes || 0],
      ['rakam:takipci', 'Yeni takipçi', metrics.follows || 0]
    ];
    for (const [ref, title, n] of nums) if (n > 0) items.push({ ref, cat: 'rakam', title, text: '', date: '', value: fmtNum(n) });

    // Gelecek haftanın planı: takvimde o haftaya yerleşmiş, henüz tamamlanmamış içerikler
    const nws = addDays(ws, 7); const nwe = addDays(ws, 13);
    for (const c of pq(`SELECT id, title, type, scheduled_at FROM contents WHERE brand_id = ? AND status NOT IN (${done}) AND scheduled_at >= ? AND scheduled_at < ? ORDER BY scheduled_at`, brandId, ...DONE_STATUSES, addDays(nws, -1), addDays(nwe, 2))) {
      const d = dayOf(c.scheduled_at);
      if (!(d >= nws && d <= nwe)) continue;
      items.push({ ref: `plan:${c.id}`, cat: 'plan', title: c.title, text: CONTENT_TYPES[c.type] || '', date: d, value: '' });
    }
    return { items: items.map(i => Object.assign({ source: 'sistem', id: i.ref }, i)), stats };
  }

  // --- Kayıt + sistem maddelerinin birleşimi ---
  const row = (brandId, ws) => db.prepare('SELECT * FROM bulletin_digests WHERE brand_id = ? AND week_start = ?').get(brandId, ws);

  function merged(brandId, ws) {
    const { items: auto, stats } = collect(brandId, ws);
    const r = row(brandId, ws);
    const saved = r ? parseJson(r.items, []) : null;
    const dismissed = new Set(r ? parseJson(r.dismissed, []) : []);
    const autoBy = new Map(auto.map(a => [a.ref, a]));
    const out = [];
    const seen = new Set();
    if (saved) {
      for (const s of saved) {
        if (!s || typeof s !== 'object') continue;
        if (s.source === 'sistem') {
          if (seen.has(s.ref)) continue;
          seen.add(s.ref);
          const a = autoBy.get(s.ref);
          // Düzenlenmemiş sistem maddesi kaynağıyla güncel kalır; kaynağı kalmadıysa düşer. Düzenlenmiş madde korunur.
          if (s.edited) out.push(Object.assign({}, s, { gone: !a }));
          else if (a) out.push(Object.assign({}, a, { include: s.include !== false, edited: false }));
        } else out.push(Object.assign({}, s, { edited: false }));
      }
    }
    for (const a of auto) if (!seen.has(a.ref) && !dismissed.has(a.ref)) out.push(Object.assign({}, a, { include: true, edited: false, fresh: Boolean(saved) }));
    return {
      weekStart: ws, weekEnd: addDays(ws, 6), label: weekLabel(ws),
      title: r ? r.title : '', note: r ? r.note : '',
      items: out, stats, dismissedCount: dismissed.size, saved: Boolean(r), updatedAt: r ? r.updated_at : null
    };
  }

  function week(brandId, weekStart) { return merged(brandId, cleanWeek(weekStart)); }

  function saveWeek(brandId, weekStart, body = {}) {
    const ws = cleanWeek(weekStart);
    if (body.items !== undefined && !Array.isArray(body.items)) throw badRequest('Maddeler liste olmalı.');
    const cur = merged(brandId, ws);
    const r = row(brandId, ws);
    const { items: auto } = collect(brandId, ws);
    const autoBy = new Map(auto.map(a => [a.ref, a]));
    const prevBy = new Map(cur.items.map(i => [i.id, i]));
    let items;
    if (Array.isArray(body.items)) {
      const ids = new Set();
      items = [];
      for (const raw of body.items.slice(0, MAX_ITEMS)) {
        const it = cleanItem(raw);
        if (!it || ids.has(it.id)) continue;
        ids.add(it.id);
        if (it.source === 'sistem') {
          const a = autoBy.get(it.ref);
          const prev = prevBy.get(it.id);
          if (!a && !(prev && prev.edited)) continue; // kaynağı kalmamış, düzenlenmemiş sistem maddesi
          it.edited = a ? !sameAsAuto(it, a) : true;
        }
        items.push(it);
      }
    } else items = cur.items.map(i => { const o = Object.assign({}, i); delete o.gone; delete o.fresh; return o; });
    // Listeden çıkarılan sistem maddeleri bir daha otomatik eklenmez ("geri getir" ile döner)
    const keep = new Set(items.filter(i => i.source === 'sistem').map(i => i.ref));
    let dismissed = new Set(r && !body.restore ? parseJson(r.dismissed, []) : []);
    if (Array.isArray(body.items)) for (const i of cur.items) if (i.source === 'sistem' && !keep.has(i.ref) && autoBy.has(i.ref)) dismissed.add(i.ref);
    if (body.restore) dismissed = new Set();
    dismissed = [...dismissed].filter(ref => !keep.has(ref)).slice(-1000);
    const title = body.title !== undefined ? text(body.title, { field: 'Başlık', max: 140 }) : (r ? r.title : '');
    const note = body.note !== undefined ? text(body.note, { field: 'Not', max: 4000 }) : (r ? r.note : '');
    const ts = now();
    if (r) db.prepare('UPDATE bulletin_digests SET title = ?, note = ?, items = ?, dismissed = ?, updated_at = ? WHERE id = ?').run(title, note, JSON.stringify(items), JSON.stringify(dismissed), ts, r.id);
    else db.prepare('INSERT INTO bulletin_digests (id, brand_id, week_start, title, note, items, dismissed, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(newId(), brandId, ws, title, note, JSON.stringify(items), JSON.stringify(dismissed), ts, ts);
    if (brands && brands.logActivity) brands.logActivity(brandId, 'bulletin.saved', `Bülten dökümü kaydedildi: ${weekLabel(ws)}`);
    return merged(brandId, ws);
  }

  function month(brandId, m) {
    const mm = cleanMonth(m);
    const weeks = weeksOfMonth(mm).map(ws => merged(brandId, ws));
    const stats = {};
    for (const w of weeks) for (const [k, v] of Object.entries(w.stats)) stats[k] = (stats[k] || 0) + v;
    return { month: mm, label: monthLabel(mm), weeks, stats };
  }

  // --- Bülten tasarımına aktarma ---
  // Dönemin bültene girecek maddeleri: öne çıkanlar, rakamlar (sistem rakamları haftalar boyunca toplanır), plan
  function digestFor(brandId, period, key) {
    let weeks; let label; let title = ''; let isMonth = false; let end;
    if (period === 'ay') {
      const mo = month(brandId, key);
      weeks = mo.weeks; label = mo.label; isMonth = true; end = weeks.length ? weeks[weeks.length - 1].weekEnd : `${mo.month}-28`;
      title = (weeks.find(w => w.title) || {}).title || '';
    } else {
      const w = week(brandId, key);
      weeks = [w]; label = w.label; title = w.title; end = w.weekEnd;
    }
    const all = weeks.flatMap(w => w.items.filter(i => i.include !== false));
    const highlights = all.filter(i => !['rakam', 'plan'].includes(i.cat));
    // Haber / başarı / etkinlik / diğer önce, sonra içerik ve işler; her grupta kullanıcının sırası korunur
    const rank = c => (['icerik', 'gorev'].includes(c) ? 1 : 0);
    highlights.sort((a, b) => rank(a.cat) - rank(b.cat));
    const nums = new Map();
    for (const i of all.filter(x => x.cat === 'rakam')) {
      const k = i.source === 'sistem' && !i.edited ? i.ref : `${i.id}`;
      const n = Number(String(i.value).replace(/\./g, '').replace(',', '.'));
      const prev = nums.get(k);
      if (prev && prev.sum != null && Number.isFinite(n)) { prev.sum += n; prev.value = fmtNum(prev.sum); } else nums.set(k, Object.assign({}, i, { sum: i.source === 'sistem' && !i.edited && Number.isFinite(n) ? n : null }));
    }
    const seenPlan = new Set();
    const plans = all.filter(i => i.cat === 'plan' && (!isMonth || !i.date || i.date > end) && !seenPlan.has(i.id) && seenPlan.add(i.id));
    const notes = weeks.map(w => w.note).filter(Boolean).join('\n\n');
    return { period: isMonth ? 'ay' : 'hafta', key, label, title, highlights, numbers: [...nums.values()], plans, notes, end };
  }

  const cut = (s, n) => { const t = String(s || '').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
  // Şablon katmanlarının kimlikleri "xx-alan" ya da "xx-alan-2" biçiminde: alan adına göre doldurulur
  function fillPlan(d, tid) {
    const upLabel = d.label.toLocaleUpperCase('tr-TR');
    const isMonth = d.period === 'ay';
    const nextMonth = isMonth ? MONTHS[Number(d.key.slice(5)) % 12] : '';
    const h = d.highlights; const nums = d.numbers; const plans = d.plans;
    const f = {};
    const set = (k, v) => { if (v) f[k] = v; };
    const issue = isMonth ? `AYLIK BÜLTEN · ${upLabel}` : 'HAFTALIK BÜLTEN';
    const shortDate = isMonth ? d.label : d.label.replace(/ \d{4}$/, ''); // dar kutular için yılsız hafta
    if (tid === 'hazir-bulten-aylik' || tid === 'hazir-bulten-duyuru') {
      set('issue', issue); set('date', upLabel);
      set('cover', d.title || `${isMonth ? MONTHS[Number(d.key.slice(5)) - 1] + ' ayında' : 'Bu hafta'} *neler* yaptık?`);
      if (h[0]) { set('f1t', cut(h[0].title, 70)); set('f1a', cut(h[0].text, 260)); set('tocd1', cut(h[0].title, 60)); set('toc1', cut(h[0].title, 40)); }
      if (h.length > 1) set('f1b', cut(`Ayrıca bu ${isMonth ? 'ay' : 'hafta'}:\n${h.slice(1, 6).map(i => '• ' + cut(i.title, 50)).join('\n')}`, 320));
      if (nums.length) set('tocd2', cut(nums.slice(0, 3).map(n => `${n.value} ${n.title.toLocaleLowerCase('tr-TR')}`).join(' · '), 70));
      if (nums.length) set('st', `Bu ${isMonth ? 'ay' : 'hafta'} *rakamlarla*`);
      nums.slice(0, 3).forEach((n, i) => { set(`s${i + 1}v`, cut(n.value, 8)); set(`s${i + 1}l`, cut(n.title, 60)); });
      if (plans.length) {
        set('nt', isMonth ? `${nextMonth} ayında *sırada* neler var?` : 'Gelecek hafta *sırada* neler var?');
        set('nb', cut(plans.slice(0, 4).map(p => '• ' + cut(p.title, 50)).join('\n'), 220));
        set('tocd4', cut(plans.slice(0, 2).map(p => p.title).join(', '), 70));
      }
      // Duyuru: üç satırlık içindekiler
      if (tid === 'hazir-bulten-duyuru') { set('date', shortDate.toLocaleUpperCase('tr-TR')); h.slice(0, 3).forEach((i, k) => set(`toc${k + 1}`, cut(i.title, 40))); }
    } else if (tid === 'hazir-bulten-haftalik') {
      set('date', upLabel);
      set('cover', d.title || `${isMonth ? 'Ayın' : 'Haftanın'} *özeti*`);
      h.slice(0, 3).forEach((i, k) => set(`h${k + 1}`, cut(i.title, 44)));
      if (nums[0]) set('h4', cut(`${isMonth ? 'Ayın' : 'Haftanın'} rakamı: ${nums[0].value}`, 44));
      h.slice(0, 2).forEach((i, k) => { set(`n${k + 1}t`, cut(i.title, 80)); set(`n${k + 1}b`, cut(i.text, 240)); });
      if (nums[0]) { set('rv', cut(nums[0].value, 8)); set('rl', cut(nums[0].title, 90)); set('rs', `Dönem: ${d.label}`); }
      if (plans.length) set('cb', cut(`Sırada: ${plans.slice(0, 3).map(p => p.title).join(', ')}`, 110));
    } else if (tid === 'hazir-bulten-ferah-aylik') {
      set('issue', issue); set('date', shortDate);
      set('cover', d.title || `Bu ${isMonth ? 'ay' : 'hafta'} *birlikte* neler başardık?`);
      if (h[0]) { set('n1t', cut(h[0].title, 70)); set('n1b', cut([h[0].text, h.length > 1 ? `Ayrıca: ${h.slice(1, 4).map(i => i.title).join(', ')}` : ''].filter(Boolean).join('\n'), 240)); }
      set('st', `Bu ${isMonth ? 'ay' : 'hafta'} *rakamlarla*`);
      nums.slice(0, 4).forEach((n, i) => { set(`s${i + 1}v`, cut(n.value, 7)); set(`s${i + 1}l`, cut(n.title, 50)); });
      if (plans.length) {
        set('et', isMonth ? `${nextMonth} ayında *bizi* neler bekliyor?` : 'Gelecek hafta *bizi* neler bekliyor?');
        plans.slice(0, 4).forEach((p, i) => {
          if (p.date) { set(`e${i + 1}d`, p.date.slice(8)); set(`e${i + 1}m`, MONTHS[Number(p.date.slice(5, 7)) - 1].slice(0, 3).toLocaleUpperCase('tr-TR')); }
          set(`e${i + 1}t`, cut(p.title, 40)); set(`e${i + 1}w`, cut(p.text, 50));
        });
      }
    }
    return f;
  }
  const FILLABLE = ['hazir-bulten-aylik', 'hazir-bulten-haftalik', 'hazir-bulten-ferah-aylik', 'hazir-bulten-duyuru'];

  function caption(d) {
    const lines = [d.title ? d.title.replace(/\*/g, '') : `${d.label} bülteni`, ''];
    if (d.highlights.length) lines.push('Öne çıkanlar:', ...d.highlights.slice(0, 8).map(i => `• ${i.title}`), '');
    if (d.numbers.length) lines.push('Rakamlarla:', ...d.numbers.slice(0, 5).map(n => `• ${n.value} ${n.title.toLocaleLowerCase('tr-TR')}`), '');
    if (d.plans.length) lines.push('Sırada:', ...d.plans.slice(0, 4).map(p => `• ${p.title}`));
    return lines.join('\n').trim().slice(0, 2200);
  }

  function toPost(brandId, body = {}) {
    if (!shared) throw badRequest('Şablon servisi yok.');
    const period = oneOf(body.period || 'hafta', ['hafta', 'ay'], 'Dönem');
    const tid = oneOf(body.templateId, FILLABLE, 'Bülten şablonu');
    const d = digestFor(brandId, period, body.key);
    const f = fillPlan(d, tid);
    const post = shared.use(brandId, tid, { title: `Bülten · ${d.label}` });
    const pr = db.prepare('SELECT data FROM posts WHERE id = ? AND brand_id = ?').get(post.id, brandId);
    const data = parseJson(pr.data, {});
    let filled = 0;
    const used = new Set();
    for (const s of data.slides || []) for (const l of s.layers || []) {
      if (l.type !== 'text') continue;
      const m = /^[a-z]{2}-([a-z0-9]+)(?:-\d+)?$/.exec(String(l.id || ''));
      if (!m || !f[m[1]]) continue;
      l.text = f[m[1]];
      filled++; used.add(m[1]);
    }
    // Satır grupları (rakam kartları, etkinlik satırları): dökümden en az biri dolduysa doldurulamayanlar tümüyle çıkar,
    // şablonun örnek rakamları / etkinlikleri gerçek veriyle karışmasın
    const ROW = /^[a-z]{2}-([se])(\d)[a-z]$/;
    const filledRows = { s: new Set(), e: new Set() };
    for (const k of used) { const m = /^([se])(\d)[a-z]$/.exec(k); if (m) filledRows[m[1]].add(m[2]); }
    let removed = 0;
    for (const s of data.slides || []) {
      const before = (s.layers || []).length;
      s.layers = (s.layers || []).filter(l => { const m = ROW.exec(String(l.id || '')); return !(m && filledRows[m[1]].size && !filledRows[m[1]].has(m[2])); });
      removed += before - s.layers.length;
    }
    data.caption = caption(d);
    data.bulletin = { period: d.period, key: d.key, label: d.label };
    db.prepare('UPDATE posts SET data = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(data), now(), post.id);
    if (brands && brands.logActivity) brands.logActivity(brandId, 'post.created', `Bülten dökümünden tasarım açıldı: ${d.label}`);
    return { post, filled, slots: used.size, removed, counts: { highlights: d.highlights.length, numbers: d.numbers.length, plans: d.plans.length } };
  }

  return { week, saveWeek, month, digestFor, toPost, collect: (brandId, ws) => collect(brandId, cleanWeek(ws)) };
}
