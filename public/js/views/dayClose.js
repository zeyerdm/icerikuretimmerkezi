// Günü kapat penceresi: bugün yapılanlar, bitmiş olabilenler, açık kalanlar ve yarının listesi.
// Hiçbir seçim hazır gelmez; kullanıcı her açık iş için karar verir, "Günü kapat" deyince hepsi birlikte uygulanır.
import { api } from '../api.js';
import { esc, icon, toast, openModal, timeStr } from '../ui.js';

const kept = new Map(); // görev → seçim: pencere yanlışlıkla kapanırsa seçimler kaybolmaz
let keptDay = '';
const pick = id => kept.get(id) || {};
const ready = id => { const c = pick(id); return Boolean(c.act) && (c.act !== 'tarih' || Boolean(c.date)); };

// Tarihi bugün olmayan iş "bugünde" kalmaz: olduğu gibi açık kalır
const OPTIONS = (guess, isToday) => [['yarin', 'Yarına taşı'], ['birak', isToday ? 'Bugünde bırak' : 'Açık kalsın'], ['tarih', 'Tarih seç'], ['bitti', guess ? 'Evet, bitti' : 'Bitti'], ['iptal', 'İptal et']];
function row(t, d) {
  const c = pick(t.id); const guess = Boolean(t.proof);
  // Bitmiş görünen işte ilk soru "bitti mi"; ileri tarihli işi yarına çekmek önerilmez
  const list = OPTIONS(guess, t.dueDate === d.day).filter(([k]) => k !== 'yarin' || !t.dueDate || t.dueDate <= d.day);
  if (guess) list.unshift(...list.splice(list.findIndex(([k]) => k === 'bitti'), 1));
  return `<li class="dc-row" data-task="${esc(t.id)}"><b>${esc(t.title)}</b><span class="small muted">${esc(t.brandName || 'Markasız')} · ${t.late ? '<span class="late">Gecikti</span>, ' : ''}${esc(t.when)}${t.waits ? ` · ${esc(t.waits)}` : ''}</span>
    ${guess ? `<p class="dc-proof">${icon('check')}<span>${esc(t.proof)}</span></p>` : ''}
    <div class="dc-acts" role="group" aria-label="${esc(t.title)}">${list.map(([k, w]) => `<button type="button" class="btn btn-sm" data-act="${k}" aria-pressed="${c.act === k}">${w}</button>`).join('')}${c.act === 'tarih' ? `<input class="input" type="date" min="${d.tomorrow}" value="${esc(c.date || '')}" aria-label="${esc(t.title)}: yeni gün">` : ''}</div></li>`;
}

