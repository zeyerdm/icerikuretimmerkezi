// Hatırlatmalar: günün özeti (günde bir kez açılışta; üst çubuktaki zilden her zaman), geciken iş sayısı rozeti ve
// isteğe bağlı bilgisayar bildirimi (uygulama açıkken, yayın saatinden 30 dk önce). Tercihler bu tarayıcıda saklanır.
import { api } from './api.js';
import { esc, openModal, timeStr, fmtDate, icon, toast } from './ui.js';
import { notify } from './fx.js';

const PREF = 'ium.reminders';
const SHOWN = 'ium.summary.shown';
const NOTIFIED = 'ium.notified';
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* tercih kaydedilemezse sorun değil */ } }
};

export const reminderPrefs = () => Object.assign({ summary: true, notify: false, sound: true, tasks: true }, store.get(PREF, {}));
export function setReminderPrefs(p) { store.set(PREF, Object.assign(reminderPrefs(), p)); startNotifier(); }

export async function todaySummary(now = new Date()) {
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 1);
  const DONE = ['tamamlandi', 'yayinlandi'];
  const [today, past, tasks, sd, ins] = await Promise.all([
    api.contents({ from: start.toISOString(), to: end.toISOString() }),
    api.contents({ from: new Date(start.getTime() - 60 * 86400000).toISOString(), to: start.toISOString() }),
    api.tasks({}),
    api.specialDays(iso(start), iso(new Date(start.getTime() + 3 * 86400000))).catch(() => ({ days: [] })),
    api.insights().catch(() => ({ insights: [] }))
  ]);
  const todayKey = iso(start);
  const open = tasks.tasks.filter(t => !t.done && t.dueDate);
  return {
    today: today.contents.sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt)),
    overdueContents: past.contents.filter(c => !DONE.includes(c.status)),
    tasksToday: open.filter(t => t.dueDate === todayKey),
    overdueTasks: open.filter(t => t.dueDate < todayKey),
    special: sd.days.filter(d => !d.end || d.date >= todayKey),
    // Kural tabanlı uyarılar (plan boşluğu, onay bekleyen, üretim düşüşü…); geciken içerik/görev zaten yukarıda listelenir
    insights: (ins.insights || []).filter(i => !['geciken_icerik', 'geciken_gorev'].includes(i.kind)),
    // Komutla modda uyarılar zil sayacına ve şeride girmez; yalnız özet açılınca ya da asistana sorulunca görünür
    mode: ins.mode === 'komut' ? 'komut' : 'proaktif'
  };
}
export const pendingCount = s => s.today.filter(c => !['tamamlandi', 'yayinlandi'].includes(c.status)).length + s.overdueContents.length + s.tasksToday.length + s.overdueTasks.length;
// Zil rozeti: özet açılıp görülen bekleyen işler bir daha sayılmaz; yalnızca yeni bekleyen iş çıkınca rozet döner
const SEEN = 'ium.bell.seen';
const pendingIds = s => [...(s.mode === 'komut' ? [] : (s.insights || [])).filter(i => i.priority === 'yuksek').map(i => `i:${i.key}`), ...s.today.filter(c => !['tamamlandi', 'yayinlandi'].includes(c.status)).map(c => `c:${c.id}`), ...s.overdueContents.map(c => `o:${c.id}`), ...s.tasksToday.map(t => `t:${t.id}`), ...s.overdueTasks.map(t => `d:${t.id}`)];
export const unseenCount = s => { const seen = new Set(store.get(SEEN, [])); return pendingIds(s).filter(id => !seen.has(id)).length; };
export function markSummarySeen(s) {
  store.set(SEEN, pendingIds(s).slice(0, 500));
  document.querySelectorAll('#bell .bell-badge').forEach(b => b.remove());
  const bell = document.getElementById('bell'); if (bell) bell.setAttribute('aria-label', 'Günün özeti');
}

export const clearSummaryCache = () => { cache = null; };

