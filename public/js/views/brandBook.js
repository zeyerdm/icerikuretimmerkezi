// İki sayfa aynı belge motorunu kullanır:
// - Kimlik kılavuzu (#/m/<id>/kimlik/kilavuz): müşteriye sunulan marka kimliği belgesi (PDF / metin)
// - Haftalık kılavuz (#/m/<id>/haftalik): her hafta için ayrı toplantı kılavuzu; seçilebilir bölümler,
//   tik atılabilir gündem, yapılacaklar, haftanın içerik sayıları, toplantı notları, editlenen videolar.
import { api } from '../api.js';
import { esc, icon, toast, loadFonts, pageHead, emptyState, openModal } from '../ui.js';
import { ownerText, renderWorkLists } from './workLists.js';
import { renderBulletin } from './bulletin.js';
import { state } from '../app.js';
import { prepareSlide, slideBlob } from '../postCanvas.js';
import { downloadBlob, safeName } from '../titlePng.js';
import { brandNotes, NOTE_KINDS } from './brandNotes.js';
import { identityHead } from './identity.js';
import { bindShots, shotThumbs, shotAddButton, markShotTarget } from '../shots.js';

const CHANNEL_GUIDE = {
  instagram: { kinds: ['carousel', 'post', 'reels', 'story'], how: 'Kaydırmalı eğitici postlar (5-7 sayfa: kanca, gelişme, kapanış), 20-40 saniyelik Reels, günlük hikâyeler. Açıklamalar uzun ve değer katar; 5 alakalı hashtag.' },
  tiktok: { kinds: ['reels'], how: 'Dikey, ilk 1-2 saniyede kanca atan, 15-40 saniyelik kısa videolar; trend sesler ve hızlı kurgu.' },
  youtube: { kinds: ['video', 'reels'], how: 'Uzun anlatımlı videolar ve Shorts; okunaklı, merak uyandıran kapak görselleri ve açıklayıcı başlıklar.' },
  linkedin: { kinds: ['post', 'carousel', 'yazi'], how: 'Uzmanlığı gösteren, bilgi ve deneyim paylaşan postlar ve PDF carousel; daha resmî ama samimi bir dil.' },
  facebook: { kinds: ['post', 'video', 'reels'], how: 'Topluluk odaklı paylaşımlar, duyurular ve kısa videolar.' },
  x: { kinds: ['post', 'yazi'], how: 'Kısa, güncel ve tartışma başlatan paylaşımlar; zincir (thread) anlatımlar.' },
  blog: { kinds: ['yazi'], how: 'Arama motoru için uzun, bilgi veren yazılar; sosyal medyadaki içeriklerin ayrıntılı hâli.' }
};

const KIND_MAP = {
  post: { content: ['post', 'reklam', 'grafik'], post: ['post', 'reklam', 'grafik'] },
  carousel: { content: ['carousel', 'linkedin_belge'], post: ['carousel', 'linkedin'] },
  story: { content: ['story'], post: ['story'] },
  reels: { content: ['reels'], post: ['kapak'] },
  video: { content: ['youtube'], post: ['youtube'] },
  yazi: { content: ['linkedin'], post: [] }
};

const SECTION_META = [
  { key: 'weeklySummary', label: 'Bu hafta yapılanlar ve içerik sayıları', desc: 'Haftalık post/reels/görev sayıları ve düzenlenebilir özet' },
  { key: 'agenda', label: 'Toplantı gündem maddeleri', desc: 'Konuşulacakları ekle, toplantıda tik at' },
  { key: 'todos', label: 'Yapılacaklar listesi', desc: 'Görev ekle, tik at veya marka görevlerinden çek' },
  { key: 'notes', label: 'Toplantı notları', desc: 'Toplantı notları tut veya marka notlarından aktar' },
  { key: 'videos', label: 'Editlenen videolar', desc: 'Videoları yükle, toplantıda izlet; her videoya not ve karar ekle' },
  { key: 'posts', label: 'Haftanın postları', desc: 'Post stüdyosundan seç ya da görsel yükle; her posta not ve karar ekle' },
  { key: 'linkedin', label: 'LinkedIn paylaşımları', desc: 'LinkedIn bölümünden veya sistem dışından eklenen paylaşımlar' },
  { key: 'identity', brandLevel: true, label: 'Marka kimliği ve ses', desc: 'Logo, renk paleti, yazı tipleri, ses ve dil' },
  { key: 'social', brandLevel: true, label: 'Sosyal medya planı ve örnekler', desc: 'Kanallar, içerik başlıkları ve tasarım örnekleri' },
  { key: 'reels', brandLevel: true, label: 'Reels senaryo örnekleri', desc: 'Kayıtlı Reels sahne planları' }
];

const DEFAULT_SECTIONS = {
  weeklySummary: true, agenda: true, todos: true, notes: true, videos: true, posts: true, linkedin: true,
  identity: false, social: false, reels: false
};
const DEFAULT_ORDER = ['weeklySummary', 'agenda', 'todos', 'notes', 'videos', 'posts', 'linkedin'];

const dateTr = iso => (iso ? new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const clip = (t, n) => { const v = String(t || '').replace(/\s+/g, ' ').trim(); return v.length > n ? v.slice(0, n - 1).trimEnd() + '…' : v; };
const has = v => (Array.isArray(v) ? v.length > 0 : Boolean(v && String(v).trim()));
const optLabel = (questions, key, v) => {
  const q = (questions || []).find(x => x.key === key);
  if (!q || v == null || v === '') return '';
  return Array.isArray(v) ? v.map(x => q.options[x] || x).join(', ') : (q.options ? q.options[v] || v : v);
};

function currentWeekRange() {
  const now = new Date();
  const day = (now.getDay() + 6) % 7; // Pazartesi = 0
  const mon = new Date(now); mon.setDate(now.getDate() - day);
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
  const iso = d => d.toISOString().slice(0, 10);
  const f = d => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  return { start: iso(mon), end: iso(sun), label: `${f(mon)} – ${f(sun)} ${sun.getFullYear()}` };
}

function formatRangeLabel(start, end) {
  if (!start && !end) return '';
  if (start && end) {
    const a = new Date(start + 'T12:00:00');
    const b = new Date(end + 'T12:00:00');
    if (!Number.isNaN(a.getTime()) && !Number.isNaN(b.getTime())) {
      return `${a.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} – ${b.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}`;
    }
  }
  return start || end;
}

function inRange(isoStr, start, end) {
  if (!isoStr) return false;
  const d = String(isoStr).slice(0, 10);
  if (start && d < start) return false;
  if (end && d > end) return false;
  return true;
}

function computeWeeklyStats(data, guide) {
  const start = guide.weekStart || '';
  const end = guide.weekEnd || '';
  const contents = (data.contents || []).filter(c => inRange(c.scheduledAt || c.updatedAt || c.createdAt, start, end));
  const posts = (data.allPosts || []).filter(p => inRange(p.updatedAt || p.createdAt, start, end));
  const tasksDone = (data.tasks || []).filter(t => t.status === 'yapildi' && inRange(t.updatedAt || t.createdAt, start, end));
  const ideas = (data.ideas || []).filter(i => inRange(i.createdAt, start, end));

  const postCount = contents.filter(c => ['post', 'carousel', 'story', 'reklam', 'grafik', 'linkedin', 'linkedin_belge'].includes(c.type)).length || posts.length;
  const reelsCount = contents.filter(c => ['reels', 'youtube'].includes(c.type)).length;
  return {
    contents,
    postCount,
    reelsCount,
    designCount: posts.length,
    tasksDoneCount: tasksDone.length,
    ideasCount: ideas.length
  };
}

async function collect(brand) {
  const [d, posts, prompts, ideas, contents, notes, tasks, guidesRes, profile, workLists] = await Promise.all([
    api.brandSetup(brand.id),
    api.posts(brand.id).then(r => r.posts).catch(() => []),
    api.prompts(brand.id, { kind: 'reels' }).then(r => r.prompts).catch(() => []),
    api.ideas(brand.id, '?status=hepsi').then(r => r.ideas).catch(() => []),
    api.contents({ brandId: brand.id, limit: 300 }).then(r => r.contents).catch(() => []),
    brandNotes(brand.id).catch(() => ({ yonetici: [], 'marka-sahibi': [] })),
    api.tasks({ brandId: brand.id }).then(r => r.tasks || []).catch(() => []),
    api.brandGuides(brand.id).then(r => r.guides || []).catch(() => []),
    api.settings().then(r => r.profile || {}).catch(() => ({})),
    api.workLists(brand.id).then(r => Promise.all((r.lists || []).map(l => api.workList(brand.id, l.id).then(x => x.list)))).catch(() => [])
  ]);
  const worked = contents.filter(c => c.scheduledAt || c.caption).sort((a, b) => (Number(b.done) - Number(a.done)) || String(b.scheduledAt || b.updatedAt).localeCompare(String(a.scheduledAt || a.updatedAt)));
  const activePosts = posts.filter(p => !p.archived && p.data && (p.data.slides || []).length);
  return { d, allPosts: activePosts, posts: activePosts.slice(0, 24), reels: prompts.filter(p => p.plan).slice(0, 3), ideas, contents: worked, notes, tasks, guides: guidesRes, profile, workLists };
}

function pillarsOf(ideas) {
  const by = new Map();
  for (const i of ideas) { if (!by.has(i.categoryLabel)) by.set(i.categoryLabel, []); by.get(i.categoryLabel).push(i); }
  return [...by.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 5)
    .map(([name, xs]) => ({ name, count: xs.length, examples: xs.sort((a, b) => (b.favorite - a.favorite)).slice(0, 3).map(x => x.title) }));
}

function channelsOf(d) {
  const kinds = d.setup.contentKinds || [];
  return (d.setup.channels || []).map(ch => {
    const g = CHANNEL_GUIDE[ch] || { kinds: [], how: '' };
    const k = g.kinds.filter(x => kinds.includes(x));
    const ids = k.length ? k : g.kinds;
    return { id: ch, name: d.options.channels[ch] || ch, ids, kinds: ids.map(x => d.options.contentKinds[x] || x), how: g.how };
  });
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2, 10));

export function renderBrandBook(view, brand) { return renderBook(view, brand, 'classic'); }
export function renderWeeklyGuides(view, brand, sub = null) { return renderBook(view, brand, 'weekly', sub); }

// Kart ve araç çubuğundaki ikincil işlemler: tek "Diğer" menüsünde (Sil en altta, kırmızı)
const moreMenu = (items, label = 'Diğer işlemler') => `<details class="bb-more no-print"><summary class="btn btn-sm" aria-label="${esc(label)}" title="${esc(label)}">⋯</summary><div class="bb-menu" role="menu">${items.join('')}</div></details>`;

// Video / post geri bildirimi: karar seçenekleri
const DECISIONS = [['onay', 'Onaylandı'], ['duzelt', 'Düzeltilecek'], ['paylasma', 'Paylaşılmayacak']];
const decisionLabel = k => (DECISIONS.find(d => d[0] === k) || [null, ''])[1];
const WHO_KEY = 'zv.bb.who';
const lastWho = () => { try { return localStorage.getItem(WHO_KEY) || ''; } catch { return ''; } };
const fbDate = iso => (iso ? new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }) : '');

