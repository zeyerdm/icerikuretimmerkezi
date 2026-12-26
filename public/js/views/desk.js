// Koordinatör sayfası (eski Ajanda ile birleşti): üstte komut kutusu, solda bütün markaların takvimi (hafta, ay, liste),
// sağda "Çalışma alanım" (görev sırası, notlar ve bugün bitenler, sekmeli).
// Takvim, marka takvimiyle aynı bileşendir (calendar.js, embedded). Görev ve not için mevcut API ve pencereler
// kullanılır; tam sayfa listeler panelin altındaki bağlantıyla açılır. Panel daraltılabilir; seçim hatırlanır.
import { api } from '../api.js';
import { esc, icon, toast, fmtDate, dateKey, addDays, timeAgo, timeStr, busy } from '../ui.js';
import { mountCoordinator, undoCommand, moves } from '../coordinator.js';
import { waitText, doneText } from '../rules.js';
import { renderCalendar } from './calendar.js';
import { taskModal, noteModal } from './forms.js';

const PANEL = 'ium.agenda.panel';
const TAB = 'ium.agenda.tab';
const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, v); } catch { /* tercih kaydedilemezse sorun değil */ } };
const DONE_SHOWN = 5; // son 7 günde biten görevlerden gösterilecek en çok sayı

export async function renderDesk(view) {
  const open = read(PANEL) !== '0';
  view.innerHTML = `<div class="kd-page"><section class="card kd-work" aria-label="Komut"></section>
    <div class="aj-page${open ? '' : ' closed'}">
      <section class="aj-cal" id="desk-cal" aria-label="Takvim"></section>
      <div class="aj-side">
        <button type="button" class="btn btn-primary aj-new" data-plan title="İçerik planla" aria-label="İçerik planla">${icon('plus')}<span>İçerik planla</span></button>
        <aside class="card aj-panel" aria-label="Çalışma alanım">
          <div class="aj-ph"><h2>Çalışma alanım</h2><button type="button" class="btn icon-btn btn-sm" data-panel aria-controls="aj-work"></button></div>
          <div id="aj-work" class="aj-work"></div>
        </aside>
      </div>
    </div></div>`;
  const root = view.querySelector('.aj-page');
  const toggle = root.querySelector('[data-panel]');
  const label = () => {
    const on = !root.classList.contains('closed');
    toggle.setAttribute('aria-expanded', String(on));
    toggle.setAttribute('aria-label', on ? 'Çalışma alanını daralt' : 'Çalışma alanını aç');
    toggle.title = toggle.getAttribute('aria-label');
    toggle.innerHTML = icon(on ? 'chevronRight' : 'chevronLeft');
  };
  label();
  toggle.addEventListener('click', () => { save(PANEL, root.classList.toggle('closed') ? '0' : '1'); label(); });
  // Eski "takvim" bağlantısıyla gelindiyse aylık görünümle açılır; menüden gelince son seçilen (ilk açılışta haftalık)
  const cal = renderCalendar(view.querySelector('#desk-cal'), { embedded: true, initialMode: location.hash === '#/takvim' ? 'ay' : null });
  root.querySelector('[data-plan]').addEventListener('click', () => cal.then(c => c.planNew()).catch(() => { /* takvim hatası sayfada gösterilir */ }));
  // Görev sırası komut kutusunun verisinden gelir: tek istek, iki yerde aynı sıra
  const panel = workPanel(view.querySelector('#aj-work'), () => top.changed());
  const top = mountCoordinator(view.querySelector('.kd-work'), { mode: 'page', onData: panel.setPlan });
  await Promise.all([cal, panel.ready]);
}