function html(d) {
  const guess = d.tasks.filter(t => t.proof); const open = d.tasks.filter(t => !t.proof);
  const undecided = d.tasks.filter(t => !ready(t.id)).length; const loose = open.filter(t => !ready(t.id)).length;
  const next = [...d.next.map(x => ({ title: x.title, brand: x.brandName, note: [x.kind === 'icerik' ? 'İçerik' : 'Görev', x.at && timeStr(x.at), x.note].filter(Boolean).join(' · ') })),
    ...d.tasks.filter(t => { const c = pick(t.id); return c.act === 'yarin' || (c.act === 'tarih' && c.date === d.tomorrow); }).map(t => ({ title: t.title, brand: t.brandName, note: 'Görev · bugünden taşınıyor' }))];
  return `<div class="dc">
    ${d.closedAt ? `<p class="small muted">Bugünü saat ${timeStr(d.closedAt)} için kapatmıştın; aşağıda şu an açık olanlar var.</p>` : ''}
    <section><h4>Bugün yapılanlar</h4>${d.done.length ? `<ul class="dc-done">${d.done.map(b => `<li><b>${esc(b.brandName)}:</b> ${esc(b.items.join(', '))}</li>`).join('')}</ul>` : '<p class="small muted">Bugün için tamamlanan kayıt yok.</p>'}</section>
    ${guess.length ? `<section><h4>Bitmiş olabilir</h4><p class="small muted">Adı tutan bir kayıt buldum. Bittiyse sen onayla.</p><ul>${guess.map(t => row(t, d)).join('')}</ul></section>` : ''}
    <section><div class="dc-head"><h4>Açık kalanlar</h4>${loose > 1 ? `<button type="button" class="btn btn-sm btn-ghost" data-all>Seçilmeyen ${loose} işi yarına taşı</button>` : ''}</div>${open.length ? `<ul>${open.map(t => row(t, d)).join('')}</ul>` : '<p class="small muted">Bugünden kalan açık iş yok.</p>'}${d.more ? `<p class="small muted">${d.more} iş daha var; önce bunları kapat, sonra yeniden aç.</p>` : ''}</section>
    <section><h4>Yarının listesi <span class="small muted">${esc(new Date(`${d.tomorrow}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' }))}</span></h4>${next.length ? `<ul class="dc-next">${next.map(x => `<li><b>${esc(x.title)}</b><span class="small muted">${esc([x.brand, x.note].filter(Boolean).join(' · '))}</span></li>`).join('')}</ul>` : '<p class="small muted">Yarın için planlı iş yok.</p>'}</section>
    <p class="dc-left small" role="status">${undecided ? `${undecided} iş karar bekliyor.` : d.tasks.length ? 'Hepsi seçildi. “Günü kapat” deyince uygulanır; geri alabilirsin.' : 'Karar bekleyen iş yok.'}</p>
  </div>`;
}

export async function openDayClose({ onDone }) {
  let d = await api.daySummary();
  if (keptDay !== d.day) { kept.clear(); keptDay = d.day; }
  let box;
  const draw = () => { box.innerHTML = html(d); };
  const { form } = openModal({
    title: 'Günü kapat', submitLabel: 'Günü kapat', body: '<div data-day-close></div>',
    async onSubmit() {
      const left = d.tasks.filter(t => !ready(t.id));
      if (left.length) { const r = box.querySelector(`[data-task="${CSS.escape(left[0].id)}"]`); r.scrollIntoView({ block: 'center' }); r.querySelector('button, input').focus({ preventScroll: true }); throw new Error(`Önce kalan ${left.length} işe karar ver.`); }
      let r;
      try { r = await api.closeDay({ token: d.token, choices: Object.fromEntries(d.tasks.map(t => [t.id, pick(t.id)])) }); } catch (err) {
        if (err.status === 409) { d = await api.daySummary(); draw(); }
        throw err;
      }
      kept.clear();
      toast(`${r.summary}.${r.ready.length ? ` Sırası gelen: ${r.ready.slice(0, 3).join(', ')}` : ''}`, 'success');
      onDone();
    }
  });
  box = form.querySelector('[data-day-close]'); draw();
  box.addEventListener('click', e => {
    if (e.target.closest('[data-all]')) { d.tasks.filter(t => !t.proof && !ready(t.id)).forEach(t => kept.set(t.id, { act: 'yarin' })); draw(); return form.querySelector('[type=submit]').focus(); }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.closest('[data-task]').dataset.task;
    kept.set(id, { ...(b.dataset.act === 'tarih' ? { date: pick(id).date } : {}), act: b.dataset.act }); draw();
    const r = box.querySelector(`[data-task="${CSS.escape(id)}"]`); (b.dataset.act === 'tarih' ? r.querySelector('input') : r.querySelector(`[data-act="${b.dataset.act}"]`)).focus({ preventScroll: true });
  });
  // Tarih yazılırken satır yeniden çizilmez (odak ve yazılan kaybolmasın); yalnız yarının listesi ve kalan sayısı yenilenir
  box.addEventListener('input', e => {
    if (!e.target.matches('input[type="date"]')) return;
    kept.set(e.target.closest('[data-task]').dataset.task, { act: 'tarih', date: e.target.value });
    const t = document.createElement('div'); t.innerHTML = html(d);
    ['.dc > section:last-of-type', '.dc-left', '.dc-head'].forEach(q => box.querySelector(q).replaceWith(t.querySelector(q)));
  });
  (box.querySelector('[data-act]') || form.querySelector('[type=submit]')).focus({ preventScroll: true });
}