// Sol: medya, sağ: başlık, karar ve toplantı notları
function reviewCard(item, kind, media, presentMode) {
  const key = `${kind}:${esc(item.id)}`;
  return `
    <article class="bb-review" data-review="${key}">
      <div class="bb-review-media">${media}</div>
      <div class="bb-review-panel">
        <div class="bb-review-head">
          <div><b>${esc(item.title)}</b>${item.note ? `<p>${esc(item.note)}</p>` : ''}</div>
          ${!presentMode ? `<div class="bb-review-tools no-print">
            <button type="button" class="btn btn-sm btn-ghost icon-btn" data-bb-rv-rename="${key}" title="Başlığı değiştir" aria-label="Başlığı değiştir">${icon('edit')}</button>
            <button type="button" class="btn btn-sm btn-ghost icon-btn" data-bb-rv-del="${key}" title="Kaldır" aria-label="${esc(item.title)} kaldır">${icon('trash')}</button>
          </div>` : ''}
        </div>
        <div class="bb-decision" role="group" aria-label="Karar">
          ${DECISIONS.map(([k, l]) => `<button type="button" class="bb-dec bb-dec-${k}${item.decision === k ? ' active' : ''}" aria-pressed="${item.decision === k}" data-bb-rv-dec="${key}:${k}">${l}</button>`).join('')}
        </div>
        <div class="bb-fb">
          <p class="bb-fb-h">Notlar${item.feedback.length ? ` (${item.feedback.length})` : ''}</p>
          ${item.feedback.length ? `<ul class="bb-fb-list">${item.feedback.map(f => `
            <li><span class="bb-fb-text">${esc(f.text)}</span><small>${f.who ? esc(f.who) + ' · ' : ''}${esc(fbDate(f.createdAt))}</small>
              ${!presentMode ? `<button type="button" class="bb-edit no-print" data-bb-fb-edit="${key}:${esc(f.id)}" title="Notu düzenle" aria-label="Notu düzenle">${icon('edit')}</button>` : ''}
              <button type="button" class="bb-del no-print" data-bb-fb-del="${key}:${esc(f.id)}" title="Notu sil" aria-label="Notu sil">✕</button></li>`).join('')}</ul>`
            : '<p class="muted bb-fb-empty">Henüz not yok. Ör. “Bu güzel olmuş, bunun gibi olsun” ya da “Bunu paylaşmayalım”.</p>'}
          <form class="bb-fb-form no-print" data-bb-fb-form="${key}">
            <input class="input" name="text" required maxlength="600" placeholder="Not ekle…" aria-label="Not">
            <input class="input" name="who" maxlength="60" placeholder="Kim?" aria-label="Notu yazan" value="${esc(lastWho())}">
            <button type="submit" class="btn btn-sm btn-primary">${icon('plus')}Ekle</button>
          </form>
        </div>
      </div>
    </article>`;
}