const TABS = { tasks: 'Görevler', notes: 'Notlar', done: 'Bitenler' };
function workPanel(el, changed) {
  let tab = TABS[read(TAB)] ? read(TAB) : 'tasks';
  let plan = null; let drawn = false; // plan: Koordinatör'ün görev sırası ve bugünün kayıtları
  let tasks = [];
  let notes = [];
  let categories = [];
  const today = dateKey(new Date());
  const brandTag = x => (x.brandName ? `<span class="brand-dot"><i style="background:${esc(x.brandColor || '#999')}"></i>${esc(x.brandName)}</span>` : '');
  const due = t => {
    if (!t.dueDate || t.done) return '';
    const late = t.dueDate < today;
    return `<span class="aj-due${late ? ' late' : ''}">${late ? 'Gecikti · ' : t.dueDate === today ? 'Bugün' : ''}${t.dueDate === today ? '' : esc(fmtDate(t.dueDate + 'T12:00', { day: 'numeric', month: 'short' }))}</span>`;
  };
  // Numara yalnız sırası gelmiş görevde; bekleyen görev, beklediğinin altında içeriden başlar ve kilitlidir
  const taskRow = t => `<li class="aj-task${t.done ? ' done' : ''}${t.p && t.p.depth ? ' kd-sub' : ''}" ${t.p && t.p.depth ? `style="--d:${Math.min(t.p.depth, 3)}"` : ''}>
      ${t.waiting && !t.done ? `<span class="kd-no">${icon('lock')}</span>` : `<button type="button" class="check-btn${t.done ? ' on' : ''}" data-done="${esc(t.id)}" aria-pressed="${t.done}" aria-label="${t.done ? 'Tamamlanmadı olarak işaretle' : 'Tamamlandı olarak işaretle'}: ${esc(t.title)}"></button>`}
      <button type="button" class="aj-main" data-edit="${esc(t.id)}"><span class="aj-tt">${t.p && t.p.no ? `<span class="aj-no">${t.p.no}.</span> ` : ''}${esc(t.title)}</span><span class="aj-meta">${brandTag(t)}${due(t)}${t.waiting ? `<span class="task-wait">${icon('lock')}${esc(waitText(t))}</span>` : ''}${t.priority === 'yuksek' && !t.done ? '<span class="prio prio-yuksek">Yüksek</span>' : ''}</span></button>${t.p && !t.done ? moves(t.p) : ''}</li>`;
  const noteRow = n => `<li class="aj-task${n.pinned ? ' pinned' : ''}">
      <button type="button" class="aj-main" data-edit="${esc(n.id)}"><span class="aj-tt">${esc(n.title || n.body.split('\n')[0].slice(0, 60))}</span>${n.title ? `<span class="aj-body">${esc(n.body.slice(0, 140))}${n.body.length > 140 ? '…' : ''}</span>` : ''}<span class="aj-meta">${brandTag(n)}<span>${timeAgo(n.updatedAt)}</span></span></button>
      <button type="button" class="btn btn-ghost icon-btn btn-sm pin-btn ${n.pinned ? 'on' : ''}" data-pin="${esc(n.id)}" aria-pressed="${n.pinned}" aria-label="${n.pinned ? 'Sabitlemeyi kaldır' : 'Sabitle'}">${icon('pin')}</button></li>`;

  const logRow = h => `<li class="aj-task kd-log${h.undone ? ' undone' : ''}"><time class="small muted" datetime="${esc(h.at)}">${timeStr(h.at)}</time><div class="aj-main"><span class="aj-tt">${esc(h.title)}</span><span class="aj-body">${esc(h.kind === 'komut' ? [h.brandNames.slice(0, 3).join(', '), `“${h.detail}”`].filter(Boolean).join(' · ') : h.detail)}</span></div>${h.canUndo ? `<button type="button" class="btn btn-sm" data-undo="${esc(h.id)}" aria-label="Geri al: ${esc(h.title)}">Geri al</button>` : ''}</li>`;

  async function load() {
    if (tab === 'done') return;
    if (tab === 'tasks') tasks = (await api.tasks({})).tasks;
    else ({ notes, categories } = await api.notes({}));
  }
  function list() {
    const since = addDays(new Date(), -7);
    const at = new Map((plan ? plan.tasks : []).map((p, i) => [p.id, { ...p, i }]));
    const rank = t => (at.has(t.id) ? at.get(t.id).i : at.size);
    const rows = tab === 'done' ? (plan ? plan.history : []).map(logRow) : tab === 'tasks'
      ? tasks.filter(t => !t.done).map(t => ({ ...t, p: at.get(t.id) })).sort((a, b) => rank(a) - rank(b)).concat(tasks.filter(t => t.done && t.completedAt && new Date(t.completedAt) >= since).sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt)).slice(0, DONE_SHOWN)).map(taskRow)
      : notes.slice(0, 30).map(noteRow);
    el.querySelector('#aj-list').innerHTML = rows.length ? `<ul class="aj-list">${rows.join('')}</ul>`
      : `<div class="w-empty">${icon(tab === 'notes' ? 'notes' : 'check')}<span>${{ tasks: 'Açık görev yok. Yukarıya yazarak ya da artı düğmesiyle ekleyebilirsin.', notes: 'Henüz not yok. Artı düğmesiyle ekleyebilirsin.', done: 'Bugün henüz tamamlanan işlem yok.' }[tab]}</span></div>`;
    const sum = el.querySelector('#aj-sum');
    if (sum) sum.textContent = plan ? [`${plan.taskCount} açık`, plan.lateCount && `${plan.lateCount} gecikti`, plan.waitCount && `${plan.waitCount} bekliyor`].filter(Boolean).join(', ') : '';
  }
  async function refresh() { await load(); if (drawn) list(); }
  // Görev değişince sıra da değişir: komut kutusu yeniden yükler ve setPlan ile buraya döner
  const saved = () => (tab === 'notes' ? refresh() : changed());
  function draw() {
    const isTask = tab === 'tasks';
    el.innerHTML = `<div class="aj-tabs"><div class="seg" role="tablist" aria-label="Çalışma alanı">
          ${Object.entries(TABS).map(([k, w]) => `<button type="button" role="tab" id="aj-tab-${k}" data-tab="${k}" aria-controls="aj-list" aria-selected="${tab === k}" class="${tab === k ? 'active' : ''}">${w}</button>`).join('')}</div>
        ${tab === 'done' ? '' : `<button type="button" class="btn icon-btn btn-sm" data-quick aria-expanded="false" aria-controls="aj-quick" aria-label="${isTask ? 'Görev ekle' : 'Not ekle'}" title="${isTask ? 'Görev ekle' : 'Not ekle'}">${icon('plus')}</button>`}</div>
      ${isTask ? '<p class="small muted" id="aj-sum"></p>' : ''}${tab === 'done' ? '' : `<form class="aj-quick" id="aj-quick" hidden>
        ${isTask ? '<input class="input" name="title" placeholder="Görev yaz, Enter ile ekle" maxlength="200" aria-label="Hızlı görev" data-mic>'
          : '<textarea class="textarea" name="body" rows="3" placeholder="Not yaz…" maxlength="5000" aria-label="Hızlı not" data-mic></textarea><label class="check small"><input type="checkbox" name="pinned"> Sabitle</label>'}
        <div class="row"><button type="button" class="btn btn-sm btn-ghost" data-detail>Ayrıntılı</button><span class="spacer"></span><button class="btn btn-sm btn-primary" type="submit">Ekle</button></div></form>`}
      <div class="w-scroll" id="aj-list" role="tabpanel" aria-labelledby="aj-tab-${tab}"></div>
      ${tab === 'done' ? '' : `<a class="small link aj-all" href="${isTask ? '#/gorevler' : '#/notlar'}">${isTask ? 'Bütün görevler' : 'Bütün notlar'} ›</a>`}`;
    drawn = true; list();
  }
  const quick = on => {
    const f = el.querySelector('#aj-quick');
    f.hidden = !on;
    el.querySelector('[data-quick]').setAttribute('aria-expanded', String(on));
    if (on) f.querySelector('.input, .textarea').focus();
  };
  const guard = fn => fn().catch(err => toast(err.message, 'error'));

  el.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const v = f.querySelector('.input, .textarea');
    if (!v.value.trim()) return v.focus();
    guard(async () => {
      await busy(e.submitter, () => (tab === 'tasks' ? api.createTask({ title: v.value.trim() }) : api.createNote({ body: v.value, pinned: f.pinned.checked })));
      f.reset();
      await saved();
      v.focus();
    });
  });
  el.addEventListener('click', e => {
    const hit = s => e.target.closest(s);
    const t = hit('[data-tab]');
    if (t) {
      if (t.dataset.tab === tab) return;
      tab = t.dataset.tab; save(TAB, tab);
      return guard(async () => { await load(); draw(); el.querySelector(`[data-tab="${tab}"]`).focus(); });
    }
    if (hit('[data-quick]')) return quick(el.querySelector('#aj-quick').hidden);
    if (hit('[data-detail]')) return tab === 'tasks' ? taskModal({ onSaved: saved }) : noteModal({ categories, onSaved: refresh });
    const d = hit('[data-done]');
    if (d) {
      const x = tasks.find(y => y.id === d.dataset.done);
      return guard(async () => { const r = await api.updateTask(x.id, { status: x.done ? 'yapilacak' : 'tamamlandi' }); toast(x.done ? 'Görev yeniden açıldı.' : doneText(r), 'success'); await saved(); });
    }
    const u = hit('[data-undo]');
    if (u) return guard(async () => { await busy(u, () => undoCommand(u.dataset.undo)); await saved(); });
    const m = hit('[data-move]');
    if (m) return guard(async () => {
      const { move, dir, to } = m.dataset;
      await api.moveTask(move, dir === 'up' ? { before: to } : { after: to }); await saved();
      const n = [...el.querySelectorAll(`[data-move="${CSS.escape(move)}"]`)]; const f = n.find(x => x.dataset.dir === dir && !x.disabled) || n.find(x => !x.disabled); if (f) f.focus({ preventScroll: true });
    });
    const p = hit('[data-pin]');
    if (p) { const n = notes.find(x => x.id === p.dataset.pin); return guard(async () => { await api.updateNote(n.id, { pinned: !n.pinned }); await refresh(); }); }
    const ed = hit('[data-edit]');
    if (ed) return tab === 'tasks' ? taskModal({ task: tasks.find(x => x.id === ed.dataset.edit), onSaved: saved }) : noteModal({ note: notes.find(x => x.id === ed.dataset.edit), categories, onSaved: refresh });
  });
  return {
    ready: load().then(draw),
    async setPlan(d) { plan = d; await refresh().catch(err => toast(err.message, 'error')); }
  };
}
