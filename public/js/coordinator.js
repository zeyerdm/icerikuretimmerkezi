// Koordinatör arayüzü: yan panel, tam çalışma alanı ve günlük özet aynı kayıtları (GET /api/coordinator) kullanır.
// Komut yaz → eksikse soru → önizleme → onay. Onaydan önce hiçbir görev değişmez; yapay zekâ çağrılmaz.
import { api } from './api.js';
import { esc, icon, toast, busy, errorNotice, timeStr } from './ui.js';
import { localDay, doneText } from './rules.js';
import { state, parseRoute, route } from './app.js';

const CHANGED = 'ium:koordinator';
const LEVELS = { uyari: ['alert', 'Uyarı'], oneri: ['idea', 'Öneri'], bilgi: ['eye', 'Bilgi'] };
const HINT = 'Örn: Kalan işleri yarına taşı';
const planHint = () => 'Pazartesi:\n- ' + (state.brands[0] ? `${state.brands[0].name} için ` : '') + 'metni yaz, sonra görseli tasarla\n- Teklifi gönder\n\nSalı:\n- Müşteriyi ara';
const PRIORITIES = { yuksek: 'Yüksek', orta: 'Orta', dusuk: 'Düşük' };
const brandSelect = (value, { all = 'Bütün markalar', attr = '', label = 'Marka' } = {}) => `<select class="select" ${attr} aria-label="${label}"><option value="">${all}</option>${state.brands.map(b => `<option value="${esc(b.id)}" ${b.id === value ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>`;

// --- Kartlar ---
function questionBody(q, picked) {
  const head = `<h3 class="kd-q" tabindex="-1">${esc(q.text)}</h3>${q.detail ? `<p class="small muted">${esc(q.detail)}</p>` : ''}`;
  if (q.kind === 'many') {
    return `${head}<div class="kd-opts kd-many" role="group" aria-label="${esc(q.text)}">${q.options.map(o => `<button type="button" class="kd-opt" data-pick="${esc(o.id)}" aria-pressed="${picked.includes(o.id)}"><span>${esc(o.label)}</span>${o.detail ? `<em>${esc(o.detail)}</em>` : ''}</button>`).join('')}</div>
      <div class="kd-acts"><button type="button" class="btn btn-sm btn-primary" data-k="next" ${picked.length >= q.min ? '' : 'disabled'}>Önizlemeye geç</button>${q.skip ? `<button type="button" class="btn btn-sm" data-k="skip-pick">${esc(q.skip)}</button>` : ''}<span class="small muted" role="status">${picked.length}${q.min === q.max ? ` / ${q.max}` : ''} seçildi</span></div>`;
  }
  if (q.kind === 'date') {
    return `${head}<div class="kd-acts">${q.options.map(o => `<button type="button" class="btn btn-sm" data-one="${esc(o.id)}">${esc(o.label)}</button>`).join('')}</div>
      <form class="kd-date" data-f="date"><input class="input" type="date" name="d" min="${localDay()}" required aria-label="Başka gün"><button class="btn btn-sm">Bu günü seç</button></form>`;
  }
  return q.options.length > 7
    ? `${head}<form class="kd-date" data-f="one"><select class="select" name="o" aria-label="${esc(q.text)}">${q.options.map(o => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join('')}</select><button class="btn btn-sm btn-primary">Seç</button></form>`
    : `${head}<div class="kd-opts">${q.options.map(o => `<button type="button" class="kd-opt" data-one="${esc(o.id)}"><span>${esc(o.label)}</span></button>`).join('')}</div>`;
}

const previewBody = p => `<h3 class="kd-q" tabindex="-1">Önizleme: ${esc(p.title)}</h3>
  <ol class="kd-rows">${p.rows.map(r => `<li><b>${esc(r.title)}</b><span class="small muted">${esc(r.detail)}</span>${r.waits ? `<span class="kd-waits">${icon('lock')}${esc(r.waits)}</span>` : ''}${r.warn ? `<span class="kd-warn">${icon('alert')}${esc(r.warn)}</span>` : ''}</li>`).join('')}</ol>
  <p class="xsmall muted">${p.notes.map(esc).join(' ')}</p>
  <div class="kd-acts"><button type="button" class="btn btn-sm btn-primary" data-k="apply">${icon('check')}${esc(p.apply)}</button>${p.editable ? `<button type="button" class="btn btn-sm" data-k="edit">${icon('edit')}Düzenle</button>` : ''}</div>`;

// Bağı olmayan satır işaretlenirse hemen önceki görevi bekler; olan bağ aynen korunur
const afterBox = (r, i) => (i ? `<label class="kd-after"><input type="checkbox" name="after" ${r.after.length ? 'checked' : ''}> ${r.after.length ? esc(r.waits.replace(/ görevi bekler.*/, ' görevi beklesin')) : 'Önceki görev bitmeden başlamasın'}</label>` : '');
const editBody = p => `<form data-f="edit"><h3 class="kd-q" tabindex="-1">Görevleri düzenle</h3>${p.rows.map((r, i) => `<fieldset class="kd-edit" data-row="${i}" data-after="${r.after.join()}"><legend class="sr-only">${i + 1}. görev</legend>
    <input class="input" name="title" value="${esc(r.title)}" maxlength="200" required aria-label="Görev adı"><button type="button" class="btn btn-sm btn-ghost icon-btn" data-k="drop" aria-label="${esc(r.title)} görevini listeden çıkar">${icon('x')}</button>
    ${brandSelect(r.brandId, { all: 'Markasız', attr: 'name="brandId"' })}<input class="input" type="date" name="date" value="${esc(r.date || '')}" min="${localDay()}" aria-label="Son gün">
    <select class="select" name="priority" aria-label="Öncelik">${Object.entries(PRIORITIES).map(([k, v]) => `<option value="${k}" ${k === r.priority ? 'selected' : ''}>${v}</option>`).join('')}</select>${afterBox(r, i)}</fieldset>`).join('')}
  <div class="kd-acts"><button class="btn btn-sm btn-primary">Kaydet</button><button type="button" class="btn btn-sm" data-k="edit-off">Vazgeç</button></div></form>`;

function replyHtml(r) {
  if (!r) return '';
  const close = `<button type="button" class="btn btn-sm btn-ghost icon-btn" data-k="reply-off" aria-label="Cevabı kapat">${icon('x')}</button>`;
  if (r.kind === 'sonuc') return `<div class="kd-reply ok"><div class="kd-reply-top"><p>${icon('check')}<b>${esc(r.text)}</b>${r.ready && r.ready.length ? ` Sırası gelen: ${esc(r.ready.slice(0, 3).join(', '))}` : ''}</p><button type="button" class="btn btn-sm" data-undo="${esc(r.id)}">Geri al</button>${close}</div></div>`;
  if (r.kind === 'liste') {
    return `<div class="kd-reply"><div class="kd-reply-top"><p><b>${esc(r.title)}</b></p>${close}</div>${r.items.length ? `<ul class="kd-found" tabindex="0" aria-label="${esc(r.title)}">${r.items.map(i => `<li>${i.level ? `<span class="kd-lv ${esc(i.level)}">${LEVELS[i.level][1]}</span>` : ''}<a href="${esc(i.href || '#/gorevler')}">${esc(i.title)}</a>${i.detail ? `<span class="small ${i.late ? 'kd-late' : 'muted'}">${esc(i.detail)}</span>` : ''}</li>`).join('')}</ul>` : ''}${r.more ? `<p class="small muted">ve ${r.more} kayıt daha</p>` : ''}</div>`;
  }
  return `<div class="kd-reply"><div class="kd-reply-top"><p>${esc(r.text)}</p>${close}</div>${r.asTask || r.link || r.choices ? `<div class="kd-acts">${r.asTask ? `<button type="button" class="btn btn-sm" data-k="as-task">${icon('plus')}Görev olarak ekle</button>` : ''}${[r.link, ...(r.choices || [])].filter(Boolean).map(l => `<a class="btn btn-sm" href="${esc(l.href)}" ${r.links ? 'data-links' : ''}>${esc(l.label)}</a>`).join('')}</div>` : ''}
    ${r.examples ? `<p class="small muted">Şunları yazabilirsin:</p><div class="kd-ex">${r.examples.map(x => `<button type="button" class="kd-chip" data-example="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}</div>`;
}

// Numara yalnız sırası gelmiş görevde; bekleyen görev, beklediği görevin altında içeriden başlar
const moves = t => (t.up || t.down ? `<span class="kd-move">${[['up', 'chevronUp', 'yukarı'], ['down', 'chevronDown', 'aşağı']].map(([k, ic, w]) => `<button type="button" class="btn btn-sm btn-ghost icon-btn" data-move="${esc(t.id)}" data-dir="${k}" data-to="${esc(t[k] || '')}" ${t[k] ? '' : 'disabled'} aria-label="${esc(t.title)}: ${w} al" title="Aynı gün içinde ${w} al">${icon(ic)}</button>`).join('')}</span>` : '');
const taskRow = (t, page) => `<li ${t.depth ? `class="kd-sub" style="--d:${t.depth}"` : ''}><span class="kd-no">${t.no || icon('lock')}</span><div><b>${esc(t.title)}</b><span class="small muted">${esc([t.brandName || 'Markasız', t.when, t.waits].filter(Boolean).join(' · '))}</span></div>${page ? moves(t) : ''}
  <span class="kd-pill ${t.late ? 'late' : t.status === 'devam' ? 'run' : ''}">${t.late ? 'Gecikti' : t.waiting ? 'Bekliyor' : t.status === 'devam' ? 'Devam ediyor' : 'Hazır'}</span>${t.waiting ? '' : `<button type="button" class="btn btn-sm" data-done="${esc(t.id)}" aria-label="Bitti: ${esc(t.title)}">Bitti</button>`}</li>`;
const auditCount = a => [[a.uyari, 'uyarı'], [a.oneri, 'öneri'], [a.bilgi, 'bilgi']].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(', ');
const auditRow = i => `<li><span class="kd-lv ${esc(i.level)}">${icon(LEVELS[i.level][0])}${LEVELS[i.level][1]}</span><div><b>${esc(i.title)}</b><span class="small muted">${esc(i.brandName)} · ${esc(i.text)}</span></div>${i.action ? `<a class="btn btn-sm" href="${esc(i.action.href)}">${esc(i.action.label)}</a>` : ''}</li>`;

// --- Ortak davranış. mode: 'panel' (dar) ya da 'page' (çalışma alanı) ---
export function mountCoordinator(box, { mode, brandId = '', onClose = null }) {
  const page = mode === 'page';
  const s = { brandId, pageBrand: brandId, data: null, error: null, reply: null, active: '', later: new Set(), picked: [], editing: false, more: false, last: '', plan: false };
  let seq = 0; let first = true;

  async function load() {
    const n = ++seq;
    try { const d = await api.coordinator({ brandId: s.brandId, audit: 1, ...(page ? { log: 1 } : {}) }); if (n !== seq) return; s.data = d; s.error = null; } catch (err) { if (n !== seq) return; s.error = err; }
    if (box.isConnected) draw();
  }
  const shown = () => { const list = s.data.commands; return list.find(c => c.id === s.active) || (page ? null : list.find(c => !s.later.has(c.id))) || null; };

  function card(c) {
    const list = s.data.commands;
    const body = c.problem ? `<h3 class="kd-q" tabindex="-1">${esc(c.problem)}</h3>` : c.question ? questionBody(c.question, s.picked) : s.editing ? editBody(c.preview) : previewBody(c.preview);
    return `<div class="kd-card ${c.question ? 'ask' : ''}" data-cmd="${esc(c.id)}"><div class="kd-card-top"><span class="small">${c.question ? 'Cevabını bekliyor' : c.problem ? 'Yapılamıyor' : 'Onayını bekliyor'}</span>${list.length > 1 ? `<span class="small muted">${list.indexOf(c) + 1} / ${list.length}</span>` : ''}</div>
      ${body}<div class="kd-card-foot"><span class="xsmall muted" title="${esc(c.text)}">“${esc(c.text)}”</span>${c.problem ? '' : '<button type="button" class="link small" data-k="later">Sonraya bırak</button>'}<button type="button" class="link small" data-k="cancel">Komuttan vazgeç</button></div></div>`;
  }
  const composer = () => `<form class="kd-form" data-f="command"><label for="kd-in-${mode}">${page ? 'Ne yapılacak?' : 'Yapılacak işi yaz'}</label>
    <div><textarea class="textarea" id="kd-in-${mode}" name="text" rows="1" maxlength="6000" placeholder="${HINT}" autocomplete="off"></textarea><button class="btn btn-primary ${page ? '' : 'icon-btn'}" aria-label="Komutu gönder">${icon('send')}${page ? 'Gönder' : ''}</button></div>${page ? `<p class="kd-planbar small"><button type="button" class="link small" data-k="plan" aria-pressed="false">${icon('calendar')}<span>Haftalık plan yapıştır</span></button><span class="muted" data-z="plan-hint" hidden>Gün adını başlık yap, her işi ayrı satıra yaz.</span></p>` : ''}</form>`;
  const note = `<p class="kd-free xsmall">${icon('lock')}Koordinatör yapay zekâ kullanmaz, token harcamaz.</p>`;
  const taskList = (n, empty) => { const list = (page ? s.data.tasks : s.data.tasks.filter(t => !t.waiting)).slice(0, n); return list.length ? `<ol class="kd-list">${list.map(t => taskRow(t, page)).join('')}</ol>` : `<p class="small muted">${empty}</p>`; };

  function panelHtml() {
    const d = s.data; const c = shown(); const waiting = d.commands.length;
    return `${c ? card(c) : waiting ? `<section class="kd-sec kd-line"><span>${waiting} komut seni bekliyor</span><button type="button" class="btn btn-sm" data-k="resume">Göster</button></section>` : ''}
      <section class="kd-sec"><div class="kd-t"><h3>Sıradaki görevler</h3><span class="small muted">${d.taskCount}</span></div>${taskList(3, 'Açık görev yok.')}${d.taskCount > 3 ? `<a class="link small" href="#/koordinator">Bütün görevler ›</a>` : ''}</section>
      <section class="kd-sec"><div class="kd-line"><span>${d.audit.items.length ? `${icon('alert')}Denetim: ${auditCount(d.audit)}` : `${icon('check')}Denetimde bulgu yok`}</span>${d.audit.items.length ? `<button type="button" class="btn btn-sm" data-k="more" aria-expanded="${s.more}">${s.more ? 'Gizle' : 'Göster'}</button>` : ''}</div>${s.more ? `<ul class="kd-list kd-audit">${d.audit.items.slice(0, 5).map(auditRow).join('')}</ul>` : ''}</section>`;
  }
  function pageHtml() {
    const d = s.data; const c = shown(); const rest = d.commands.filter(x => x !== c); const total = d.audit.uyari + d.audit.oneri + d.audit.bilgi;
    const max = s.more ? 20 : 6;
    return { work: `${replyHtml(s.reply)}${c ? card(c) : ''}`, grid: `<div class="kd-col">
        <section class="card"><div class="kd-t"><h2>Görev sırası</h2><span class="small muted">${d.taskCount} açık${d.lateCount ? `, ${d.lateCount} gecikti` : ''}${d.waitCount ? `, ${d.waitCount} bekliyor` : ''}</span></div>${taskList(50, 'Açık görev yok. Yukarıya yazarak ekleyebilirsin.')}${d.taskCount > d.tasks.length ? '<a class="link small" href="#/gorevler">Tüm görevler ›</a>' : ''}</section>
        <section class="card"><div class="kd-t"><h2>Bugün tamamlananlar</h2><span class="small muted">${d.history.length}</span></div>${d.history.length ? `<ul class="kd-list kd-log">${d.history.map(h => `<li class="${h.undone ? 'undone' : ''}"><time class="small muted" datetime="${esc(h.at)}">${timeStr(h.at)}</time><div><b>${esc(h.title)}</b><span class="small muted">${esc(h.kind === 'komut' ? [h.brandNames.slice(0, 3).join(', '), `“${h.detail}”`].filter(Boolean).join(' · ') : h.detail)}</span></div>${h.canUndo ? `<button type="button" class="btn btn-sm" data-undo="${esc(h.id)}" aria-label="Geri al: ${esc(h.title)}">Geri al</button>` : ''}</li>`).join('')}</ul>` : '<p class="small muted">Bugün henüz tamamlanan işlem yok.</p>'}</section>
      </div><div class="kd-col">
        <section class="card kd-wait"><div class="kd-t"><h2>Seni bekleyenler</h2><span class="small muted">${rest.length}</span></div>${rest.length ? `<ul class="kd-list">${rest.map(x => `<li><div><b>${esc(x.problem || (x.question ? x.question.text : x.preview.title))}</b><span class="small muted">“${esc(x.text)}”</span></div><button type="button" class="btn btn-sm" data-open="${esc(x.id)}">${x.question ? 'Cevapla' : 'Aç'}</button></li>`).join('')}</ul>` : `<p class="small muted">${c ? 'Başka bekleyen soru yok.' : 'Cevap ya da onay bekleyen komut yok.'}</p>`}</section>
        <section class="card"><div class="kd-t"><h2>Denetim</h2><span class="small muted">${total ? auditCount(d.audit) : ''}</span></div>${total ? `<ul class="kd-list kd-audit">${d.audit.items.slice(0, max).map(auditRow).join('')}</ul>${d.audit.items.length > 6 ? `<button type="button" class="link small" data-k="more" aria-expanded="${s.more}">${s.more ? 'Daha az göster' : `${d.audit.items.length - 6} bulgu daha`}</button>` : ''}` : '<p class="small muted">Bulgu yok.</p>'}</section>
      </div>` };
  }

  // Yazılmakta olan komut ve odak, yeniden çizimde korunur: komut kutusu bir kez kurulur, yalnız çevresi yenilenir
  function shell() {
    box.innerHTML = page
      ? `<div class="kd-page"><header class="kd-head"><div><h1>Koordinatör</h1><p class="muted">Ne yapılacağını yaz; önce önizlemesini gösteririm, sen onaylayınca uygularım.</p></div>${brandSelect(s.brandId, { attr: 'data-brand', label: 'Marka süzgeci' })}</header>
          <section class="card kd-work">${composer()}<div data-z="work" aria-live="polite"></div>${note}</section><div class="kd-grid" data-z="grid"></div></div>`
      : `<div class="kd-bar"><h2>Koordinatör</h2><a class="btn btn-sm btn-ghost icon-btn" href="#/koordinator" aria-label="Çalışma alanını aç" title="Çalışma alanını aç">${icon('expand')}</a><button type="button" class="btn btn-sm btn-ghost icon-btn" data-k="close" aria-label="Koordinatör panelini kapat">${icon('x')}</button></div>
        <div class="kd-ctx"><span data-z="brand"></span><span class="kd-pill" data-z="tag"></span></div>
        <div class="kd-scroll" data-z="body" tabindex="0" role="region" aria-label="Koordinatör özeti"></div><div class="kd-foot"><div data-z="reply" aria-live="polite"></div>${composer()}${note}</div>`;
    if (!page) drawBrand();
  }
  function drawBrand() {
    box.querySelector('[data-z="brand"]').innerHTML = brandSelect(s.brandId, { attr: 'data-brand' });
    const tag = box.querySelector('[data-z="tag"]'); tag.textContent = s.pageBrand && s.brandId === s.pageBrand ? 'bu sayfa' : ''; tag.hidden = !tag.textContent;
  }
  const z = k => box.querySelector(`[data-z="${k}"]`);
  function draw() {
    const main = z(page ? 'grid' : 'body');
    if (s.error || !s.data) { main.innerHTML = s.error ? `<div class="kd-sec">${errorNotice(s.error)}<button type="button" class="btn btn-sm" data-k="reload">Tekrar dene</button></div>` : '<div class="skeleton" style="height:160px"></div>'; return; }
    const list = box.querySelector('.kd-many'); const top = list ? list.scrollTop : 0;
    if (page) { const h = pageHtml(); z('work').innerHTML = h.work; main.innerHTML = h.grid; } else { main.innerHTML = panelHtml(); z('reply').innerHTML = replyHtml(s.reply); }
    const again = box.querySelector('.kd-many'); if (again) again.scrollTop = top;
    if (first) { first = false; box.removeAttribute('aria-busy'); }
  }
  // Kart değişince ekran okuyucu ve klavye yeni soruda başlar
  const focusCard = () => { const h = box.querySelector('.kd-card .kd-q'); if (h) { h.focus({ preventScroll: true }); h.closest('.kd-card').scrollIntoView({ block: 'nearest' }); } else box.querySelector('textarea').focus({ preventScroll: true }); };
  function put(c) { s.picked = []; s.editing = false; s.active = c.id; s.later.delete(c.id); const i = s.data.commands.findIndex(x => x.id === c.id); if (i < 0) s.data.commands.unshift(c); else s.data.commands[i] = c; draw(); focusCard(); ping(); }
  const ping = () => document.dispatchEvent(new CustomEvent(CHANGED, { detail: { from: box } }));
  // Görev değişti: açık sayfa görevleri gösteriyorsa o da yenilenir
  async function changed() { await load(); ping(); if (!page && ['center', 'tasks', 'desk'].includes(parseRoute().page) && !document.querySelector('.modal-backdrop')) route(); }

  async function send(text, extra = {}) {
    const input = box.querySelector('textarea');
    const r = await api.coordinatorCommand({ text, brandId: s.brandId, ...extra });
    s.last = text; input.value = ''; input.style.height = ''; setPlan(false);
    if (r.command) { s.reply = null; put(r.command); } else { s.reply = r.reply; draw(); const p = box.querySelector('.kd-reply'); if (p) p.scrollIntoView({ block: 'nearest' }); }
  }
  // Plan kutusu: çok satırlı alan, Enter yeni satır açar
  function setPlan(on) {
    s.plan = on; const b = box.querySelector('[data-k="plan"]'); if (!b) return;
    b.setAttribute('aria-pressed', String(on)); b.querySelector('span').textContent = on ? 'Tek satırlık komuta dön' : 'Haftalık plan yapıştır'; z('plan-hint').hidden = !on;
    box.querySelector('.kd-form').classList.toggle('plan', on); box.querySelector('.kd-form label').textContent = on ? 'Haftalık planın' : 'Ne yapılacak?';
    const t = box.querySelector('textarea'); t.placeholder = on ? planHint() : HINT; if (on) t.style.height = '';
  }
  const current = el => { const id = el.closest('[data-cmd]').dataset.cmd; return s.data.commands.find(c => c.id === id); };
  const answer = async (c, value) => put((await api.coordinatorAnswer(c.id, { question: c.question.id, value })).command);
  const gone = id => { s.data.commands = s.data.commands.filter(c => c.id !== id); if (s.active === id) s.active = ''; s.picked = []; s.editing = false; };
  // Kayıt bu arada değiştiyse güncel hâli çekilir, kullanıcı yeniden karar verir
  const run = async (el, fn) => { try { await (el && el.matches('button:not(.kd-opt)') ? busy(el, fn) : fn()); } catch (err) { toast(err.message, 'error'); if (err.status === 409 || err.status === 404) { s.picked = []; s.editing = false; await load(); ping(); } } };

  box.addEventListener('submit', e => {
    const f = e.target.closest('[data-f]'); if (!f) return; e.preventDefault();
    const btn = e.submitter || f.querySelector('button:not([type="button"])');
    if (f.dataset.f === 'command') { const v = f.text.value.trim(); if (!v) return f.text.focus(); return s.data && run(btn, () => send(v, s.plan ? { plan: true } : {})); }
    const c = current(f);
    if (f.dataset.f === 'date') return run(btn, () => answer(c, f.d.value));
    if (f.dataset.f === 'one') return run(btn, () => answer(c, f.o.value));
    // Listeden çıkarılan satırlardan sonra bağlar yeni sıraya göre yazılır
    const rows = [...f.querySelectorAll('fieldset')]; const at = new Map(rows.map((x, i) => [x.dataset.row, i]));
    const items = rows.map((x, i) => {
      const on = x.querySelector('[name="after"]'); const old = x.dataset.after ? x.dataset.after.split(',').filter(n => at.has(n)).map(n => at.get(n)) : [];
      return { ...Object.fromEntries(['title', 'brandId', 'date', 'priority'].map(k => [k, x.querySelector(`[name="${k}"]`).value])), after: !on || !on.checked || !i ? [] : x.dataset.after ? old : [i - 1] };
    });
    return run(btn, async () => put((await api.coordinatorEdit(c.id, { items })).command));
  });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && !s.plan && !e.shiftKey && !e.isComposing && e.target.matches('[data-f="command"] textarea')) { e.preventDefault(); e.target.form.requestSubmit(); } });
  box.addEventListener('input', e => { if (e.target.matches('[data-f="command"] textarea')) { e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight + 2, s.plan ? 420 : 160)}px`; } });
  // Çok satırlı metin yapıştırılırsa plan kutusuna geçilir; gönderme yine kullanıcıda
  box.addEventListener('paste', e => { if (page && e.target.matches('[data-f="command"] textarea') && (e.clipboardData.getData('text').trim().match(/\n/g) || []).length > 1) setPlan(true); });
  box.addEventListener('change', e => { if (e.target.matches('[data-brand]')) { s.brandId = e.target.value; s.active = ''; s.reply = null; if (!page) drawBrand(); load(); } });
  box.addEventListener('click', e => {
    // Yapıştırılan bağlantılar Kaynaklar sayfasındaki kutuya taşınır; sayfa zaten açıksa yenilenir
    const to = e.target.closest('[data-links]');
    if (to && s.reply && s.reply.links) { state.linkPaste = s.reply.links; if (to.getAttribute('href') === location.hash) { e.preventDefault(); route(); } return; }
    const el = e.target.closest('button'); if (!el || (el.type === 'submit' && el.form)) return;
    const d = el.dataset;
    if (d.k === 'close') return onClose && onClose();
    if (d.k === 'reload') return load();
    if (!s.data) return;
    if (d.example) { const t = box.querySelector('textarea'); t.value = d.example; return t.focus(); }
    if (d.k === 'reply-off') { s.reply = null; draw(); return box.querySelector('textarea').focus(); }
    if (d.k === 'more') { s.more = !s.more; draw(); return box.querySelector('[data-k="more"]').focus({ preventScroll: true }); }
    if (d.k === 'plan') { setPlan(!s.plan); return box.querySelector('textarea').focus(); }
    if (d.move) return run(null, async () => { await api.moveTask(d.move, d.dir === 'up' ? { before: d.to } : { after: d.to }); await changed(); const n = [...box.querySelectorAll(`[data-move="${CSS.escape(d.move)}"]`)]; const f = n.find(x => x.dataset.dir === d.dir && !x.disabled) || n.find(x => !x.disabled); if (f) f.focus({ preventScroll: true }); });
    if (d.k === 'resume') { s.later.clear(); draw(); return focusCard(); }
    if (d.k === 'as-task') return run(el, () => send(s.last, { asTask: true }));
    if (d.open) { s.picked = []; s.editing = false; s.active = d.open; draw(); return focusCard(); }
    if (d.done) return run(el, async () => { toast(doneText(await api.updateTask(d.done, { status: 'tamamlandi' })), 'success'); await changed(); const n = box.querySelector('[data-done]'); if (n) n.focus({ preventScroll: true }); });
    if (d.undo) return run(el, async () => { const r = await api.coordinatorUndo(d.undo); s.reply = null; toast(r.kept ? `${r.undone} görev geri alındı; sonradan değişen ${r.kept} göreve dokunulmadı.` : 'Geri alındı.', 'success'); await changed(); });
    if (!el.closest('[data-cmd]')) return;
    const c = current(el); if (!c) return;
    if (d.pick != null) {
      const on = s.picked.includes(d.pick);
      if (!on && s.picked.length >= c.question.max) return toast(`${c.question.max} seçim yeter; önce birini kaldır.`);
      s.picked = on ? s.picked.filter(x => x !== d.pick) : [...s.picked, d.pick];
      draw(); return box.querySelector(`[data-pick="${CSS.escape(d.pick)}"]`).focus({ preventScroll: true });
    }
    if (d.one != null) return run(el, () => answer(c, d.one));
    if (d.k === 'next') return run(el, () => answer(c, s.picked));
    if (d.k === 'skip-pick') return run(el, () => answer(c, []));
    if (d.k === 'edit' || d.k === 'edit-off') { s.editing = d.k === 'edit'; draw(); return focusCard(); }
    if (d.k === 'drop') { const f = el.closest('form'); if (f.querySelectorAll('fieldset').length < 2) return toast('En az bir görev kalmalı; istemiyorsan komuttan vazgeç.'); el.closest('fieldset').remove(); return f.querySelector('input').focus(); }
    if (d.k === 'later') { s.later.add(c.id); s.active = ''; s.picked = []; s.editing = false; draw(); return focusCard(); }
    if (d.k === 'cancel') return run(el, async () => { await api.coordinatorCancel(c.id); gone(c.id); draw(); focusCard(); ping(); });
    if (d.k === 'apply') return run(el, async () => { const r = (await api.coordinatorApply(c.id, { token: c.preview.token })).command; gone(c.id); s.reply = { kind: 'sonuc', id: r.id, text: `${r.summary}.`, ready: r.ready }; await changed(); const b = box.querySelector('.kd-reply.ok [data-undo]'); if (b) b.focus({ preventScroll: true }); });
  });
  const onChange = e => { if (!box.isConnected) return document.removeEventListener(CHANGED, onChange); if (e.detail.from !== box) load(); };
  document.addEventListener(CHANGED, onChange);

  box.setAttribute('aria-busy', 'true');
  shell(); draw(); load();
  return {
    focus: () => box.querySelector('textarea').focus({ preventScroll: true }),
    // Başka markanın sayfasına geçilince bağlam da değişir; aynı sayfadaysa elle yapılan seçim korunur
    setBrand(id) { if (id === s.pageBrand) return; s.pageBrand = id; s.brandId = id; s.active = ''; s.reply = null; drawBrand(); load(); },
    // Panel açıkken marka eklenir ya da silinirse seçim listesi yenilenir
    refresh() { if (!page) drawBrand(); load(); }
  };
}

// --- Yan panel ve üst çubuk düğmesi ---
let panel = null; let ui = null; let count = 0;
const pageBrand = () => { const r = parseRoute(); return r.layer === 'brand' && state.brands.some(b => b.id === r.brandId) ? r.brandId : ''; };
export const coordinatorButton = () => (state.brands.length ? `<button type="button" class="btn btn-ghost btn-sm kd-btn" id="kd-open" aria-expanded="${Boolean(panel)}" title="Koordinatör">${icon('tasks')}<span>Koordinatör</span><span class="kd-badge" id="kd-count"></span></button>` : '');
function drawButton() {
  const b = document.getElementById('kd-open'); if (!b) return;
  b.setAttribute('aria-expanded', String(Boolean(panel)));
  b.setAttribute('aria-label', count ? `Koordinatör: ${count} komut seni bekliyor` : 'Koordinatör');
  const c = b.querySelector('#kd-count'); c.textContent = count || ''; c.hidden = !count;
}
export function openCoordinator() {
  if (parseRoute().page === 'coordinator') { const t = document.getElementById('kd-in-page'); if (t) t.focus(); return; }
  if (panel) return ui.focus();
  panel = document.createElement('aside');
  panel.className = 'kd-panel'; panel.id = 'kd-panel'; panel.setAttribute('aria-label', 'Koordinatör');
  document.body.appendChild(panel); document.body.classList.add('kd-on');
  ui = mountCoordinator(panel, { mode: 'panel', brandId: pageBrand(), onClose: closeCoordinator });
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeCoordinator(); } });
  drawButton(); ui.focus();
}
export function closeCoordinator({ focus = true } = {}) {
  if (!panel) return;
  panel.remove(); panel = null; ui = null; document.body.classList.remove('kd-on'); drawButton();
  const b = document.getElementById('kd-open'); if (focus && b) b.focus();
}
// Her sayfa geçişinde: düğme bağlanır, panel açık kalır ve yeni sayfanın markasına uyar; çalışma alanında panel kapanır
export function coordinatorOnRoute() {
  const b = document.getElementById('kd-open');
  if (b) b.onclick = () => (panel ? closeCoordinator() : openCoordinator());
  if (panel && (parseRoute().page === 'coordinator' || !state.brands.length)) closeCoordinator({ focus: false });
  if (ui) ui.setBrand(pageBrand());
  drawButton();
}
async function refreshCount() { try { count = (await api.coordinator()).commands.length; drawButton(); } catch { /* sayı alınamazsa rozet eski kalır */ } }
export function initCoordinator() { document.addEventListener(CHANGED, refreshCount); refreshCount(); }

// --- Yönetim Merkezi'ndeki günlük özet ---
export async function mountDaily(box) {
  const draw = d => {
    const parts = [d.lateCount && `<b class="kd-late">${d.lateCount} görev gecikti</b>`, d.todayCount && `bugün ${d.todayCount} görev var`, d.commands.length && `${d.commands.length} komut seni bekliyor`].filter(Boolean);
    box.innerHTML = `${icon('tasks')}<p><b>Koordinatör:</b> ${parts.length ? `${parts.join(', ')}.` : d.taskCount ? `bugüne iş yok, ${d.taskCount} açık görev var.` : 'açık görev yok.'}</p><div class="kd-acts"><button type="button" class="btn btn-sm" data-kd>Komut yaz</button><a class="btn btn-sm" href="#/koordinator">Çalışma alanını aç</a></div>`;
  };
  box.addEventListener('click', e => { if (e.target.closest('[data-kd]')) openCoordinator(); });
  const load = async () => { try { const d = await api.coordinator(); if (box.isConnected) draw(d); } catch { if (box.isConnected) box.remove(); } };
  const onChange = () => { if (!box.isConnected) return document.removeEventListener(CHANGED, onChange); load(); };
  document.addEventListener(CHANGED, onChange);
  await load();
}