async function renderBook(view, brand, mode, sub = null) {
  const weeklyMode = mode === 'weekly';
  view.innerHTML = `<p class="muted">${weeklyMode ? 'Haftalık kılavuz' : 'Kimlik kılavuzu'} hazırlanıyor…</p>`;
  let data;
  try { data = await collect(brand); } catch (err) { view.innerHTML = `<div class="notice"><div>${esc(err.message)}</div></div>`; return; }

  let guides = data.guides || [];
  let selectedId = !weeklyMode ? 'classic'
    : sub === 'gecmis' ? 'history'
      : sub === 'is-listeleri' || sub === 'worklists' ? 'worklists'
        : sub && sub.startsWith('worklists:') ? sub
          : sub === 'bulten' || sub === 'bulletin' ? 'bulletin'
            : (sub && guides.some(x => x.id === sub) ? sub : (guides[0]?.id || 'history'));
  let presentMode = false;
  let showCreateModal = false;
  let showSectionsEditor = false;
  let historyFilter = 'hepsi';
  let historyQuery = '';

  const currentGuide = () => guides.find(g => g.id === selectedId) || null;

  async function saveGuidePatch(gid, patch, silent = false) {
    try {
      const res = await api.updateBrandGuide(brand.id, gid, patch);
      guides = guides.map(g => (g.id === gid ? res.guide : g));
      if (!silent) toast('Kılavuz güncellendi.', 'ok', 1800);
      return res.guide;
    } catch (err) {
      toast(err.message, 'error');
      return null;
    }
  }

  // Gündem / yapılacak maddelerine ekran görüntüsü
  if (weeklyMode) {
    const putGuide = guide => { guides = guides.map(g => (g.id === guide.id ? guide : g)); render(); markShotTarget(); };
    bindShots(view, {
      upload: async (itemId, file) => { const g = currentGuide(); if (g) putGuide((await api.addGuideItemShot(brand.id, g.id, itemId, file)).guide); },
      remove: async (itemId, sid) => { const g = currentGuide(); if (g) putGuide((await api.deleteGuideItemShot(brand.id, g.id, itemId, sid)).guide); },
      ocr: async (itemId, sid) => { const g = currentGuide(); if (!g) return { text: '' }; const r = await api.guideItemShotOcr(brand.id, g.id, itemId, sid); putGuide(r.guide); return r; }
    });
  }

  // İş listesinden gelen madde haftada tiklenince listedeki maddenin durumu da güncellenir
  function syncWorkItem(item, done) {
    if (!item || !item.ref) return;
    api.updateWorkItem(brand.id, item.ref, { status: done ? 'tamamlandi' : 'yapilacak' })
      .then(({ item: w }) => { for (const l of data.workLists || []) l.items = l.items.map(i => (i.id === w.id ? w : i)); })
      .catch(() => {});
  }

  function render() {
    const { d, posts, reels, notes, profile } = data;
    const b = d.brand;
    const idt = d.identity || {};
    const book = d.book || {};
    const mem = d.memory || { banned: [], preferred: [], facts: [] };
    const q = d.questions || [];
    const colors = [['Ana renk', b.colors.primary], ...(b.colors.secondary || []).map((c, i) => [`İkincil renk ${i + 1}`, c]), ...(b.colors.backgrounds || []).map((c, i) => [`Zemin ${i + 1}`, c]), ['Başlık yazısı', b.colors.heading], ['Gövde yazısı', b.colors.body]].filter(([, c]) => has(c));
    const channels = channelsOf(d);
    const pillars = pillarsOf(data.ideas);
    const pools = b.textPools || { cta: [], closing: [], speech: [] };
    const facts = (mem.facts || []).filter(f => !f.status || f.status === 'onayli');
    const fact = cat => facts.filter(f => f.category === cat);
    const hasMascot = d.setup.hasMascot || has(idt.mascotName) || has(book.name);
    const today = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

    const usedPosts = new Set();
    const examples = channels.map(c => {
      const pk = c.ids.flatMap(x => (KIND_MAP[x] || {}).post || []);
      const ck = c.ids.flatMap(x => (KIND_MAP[x] || {}).content || []);
      const ps = posts.filter(p => pk.includes(p.kind)).slice(0, 3);
      ps.forEach(p => usedPosts.add(p));
      return { name: c.name, posts: ps, contents: data.contents.filter(x => ck.includes(x.type)).slice(0, 4) };
    }).filter(x => x.posts.length || x.contents.length);
    const shownPosts = channels.length ? [...usedPosts] : posts.slice(0, 6);
    const postIdx = p => posts.indexOf(p);
    const thumb = p => `<figure><img data-bb-post="${postIdx(p)}" alt="${esc(p.title)}"><figcaption><b>${esc(p.title)}</b>${esc(p.kindLabel)} · ${(p.data.slides || []).length} sayfa</figcaption></figure>`;
    const contentItem = c => `<li><div class="bb-ci-head"><b>${esc(c.title)}</b><span>${esc(c.typeLabel)}${c.scheduledAt ? ' · ' + esc(dateTr(c.scheduledAt)) : ''} · ${esc(c.statusLabel)}</span></div>${c.caption ? `<p>${esc(clip(c.caption, 220))}</p>` : ''}${c.hashtags.length ? `<p class="bb-tags">${esc(c.hashtags.slice(0, 5).join(' '))}</p>` : ''}</li>`;
    const noteCount = Object.values(notes).reduce((a, x) => a + x.length, 0);
    const hashtags = [...new Set(reels.flatMap(r => (r.plan.hashtags || [])))].slice(0, 12);

    const row = (k, v) => (has(v) ? `<div class="bb-row"><dt>${esc(k)}</dt><dd>${Array.isArray(v) ? esc(v.join(', ')) : esc(v)}</dd></div>` : '');
    let n = 0;
    const S = (title, inner, secKey = '') => {
      if (!inner || !inner.trim()) return '';
      n++;
      const tools = isWeekly && secKey && !presentMode ? `
        <span class="bb-sec-tools no-print">
          <button type="button" class="bb-sec-mv" data-bb-sec-up="${esc(secKey)}" title="Yukarı taşı" aria-label="Yukarı taşı">↑</button>
          <button type="button" class="bb-sec-mv" data-bb-sec-down="${esc(secKey)}" title="Aşağı taşı" aria-label="Aşağı taşı">↓</button>
          <button type="button" class="bb-sec-rm" data-bb-sec-hide="${esc(secKey)}" title="Bu bölümü kılavuzdan çıkar">Çıkar</button>
        </span>` : '';
      return `<section class="bb-sec"><h2><span>${String(n).padStart(2, '0')}</span>${esc(title)}${tools}</h2>${inner}</section>`;
    };

    const g = currentGuide();
    const isWeekly = Boolean(g);
    const secEnabled = key => (isWeekly ? Boolean(g.sections?.[key]) : ['identity', 'social', 'reels'].includes(key));
    const stats = isWeekly ? computeWeeklyStats(data, g) : null;
    const agendaDone = isWeekly ? g.agenda.filter(x => x.done).length : 0;
    const todosDone = isWeekly ? g.todos.filter(x => x.done).length : 0;

    // Haftalık oluşturma modalı / paneli
    const wk = currentWeekRange();
    const nextNum = guides.length + 1;
    const carryCount = guides[0] ? guides[0].agenda.filter(x => !x.done).length + guides[0].todos.filter(x => !x.done).length : 0;
    const createModalHtml = showCreateModal ? `
      <div class="bb-modal-backdrop no-print" data-bb-modal-bg>
        <div class="bb-modal" role="dialog" aria-modal="true" aria-label="Yeni hafta başlat">
          <div class="bb-modal-head">
            <h3>Yeni hafta başlat</h3>
            <button type="button" class="btn btn-sm btn-ghost icon-btn" data-bb-close-modal aria-label="Kapat">${icon('x')}</button>
          </div>
          <form class="bb-create-form" data-bb-create-form>
            <div class="bb-form-grid">
              <label>Kılavuz başlığı
                <input class="input" type="text" name="title" value="${esc(`${nextNum}. Hafta Kılavuzu`)}" required maxlength="140">
              </label>
              <label>Başlangıç tarihi
                <input class="input" type="date" name="weekStart" value="${esc(wk.start)}">
              </label>
              <label>Bitiş tarihi
                <input class="input" type="date" name="weekEnd" value="${esc(wk.end)}">
              </label>
            </div>
            <div class="bb-sec-pick">
              <p class="bb-pick-title">Bu kılavuzda hangileri olsun?</p>
              <div class="bb-pick-grid">
                ${SECTION_META.filter(s => !s.brandLevel).map(s => `
                  <label class="bb-pick-item">
                    <input type="checkbox" name="sec_${s.key}" ${DEFAULT_SECTIONS[s.key] ? 'checked' : ''}>
                    <span><b>${esc(s.label)}</b><small>${esc(s.desc)}</small></span>
                  </label>
                `).join('')}
              </div>
              <p class="bb-pick-title bb-pick-sub">Her hafta aynı kalan marka bilgileri <small class="muted">(yalnız gerektiğinde aç; kapak logosu her zaman görünür)</small></p>
              <div class="bb-pick-grid">
                ${SECTION_META.filter(s => s.brandLevel).map(s => `
                  <label class="bb-pick-item">
                    <input type="checkbox" name="sec_${s.key}">
                    <span><b>${esc(s.label)}</b><small>${esc(s.desc)}</small></span>
                  </label>
                `).join('')}
              </div>
            </div>
            ${guides.length ? `
              <label class="check bb-carry">
                <input type="checkbox" name="carryOver">
                <span>Önceki haftadan (<b>${esc(guides[0].title)}</b>) tamamlanmayan ${carryCount} maddeyi bu haftaya taşı <small class="muted">(işaretlemezsen yeni hafta boş başlar; eski hafta Geçmiş haftalar'da olduğu gibi kalır)</small></span>
              </label>
            ` : ''}
            <div class="bb-modal-foot">
              <button type="button" class="btn" data-bb-close-modal>Vazgeç</button>
              <button type="submit" class="btn btn-primary">${icon('plus')}Haftayı başlat</button>
            </div>
          </form>
        </div>
      </div>` : '';

    // Bölüm seçici çekmecesi
    const sectionsDrawerHtml = isWeekly && showSectionsEditor && !presentMode ? `
      <div class="bb-drawer no-print">
        <div class="bb-drawer-head">
          <b>Bu kılavuzda görünen bölümler</b>
          <button type="button" class="btn btn-sm" data-bb-toggle-sections>Tamam</button>
        </div>
        <div class="bb-pick-grid">
          ${SECTION_META.map(s => `
            <label class="bb-pick-item">
              <input type="checkbox" data-bb-sec-toggle="${s.key}" ${g.sections?.[s.key] ? 'checked' : ''}>
              <span><b>${esc(s.label)}</b><small>${esc(s.desc)}</small></span>
            </label>
          `).join('')}
        </div>
      </div>` : '';

    // Haftalık sayfada 4 sekme: Bu hafta, Geçmiş haftalar, İş listeleri, Bülten dökümü.
    const latest = guides[0] || null;
    const onWorklists = selectedId === 'worklists' || String(selectedId).startsWith('worklists:');
    const onBulletin = selectedId === 'bulletin';
    const onHistory = selectedId === 'history' || (g && latest && g.id !== latest.id);
    const onCurrent = !onHistory && !onWorklists && !onBulletin;
    const tabsHtml = weeklyMode ? `
      <nav class="tabs bb-week-tabs no-print" aria-label="Haftalar">
        <button type="button" class="${onCurrent ? 'active' : ''}" ${onCurrent ? 'aria-current="page"' : ''} data-bb-select="${esc(latest ? latest.id : 'history')}">Bu hafta</button>
        <button type="button" class="${onHistory ? 'active' : ''}" ${onHistory ? 'aria-current="page"' : ''} data-bb-select="history">Geçmiş haftalar (${guides.length})</button>
        <button type="button" class="${onWorklists ? 'active' : ''}" ${onWorklists ? 'aria-current="page"' : ''} data-bb-select="worklists">İş listeleri</button>
        <button type="button" class="${onBulletin ? 'active' : ''}" ${onBulletin ? 'aria-current="page"' : ''} data-bb-select="bulletin">Bülten dökümü</button>
      </nav>
      ${g && latest && g.id !== latest.id ? `<p class="bb-back no-print"><button type="button" class="link" data-bb-select="history">${icon('back')}Geçmiş haftalara dön</button></p>` : ''}` : '';
    const headHtml = weeklyMode
      ? pageHead({
        title: 'Haftalık kılavuz',
        desc: `${esc(b.name)} için her haftanın toplantı kılavuzu: gündem, yapılacaklar, haftanın içerikleri, notlar ve editlenen videolar.`,
        actions: `<button type="button" class="btn btn-primary" data-bb-open-create>${icon('plus')}Yeni hafta başlat</button>`
      })
      : identityHead(brand, 'kilavuz', 'Müşteriye sunulacak marka kimliği kılavuzu. Eksik bölümler Marka kimliğinde doldurulunca burada kendiliğinden görünür.');

    // Haftalık bölümler
    const weeklySummaryHtml = isWeekly && secEnabled('weeklySummary') ? S('Bu hafta neler yaptık?', `
      <div class="bb-stats">
        <div class="bb-stat"><b>${stats.postCount}</b><span>Post / Carousel</span></div>
        <div class="bb-stat"><b>${stats.reelsCount}</b><span>Reels / Video</span></div>
        <div class="bb-stat"><b>${stats.designCount}</b><span>Tasarım çalışması</span></div>
        <div class="bb-stat"><b>${stats.tasksDoneCount}</b><span>Tamamlanan görev</span></div>
        <div class="bb-stat"><b>${stats.ideasCount}</b><span>Yeni fikir</span></div>
      </div>
      ${stats.contents.length ? `
        <h3>Bu haftaki içerikler (${stats.contents.length})</h3>
        <ul class="bb-contents">${stats.contents.slice(0, 12).map(contentItem).join('')}</ul>
      ` : `<p class="muted small">Seçili tarih aralığında (${esc(g.weekLabel || 'bu hafta')}) takvimde kayıtlı içerik bulunamadı.</p>`}
      ${presentMode
        ? (g.doneSummary ? `<h3>Haftalık değerlendirme</h3><p class="bb-lead bb-pre">${esc(g.doneSummary)}</p>` : '')
        : `<div class="bb-edit-block no-print">
             <label class="bb-field-label">Haftalık özet & öne çıkanlar (düzenlenebilir)
               <textarea class="bb-textarea" rows="3" data-bb-done-summary placeholder="Bu hafta müşteriye anlatacağın özet, öne çıkan gelişmeler...">${esc(g.doneSummary || '')}</textarea>
             </label>
             <button type="button" class="btn btn-sm" data-bb-save-summary>Özeti kaydet</button>
           </div>`
      }
    `, 'weeklySummary') : '';

    const agendaHtml = isWeekly && secEnabled('agenda') ? S('Toplantı gündem maddeleri', `
      <div class="bb-progress-row">
        <span>${agendaDone} / ${g.agenda.length} madde konuşuldu</span>
        ${!presentMode && g.agenda.some(x => x.carried) ? `<button type="button" class="link no-print" data-bb-clear-carried="agenda">Geçen haftadan gelenleri kaldır</button>` : ''}
        ${g.agenda.length ? `<div class="bb-progress"><i style="width:${Math.round((agendaDone / g.agenda.length) * 100)}%"></i></div>` : ''}
      </div>
      ${g.agenda.length ? `
        <ul class="bb-checklist">
          ${g.agenda.map((item, idx) => `
            <li class="${item.done ? 'is-done' : ''}" data-shot-key="${esc(item.id)}">
              <label class="bb-chk-main">
                <input type="checkbox" data-bb-agenda-chk="${idx}" ${item.done ? 'checked' : ''} ${presentMode ? 'disabled' : ''}>
                <span>${esc(item.text)}</span>${item.carried ? '<em class="bb-carried">geçen haftadan</em>' : ''}
              </label>
              ${item.note ? `<p class="bb-chk-note">${esc(item.note)}</p>` : ''}
              ${shotThumbs(item.shots, { canEdit: !presentMode })}
              ${!presentMode ? `${shotAddButton()}<button type="button" class="bb-edit no-print" data-bb-agenda-edit="${idx}" title="Düzenle" aria-label="Düzenle">${icon('edit')}</button><button type="button" class="bb-del no-print" data-bb-agenda-del="${idx}" title="Sil" aria-label="Sil">✕</button>` : ''}
            </li>
          `).join('')}
        </ul>
      ` : '<p class="muted">Henüz gündem maddesi eklenmedi.</p>'}
      ${!presentMode ? `
        <form class="bb-inline-add no-print" data-bb-add-agenda>
          <input class="input" type="text" name="text" placeholder="Yeni gündem maddesi…" aria-label="Gündem maddesi" required maxlength="350">
          <input class="input" type="text" name="note" placeholder="Kısa not (isteğe bağlı)" aria-label="Kısa not" maxlength="400">
          <button type="submit" class="btn btn-sm btn-primary">${icon('plus')}Ekle</button>
          <button type="button" class="btn btn-sm" data-bb-paste-agenda title="Numaralı gündemi tek seferde ekle">${icon('copy')}Toplu yapıştır</button>
        </form>
      ` : ''}
    `, 'agenda') : '';

    const todosHtml = isWeekly && secEnabled('todos') ? S('Yapılacaklar listesi', `
      <div class="bb-progress-row">
        <span>${todosDone} / ${g.todos.length} tamamlandı</span>
        ${!presentMode && g.todos.some(x => x.carried) ? `<button type="button" class="link no-print" data-bb-clear-carried="todos">Geçen haftadan gelenleri kaldır</button>` : ''}
        ${!presentMode ? `<div class="row no-print"><button type="button" class="btn btn-sm" data-bb-pull-worklists>İş listelerinden çek</button><button type="button" class="btn btn-sm" data-bb-pull-tasks>Marka görevlerinden çek</button></div>` : ''}
      </div>
      ${g.todos.length ? `
        <ul class="bb-checklist">
          ${g.todos.map((item, idx) => `
            <li class="${item.done ? 'is-done' : ''}" data-shot-key="${esc(item.id)}">
              <label class="bb-chk-main">
                <input type="checkbox" data-bb-todo-chk="${idx}" ${item.done ? 'checked' : ''} ${presentMode ? 'disabled' : ''}>
                <span>${esc(item.text)}</span>${item.carried ? '<em class="bb-carried">geçen haftadan</em>' : ''}
                ${item.owner ? `<em class="bb-owner">${esc(item.owner)}</em>` : ''}
              </label>
              ${shotThumbs(item.shots, { canEdit: !presentMode })}
              ${!presentMode ? `${shotAddButton()}<button type="button" class="bb-edit no-print" data-bb-todo-edit="${idx}" title="Düzenle" aria-label="Düzenle">${icon('edit')}</button><button type="button" class="bb-del no-print" data-bb-todo-del="${idx}" title="Sil" aria-label="Sil">✕</button>` : ''}
            </li>
          `).join('')}
        </ul>
      ` : '<p class="muted">Henüz yapılacak madde eklenmedi.</p>'}
      ${!presentMode ? `
        <form class="bb-inline-add no-print" data-bb-add-todo>
          <input class="input" type="text" name="text" placeholder="Yeni yapılacak…" aria-label="Yapılacak" required maxlength="350">
          <input class="input" type="text" name="owner" placeholder="Sorumlu (ör. Zeynep)" aria-label="Sorumlu" maxlength="60">
          <button type="submit" class="btn btn-sm btn-primary">${icon('plus')}Ekle</button>
        </form>
      ` : ''}
    `, 'todos') : '';

    const worklistsHtml = '';

    const notesHtml = isWeekly && secEnabled('notes') ? S('Toplantı notları', `
      ${presentMode
        ? (g.notes ? `<p class="bb-lead bb-pre">${esc(g.notes)}</p>` : '<p class="muted">Toplantı notu yok.</p>')
        : `<div class="bb-edit-block no-print">
             <div class="bb-notes-tools">
               <button type="button" class="btn btn-sm" data-bb-pull-notes>Takvim / marka notlarından aktar (${noteCount})</button>
             </div>
             <textarea class="bb-textarea" rows="5" data-bb-meeting-notes placeholder="Toplantıda alınan kararlar, müşteri geri bildirimleri, bir sonraki hafta için notlar...">${esc(g.notes || '')}</textarea>
             <button type="button" class="btn btn-sm" data-bb-save-notes>Notları kaydet</button>
           </div>`
      }
    `, 'notes') : '';

    const videosHtml = isWeekly && secEnabled('videos') ? S('Editlenen videolar', `
      ${g.videos.length ? `<div class="bb-reviews">${g.videos.map(v => reviewCard(v, 'videos', `<video controls preload="metadata" src="${esc(v.url)}"></video>`, presentMode)).join('')}</div>`
        : '<p class="muted">Bu kılavuza henüz video eklenmedi.</p>'}
      ${!presentMode ? `
        <form class="bb-video-upload no-print" data-bb-upload-video>
          <input class="input" type="text" name="title" placeholder="Video başlığı (ör. Reels kurgu v2)" aria-label="Video başlığı" maxlength="120">
          <input class="input" type="text" name="note" placeholder="Kısa açıklama / izletme notu" aria-label="Video notu" maxlength="300">
          <input type="file" name="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm" required>
          <button type="submit" class="btn btn-sm btn-primary">${icon('plus')}Videoyu ekle</button>
        </form>
      ` : ''}
    `, 'videos') : '';

    const allPosts = data.allPosts || [];
    const postMedia = item => {
      if (item.url) return /^video\//.test(item.mime || '') ? `<video controls preload="metadata" src="${esc(item.url)}"></video>` : `<img src="${esc(item.url)}" alt="${esc(item.title)}" loading="lazy">`;
      return allPosts.some(p => p.id === item.postId) ? `<img data-bb-apost="${esc(item.postId)}" alt="${esc(item.title)}">` : '<div class="bb-review-missing">Bu tasarım Post stüdyosundan silinmiş.</div>';
    };
    const addable = allPosts.filter(p => !g?.posts?.some(x => x.postId === p.id));
    const postsHtml = isWeekly && secEnabled('posts') ? S('Haftanın postları', `
      ${g.posts.length ? `<div class="bb-reviews">${g.posts.map(pt => reviewCard(pt, 'posts', postMedia(pt), presentMode)).join('')}</div>`
        : '<p class="muted">Bu haftaya henüz post eklenmedi. Post stüdyosundaki bir tasarımı seç ya da görselini yükle.</p>'}
      ${!presentMode ? `
        <div class="bb-post-add no-print">
          <form class="bb-post-pick" data-bb-add-post>
            <select class="select" name="postId" aria-label="Post stüdyosundan tasarım" ${addable.length ? '' : 'disabled'}>
              ${addable.length ? addable.map(p => `<option value="${esc(p.id)}">${esc(clip(p.title, 70))} · ${esc(p.kindLabel)}</option>`).join('') : '<option>Post stüdyosunda eklenecek tasarım yok</option>'}
            </select>
            <button type="submit" class="btn btn-sm btn-primary" ${addable.length ? '' : 'disabled'}>${icon('plus')}Stüdyodan ekle</button>
          </form>
          <form class="bb-post-upload" data-bb-upload-post>
            <input class="input" type="text" name="title" placeholder="Post başlığı" aria-label="Post başlığı" maxlength="120">
            <input type="file" name="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm" required aria-label="Post görseli">
            <button type="submit" class="btn btn-sm">${icon('upload')}Görsel yükle</button>
          </form>
        </div>
      ` : ''}
    `, 'posts') : '';

    // Klasik marka kimliği bölümleri (hem klasik görünümde hem haftalık kılavuzda seçiliyse görünür)
    const linkedinList = (g && Array.isArray(g.linkedinPosts)) ? g.linkedinPosts : [];
    const linkedinHtml = isWeekly && secEnabled('linkedin') ? S('LinkedIn paylaşımları', `
      ${linkedinList.length ? `<div class="bb-li-list">${linkedinList.map(lp => `
        <article class="bb-li-card">
          <div class="bb-li-head">
            <div>
              <b>${esc(lp.title)}</b>
              <span class="xsmall muted">${[lp.statusLabel, lp.scheduledAt ? dateTr(lp.scheduledAt) : ''].filter(Boolean).join(' · ')}</span>
            </div>
            ${!presentMode ? `<div class="bb-li-tools no-print"><button type="button" class="btn btn-sm btn-ghost" data-bb-li-edit="${esc(lp.id)}" title="Düzenle">Düzenle</button><button type="button" class="btn btn-sm btn-ghost" data-bb-li-del="${esc(lp.id)}" title="Kılavuzdan kaldır">Kaldır</button></div>` : ''}
          </div>
          ${lp.text ? `<p class="bb-pre bb-li-text">${esc(lp.text)}</p>` : ''}
          ${(lp.hashtags || []).length ? `<p class="bb-tags">${esc(lp.hashtags.join(' '))}</p>` : ''}
        </article>`).join('')}</div>`
        : '<p class="muted">Bu haftaya henüz LinkedIn paylaşımı eklenmedi.</p>'}
      ${!presentMode ? `
        <form class="bb-li-manual no-print" data-bb-add-li-manual>
          <p class="bb-pick-title" style="margin:0">Sistem dışı LinkedIn paylaşımı ekle</p>
          <div class="bb-li-manual-row">
            <input class="input" type="text" name="title" placeholder="Paylaşım başlığı / konusu…" required maxlength="200">
            <input class="input" type="date" name="date" title="Paylaşım tarihi">
          </div>
          <textarea class="textarea" name="text" rows="2" placeholder="Paylaşım metni veya kısa özeti (isteğe bağlı)…" maxlength="10000"></textarea>
          <div class="bb-li-manual-row">
            <input class="input" type="text" name="hashtags" placeholder="Etiketler (ör. #LegalTech #Zanvas)" maxlength="300">
            <button type="submit" class="btn btn-sm btn-primary">${icon('plus')}Paylaşımı ekle</button>
          </div>
        </form>` : ''}
    `, 'linkedin') : '';

    const identityHtml = secEnabled('identity') ? `
      ${S('Marka', `<dl>${row('Marka adı', b.name)}${row('Sektör', b.sector)}${row('Slogan', b.slogan)}</dl>
        ${has(b.description) ? `<p class="bb-lead">${esc(b.description)}</p>` : ''}
        ${fact('hikaye').map(f => `<h3>${esc(f.title)}</h3><p>${esc(f.content)}</p>`).join('')}
        ${fact('urun').length ? `<h3>Ürün ve hizmetler</h3>${fact('urun').map(f => `<p><b>${esc(f.title)}:</b> ${esc(f.content)}</p>`).join('')}` : ''}`)}
      ${S('Kitle ve hedefler', `<dl>${row('Hedef kitle', b.audience)}${row('İçerik hedefleri', b.goals)}${row('Aylık içerik hedefi', b.monthlyGoal ? `${b.monthlyGoal} içerik` : '')}${row('Rakipler ve referans markalar', b.competitors)}</dl>`)}
      ${S('Ses ve dil', `<dl>${row('Marka karakteri', b.character)}${row('İletişim dili', b.tone)}</dl>
        ${has(mem.preferred) ? `<h3>Kullandığımız ifadeler</h3><ul class="bb-chips">${mem.preferred.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${has(mem.banned) ? `<h3>Kullanmadığımız kelimeler</h3><ul class="bb-chips bb-no">${mem.banned.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`)}
      ${S('Görsel kimlik', `${d.logo ? `<h3>Logo</h3><div class="bb-logo-box"><img src="${esc(d.logo.url)}" alt="${esc(b.name)} logosu"><div class="bb-logo-dark"><img src="${esc(d.logo.url)}" alt=""></div></div>` : ''}
        ${colors.length ? `<h3>Renk paleti</h3><div class="bb-colors">${colors.map(([k, c]) => `<figure><span style="background:${esc(c)}"></span><figcaption><b>${esc(k)}</b>${esc(String(c).toUpperCase())}</figcaption></figure>`).join('')}</div>` : ''}
        ${has(b.fonts.heading) || has(b.fonts.body) ? `<h3>Yazı tipleri</h3><div class="bb-fonts">${has(b.fonts.heading) ? `<div><small>Başlık · ${esc(b.fonts.heading)}</small><p style="font-family:'${esc(b.fonts.heading)}';font-weight:800;font-size:28px">Aa Bb Çç Ğğ Şş 123</p></div>` : ''}${has(b.fonts.body) ? `<div><small>Gövde · ${esc(b.fonts.body)}</small><p style="font-family:'${esc(b.fonts.body)}';font-size:16px">Markanın sesi her paylaşımda aynı kalır. Okunaklı, sade ve tutarlı.</p></div>` : ''}</div>` : ''}
        <dl>${row('Görsel stil', optLabel(q, 'visualStyle', idt.visualStyle))}${row('Işık', optLabel(q, 'lighting', idt.lighting))}${row('Kamera dili', optLabel(q, 'camera', idt.camera))}${row('His', optLabel(q, 'mood', idt.mood))}${row('Mekânlar', idt.places || [])}${row('Görsellerdeki insanlar', idt.people)}${row('Görsellerde asla olmasın', idt.avoid || [])}${row('Ürün fotoğrafı', optLabel(q, 'productStyle', idt.productStyle))}${row('YouTube kapağı', optLabel(q, 'thumbStyle', idt.thumbStyle))}</dl>`)}
      ${hasMascot ? S('Maskot', `<dl>${row('Adı', idt.mascotName || book.name)}${row('Görünüş', idt.mascotLook)}${row('Kişilik', book.personality)}${row('Kıyafet', book.outfit)}${row('Nasıl konuşur', idt.mascotVoice)}${row('Nasıl hareket eder', idt.mascotMoves)}${row('Asla yapmaz', idt.mascotNever || (book.never || []))}</dl>
        ${has(book.speech) ? `<h3>Konuşma örnekleri</h3><ul class="bb-quotes">${book.speech.map(x => `<li>“${esc(x)}”</li>`).join('')}</ul>` : ''}
        ${d.mascots.length ? `<div class="bb-poses">${d.mascots.map(a => `<figure><img src="${esc(a.url)}" alt="${esc(a.label || 'Maskot pozu')}"><figcaption>${esc(a.label || '')}</figcaption></figure>`).join('')}</div>` : ''}`) : ''}
    ` : '';

    const socialHtml = secEnabled('social') ? `
      ${S('Sosyal medya planı', `${channels.length ? `<div class="bb-channels">${channels.map(c => `<div class="bb-channel"><h3>${esc(c.name)}</h3><p class="bb-kinds">${esc(c.kinds.join(' · '))}</p><p>${esc(c.how)}</p></div>`).join('')}</div>` : '<p class="muted">Yönetilecek kanallar henüz seçilmedi.</p>'}
        ${pillars.length ? `<h3>İçerik başlıkları</h3><div class="bb-pillars">${pillars.map(p => `<div><b>${esc(p.name)}</b><ul>${p.examples.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div>` : ''}
        ${hashtags.length ? `<h3>Örnek hashtag'ler</h3><ul class="bb-chips">${hashtags.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${examples.map(x => `<div class="bb-example"><h3>${esc(x.name)} · örnek çalışmalar</h3>
          ${x.posts.length ? `<div class="bb-posts">${x.posts.map(thumb).join('')}</div>` : ''}
          ${x.contents.length ? `<ul class="bb-contents">${x.contents.map(contentItem).join('')}</ul>` : ''}</div>`).join('')}`)}
      ${!channels.length && shownPosts.length ? S('Tasarım örnekleri', `<div class="bb-posts">${shownPosts.map(thumb).join('')}</div>`) : ''}
    ` : '';

    const reelsHtml = secEnabled('reels') && reels.length ? S('Reels senaryo örnekleri', reels.map(r => `<div class="bb-reels"><h3>${esc(r.title)}</h3>
      ${has(r.plan.punchline) ? `<p class="bb-punch">Asıl espri: ${esc(r.plan.punchline)}</p>` : ''}
      <ol>${(r.plan.scenes || []).map((sc, i) => `<li><b>Sahne ${i + 1} · ${esc(String(sc.duration))} sn</b>${sc.line ? ` — “${esc(sc.line)}”` : ''}</li>`).join('')}</ol></div>`).join('')) : '';

    // Kimlik kılavuzunun metin çıktısı ekrandaki belgeyle aynı verileri kullanır (renkler, örnekler, hashtag'ler)
    mdArgs = { channels, pillars, colors, hashtags, today, examples, shownPosts };
    const coverTitle = isWeekly ? g.title : b.name;
    const coverKicker = isWeekly ? `${b.name} · Haftalık toplantı kılavuzu` : 'Marka kimliği kılavuzu';

    const customList = isWeekly && Array.isArray(g.customSections) ? g.customSections : [];
    const secMap = {
      weeklySummary: weeklySummaryHtml,
      agenda: agendaHtml,
      todos: todosHtml,
      notes: notesHtml,
      videos: videosHtml,
      posts: postsHtml,
      linkedin: linkedinHtml
    };
    for (const cs of customList) {
      secMap['custom:' + cs.id] = S(cs.title, `
        ${cs.body ? `<p class="bb-lead bb-pre">${esc(cs.body)}</p>` : '<p class="muted">İçerik yok.</p>'}
        ${!presentMode ? `<div class="no-print mt-2"><button type="button" class="btn btn-sm" data-bb-custom-edit="${esc(cs.id)}">${icon('edit')}Bölümü düzenle</button></div>` : ''}
      `, 'custom:' + cs.id);
    }
    const baseOrder = isWeekly
      ? [...new Set([...(Array.isArray(g.sectionOrder) ? g.sectionOrder : []), ...DEFAULT_ORDER, ...customList.map(c => 'custom:' + c.id)])]
      : DEFAULT_ORDER;
    const weeklyBlocks = baseOrder.map(k => secMap[k] || '').join('');

    const doc = `
      <article class="bb-doc" id="bb-doc" style="--bb-brand:${esc(b.colors.primary || '#5b55e6')};--bb-head:'${esc(b.fonts.heading || 'inherit')}';--bb-body:'${esc(b.fonts.body || 'inherit')}'">
        <header class="bb-cover">
          <div class="bb-maker"><img src="/img/logo.svg" alt="" class="bb-k-logo"><div><b>Zanvas</b><span>Markanın içerik atölyesi</span></div></div>
          ${d.logo ? `<img class="bb-logo" src="${esc(d.logo.url)}" alt="${esc(b.name)} logosu">` : ''}
          <p class="bb-kicker">${esc(coverKicker)}</p>
          <h1>${esc(coverTitle)}${isWeekly && !presentMode ? `<button type="button" class="btn btn-sm btn-ghost icon-btn bb-title-edit no-print" data-bb-edit-meta title="Başlığı ve tarihi düzenle" aria-label="Başlığı ve tarihi düzenle">${icon('edit')}</button>` : ''}</h1>
          ${isWeekly && g.weekLabel ? `<p class="bb-sector">${esc(g.weekLabel)}</p>` : ''}
          ${!isWeekly && has(b.slogan) ? `<p class="bb-slogan">“${esc(b.slogan)}”</p>` : ''}
          ${!isWeekly && has(b.sector) ? `<p class="bb-sector">${esc(b.sector)}</p>` : ''}
          <div class="bb-cover-foot">
            <dl class="bb-prep">${has(profile.managerName) ? `<div><dt>Hazırlayan</dt><dd>${esc(profile.managerName)}${has(profile.managerTitle) ? `<small>${esc(profile.managerTitle)}</small>` : ''}</dd></div>` : ''}<div><dt>Tarih</dt><dd class="bb-date">${esc(today)}</dd></div></dl>
          </div>
        </header>
        ${weeklyBlocks}
        ${isWeekly && (identityHtml || socialHtml || reelsHtml) && !presentMode ? `<div class="bb-brandlevel no-print">${icon('alert')}<span>Aşağıdaki marka bilgileri her hafta aynıdır; toplantıda tekrar konuşmayacaksan bu haftadan kaldır. Kapaktaki logo kalır.</span><button type="button" class="btn btn-sm" data-bb-hide-brandlevel>Bu haftadan kaldır</button></div>` : ''}
        ${identityHtml}
        ${socialHtml}
        ${reelsHtml}
        ${!isWeekly && (has(pools.cta) || has(pools.closing) || has(pools.speech)) ? S('Sabit metinler', `<dl>${row('Çağrı (CTA)', pools.cta)}${row('Kapanış cümleleri', pools.closing)}${row('Maskot konuşmaları', pools.speech)}</dl>`) : ''}
        ${!isWeekly && (fact('iletisim').length || fact('saat').length) ? S('İletişim', [...fact('iletisim'), ...fact('saat')].map(f => `<p><b>${esc(f.title)}:</b> ${esc(f.content)}</p>`).join('')) : ''}
        ${!isWeekly && noteCount ? `<div class="bb-notes-sec">${S('Yönetici notları', Object.keys(NOTE_KINDS).filter(k => notes[k].length).map(k => `<h3>${esc(NOTE_KINDS[k].label)}</h3><ul class="bb-notes">${notes[k].map(nt => `<li class="${nt.pinned ? 'done' : ''}"><span class="bb-nd">${esc(dateTr(nt.createdAt))}</span>${nt.pinned ? '<b class="bb-ok">✓ Yapıldı</b> ' : ''}${esc(nt.body)}</li>`).join('')}</ul>`).join(''))}</div>` : ''}
        <footer class="bb-foot">${esc(b.name)} · ${esc(coverTitle)} · ${esc(today)}</footer>
      </article>`;

    if (onWorklists || onBulletin) {
      view.innerHTML = `
        ${headHtml}
        ${tabsHtml}
        <div id="bb-sub-slot"></div>
        ${createModalHtml}
      `;
      const slot = view.querySelector('#bb-sub-slot');
      if (onWorklists) {
        const listId = String(selectedId).startsWith('worklists:') ? String(selectedId).slice('worklists:'.length) : null;
        renderWorkLists(slot, brand, listId, { embedded: true });
      } else {
        renderBulletin(slot, brand, { embedded: true });
      }
      return;
    }

    if (selectedId === 'history') {
      const qLower = historyQuery.trim().toLocaleLowerCase('tr-TR');
      const filtered = guides.filter(item => {
        if (historyFilter !== 'hepsi' && item.status !== historyFilter) return false;
        if (!qLower) return true;
        const hay = [item.title, item.weekLabel, item.doneSummary, item.notes, ...(item.agenda || []).map(x => x.text), ...(item.todos || []).map(x => x.text)].join(' ').toLocaleLowerCase('tr-TR');
        return hay.includes(qLower);
      });
      const historyHtml = `
        <section class="bb-history">
          <div class="bb-hist-bar">
            ${guides.length > 5 ? `<div class="seg bb-hist-filters" role="group" aria-label="Durum">
              <button type="button" class="${historyFilter === 'hepsi' ? 'active' : ''}" aria-pressed="${historyFilter === 'hepsi'}" data-bb-hist-filter="hepsi">Tümü (${guides.length})</button>
              <button type="button" class="${historyFilter === 'aktif' ? 'active' : ''}" aria-pressed="${historyFilter === 'aktif'}" data-bb-hist-filter="aktif">Aktif (${guides.filter(x => x.status !== 'tamamlandi').length})</button>
              <button type="button" class="${historyFilter === 'tamamlandi' ? 'active' : ''}" aria-pressed="${historyFilter === 'tamamlandi'}" data-bb-hist-filter="tamamlandi">Tamamlandı (${guides.filter(x => x.status === 'tamamlandi').length})</button>
            </div>` : ''}
            ${guides.length > 3 ? `<input type="search" class="input bb-hist-search" data-bb-hist-q value="${esc(historyQuery)}" placeholder="Hafta, gündem veya notlarda ara…" aria-label="Geçmiş haftalarda ara">` : ''}
          </div>
          ${filtered.length ? `
            <div class="bb-hist-grid">
              ${filtered.map(item => {
                const aDone = (item.agenda || []).filter(x => x.done).length;
                const aTot = (item.agenda || []).length;
                const tDone = (item.todos || []).filter(x => x.done).length;
                const tTot = (item.todos || []).length;
                const vTot = (item.videos || []).length;
                const preview = clip(item.doneSummary || item.notes || '', 150);
                const metrics = [aTot ? `Gündem <b>${aDone}/${aTot}</b>` : '', tTot ? `Yapılacak <b>${tDone}/${tTot}</b>` : '', vTot ? `Video <b>${vTot}</b>` : ''].filter(Boolean);
                return `
                  <article class="bb-hist-card ${item.status === 'tamamlandi' ? 'is-done' : ''}">
                    <div class="bb-hist-head">
                      <div>
                        <h3>${esc(item.weekLabel || dateTr(item.createdAt))}</h3>
                        <small>${esc(item.title)}</small>
                      </div>
                      <span class="tag ${item.status === 'tamamlandi' ? 'tag-done' : ''}">${item.status === 'tamamlandi' ? 'Tamamlandı' : 'Aktif'}</span>
                    </div>
                    ${metrics.length ? `<div class="bb-hist-metrics">${metrics.map(x => `<span>${x}</span>`).join('')}</div>` : '<p class="bb-hist-empty">Henüz gündem, yapılacak ya da video eklenmedi.</p>'}
                    ${preview ? `<p class="bb-hist-preview">${esc(preview)}</p>` : ''}
                    <div class="bb-hist-actions">
                      <button type="button" class="btn btn-sm btn-primary" data-bb-select="${esc(item.id)}">Aç</button>
                      ${moreMenu([
                        `<button type="button" role="menuitem" data-bb-open-present="${esc(item.id)}">${icon('expand')}Sunumda aç</button>`,
                        `<button type="button" role="menuitem" data-bb-md-id="${esc(item.id)}">${icon('download')}Metin olarak indir</button>`,
                        `<button type="button" role="menuitem" class="danger" data-bb-delete-id="${esc(item.id)}">${icon('trash')}Sil</button>`
                      ], `${item.title}: diğer işlemler`)}
                    </div>
                  </article>`;
              }).join('')}
            </div>
          ` : (guides.length ? '<p class="muted">Aramana uyan hafta bulunamadı.</p>' : '')}
        </section>`;

      const empty = !guides.length ? emptyState({ icon: 'tasks', title: 'Henüz haftalık kılavuz yok', text: 'Her haftanın müşteri toplantısı için gündemi, yapılacakları, haftanın içeriklerini ve editlenen videoları tek belgede topla.', action: `<button type="button" class="btn btn-primary" data-bb-open-create>${icon('plus')}İlk haftayı başlat</button>`, card: true }) : '';
      view.innerHTML = `
        ${headHtml}
        ${tabsHtml}
        ${empty || historyHtml}
        ${createModalHtml}
      `;
      return;
    }

    const toolbar = `
      <div class="bb-bar no-print">
        ${isWeekly ? `
          <span class="tag ${g.status === 'tamamlandi' ? 'tag-done' : ''}">${g.status === 'tamamlandi' ? 'Tamamlandı' : 'Aktif'}</span>
          <b class="bb-bar-title">${esc(g.weekLabel || g.title)}</b>
          <span class="grow"></span>
          <button type="button" class="btn btn-sm" data-bb-add-custom-section>${icon('plus')}Bölüm ekle</button>
          <button type="button" class="btn btn-sm ${presentMode ? 'btn-primary' : ''}" data-bb-present>${icon(presentMode ? 'edit' : 'expand')}${presentMode ? 'Düzenlemeye dön' : 'Sunum modu'}</button>
          <button type="button" class="btn btn-sm" data-bb-toggle-status>${icon('check')}${g.status === 'tamamlandi' ? 'Yeniden aç' : 'Haftayı tamamla'}</button>
          ${moreMenu([
            `<button type="button" role="menuitem" data-bb-toggle-sections>${icon('layers')}Bölümleri seç</button>`,
            `<button type="button" role="menuitem" data-bb-md>${icon('download')}Metin olarak indir</button>`,
            `<button type="button" role="menuitem" data-bb-pdf>${icon('download')}PDF olarak kaydet</button>`,
            `<button type="button" role="menuitem" class="danger" data-bb-delete-guide>${icon('trash')}Bu haftayı sil</button>`
          ])}
        ` : `
          <span class="grow"></span>
          ${noteCount ? '<label class="check small"><input type="checkbox" data-bb-notes checked> Yönetici notları belgede</label>' : ''}
          <button type="button" class="btn btn-sm" data-bb-md>${icon('download')}Metin olarak indir</button>
          <button type="button" class="btn btn-sm btn-primary" data-bb-pdf>${icon('download')}PDF olarak kaydet</button>`}
      </div>`;

    view.innerHTML = `
      ${headHtml}
      ${tabsHtml}
      ${toolbar}
      ${sectionsDrawerHtml}
      ${doc}
      ${createModalHtml}
    `;

    try { loadFonts([b.fonts.heading, b.fonts.body].filter(Boolean)); } catch { /* yedek */ }
    drawPostThumbs();
    if (secEnabled('social')) {
      const meta = state.meta.posts;
      shownPosts.forEach(async p => {
        try {
          const s = p.data.slides[0];
          await prepareSlide(s);
          const blob = await slideBlob(s, meta.formats[p.data.format]);
          if (blob) { const url = URL.createObjectURL(blob); view.querySelectorAll(`[data-bb-post="${postIdx(p)}"]`).forEach(img => { img.src = url; }); }
        } catch { /* önizleme çizilemezse boş kalır */ }
      });
    }
  }

  let withNotes = true;
  let mdArgs = null;
  const thumbCache = new Map();
  // Haftanın postları: Post stüdyosu tasarımlarının ilk sayfası küçük resim olarak çizilir
  function drawPostThumbs() {
    view.querySelectorAll('img[data-bb-apost]').forEach(async img => {
      const id = img.dataset.bbApost;
      try {
        if (!thumbCache.has(id)) {
          const p = (data.allPosts || []).find(x => x.id === id);
          if (!p) return;
          thumbCache.set(id, (async () => {
            const s = p.data.slides[0];
            await prepareSlide(s);
            const blob = await slideBlob(s, state.meta.posts.formats[p.data.format]);
            return blob ? URL.createObjectURL(blob) : '';
          })());
        }
        const url = await thumbCache.get(id);
        if (url) img.src = url;
      } catch { /* önizleme çizilemezse boş kalır */ }
    });
  }

  view.oninput = e => {
    if (e.target.matches('[data-bb-hist-q]')) {
      const pos = e.target.selectionStart;
      historyQuery = e.target.value;
      render();
      const el = view.querySelector('[data-bb-hist-q]');
      if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch { /* yok */ } }
    }
  };

  view.onchange = async e => {
    const t = e.target;
    if (t.matches('[data-bb-notes]')) {
      withNotes = t.checked;
      view.querySelector('#bb-doc')?.classList.toggle('bb-no-notes', !withNotes);
      return;
    }
    const g = currentGuide();
    if (!g) return;

    if (t.matches('[data-bb-sec-toggle]')) {
      const key = t.dataset.bbSecToggle;
      const next = { ...g.sections, [key]: t.checked };
      if (await saveGuidePatch(g.id, { sections: next }, true)) render();
      return;
    }
    if (t.matches('[data-bb-agenda-chk]')) {
      const idx = Number(t.dataset.bbAgendaChk);
      const next = g.agenda.map((x, i) => (i === idx ? { ...x, done: t.checked } : x));
      syncWorkItem(g.agenda[idx], t.checked);
      if (await saveGuidePatch(g.id, { agenda: next }, true)) render();
      return;
    }
    if (t.matches('[data-bb-todo-chk]')) {
      const idx = Number(t.dataset.bbTodoChk);
      const next = g.todos.map((x, i) => (i === idx ? { ...x, done: t.checked } : x));
      syncWorkItem(g.todos[idx], t.checked);
      if (await saveGuidePatch(g.id, { todos: next }, true)) render();
    }
  };

  view.onsubmit = async e => {
    const form = e.target;
    if (form.matches('[data-bb-create-form]')) {
      e.preventDefault();
      const fd = new FormData(form);
      const title = String(fd.get('title') || '').trim();
      const weekStart = String(fd.get('weekStart') || '');
      const weekEnd = String(fd.get('weekEnd') || '');
      const sections = {};
      for (const s of SECTION_META) sections[s.key] = fd.get(`sec_${s.key}`) === 'on';
      const carryOverFromId = fd.get('carryOver') === 'on' && guides[0] ? guides[0].id : null;
      try {
        const res = await api.createBrandGuide(brand.id, {
          title,
          weekStart,
          weekEnd,
          weekLabel: formatRangeLabel(weekStart, weekEnd),
          sections,
          carryOverFromId
        });
        guides = [res.guide, ...guides];
        selectedId = res.guide.id;
        showCreateModal = false;
        toast('Yeni haftalık kılavuz oluşturuldu.', 'ok');
        render();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    const g = currentGuide();
    if (!g) return;

    if (form.matches('[data-bb-add-agenda]')) {
      e.preventDefault();
      const fd = new FormData(form);
      const txt = String(fd.get('text') || '').trim();
      const note = String(fd.get('note') || '').trim();
      if (!txt) return;
      const next = [...g.agenda, { id: uid(), text: txt, note, done: false }];
      if (await saveGuidePatch(g.id, { agenda: next })) render();
      return;
    }

    if (form.matches('[data-bb-add-todo]')) {
      e.preventDefault();
      const fd = new FormData(form);
      const txt = String(fd.get('text') || '').trim();
      const owner = String(fd.get('owner') || '').trim();
      if (!txt) return;
      const next = [...g.todos, { id: uid(), text: txt, owner, done: false }];
      if (await saveGuidePatch(g.id, { todos: next })) render();
      return;
    }

    if (form.matches('[data-bb-fb-form]')) {
      e.preventDefault();
      const [kind, id] = form.dataset.bbFbForm.split(':');
      const fd = new FormData(form);
      const txt = String(fd.get('text') || '').trim();
      const who = String(fd.get('who') || '').trim();
      if (!txt) return;
      try { localStorage.setItem(WHO_KEY, who); } catch { /* yok */ }
      const next = g[kind].map(v => (v.id === id ? { ...v, feedback: [...v.feedback, { id: uid(), text: txt, who, createdAt: new Date().toISOString() }] } : v));
      if (await saveGuidePatch(g.id, { [kind]: next }, true)) {
        render();
        view.querySelector(`[data-bb-fb-form="${kind}:${id}"] input[name=text]`)?.focus();
      }
      return;
    }
    if (form.matches('[data-bb-add-post]')) {
      e.preventDefault();
      const postId = String(new FormData(form).get('postId') || '');
      const p = (data.allPosts || []).find(x => x.id === postId);
      if (!p) return;
      if (await saveGuidePatch(g.id, { posts: [...g.posts, { postId, title: p.title }] }, true)) { toast('Post haftaya eklendi.', 'ok', 1800); render(); }
      return;
    }
    if (form.matches('[data-bb-upload-post]')) {
      e.preventDefault();
      const file = form.querySelector('input[type="file"]')?.files?.[0];
      if (!file) return;
      const title = String(new FormData(form).get('title') || file.name.replace(/\.[^.]+$/, '')).trim();
      const btn = form.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.textContent = 'Yükleniyor…'; }
      try {
        const res = await api.uploadBrandGuideVideo(brand.id, g.id, file, title, '', 'post');
        guides = guides.map(x => (x.id === g.id ? res.guide : x));
        toast('Post haftaya eklendi.', 'ok');
        render();
      } catch (err) {
        toast(err.message, 'error');
        if (btn) { btn.disabled = false; btn.textContent = 'Görsel yükle'; }
      }
      return;
    }
    if (form.matches('[data-bb-add-li-manual]')) {
      e.preventDefault();
      const fd = new FormData(form);
      const title = String(fd.get('title') || '').trim();
      const text = String(fd.get('text') || '').trim();
      const d = String(fd.get('date') || '');
      const hashtags = String(fd.get('hashtags') || '').split(/\s+/).filter(Boolean);
      if (!title) return;
      try {
        const res = await api.addGuideLinkedinPost(brand.id, g.id, {
          title,
          text,
          hashtags,
          statusLabel: 'Paylaşıldı (sistem dışı)',
          scheduledAt: d ? new Date(d + 'T12:00:00').toISOString() : ''
        });
        guides = guides.map(x => (x.id === g.id ? res.guide : x));
        toast('LinkedIn paylaşımı eklendi.', 'ok');
        render();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    if (form.matches('[data-bb-upload-video]')) {
      e.preventDefault();
      const file = form.querySelector('input[type="file"]')?.files?.[0];
      if (!file) return;
      const fd = new FormData(form);
      const title = String(fd.get('title') || file.name.replace(/\.[^.]+$/, '')).trim();
      const note = String(fd.get('note') || '').trim();
      const btn = form.querySelector('button[type="submit"]');
      if (btn) { btn.disabled = true; btn.textContent = 'Yükleniyor…'; }
      try {
        const res = await api.uploadBrandGuideVideo(brand.id, g.id, file, title, note);
        guides = guides.map(x => (x.id === g.id ? res.guide : x));
        toast('Video kılavuza eklendi.', 'ok');
        render();
      } catch (err) {
        toast(err.message, 'error');
        if (btn) { btn.disabled = false; btn.textContent = 'Videoyu ekle'; }
      }
    }
  };

  view.onclick = async e => {
    const t = e.target;
    // "Diğer" menüsü: bir işlem seçilince ya da dışarı tıklanınca kapanır
    view.querySelectorAll('details.bb-more[open]').forEach(d => { if (!d.contains(t) || !t.closest('summary')) d.open = false; });
    if (t.closest('[data-bb-select]')) {
      selectedId = t.closest('[data-bb-select]').dataset.bbSelect;
      presentMode = false;
      showSectionsEditor = false;
      render();
      return;
    }
    if (t.closest('[data-bb-open-present]')) {
      selectedId = t.closest('[data-bb-open-present]').dataset.bbOpenPresent;
      presentMode = true;
      showSectionsEditor = false;
      render();
      return;
    }
    if (t.closest('[data-bb-hist-filter]')) {
      historyFilter = t.closest('[data-bb-hist-filter]').dataset.bbHistFilter;
      render();
      return;
    }
    if (t.closest('[data-bb-md-id]')) {
      const target = guides.find(x => x.id === t.closest('[data-bb-md-id]').dataset.bbMdId);
      if (target) downloadBlob(new Blob([guideToMarkdown(data, target)], { type: 'text/markdown;charset=utf-8' }), `${safeName(data.d.brand.name)}_${safeName(target.title)}.md`);
      return;
    }
    if (t.closest('[data-bb-delete-id]')) {
      const target = guides.find(x => x.id === t.closest('[data-bb-delete-id]').dataset.bbDeleteId);
      if (!target || !confirm(`"${target.title}" kılavuzunu silmek istediğine emin misin?`)) return;
      try {
        await api.deleteBrandGuide(brand.id, target.id);
        guides = guides.filter(x => x.id !== target.id);
        toast('Kılavuz silindi.', 'ok');
        render();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (t.closest('[data-bb-open-create]') || t.closest('[data-bb-next-week]')) {
      showCreateModal = true;
      render();
      return;
    }
    if (t.closest('[data-bb-close-modal]') || t.matches('[data-bb-modal-bg]')) {
      showCreateModal = false;
      render();
      return;
    }
    if (t.closest('[data-bb-toggle-sections]')) {
      showSectionsEditor = !showSectionsEditor;
      render();
      return;
    }
    if (t.closest('[data-bb-present]')) {
      presentMode = !presentMode;
      render();
      return;
    }
    if (t.closest('[data-bb-pdf]')) {
      toast('Yazdırma penceresinde hedef olarak "PDF olarak kaydet"i seç.', 'info', 5000);
      document.body.classList.add('bb-print');
      window.addEventListener('afterprint', () => document.body.classList.remove('bb-print'), { once: true });
      setTimeout(() => { window.print(); setTimeout(() => document.body.classList.remove('bb-print'), 1000); }, 300);
      return;
    }

    const g = currentGuide();
    if (t.closest('[data-bb-md]')) {
      const md = g ? guideToMarkdown(data, g) : toMarkdown(data, { ...mdArgs, withNotes });
      downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${safeName(data.d.brand.name)}_${g ? safeName(g.title) : 'marka_kilavuzu'}.md`);
      return;
    }
    if (!g) return;

    if (t.closest('[data-bb-save-summary]')) {
      const val = view.querySelector('[data-bb-done-summary]')?.value || '';
      await saveGuidePatch(g.id, { doneSummary: val });
      return;
    }
    if (t.closest('[data-bb-save-notes]')) {
      const val = view.querySelector('[data-bb-meeting-notes]')?.value || '';
      await saveGuidePatch(g.id, { notes: val });
      return;
    }
    if (t.closest('[data-bb-paste-agenda]')) {
      openModal({
        title: 'Gündemi toplu yapıştır', submitLabel: 'Gündeme ekle',
        body: `<p class="muted">Numaralı ya da madde işaretli gündemi yapıştır. Her madde ayrı gündem maddesi olur; altındaki "*" ya da "-" satırları o maddenin notuna gider.</p>
          <label class="field"><span class="field-label">Gündem</span><textarea class="textarea" name="text" rows="10" required placeholder="1. SEO / GEO yapılacaklar listesi — …\n2. Yapay zekâ botları — …\n   * Şu an Cloudflare …"></textarea></label>`,
        onSubmit: async fd => {
          const parsed = await api.parseWork(brand.id, String(fd.get('text') || ''));
          if (!parsed.items.length) throw new Error('Metinde gündem maddesi bulunamadı.');
          const add = parsed.items.map(it => ({ id: uid(), text: clip(it.action, 390), note: clip([it.problem, it.note].filter(Boolean).join('\n'), 590), done: false }));
          const cur = currentGuide();
          if (await saveGuidePatch(cur.id, { agenda: [...cur.agenda, ...add] }, true)) { toast(`${add.length} gündem maddesi eklendi.`, 'ok'); render(); }
        }
      });
      return;
    }
    if (t.closest('[data-bb-pull-tasks]')) {
      const existing = new Set(g.todos.map(x => x.text.toLowerCase()));
      const openTasks = (data.tasks || []).filter(tk => tk.status !== 'yapildi' && !existing.has(tk.title.toLowerCase()));
      if (!openTasks.length) return toast('Aktarılacak yeni açık görev bulunamadı.', 'info');
      const next = [...g.todos, ...openTasks.slice(0, 15).map(tk => ({ id: uid(), text: tk.title, owner: '', done: false }))];
      if (await saveGuidePatch(g.id, { todos: next })) render();
      return;
    }
    if (t.closest('[data-bb-pull-notes]')) {
      const allNotes = Object.values(data.notes || {}).flat();
      if (!allNotes.length) return toast('Aktarılacak marka notu bulunamadı.', 'info');
      const addText = allNotes.slice(0, 10).map(nt => `- ${nt.body}`).join('\n');
      const cur = view.querySelector('[data-bb-meeting-notes]')?.value || g.notes || '';
      const combined = cur ? `${cur.trim()}\n\n${addText}` : addText;
      if (await saveGuidePatch(g.id, { notes: combined })) render();
      return;
    }
    if (t.closest('[data-bb-agenda-del]')) {
      const idx = Number(t.closest('[data-bb-agenda-del]').dataset.bbAgendaDel);
      const next = g.agenda.filter((_, i) => i !== idx);
      if (await saveGuidePatch(g.id, { agenda: next }, true)) render();
      return;
    }
    if (t.closest('[data-bb-todo-del]')) {
      const idx = Number(t.closest('[data-bb-todo-del]').dataset.bbTodoDel);
      const next = g.todos.filter((_, i) => i !== idx);
      if (await saveGuidePatch(g.id, { todos: next }, true)) render();
      return;
    }
    if (t.closest('[data-bb-li-del]')) {
      const lid = t.closest('[data-bb-li-del]').dataset.bbLiDel;
      try {
        const res = await api.deleteGuideLinkedinPost(brand.id, g.id, lid);
        guides = guides.map(x => (x.id === g.id ? res.guide : x));
        toast('LinkedIn paylaşımı kılavuzdan kaldırıldı.', 'ok');
        render();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (t.closest('[data-bb-clear-carried]')) {
      const key = t.closest('[data-bb-clear-carried]').dataset.bbClearCarried;
      const n = g[key].filter(x => x.carried).length;
      if (!confirm(`Geçen haftadan gelen ${n} madde bu haftadan kaldırılsın mı? Geçen haftanın kılavuzunda oldukları gibi kalırlar.`)) return;
      if (await saveGuidePatch(g.id, { [key]: g[key].filter(x => !x.carried) }, true)) { toast(`${n} madde kaldırıldı.`, 'ok', 1800); render(); }
      return;
    }
    if (t.closest('[data-bb-hide-brandlevel]')) {
      if (await saveGuidePatch(g.id, { sections: { ...g.sections, identity: false, social: false, reels: false } }, true)) { toast('Marka bilgileri bu haftadan kaldırıldı. Gerekirse ⋯ > Bölümleri seç ile geri açabilirsin.', 'ok'); render(); }
      return;
    }
    const rv = el => el.split(':');
    if (t.closest('[data-bb-rv-dec]')) {
      const [kind, id, dec] = rv(t.closest('[data-bb-rv-dec]').dataset.bbRvDec);
      const next = g[kind].map(v => (v.id === id ? { ...v, decision: v.decision === dec ? '' : dec } : v));
      if (await saveGuidePatch(g.id, { [kind]: next }, true)) render();
      return;
    }
    if (t.closest('[data-bb-fb-del]')) {
      const [kind, id, fid] = rv(t.closest('[data-bb-fb-del]').dataset.bbFbDel);
      const next = g[kind].map(v => (v.id === id ? { ...v, feedback: v.feedback.filter(f => f.id !== fid) } : v));
      if (await saveGuidePatch(g.id, { [kind]: next }, true)) render();
      return;
    }
    if (t.closest('[data-bb-pull-worklists]')) {
      try {
        const freshWls = await api.workLists(brand.id).then(r => Promise.all((r.lists || []).map(l => api.workList(brand.id, l.id).then(x => x.list))));
        data.workLists = freshWls;
        const existingRefs = new Set(g.todos.map(x => x.ref).filter(Boolean));
        const existingTexts = new Set(g.todos.map(x => String(x.text || '').trim().toLowerCase()).filter(Boolean));
        const openWl = freshWls.flatMap(l => (l.items || []).filter(it => {
          if (it.status === 'tamamlandi') return false;
          const act = String(it.action || '').trim();
          if (!act) return false;
          return !existingRefs.has(it.id) && !existingTexts.has(act.toLowerCase());
        }));
        if (!openWl.length) return toast('İş listelerinden aktarılacak yeni açık madde bulunamadı.', 'info');
        const next = [...g.todos, ...openWl.slice(0, 50).map(it => ({
          id: uid(),
          text: String(it.action || '').trim().slice(0, 400),
          owner: ownerText(it).slice(0, 80),
          ref: it.id,
          done: false
        }))];
        if (await saveGuidePatch(g.id, { todos: next })) render();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (t.closest('[data-bb-add-custom-section]')) {
      openModal({
        title: 'Yeni bölüm ekle',
        submitLabel: 'Ekle',
        body: `
          <label class="field"><span>Bölüm başlığı</span><input class="input" name="title" placeholder="Ör. Reklam bütçesi, Rakip analizi…" required maxlength="140"></label>
          <label class="field mt-3"><span>İçerik / notlar</span><textarea class="textarea" name="body" rows="5" placeholder="Bu bölümde yer alacak maddeler veya açıklamalar…"></textarea></label>`,
        onSubmit: async fd => {
          const title = String(fd.get('title') || '').trim();
          const body = String(fd.get('body') || '').trim();
          const cs = { id: uid(), title, body };
          const curOrder = [...new Set([...(Array.isArray(g.sectionOrder) ? g.sectionOrder : []), ...DEFAULT_ORDER, ...(g.customSections || []).map(c => 'custom:' + c.id)])];
          const nextCustom = [...(g.customSections || []), cs];
          const nextOrder = [...curOrder, 'custom:' + cs.id];
          if (await saveGuidePatch(g.id, { customSections: nextCustom, sectionOrder: nextOrder })) render();
        }
      });
      return;
    }
    if (t.closest('[data-bb-custom-edit]')) {
      const cid = t.closest('[data-bb-custom-edit]').dataset.bbCustomEdit;
      const cur = (g.customSections || []).find(x => x.id === cid);
      if (!cur) return;
      openModal({
        title: 'Bölümü düzenle',
        submitLabel: 'Kaydet',
        body: `
          <label class="field"><span>Bölüm başlığı</span><input class="input" name="title" value="${esc(cur.title)}" required maxlength="140"></label>
          <label class="field mt-3"><span>İçerik / notlar</span><textarea class="textarea" name="body" rows="6">${esc(cur.body || '')}</textarea></label>`,
        onSubmit: async fd => {
          const title = String(fd.get('title') || '').trim();
          const body = String(fd.get('body') || '').trim();
          const nextCustom = (g.customSections || []).map(x => (x.id === cid ? { ...x, title, body } : x));
          if (await saveGuidePatch(g.id, { customSections: nextCustom })) render();
        }
      });
      return;
    }
    if (t.closest('[data-bb-sec-up]') || t.closest('[data-bb-sec-down]')) {
      const upBtn = t.closest('[data-bb-sec-up]');
      const key = upBtn ? upBtn.dataset.bbSecUp : t.closest('[data-bb-sec-down]').dataset.bbSecDown;
      const dir = upBtn ? -1 : 1;
      const curCustom = g.customSections || [];
      const order = [...new Set([...(Array.isArray(g.sectionOrder) ? g.sectionOrder : []), ...DEFAULT_ORDER, ...curCustom.map(c => 'custom:' + c.id)])];
      const activeOrder = order.filter(k => k.startsWith('custom:') ? curCustom.some(c => 'custom:' + c.id === k) : g.sections?.[k]);
      const pos = activeOrder.indexOf(key);
      const swapPos = pos + dir;
      if (pos < 0 || swapPos < 0 || swapPos >= activeOrder.length) return;
      const swapKey = activeOrder[swapPos];
      const fullA = order.indexOf(key);
      const fullB = order.indexOf(swapKey);
      [order[fullA], order[fullB]] = [order[fullB], order[fullA]];
      if (await saveGuidePatch(g.id, { sectionOrder: order }, true)) render();
      return;
    }
    if (t.closest('[data-bb-sec-hide]')) {
      const key = t.closest('[data-bb-sec-hide]').dataset.bbSecHide;
      if (key.startsWith('custom:')) {
        const cid = key.slice('custom:'.length);
        const nextCustom = (g.customSections || []).filter(x => x.id !== cid);
        const nextOrder = (g.sectionOrder || []).filter(x => x !== key);
        if (await saveGuidePatch(g.id, { customSections: nextCustom, sectionOrder: nextOrder }, true)) { toast('Özel bölüm kaldırıldı.', 'ok', 2500); render(); }
        return;
      }
      const label = (SECTION_META.find(s => s.key === key) || {}).label || 'Bu bölüm';
      if (await saveGuidePatch(g.id, { sections: { ...g.sections, [key]: false } }, true)) {
        toast(`"${label}" bu haftadan çıkarıldı. İstersen ⋯ > Bölümleri seç ile geri açabilirsin.`, 'ok', 3500);
        render();
      }
      return;
    }
    if (t.closest('[data-bb-edit-meta]')) {
      openModal({
        title: 'Kılavuz başlığı ve tarihi',
        submitLabel: 'Kaydet',
        body: `
          <label class="field"><span>Kılavuz başlığı</span><input class="input" name="title" value="${esc(g.title)}" required maxlength="140"></label>
          <div class="bb-form-grid mt-3">
            <label class="field"><span>Tarih yazısı</span><input class="input" name="weekLabel" value="${esc(g.weekLabel || '')}" maxlength="100" placeholder="Ör. 14 – 20 Aralık 2026"></label>
            <label class="field"><span>Başlangıç</span><input class="input" type="date" name="weekStart" value="${esc(g.weekStart || '')}"></label>
            <label class="field"><span>Bitiş</span><input class="input" type="date" name="weekEnd" value="${esc(g.weekEnd || '')}"></label>
          </div>`,
        onSubmit: async fd => {
          const title = String(fd.get('title') || '').trim();
          const weekStart = String(fd.get('weekStart') || '');
          const weekEnd = String(fd.get('weekEnd') || '');
          const weekLabel = String(fd.get('weekLabel') || '').trim() || formatRangeLabel(weekStart, weekEnd);
          if (await saveGuidePatch(g.id, { title, weekStart, weekEnd, weekLabel })) render();
        }
      });
      return;
    }
    if (t.closest('[data-bb-agenda-edit]')) {
      const idx = Number(t.closest('[data-bb-agenda-edit]').dataset.bbAgendaEdit);
      const cur = g.agenda[idx];
      if (!cur) return;
      openModal({
        title: 'Gündem maddesini düzenle',
        submitLabel: 'Kaydet',
        body: `
          <label class="field"><span>Gündem maddesi</span><input class="input" name="text" value="${esc(cur.text)}" required maxlength="350"></label>
          <label class="field mt-3"><span>Kısa not</span><textarea class="textarea" name="note" rows="3" maxlength="600">${esc(cur.note || '')}</textarea></label>`,
        onSubmit: async fd => {
          const text = String(fd.get('text') || '').trim();
          const note = String(fd.get('note') || '').trim();
          const next = g.agenda.map((x, i) => (i === idx ? { ...x, text, note } : x));
          if (await saveGuidePatch(g.id, { agenda: next })) render();
        }
      });
      return;
    }
    if (t.closest('[data-bb-todo-edit]')) {
      const idx = Number(t.closest('[data-bb-todo-edit]').dataset.bbTodoEdit);
      const cur = g.todos[idx];
      if (!cur) return;
      openModal({
        title: 'Yapılacak maddeyi düzenle',
        submitLabel: 'Kaydet',
        body: `
          <label class="field"><span>Yapılacak</span><input class="input" name="text" value="${esc(cur.text)}" required maxlength="350"></label>
          <label class="field mt-3"><span>Sorumlu</span><input class="input" name="owner" value="${esc(cur.owner || '')}" maxlength="80"></label>`,
        onSubmit: async fd => {
          const text = String(fd.get('text') || '').trim();
          const owner = String(fd.get('owner') || '').trim();
          const next = g.todos.map((x, i) => (i === idx ? { ...x, text, owner } : x));
          if (await saveGuidePatch(g.id, { todos: next })) render();
        }
      });
      return;
    }
    if (t.closest('[data-bb-li-edit]')) {
      const lid = t.closest('[data-bb-li-edit]').dataset.bbLiEdit;
      const cur = (g.linkedinPosts || []).find(x => x.id === lid);
      if (!cur) return;
      openModal({
        title: 'LinkedIn paylaşımını düzenle',
        submitLabel: 'Kaydet',
        body: `
          <label class="field"><span>Başlık</span><input class="input" name="title" value="${esc(cur.title)}" required maxlength="200"></label>
          <label class="field mt-3"><span>Metin</span><textarea class="textarea" name="text" rows="7" maxlength="10000">${esc(cur.text || '')}</textarea></label>
          <label class="field mt-3"><span>Etiketler</span><input class="input" name="hashtags" value="${esc((cur.hashtags || []).join(' '))}" placeholder="#etiket1 #etiket2"></label>`,
        onSubmit: async fd => {
          const title = String(fd.get('title') || '').trim();
          const text = String(fd.get('text') || '').trim();
          const hashtags = String(fd.get('hashtags') || '').split(/\s+/).filter(Boolean);
          const next = (g.linkedinPosts || []).map(x => (x.id === lid ? { ...x, title, text, hashtags } : x));
          if (await saveGuidePatch(g.id, { linkedinPosts: next })) render();
        }
      });
      return;
    }
    if (t.closest('[data-bb-fb-edit]')) {
      const [kind, id, fid] = rv(t.closest('[data-bb-fb-edit]').dataset.bbFbEdit);
      const item = (g[kind] || []).find(v => v.id === id);
      const fb = item && (item.feedback || []).find(f => f.id === fid);
      if (!fb) return;
      openModal({
        title: 'Notu düzenle',
        submitLabel: 'Kaydet',
        body: `
          <label class="field"><span>Not</span><textarea class="textarea" name="text" rows="3" required maxlength="600">${esc(fb.text)}</textarea></label>
          <label class="field mt-3"><span>Kim?</span><input class="input" name="who" value="${esc(fb.who || '')}" maxlength="60"></label>`,
        onSubmit: async fd => {
          const text = String(fd.get('text') || '').trim();
          const who = String(fd.get('who') || '').trim();
          const next = g[kind].map(v => (v.id === id ? { ...v, feedback: v.feedback.map(f => (f.id === fid ? { ...f, text, who } : f)) } : v));
          if (await saveGuidePatch(g.id, { [kind]: next })) render();
        }
      });
      return;
    }
    if (t.closest('[data-bb-rv-rename]')) {
      const [kind, id] = rv(t.closest('[data-bb-rv-rename]').dataset.bbRvRename);
      const cur = g[kind].find(v => v.id === id);
      if (!cur) return;
      openModal({
        title: 'Başlığı ve açıklamayı düzenle',
        submitLabel: 'Kaydet',
        body: `
          <label class="field"><span>Başlık</span><input class="input" name="title" value="${esc(cur.title || '')}" required maxlength="140"></label>
          <label class="field mt-3"><span>Kısa açıklama / not</span><textarea class="textarea" name="note" rows="3" maxlength="500">${esc(cur.note || '')}</textarea></label>`,
        onSubmit: async fd => {
          const title = String(fd.get('title') || '').trim();
          const note = String(fd.get('note') || '').trim();
          const next = g[kind].map(v => (v.id === id ? { ...v, title, note } : v));
          if (await saveGuidePatch(g.id, { [kind]: next })) render();
        }
      });
      return;
    }
    if (t.closest('[data-bb-rv-del]')) {
      const [kind, id] = rv(t.closest('[data-bb-rv-del]').dataset.bbRvDel);
      const cur = g[kind].find(v => v.id === id);
      if (!confirm(`“${cur?.title || ''}” bu haftadan kaldırılsın mı?${cur?.feedback?.length ? ' Notları da silinir.' : ''}`)) return;
      if (await saveGuidePatch(g.id, { [kind]: g[kind].filter(v => v.id !== id) }, true)) { toast('Kaldırıldı.', 'ok', 1600); render(); }
      return;
    }
    if (t.closest('[data-bb-video-del]')) {
      const vid = t.closest('[data-bb-video-del]').dataset.bbVideoDel;
      try {
        const res = await api.deleteBrandGuideVideo(brand.id, g.id, vid);
        guides = guides.map(x => (x.id === g.id ? res.guide : x));
        toast('Video kaldırıldı.', 'ok');
        render();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (t.closest('[data-bb-toggle-status]')) {
      const nextStatus = g.status === 'tamamlandi' ? 'aktif' : 'tamamlandi';
      if (await saveGuidePatch(g.id, { status: nextStatus })) render();
      return;
    }
    if (t.closest('[data-bb-delete-guide]')) {
      if (!confirm(`"${g.title}" kılavuzunu silmek istediğine emin misin?`)) return;
      try {
        await api.deleteBrandGuide(brand.id, g.id);
        guides = guides.filter(x => x.id !== g.id);
        selectedId = guides[0]?.id || 'history';
        toast('Kılavuz silindi.', 'ok');
        render();
      } catch (err) { toast(err.message, 'error'); }
    }
  };

  render();
}

function reviewMd(L, v) {
  L.push(`- **${v.title}**${v.decision ? ` — ${decisionLabel(v.decision)}` : ''}${v.note ? `: ${v.note}` : ''}`);
  (v.feedback || []).forEach(f => L.push(`  - ${f.text}${f.who ? ` (${f.who})` : ''}`));
}

function guideToMarkdown(data, g) {
  const b = data.d.brand;
  const stats = computeWeeklyStats(data, g);
  const L = [`# ${b.name} — ${g.title}`, g.weekLabel ? `_${g.weekLabel}_` : '', ''];
  if (g.sections.weeklySummary) {
    L.push('## Bu hafta neler yaptık?', `- Post / Carousel: ${stats.postCount}`, `- Reels / Video: ${stats.reelsCount}`, `- Tasarım: ${stats.designCount}`, `- Tamamlanan görev: ${stats.tasksDoneCount}`, `- Yeni fikir: ${stats.ideasCount}`, '');
    if (g.doneSummary) L.push(g.doneSummary, '');
  }
  if (g.sections.agenda) {
    L.push('## Toplantı gündem maddeleri', '');
    g.agenda.forEach(x => L.push(`- [${x.done ? 'x' : ' '}] ${x.text}${x.note ? ` — ${x.note}` : ''}`));
    L.push('');
  }
  if (g.sections.todos) {
    L.push('## Yapılacaklar listesi', '');
    g.todos.forEach(x => L.push(`- [${x.done ? 'x' : ' '}] ${x.text}${x.owner ? ` (${x.owner})` : ''}`));
    L.push('');
  }
  if (g.sections.notes && g.notes) L.push('## Toplantı notları', '', g.notes, '');
  if (g.sections.videos && g.videos.length) {
    L.push('## Editlenen videolar', '');
    g.videos.forEach(v => reviewMd(L, v));
    L.push('');
  }
  if (g.sections.linkedin && (g.linkedinPosts || []).length) {
    L.push('## LinkedIn paylaşımları', '');
    g.linkedinPosts.forEach(lp => {
      L.push(`### ${lp.title}`, '');
      if (lp.text) L.push(lp.text, '');
      if ((lp.hashtags || []).length) L.push(lp.hashtags.join(' '), '');
    });
  }
  if (g.sections.posts && (g.posts || []).length) {
    L.push('## Haftanın postları', '');
    g.posts.forEach(v => reviewMd(L, v));
    L.push('');
  }
  return L.join('\n');
}

function toMarkdown({ d, reels, notes, profile }, { channels, pillars, colors, hashtags, today, examples, shownPosts, withNotes }) {
  const b = d.brand; const idt = d.identity || {}; const book = d.book || {}; const mem = d.memory || {}; const q = d.questions || [];
  const pools = b.textPools || {};
  const L = [`# ${b.name} — Marka kimliği kılavuzu`, `_${[has(profile.managerName) ? `Hazırlayan: ${profile.managerName}${has(profile.managerTitle) ? ` (${profile.managerTitle})` : ''}` : '', today, 'Zanvas'].filter(Boolean).join(' · ')}_`, ''];
  const kv = (k, v) => { if (has(v)) L.push(`- **${k}:** ${Array.isArray(v) ? v.join(', ') : v}`); };
  const h = t => L.push('', `## ${t}`, '');
  h('Marka'); kv('Marka adı', b.name); kv('Sektör', b.sector); kv('Slogan', b.slogan); if (has(b.description)) L.push('', b.description);
  (mem.facts || []).filter(f => (!f.status || f.status === 'onayli') && ['hikaye', 'urun'].includes(f.category)).forEach(f => L.push('', `**${f.title}:** ${f.content}`));
  h('Kitle ve hedefler'); kv('Hedef kitle', b.audience); kv('İçerik hedefleri', b.goals); kv('Rakipler ve referans markalar', b.competitors);
  h('Ses ve dil'); kv('Marka karakteri', b.character); kv('İletişim dili', b.tone); kv('Kullandığımız ifadeler', mem.preferred || []); kv('Kullanmadığımız kelimeler', mem.banned || []);
  h('Görsel kimlik'); colors.forEach(([k, c]) => kv(k, String(c).toUpperCase())); kv('Başlık yazı tipi', b.fonts.heading); kv('Gövde yazı tipi', b.fonts.body);
  kv('Görsel stil', optLabel(q, 'visualStyle', idt.visualStyle)); kv('Işık', optLabel(q, 'lighting', idt.lighting)); kv('His', optLabel(q, 'mood', idt.mood)); kv('Görsellerde asla olmasın', idt.avoid || []);
  if (d.setup.hasMascot || has(idt.mascotName)) { h('Maskot'); kv('Adı', idt.mascotName || book.name); kv('Görünüş', idt.mascotLook); kv('Kişilik', book.personality); kv('Nasıl konuşur', idt.mascotVoice); kv('Asla yapmaz', idt.mascotNever || (book.never || [])); (book.speech || []).forEach(x => L.push(`> ${x}`)); }
  h('Sosyal medya planı'); channels.forEach(c => { L.push(`### ${c.name}`, `${c.kinds.join(' · ')}`, '', c.how, ''); });
  if (pillars.length) { L.push('### İçerik başlıkları'); pillars.forEach(p => { L.push(`- **${p.name}:** ${p.examples.join('; ')}`); }); }
  if (hashtags.length) L.push('', `**Örnek hashtag'ler:** ${hashtags.join(' ')}`);
  examples.forEach(x => {
    L.push('', `### ${x.name} · örnek çalışmalar`);
    x.posts.forEach(p => L.push(`- Tasarım: ${p.title} (${p.kindLabel}, ${(p.data.slides || []).length} sayfa)`));
    x.contents.forEach(c => L.push(`- İçerik: **${c.title}** (${c.typeLabel}${c.scheduledAt ? ', ' + dateTr(c.scheduledAt) : ''}, ${c.statusLabel})${c.caption ? `\n  ${clip(c.caption, 220)}` : ''}`));
  });
  if (!channels.length && shownPosts.length) { h('Tasarım örnekleri'); shownPosts.forEach(p => L.push(`- ${p.title} (${p.kindLabel}, ${(p.data.slides || []).length} sayfa)`)); }
  if (reels.length) { h('Reels senaryo örnekleri'); reels.forEach(r => { L.push(`### ${r.title}`); if (r.plan.punchline) L.push(`Asıl espri: ${r.plan.punchline}`); (r.plan.scenes || []).forEach((sc, i) => L.push(`${i + 1}. Sahne (${sc.duration} sn)${sc.line ? `: "${sc.line}"` : ''}`)); L.push(''); }); }
  if (has(pools.cta) || has(pools.closing) || has(pools.speech)) { h('Sabit metinler'); kv('Çağrı (CTA)', pools.cta || []); kv('Kapanış cümleleri', pools.closing || []); kv('Maskot konuşmaları', pools.speech || []); }
  if (withNotes && Object.values(notes).some(x => x.length)) {
    h('Yönetici notları');
    Object.keys(NOTE_KINDS).filter(k => notes[k].length).forEach(k => { L.push(`### ${NOTE_KINDS[k].label}`); notes[k].forEach(nt => L.push(`- [${nt.pinned ? 'x' : ' '}] ${dateTr(nt.createdAt)}: ${nt.body.replace(/\n+/g, ' ')}`)); L.push(''); });
  }
  return L.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
}
