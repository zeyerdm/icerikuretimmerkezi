// Yönetim Merkezi: uygulama açılınca ilk görülen, markalardan bağımsız genel çalışma alanı.
// Bütün sayılar gerçek kayıtlardan gelir. Ekran içeriklerin tamamını indirmez: sayımı sunucu yapar, yalnız görünen satırlar gelir (GET /api/center).
import { api } from '../api.js';
import { badgeList } from '../badges.js';
import { maybeStartTour } from '../tour.js';
import { enhanceMics } from '../dictation.js';
import { esc, icon, toast, timeAgo, fmtDate, timeStr, sameDay, addDays, startOfDay, startOfWeek, busy, TR_DAYS_SHORT } from '../ui.js';
import { state, refreshBrands, go, openDemoBrand } from '../app.js';
import { deskCounts } from '../stats.js';
import { isTaskLate, localDay, waitText, doneText } from '../rules.js';
import { contentModal, taskModal, noteModal } from './forms.js';
import { mountDesk } from './approvalDesk.js';
import { watchCoordinator, auditHtml, openCoordinator } from '../coordinator.js';
import { teamStrip, teamPanel } from '../office.js';
import { openTemplateAudit } from '../templateAudit.js';

export async function renderCenter(view) {
  view.innerHTML = '<div class="center" aria-busy="true"><div class="skeleton" style="height:200px"></div><div class="kpis">' + '<div class="skeleton" style="height:150px"></div>'.repeat(5) + '</div><div class="grid-2"><div class="skeleton" style="height:320px"></div><div class="skeleton" style="height:320px"></div></div></div>';
  const d = await api.center();
  const week = d.week;
  const openTasks = d.tasks;
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
  // Selam satırı: tabloda bir iş bitince de yeniden hesaplanır
  const headline = () => {
    const n = deskCounts(d);
    const gap = n.gap ? ` <b>${n.gap}</b> markanın önümüzdeki 7 gün için içerik planı eksik.` : '';
    if (n.jobs) return `${hello}, <b id="w-count">${n.jobs}</b> iş seni bekliyor.${gap}`;
    return gap ? `${hello}. Onay bekleyen ya da geciken içeriğin yok.${gap}` : `${hello}! Masan temiz`;
  };

  const today = localDay();
  const lateTasks = openTasks.filter(t => isTaskLate(t, today));
  const todayTasks = openTasks.filter(t => t.dueDate === today);
  const restTasks = openTasks.filter(t => !t.dueDate || t.dueDate > today);

  view.innerHTML = `
    <div class="center ops">
      ${d.brands.length ? `
      <header class="cx-head"><div><h1>Yönetim Merkezi <span class="cx-date">${esc(fmtDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' }))}</span></h1><p id="w-head">${headline()}</p></div>
        <div class="w-actions">
          <button class="btn btn-ghost" data-act="task">${icon('tasks')}Görev ekle</button>
          <button class="btn btn-ghost" data-act="note">${icon('notes')}Not al</button>
          <a class="btn btn-ghost" href="#/marka/yeni">${icon('brands')}Yeni marka</a>
          <button class="btn btn-primary" data-act="plan">${icon('plus')}İçerik planla</button>
        </div></header>
      <section class="card cx-stats" id="cx-stats" aria-label="Bütün markaların durumu"></section>
      <section class="cx-team" id="cx-team" aria-label="Dijital ofis"></section>
      <div class="cx-grid"><section class="card apdesk" id="apdesk" aria-label="Markalar"></section>
        <section class="card cx-side" id="cx-side" aria-label="Yayın planı"></section></div>` : `
      <section class="card welcome">
        <div class="w-orb"></div><span class="w-deco d1">✦</span><span class="w-deco d2">★</span><span class="w-deco d3">✿</span>
        <div class="w-text">
          <div class="w-slogan"><img src="/img/logo.svg" alt="">Zanvas · Fikirden üretime, her şey tek merkezde</div>
          <div class="w-date">${esc(fmtDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
            <h1>İlk markanı oluştur</h1>
            <p>Burası senin yönetim merkezin: bütün markalarının takvimi, görevleri, notları ve üretim istatistikleri burada toplanır. Başlamak için bir marka oluştur.</p>
            <form id="onboard-form" class="w-onboard">
              <input class="input" name="name" placeholder="Marka adı" required maxlength="80" aria-label="Marka adı">
              <input class="input" name="sector" placeholder="Sektör (ör. kafe, yazılım)" maxlength="120" aria-label="Sektör">
              <button class="btn btn-primary" type="submit">Oluştur</button>
            </form>
            <div class="w-actions"><span class="small muted">Önce nasıl çalıştığını görmek mi istersin?</span><button class="btn btn-ghost" type="button" id="demo-btn">☕ Örnek markayla keşfet</button></div>
        </div>
      </section>`}
      <div class="ops-three">
        <section class="card ops-col tone-violet">
          <div class="card-head"><h3><span class="h-ic">${icon('tasks')}</span>Bugünün işleri <span class="count">${d.taskCount}</span></h3><a class="small link" href="#/gorevler">Tüm görevler ›</a></div>
          <form id="quick-task" class="input-plus"><input class="input" name="title" placeholder="Hızlı görev ekle…" maxlength="200" aria-label="Hızlı görev" data-mic><button type="submit" aria-label="Görev ekle">${icon('plus')}</button></form>
          <div class="ops-scroll">${openTasks.length ? `<ul class="task-mini">${[...lateTasks, ...todayTasks, ...restTasks].map(taskRow).join('')}</ul>${d.taskCount > openTasks.length ? `<a class="small link" href="#/gorevler">${d.taskCount - openTasks.length} görev daha</a>` : ''}`
            : emptyCta('check', 'Bugün için görev yok', 'Yapılacakları buraya ekle; gecikenler kırmızıyla öne çıkar.', 'İlk görevini ekle', 'focus-task')}</div>
        </section>
        <section class="card ops-col tone-peach" id="upcoming-days"><div class="card-head"><h3><span class="h-ic">${icon('star')}</span>Yaklaşan özel günler</h3><a class="small link" href="#/masa">Takvim ›</a></div><div class="ops-scroll"><div class="skeleton" style="height:120px"></div></div></section>
        <section class="card ops-col tone-lemon" id="recent-notes"><div class="card-head"><h3><span class="h-ic">${icon('notes')}</span>Son notlar</h3><a class="small link" href="#/notlar">Tüm notlar ›</a></div>${noteList(d.notes)}</section>
      </div>
      ${d.brands.length ? `<section class="card w-side w-week" aria-label="Bu haftanın özeti">
        <div class="w-side-top"><span class="w-side-title">Bu hafta</span><span class="kpi k1" title="Yönetilen marka"><span class="kpi-num">${d.brands.length}</span> aktif marka</span></div>
        <div class="w-chips"><span class="wc c1"><b>${week.created}</b>üretim</span><span class="wc c2"><b>${week.completed}</b>tamamlanan</span><span class="wc c3"><b>${week.scheduledPending}</b>yayın bekliyor</span></div>
        ${(() => { const list = badgeList({ ...d.badges, weekCreated: week.created }); return list.length ? `<div class="badge-row" aria-label="Rozetler">${list.slice(0, 3).map(x => `<span class="bdg bdg-${x.tone}">${x.icon} ${esc(x.text)}</span>`).join('')}</div>` : ''; })()}
        ${d.activity ? `<div class="w-side-last" title="${esc(d.activity.summary)}">${icon('refresh')}<span>${esc(d.activity.summary)}</span><em>${timeAgo(d.activity.createdAt)}</em></div>` : ''}
        <a class="small link" href="#/analizler">Tüm analizler ›</a>
      </section>` : ''}
    </div>`;

  const deskBox = view.querySelector('#apdesk');
  if (deskBox) {
    const side = () => { view.querySelector('#cx-side').innerHTML = weekPlan(d.week.days) + nextUp(d.upcoming); };
    side();
    let desk = null;
    const crew = team(view.querySelector('#cx-team'), d, k => desk.show(k));
    desk = mountDesk(deskBox, view.querySelector('#cx-stats'), d, {
      refresh: () => renderCenter(view),
      onChange: async () => {
        try { Object.assign(d, await api.center()); } catch (err) { return toast(`Kaydedildi ama liste yenilenemedi: ${err.message}`, 'error'); }
        if (!deskBox.isConnected) return;
        view.querySelector('#w-head').innerHTML = headline(); side(); crew.redraw();
        view.querySelector('.w-week .c2 b').textContent = d.week.completed; view.querySelector('.w-week .c3 b').textContent = d.week.scheduledPending;
      }
    });
  }

  // Önümüzdeki 30 gün: özel günler; her birinde "Planla" o güne başlıklı içerik penceresi açar
  (async () => {
    const box = view.querySelector('#upcoming-days');
    if (!box) return;
    const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const now = new Date();
    try {
      const { days } = await api.specialDays(iso(now), iso(new Date(now.getTime() + 45 * 86400000)));
      const list = days.filter(x => x.date >= iso(now) || !x.end).slice(0, 5);
      box._days = list;
      box.querySelector('.skeleton').outerHTML = list.length
        ? `<ul class="sd-list">${list.map((x, i) => { const dt = new Date(`${x.date}T12:00:00`); const left = Math.round((dt - new Date(iso(now) + 'T12:00:00')) / 86400000); return `<li class="sd-item cat-${esc(x.category)}" title="${esc(x.tip)}"><span class="sd-date"><b>${dt.getDate()}</b>${esc(fmtDate(dt, { month: 'short' }))}</span><span class="sd-name"><b>${esc(x.name)}</b><em>${left <= 0 ? 'bugün' : `${left} gün sonra`} · ${esc(x.categoryLabel)}</em></span>${d.brands.length ? `<button class="btn btn-sm" data-sd="${i}">Planla</button>` : ''}</li>`; }).join('')}</ul>`
        : '<p class="card-text">Önümüzdeki 45 günde özel gün yok.</p>';
    } catch { box.remove(); }
  })();

  const refresh = () => renderCenter(view);
  const onboard = view.querySelector('#onboard-form');
  if (onboard) onboard.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(onboard);
    if (!String(fd.get('name')).trim()) { onboard.name.focus(); return toast('Marka adını yaz.', 'error'); }
    try {
      const { brand } = await busy(e.submitter || onboard.querySelector('[type=submit]'), () => api.createBrand({ name: fd.get('name'), sector: fd.get('sector') }));
      await refreshBrands();
      toast('Marka oluşturuldu. Şimdi kimliğini adım adım kuralım.', 'success');
      go('#/m/' + brand.id + '/kur');
    } catch (err) { toast(err.message, 'error'); }
  });
  const demoBtn = view.querySelector('#demo-btn');
  if (demoBtn) demoBtn.addEventListener('click', () => busy(demoBtn, openDemoBrand).catch(err => toast(err.message, 'error')));
  view.querySelector('#quick-task').addEventListener('submit', async e => {
    e.preventDefault();
    const input = e.target.title;
    if (!input.value.trim()) return;
    try { await api.createTask({ title: input.value }); toast('Görev eklendi.', 'success'); refresh(); } catch (err) { toast(err.message, 'error'); }
  });

  // Oluştur menüsü dışarı tıklayınca / Esc ile kapanır
  const closeCreate = ev => { const pop = view.querySelector('.create-pop'); if (!pop || pop.hidden) return; if (ev.type === 'keydown' ? ev.key === 'Escape' : !ev.target.closest('.create-menu')) { pop.hidden = true; view.querySelector('[data-create]').setAttribute('aria-expanded', 'false'); } };
  document.addEventListener('click', closeCreate, true);
  document.addEventListener('keydown', closeCreate);
  window.addEventListener('hashchange', () => { document.removeEventListener('click', closeCreate, true); document.removeEventListener('keydown', closeCreate); }, { once: true });

  view.onclick = async e => {
    const act = e.target.closest('[data-act]');
    if (act && view.querySelector('.create-pop')) view.querySelector('.create-pop').hidden = true;
    try {
      if (act && act.dataset.act === 'plan') return contentModal({ date: addDays(startOfDay(new Date()), 1).setHours(12), onSaved: refresh });
      if (act && act.dataset.act === 'task') return taskModal({ onSaved: refresh });
      if (act && act.dataset.act === 'note') return noteModal({ onSaved: refresh });
      if (act && act.dataset.act === 'demo') return await busy(act, openDemoBrand);
    } catch (err) { return toast(err.message, 'error'); }
    const item = e.target.closest('[data-content]');
    if (item) {
      // Özet listede not alanı yok; düzenleme için içeriğin tamamı alınır
      try { const { content } = await api.content(item.dataset.content); return contentModal({ content, onSaved: refresh }); } catch (err) { return toast(err.message, 'error'); }
    }
    const done = e.target.closest('[data-task-done]');
    if (done) {
      try { toast(doneText(await api.updateTask(done.dataset.taskDone, { status: 'tamamlandi' })), 'success'); refresh(); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const taskEdit = e.target.closest('[data-task]');
    if (taskEdit) return taskModal({ task: d.tasks.find(t => t.id === taskEdit.dataset.task), onSaved: refresh });
    const note = e.target.closest('[data-note-any]');
    if (note) { return noteModal({ note: d.notes.find(n => n.id === note.dataset.noteAny), onSaved: refresh }); }
    const cb = e.target.closest('[data-create]');
    if (cb) { const pop = view.querySelector('.create-pop'); pop.hidden = !pop.hidden; cb.setAttribute('aria-expanded', String(!pop.hidden)); return; }
    if (act && act.dataset.act === 'focus-task') return view.querySelector('#quick-task input').focus();
    const sd = e.target.closest('[data-sd]');
    if (sd) {
      const x = view.querySelector('#upcoming-days')._days[Number(sd.dataset.sd)];
      try { return contentModal({ date: new Date(`${x.date}T12:00:00`), title: `${x.name}: `, onSaved: refresh }); } catch (err) { return toast(err.message, 'error'); }
    }
    const open = e.target.closest('[data-open]');
    if (open) go('#/m/' + open.dataset.open);
  };
  view.onkeydown = e => {
    const card = e.target.closest && e.target.closest('[data-open]');
    if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go('#/m/' + card.dataset.open); }
  };
}

// Boş durum: küçük ikon, ne yapılacağını söyleyen kısa metin ve gerçek bir eylem düğmesi
function emptyCta(ic, title, text, cta, act) {
  return `<div class="empty-cta"><span class="ec-icon">${icon(ic)}</span><div><b>${esc(title)}</b><p>${esc(text)}</p></div><button class="btn btn-sm btn-primary" data-act="${act}">${icon('plus')}${esc(cta)}</button></div>`;
}

function taskRow(t) {
  const today = localDay();
  const due = t.dueDate ? (t.dueDate < today ? `<span class="due late">Gecikti · ${esc(fmtDate(t.dueDate + 'T12:00', { day: 'numeric', month: 'short' }))}</span>` : t.dueDate === today ? '<span class="due today">Bugün</span>' : `<span class="due">${esc(fmtDate(t.dueDate + 'T12:00', { day: 'numeric', month: 'short' }))}</span>`) : '';
  return `<li class="${t.dueDate && t.dueDate < today ? 'is-late' : t.dueDate === today ? 'is-today' : ''}"><button class="check-btn" data-task-done="${esc(t.id)}" aria-label="Tamamlandı olarak işaretle: ${esc(t.title)}"></button>
    <button class="task-title" data-task="${esc(t.id)}"><span>${esc(t.title)}</span><span class="task-meta">${due}<span class="prio prio-${esc(t.priority)}">${esc(t.priorityLabel)}</span>${t.waiting ? `<span class="task-wait">${icon('lock')}${esc(waitText(t))}</span>` : ''}${t.brandName ? `<span class="brand-dot"><i style="background:${esc(t.brandColor || '#999')}"></i>${esc(t.brandName)}</span>` : ''}</span></button></li>`;
}

// Bu hafta gün gün kaç içerik planlı; güne tıklayınca Ajanda açılır
function weekPlan(counts) {
  const days = counts.map((scheduled, i) => ({ scheduled, label: TR_DAYS_SHORT[i], date: addDays(startOfWeek(new Date()), i) }));
  const max = Math.max(1, ...counts);
  return `<div class="card-head"><h2>Bu haftanın yayın planı<span class="small muted cx-range">${esc(fmtDate(days[0].date, { day: 'numeric', month: 'short' }))} – ${esc(fmtDate(days[6].date, { day: 'numeric', month: 'short' }))}</span></h2><a class="small link" href="#/masa">Takvim ›</a></div>
    <div class="cx-bars">${days.map(x => `<a href="#/masa" class="${sameDay(x.date, new Date()) ? 'today' : ''}" aria-label="${esc(x.label)}: ${x.scheduled} içerik"><b>${x.scheduled}</b><i style="height:${x.scheduled ? Math.max(8, Math.round(x.scheduled / max * 78)) : 3}px"></i><span>${esc(x.label)}</span></a>`).join('')}</div>`;
}

// Bugün yayınlanacaklar; altında sıradaki günler (sunucu en çok 6 satır gönderir)
function nextUp(items) {
  const isToday = c => sameDay(c.scheduledAt, new Date());
  const row = c => `<button class="ag-item cx-pub" data-content="${esc(c.id)}"><span class="ag-time">${isToday(c) ? '' : `${esc(fmtDate(c.scheduledAt, { day: 'numeric', month: 'short' }))} `}${timeStr(c.scheduledAt)}</span><span class="cx-pub-t"><b>${esc(c.brandName)}</b> · ${esc(c.typeLabel)} · ${esc(c.title)}</span></button>`;
  const today = items.filter(isToday); const next = items.filter(c => !isToday(c));
  return `<h2>Bugün yayınlanacaklar</h2>${today.length ? today.map(row).join('') : '<p class="small muted">Bugün için planlı içerik yok.</p>'}
    ${next.length ? `<h3>Sıradakiler</h3>${next.map(row).join('')}` : ''}${items.length ? '' : '<button class="btn btn-sm" data-act="plan">Hemen planla</button>'}`;
}

// Son notlar: sabitlenenler önce, en fazla 2
function noteList(list) {
  return list.length ? `<div class="note-mini">${list.map(n => `
      <button class="note-chip" data-note-any="${esc(n.id)}"><b>${esc(n.title || n.body.split('\n')[0].slice(0, 60))}</b><span>${esc(n.body.slice(0, 120))}${n.body.length > 120 ? '…' : ''}</span>${n.brandName ? `<em><i style="background:${esc(n.brandColor || '#999')}"></i>${esc(n.brandName)}</em>` : ''}</button>`).join('')}</div>`
    : emptyCta('notes', 'Henüz not yok', 'Fikirlerini ve toplantı notlarını burada tut.', 'Not al', 'note');
}

// Dijital ofis gizlenebilir; tercih bu tarayıcıda hatırlanır. Durumlar gerçek kayıtları izler:
// bir iş sürerken sık, boştayken dakikada bir bakılır; ofis ya da sekme gizliyken istek gitmez.
const TEAM_KEY = 'ium.office.hidden';
function team(box, d, show) {
  const hidden = () => { try { return localStorage.getItem(TEAM_KEY) === '1'; } catch { return false; } };
  let office = null; let plan = null; let planBusy = false; let audit = false;
  let open = ''; // ayrıntısı görünen kişi
  const draw = () => {
    const at = box.contains(document.activeElement) ? document.activeElement : null;
    const back = at && (at.dataset.team ? `[data-team="${at.dataset.team}"]` : at.dataset.crew ? `[data-crew="${at.dataset.crew}"]` : '');
    const data = { office, plan, planBusy, counts: deskCounts(d), tasks: d.tasks };
    box.classList.toggle('is-off', hidden());
    box.innerHTML = `${hidden() ? '' : teamStrip(data, open) + teamPanel(open, data, plan ? auditHtml(plan.audit, audit) : '')}<button type="button" class="btn btn-sm btn-ghost tm-toggle" aria-expanded="${!hidden()}" ${hidden() ? '' : 'aria-label="Ekibi gizle" title="Ekibi gizle"'}>${icon(hidden() ? 'eye' : 'eyeOff')}${hidden() ? 'Ekibi göster' : ''}</button>`;
    const el = back && !hidden() && (box.querySelector(back) || box.querySelector(`[data-team="${open}"]`));
    if (el) el.focus({ preventScroll: true });
  };
  box.addEventListener('click', e => {
    const t = e.target.closest('[data-team]');
    if (t) { open = open === t.dataset.team ? '' : t.dataset.team; audit = false; t.focus({ preventScroll: true }); return draw(); }
    const act = e.target.closest('[data-crew]');
    if (act) { const k = act.dataset.crew; if (k === 'komut') return openCoordinator(); if (k === 'denetle') return void openTemplateAudit(); if (k === 'audit') { audit = true; return draw(); } return show(k); }
    const ideas = e.target.closest('[data-ideas]');
    if (ideas) { try { sessionStorage.setItem('ium.ideas.status', 'yeni'); } catch { /* süzgeç seçilmeden açılır */ } return go(`#/m/${ideas.dataset.ideas}/fikirler`); }
    if (!e.target.closest('.tm-toggle')) return;
    try { localStorage.setItem(TEAM_KEY, hidden() ? '0' : '1'); } catch { /* tercih kaydedilemezse sorun değil */ }
    draw(); box.querySelector('.tm-toggle').focus({ preventScroll: true });
  });
  const load = async () => {
    const r = await api.office(startOfDay(new Date()).toISOString()).catch(() => null);
    if (box.isConnected && r && JSON.stringify(r) !== JSON.stringify(office)) { office = r; draw(); }
  };
  const active = () => office && (office.fikirci.scanning || office.fikirci.writing || office.yazar.writing || office.yazar.queue.working || office.tasarimci.drawing || office.tasarimci.queue.working);
  async function watch() {
    if (!box.isConnected) return;
    if (!document.hidden && !hidden()) await load();
    setTimeout(watch, active() ? 4000 : 60000);
  }
  draw();
  watch();
  watchCoordinator(box, x => { if (JSON.stringify(x) !== JSON.stringify(plan)) { plan = x; draw(); } }, on => { planBusy = on; draw(); });
  return { redraw: () => { draw(); if (!hidden()) load(); } };
}