export function openSummary(s) {
  if (s) markSummarySeen(s);
  const item = c => `<li><a href="#/m/${esc(c.brandId)}/takvim" data-close><span class="sum-dot" style="background:${esc(c.brandColor || '#7d6bf0')}"></span><b>${c.scheduledAt ? timeStr(c.scheduledAt) : ''}</b> ${esc(c.title)} <span class="muted small">· ${esc(c.brandName)} · ${esc(c.typeLabel)} · ${esc(c.statusLabel)}</span></a></li>`;
  const task = t => `<li><a href="#/gorevler" data-close>${esc(t.title)} <span class="muted small">${t.brandName ? '· ' + esc(t.brandName) : ''} · son tarih ${esc(fmtDate(t.dueDate + 'T12:00:00', { day: 'numeric', month: 'short' }))}</span></a></li>`;
  const sec = (title, list, fn, empty) => `<section class="sum-sec"><h4>${title} <span class="muted">${list.length}</span></h4>${list.length ? `<ul class="sum-list">${list.slice(0, 8).map(fn).join('')}</ul>${list.length > 8 ? `<div class="xsmall muted">+${list.length - 8} daha</div>` : ''}` : `<p class="small muted">${empty}</p>`}</section>`;
  openModal({
    title: `Günün özeti · ${fmtDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}`, submitLabel: 'Tamam',
    body: `${(s.insights || []).length ? `<section class="sum-sec"><h4>Öneriler ve uyarılar <span class="muted">${s.insights.length}</span></h4><ul class="sum-list ins-list">${s.insights.slice(0, 10).map(i => `<li class="ins-${esc(i.priority)}" data-ins="${esc(i.key)}"><span class="ins-dot" title="${i.priority === 'yuksek' ? 'Öncelikli' : i.priority === 'orta' ? 'Önemli' : 'Bilgi'}"></span><div class="grow"><b>${esc(i.title)}</b> <span class="muted small">· ${esc(i.brandName)}</span><div class="small muted">${esc(i.text)}</div></div><a class="btn btn-sm" href="${esc(i.action.href)}" data-close>${esc(i.action.label)}</a><button type="button" class="btn btn-sm btn-ghost" data-ins-hide="${esc(i.key)}" title="7 gün gösterme">Gizle</button></li>`).join('')}</ul>${s.insights.length > 10 ? `<div class="xsmall muted">+${s.insights.length - 10} daha</div>` : ''}</section>` : ''}
      ${sec('Bugün yayında', s.today, item, 'Bugün planlanmış içerik yok.')}
      ${s.overdueContents.length ? sec('Tarihi geçmiş, bitmemiş içerikler', s.overdueContents, item, '') : ''}
      ${sec('Bugün biten görevler', s.tasksToday, task, 'Bugün son günü olan görev yok.')}
      ${s.overdueTasks.length ? sec('Geciken görevler', s.overdueTasks, task, '') : ''}
      ${s.special.length ? `<section class="sum-sec"><h4>Yaklaşan özel günler</h4><ul class="sum-list">${s.special.map(d => `<li><a href="#/takvim" data-close>★ ${esc(d.name)} <span class="muted small">· ${esc(fmtDate(d.date + 'T12:00:00', { day: 'numeric', month: 'long', weekday: 'short' }))}</span></a></li>`).join('')}</ul></section>` : ''}
      <p class="xsmall muted mt-3">Uygulama günde ilk açıldığında üstte özet şeridi çıkar; bu pencereyi üst çubuktaki zilden her zaman açabilirsin. Ayarlar → Hatırlatmalar'dan şerit kapatılabilir, bilgisayar bildirimi açılabilir.</p>`,
    onSubmit: async () => {}
  });
  // Uyarıyı 7 gün gizle (sunucuda tutulur; aynı uyarı o süre boyunca tekrar çıkmaz)
  document.querySelector('.modal')?.addEventListener('click', async e => {
    const b = e.target.closest('[data-ins-hide]'); if (!b) return;
    e.preventDefault();
    try { await api.dismissInsight(b.dataset.insHide, 7); b.closest('li').remove(); cache = null; } catch (err) { toast(err.message, 'error'); }
  });
}

// Üst çubuktaki zil: bekleyen iş sayısı rozetiyle
let cache = null;
export async function bellHtml() {
  try {
    if (!cache || Date.now() - cache.at > 60000) cache = { at: Date.now(), s: await todaySummary() };
    const s = cache.s; const n = unseenCount(s); return { html: `<button type="button" class="bell" id="bell" aria-label="Günün özeti${n ? `: ${n} bekleyen iş` : ''}" title="Günün özeti">${icon('bell')}${n ? `<span class="bell-badge">${n > 99 ? '99+' : n}</span>` : ''}</button>`, summary: s };
  } catch { return { html: '', summary: null }; }
}

