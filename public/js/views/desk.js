// Ajanda: solda bütün markaların takvimi (hafta, ay, liste), sağda "Çalışma alanım" (görevler ve notlar, sekmeli).
// Takvim, marka takvimiyle aynı bileşendir (calendar.js, embedded). Görev ve not için mevcut API ve pencereler
// kullanılır; tam sayfa listeler panelin altındaki bağlantıyla açılır. Panel daraltılabilir; seçim hatırlanır.
import { api } from '../api.js';
import { esc, icon, toast, fmtDate, dateKey, addDays, timeAgo, busy } from '../ui.js';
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
  view.innerHTML = `<div class="aj-page${open ? '' : ' closed'}">
      <section class="aj-cal" id="desk-cal" aria-label="Takvim"></section>
      <div class="aj-side">
        <button type="button" class="btn btn-primary aj-new" data-plan title="İçerik planla" aria-label="İçerik planla">${icon('plus')}<span>İçerik planla</span></button>
        <aside class="card aj-panel" aria-label="Çalışma alanım">
          <div class="aj-ph"><h2>Çalışma alanım</h2><button type="button" class="btn icon-btn btn-sm" data-panel aria-controls="aj-work"></button></div>
          <div id="aj-work" class="aj-work"></div>
        </aside>
      </div>
    </div>`;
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
  await Promise.all([cal, workPanel(view.querySelector('#aj-work'))]);
}

async function workPanel(el) {
  let tab = read(TAB) === 'notes' ? 'notes' : 'tasks';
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
  const taskRow = t => `<li class="aj-task${t.done ? ' done' : ''}">
      <button type="button" class="check-btn${t.done ? ' on' : ''}" data-done="${esc(t.id)}" aria-pressed="${t.done}" aria-label="${t.done ? 'Tamamlanmadı olarak işaretle' : 'Tamamlandı olarak işaretle'}: ${esc(t.title)}"></button>
      <button type="button" class="aj-main" data-edit="${esc(t.id)}"><span class="aj-tt">${esc(t.title)}</span><span class="aj-meta">${brandTag(t)}${due(t)}${t.waiting ? `<span class="task-wait">${icon('lock')}${esc(waitText(t))}</span>` : ''}${t.priority === 'yuksek' && !t.done ? '<span class="prio prio-yuksek">Yüksek</span>' : ''}</span></button></li>`;
  const noteRow = n => `<li class="aj-task${n.pinned ? ' pinned' : ''}">
      <button type="button" class="aj-main" data-edit="${esc(n.id)}"><span class="aj-tt">${esc(n.title || n.body.split('\n')[0].slice(0, 60))}</span>${n.title ? `<span class="aj-body">${esc(n.body.slice(0, 140))}${n.body.length > 140 ? '…' : ''}</span>` : ''}<span class="aj-meta">${brandTag(n)}<span>${timeAgo(n.updatedAt)}</span></span></button>
      <button type="button" class="btn btn-ghost icon-btn btn-sm pin-btn ${n.pinned ? 'on' : ''}" data-pin="${esc(n.id)}" aria-pressed="${n.pinned}" aria-label="${n.pinned ? 'Sabitlemeyi kaldır' : 'Sabitle'}">${icon('pin')}</button></li>`;

  async function load() {
    if (tab === 'tasks') tasks = (await api.tasks({})).tasks;
    else ({ notes, categories } = await api.notes({}));
  }
  function list() {
    const since = addDays(new Date(), -7);
    const rows = tab === 'tasks'
      ? tasks.filter(t => !t.done).concat(tasks.filter(t => t.done && t.completedAt && new Date(t.completedAt) >= since).sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt)).slice(0, DONE_SHOWN)).map(taskRow)
      : notes.slice(0, 30).map(noteRow);
    el.querySelector('#aj-list').innerHTML = rows.length ? `<ul class="aj-list">${rows.join('')}</ul>`
      : `<div class="w-empty">${icon(tab === 'tasks' ? 'check' : 'notes')}<span>${tab === 'tasks' ? 'Açık görev yok. Artı düğmesiyle ekleyebilirsin.' : 'Henüz not yok. Artı düğmesiyle ekleyebilirsin.'}</span></div>`;
  }
  async function refresh() { await load(); list(); }
  function draw() {
    const isTask = tab === 'tasks';
    el.innerHTML = `<div class="aj-tabs"><div class="seg" role="tablist" aria-label="Çalışma alanı">
          <button type="button" role="tab" id="aj-tab-tasks" data-tab="tasks" aria-controls="aj-list" aria-selected="${isTask}" class="${isTask ? 'active' : ''}">Görevler</button>
          <button type="button" role="tab" id="aj-tab-notes" data-tab="notes" aria-controls="aj-list" aria-selected="${!isTask}" class="${isTask ? '' : 'active'}">Notlar</button></div>
        <button type="button" class="btn icon-btn btn-sm" data-quick aria-expanded="false" aria-controls="aj-quick" aria-label="${isTask ? 'Görev ekle' : 'Not ekle'}" title="${isTask ? 'Görev ekle' : 'Not ekle'}">${icon('plus')}</button></div>
      <form class="aj-quick" id="aj-quick" hidden>
        ${isTask ? '<input class="input" name="title" placeholder="Görev yaz, Enter ile ekle" maxlength="200" aria-label="Hızlı görev" data-mic>'
          : '<textarea class="textarea" name="body" rows="3" placeholder="Not yaz…" maxlength="5000" aria-label="Hızlı not" data-mic></textarea><label class="check small"><input type="checkbox" name="pinned"> Sabitle</label>'}
        <div class="row"><button type="button" class="btn btn-sm btn-ghost" data-detail>Ayrıntılı</button><span class="spacer"></span><button class="btn btn-sm btn-primary" type="submit">Ekle</button></div></form>
      <div class="w-scroll" id="aj-list" role="tabpanel" aria-labelledby="aj-tab-${tab}"></div>
      <a class="small link aj-all" href="${isTask ? '#/gorevler' : '#/notlar'}">${isTask ? 'Bütün görevler' : 'Bütün notlar'} ›</a>`;
    list();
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
      await refresh();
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
    if (hit('[data-detail]')) return tab === 'tasks' ? taskModal({ onSaved: refresh }) : noteModal({ categories, onSaved: refresh });
    const d = hit('[data-done]');
    if (d) {
      const x = tasks.find(y => y.id === d.dataset.done);
      return guard(async () => { const r = await api.updateTask(x.id, { status: x.done ? 'yapilacak' : 'tamamlandi' }); toast(x.done ? 'Görev yeniden açıldı.' : doneText(r), 'success'); await refresh(); });
    }
    const p = hit('[data-pin]');
    if (p) { const n = notes.find(x => x.id === p.dataset.pin); return guard(async () => { await api.updateNote(n.id, { pinned: !n.pinned }); await refresh(); }); }
    const ed = hit('[data-edit]');
    if (ed) return tab === 'tasks' ? taskModal({ task: tasks.find(x => x.id === ed.dataset.edit), onSaved: refresh }) : noteModal({ note: notes.find(x => x.id === ed.dataset.edit), categories, onSaved: refresh });
  });
  await load();
  draw();
}