// Açılışta günde bir kez: sayfanın üstünde kapatılabilir ince şerit (ekranı kapatmaz); ayrıntı "Özeti aç" ile
export async function showDailyOnce() {
  const slot = document.getElementById('daily-slot');
  if (!slot || !reminderPrefs().summary) return;
  const key = iso(new Date());
  if (store.get(SHOWN, '') === key) return;
  try {
    const s = await todaySummary();
    const live = s.today.filter(c => !['tamamlandi', 'yayinlandi'].includes(c.status)).length;
    const parts = [
      live ? `bugün <b>${live}</b> içerik yayında` : '',
      s.overdueContents.length ? `<a class="daily-warn" href="#/takvim">${icon('alert')}<b>${s.overdueContents.length}</b> içeriğin tarihi geçti</a>` : '',
      s.tasksToday.length ? `<b>${s.tasksToday.length}</b> görevin son günü bugün` : '',
      s.overdueTasks.length ? `<a class="daily-warn" href="#/gorevler">${icon('alert')}<b>${s.overdueTasks.length}</b> görevin süresi doldu</a>` : '',
      s.mode !== 'komut' && (s.insights || []).length ? `<b>${s.insights.length}</b> öneri` : '',
      s.special.length ? `yaklaşan: ${esc(s.special[0].name)} (${esc(fmtDate(s.special[0].date + 'T12:00:00', { day: 'numeric', month: 'long' }))})` : ''
    ].filter(Boolean);
    if (!parts.length) return;
    slot.innerHTML = `<div class="daily${s.overdueContents.length || s.overdueTasks.length ? ' daily-has-warn' : ''}" role="status">${icon('bell')}<span><b>Günün özeti:</b> ${parts.join(' · ')}</span>
      <button type="button" class="btn btn-sm" data-daily-open>Özeti aç</button><button type="button" class="btn btn-sm btn-ghost icon-btn" data-daily-close aria-label="Kapat">${icon('x')}</button></div>`;
    const close = () => { store.set(SHOWN, key); slot.innerHTML = ''; };
    slot.querySelector('[data-daily-open]').addEventListener('click', () => { close(); openSummary(s); });
    slot.querySelector('[data-daily-close]').addEventListener('click', close);
  } catch { /* özet alınamazsa açılış engellenmez */ }
}

// Bilgisayar bildirimi: uygulama açıkken dakikada bir bakılır; yayın saatine 30 dk kala bir kez bildirilir
let timer = null;
export function startNotifier() {
  clearInterval(timer);
  const p = reminderPrefs();
  const desktop = p.notify && typeof Notification !== 'undefined' && Notification.permission === 'granted';
  if (!desktop && !p.tasks) return;
  const tick = async () => {
    try {
      const now = new Date();
      const done = store.get(NOTIFIED, []);
      // Yayın saatinden 30 dk önce (masaüstü bildirimi açıksa)
      if (desktop) {
        const soon = new Date(now.getTime() + 30 * 60000);
        const { contents } = await api.contents({ from: now.toISOString(), to: soon.toISOString() });
        for (const c of contents.filter(x => !['tamamlandi', 'yayinlandi'].includes(x.status) && !done.includes(x.id))) {
          notify(`${timeStr(c.scheduledAt)} · ${c.title}`, `${c.brandName} · ${c.typeLabel} · ${c.statusLabel}`, c.id);
          done.push(c.id);
        }
      }
      // Görev hatırlatması: son günü bugün olan ya da geciken açık görevler, günde bir kez (09:00'dan sonra)
      if (p.tasks && now.getHours() >= 9) {
        const day = iso(now);
        const { tasks } = await api.tasks({});
        for (const t of tasks.filter(x => !x.done && x.dueDate && x.dueDate <= day)) {
          const key = `t:${t.id}:${day}`;
          if (done.includes(key)) continue;
          const late = t.dueDate < day;
          notify(late ? `⏰ Geciken görev: ${t.title}` : `⏰ Bugün son gün: ${t.title}`, t.brandName || 'Görev', key);
          toast(late ? `⏰ Geciken görev: ${t.title}` : `⏰ Bugün son gün: ${t.title}`, 'info', 7000);
          done.push(key);
        }
      }
      store.set(NOTIFIED, done.slice(-300));
    } catch { /* bağlantı yoksa bir sonraki denemede */ }
  };
  tick();
  timer = setInterval(tick, 60000);
}
