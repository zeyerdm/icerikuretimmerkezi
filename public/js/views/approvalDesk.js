// Yönetim Merkezi'nin marka tablosu: her markanın haftalık planı, bekleyen işleri ve durumu; satır açılınca işler yerinde bitirilir.
// Yapay zekâ kullanmaz ve hiçbir yere paylaşım yapmaz; yalnız kayıtlı içeriklerin durumunu ve tarihini değiştirir.
import { api } from '../api.js';
import { esc, icon, toast, busy, openModal, brandAvatar } from '../ui.js';
import { state, go } from '../app.js';
import { brandRows, deskCounts, jobsOf, isWaiting } from '../stats.js';
import { drawThumb } from '../postCanvas.js';
import { contentModal } from './forms.js';
import { weekPlanModal } from './calendar.js';

const VIEW_KEY = 'ium.brands.cards';
const KINDS = { late: 'Geciken', wait: 'Onay bekleyen', gap: 'Planı eksik' };
const STATUS = { late: ['clock', 'Gecikiyor'], wait: ['check', 'Onay bekliyor'], gap: ['calendar', 'Planı eksik'], ok: ['check', 'Yolunda'], none: ['calendar', 'Plan yok'] };
const COLS = [['name', 'Marka'], ['plan', '7 günlük plan'], ['jobs', 'Bekleyen işler'], ['', 'Durum']];
const PAGE = 10; // ilk açılışta görünen marka
const JOBS = 5; // açılan satırda ilk görünen iş
const cards = () => { try { return localStorage.getItem(VIEW_KEY) === '1'; } catch { return false; } };
const fold = s => String(s).toLocaleLowerCase('tr-TR');
const localInput = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

// box: tablo kartı · stats: üstteki sayı şeridi · d: /api/center yanıtı · onChange: veri ve sayfanın geri kalanı yenilensin · refresh: sayfayı yeniden çiz
export function mountDesk(box, stats, d, { onChange, refresh }) {
  let kind = '';
  let query = '';
  let sort = { key: '', dir: 1 }; // boş: en acil marka üstte
  let limit = PAGE;
  let touched = null; // kullanıcının açıp kapattığı satırlar; null: varsayılan
  const full = new Map(); // "daha göster" denen markaların bütün işleri: marka|süzgeç → işler
  const seen = new Map(); // ekrandaki işler: kimlik → kayıt
  let undo = null; // { c, prev }
  const posts = new Map(); // küçük resimler: postId → kayıt
  const getPost = c => { if (!posts.has(c.postId)) posts.set(c.postId, api.post(c.brandId, c.postId).then(r => r.post).catch(() => null)); return posts.get(c.postId); };
  const jobKind = () => (kind === 'gap' ? '' : kind); // boş hafta markayı süzer, işleri değil
  const jobMatches = j => !jobKind() || (kind === 'wait' ? isWaiting(j.c) : kind === j.kind);
  const jobCount = b => ({ late: b.late, wait: b.wait, '': b.total })[jobKind()];
  const fullKey = id => `${id}|${jobKind()}`;
  const loadAll = async id => { const k = jobKind(); full.set(`${id}|${k}`, (await api.centerJobs(id, k)).jobs); };

  box.innerHTML = `
    <div class="bt-bar"><h2>Markalar</h2><div class="bt-chips" id="bt-chips"></div>
      <label class="bt-search">${icon('search')}<input type="search" id="bt-q" placeholder="Marka ara" aria-label="Marka ara" autocomplete="off"></label>
      <div class="bt-views" role="group" aria-label="Görünüm"><button type="button" data-view="0" aria-label="Liste" title="Liste">${icon('list')}</button><button type="button" data-view="1" aria-label="Kartlar" title="Kartlar">${icon('grid')}</button></div></div>
    <div class="bt-cols" id="bt-cols"></div><ul class="bt-list" id="bt-list"></ul><div class="bt-foot" id="bt-foot"></div>
    <div class="dk-snack" id="dk-snack" hidden><span class="dk-ok">${icon('check')}</span><span role="status" class="dk-note"></span><button type="button" class="btn btn-sm btn-primary" data-dk="made" hidden>Üretim tamam</button><button type="button" class="btn btn-sm btn-ghost" data-dk="undo">Geri al</button><button type="button" class="btn btn-sm btn-ghost icon-btn" data-dk="snack-x" aria-label="Bildirimi kapat">${icon('x')}</button></div>`;
  const $ = s => box.querySelector(s);

  function jobRow({ c, kind: k, why }) {
    const b = (a, label, primary) => `<button type="button" class="btn btn-sm ${primary ? 'btn-primary' : ''}" data-dk="${a}" data-id="${esc(c.id)}" aria-label="${label}: ${esc(c.title)}">${label}</button>`;
    seen.set(c.id, c);
    const acts = isWaiting(c) ? b('fix', 'Düzelt') + (k === 'late' ? b('date', 'Tarih ver') : '') + b('ok', 'Onayla', true) : b('date', 'Tarih ver') + b('shared', 'Paylaşıldı') + (c.stage === 'uretim' ? b('made', 'Üretim tamam', true) : c.stage ? b('open', 'Aç ve indir', true) : '');
    return `<li class="dk-row"><button type="button" class="dk-thumb ${c.postId ? '' : 'dk-ic'}" data-dk="look" data-id="${esc(c.id)}" aria-label="Önizle: ${esc(c.title)}">${c.postId ? `<canvas data-thumb="${esc(c.id)}" aria-hidden="true"></canvas><span class="dk-zoom">${icon('search')}</span>` : icon('edit')}</button>
      <div class="dk-main"><button type="button" class="dk-title" data-dk="open" data-id="${esc(c.id)}">${esc(c.title)}</button><span class="dk-type">${esc(c.typeLabel)}</span></div>
      <span class="dk-why ${k}">${icon(k === 'late' ? 'clock' : 'check')}${esc(why)}</span><div class="dk-acts">${acts}</div></li>`;
  }

  function brandRow(r, open) {
    const { b, goal } = r;
    const { plan, total } = b;
    const [ic, label] = STATUS[r.status];
    const id = esc(b.id);
    const all = full.get(fullKey(b.id));
    const shown = !open ? [] : all ? jobsOf(all, d.now) : jobsOf(b.jobs, d.now).filter(jobMatches).slice(0, JOBS);
    const left = all ? 0 : jobCount(b) - shown.length;
    return `<li class="bt-row ${open ? 'open' : ''}" data-row="${id}"><div class="bt-head">
        <button type="button" class="bt-toggle" data-toggle="${id}" aria-expanded="${open}">${brandAvatar(b, b.logoUrl, 'avatar-sm')}<b>${esc(b.name)}</b></button>
        <span class="bt-plan" title="${goal ? `Bugünden başlayarak 7 günde ${plan} içerik planlı; aylık hedefe göre 7 günlük hedef ${goal}` : `Bugünden başlayarak 7 günde ${plan} içerik planlı; aylık hedef girilmemiş`}">${goal ? `<b>${plan}/${goal}</b><i><i style="width:${Math.min(100, Math.round(plan / goal * 100))}%"></i></i>` : `<b>${plan}</b> planlı`}</span>
        <span class="bt-jobs">${total ? `<b>${total}</b> iş` : '<span class="muted">İş yok</span>'}</span>
        <span class="bt-pill ${r.status}">${icon(ic)}${label}</span>
        ${b.gap || !plan ? `<button type="button" class="bt-fill" data-dk="fill" data-b="${id}" aria-label="Haftayı planla: ${esc(b.name)}">Haftayı planla</button>` : '<span class="bt-fill"></span>'}
        <span class="bt-chev" aria-hidden="true">${icon('chevronDown')}</span></div>
      ${open ? `<div class="bt-body">${shown.length ? `<ul class="dk-list">${shown.map(jobRow).join('')}</ul>` : `<p class="dk-empty">${icon('check')}Bekleyen iş yok.</p>`}
        <div class="bt-more">${left > 0 ? `<button type="button" class="btn btn-sm btn-ghost" data-dk="jobs" data-b="${id}">${left} iş daha göster</button>` : ''}<a class="small link" href="#/m/${id}">Markaya git ›</a></div></div>` : ''}</li>`;
  }

  function draw() {
    const rows = brandRows(d);
    seen.clear();
    const n = deskCounts(d);
    stats.innerHTML = [['', 'layers', 'Aktif marka', n.brands, ''], ['wait', 'check', 'Onay bekleyen', n.wait, ''], ['late', 'clock', 'Geciken işler', n.late, ''], ['gap', 'calendar', 'Planı eksik marka', n.gap, 'Önümüzdeki 7 günün planı haftalık hedefin altında; hedefi olmayan markada son 30 günde üretim varken 7 günü boş']]
      .map(([k, ic, label, v, tip]) => `<button type="button" class="cx-stat ${k}" data-kind="${k}" aria-pressed="${kind === k}" ${tip ? `title="${tip}"` : ''}><span class="cx-ic">${icon(ic)}</span><span><em>${label}</em><b>${v}</b></span></button>`).join('');
    $('#bt-chips').innerHTML = `<button type="button" class="chip" data-kind="" aria-pressed="${!kind}">Tümü</button>${kind ? `<button type="button" class="chip" data-kind="${kind}" aria-pressed="true">${KINDS[kind]}</button>` : ''}`;
    box.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.view === '1') === cards())));
    box.classList.toggle('as-cards', cards());
    $('#bt-cols').innerHTML = COLS.map(([k, l]) => k ? `<button type="button" data-sort="${k}" aria-label="${l} sütununa göre sırala" class="${sort.key === k ? 'on' : ''}">${l}${sort.key === k ? icon(sort.dir > 0 ? 'chevronUp' : 'chevronDown') : ''}</button>` : `<span>${l}</span>`).join('');

    let list = rows.filter(r => fold(r.b.name).includes(fold(query.trim())) && (!kind || (kind === 'gap' ? r.b.gap : jobCount(r.b))));
    const val = { name: r => r.b.name, plan: r => (r.goal ? r.b.plan / r.goal : r.b.plan), jobs: r => r.b.total }[sort.key];
    if (val) list = [...list].sort((a, z) => (sort.key === 'name' ? val(a).localeCompare(val(z), 'tr') : val(a) - val(z)) * sort.dir);
    // Az markada işi olan her satır açık gelir; çok markada yalnız ilk işi olan marka
    const withJobs = list.filter(r => jobCount(r.b));
    const open = touched || new Set((rows.length <= 5 ? withJobs : withJobs.slice(0, 1)).map(r => r.b.id));
    const shown = list.slice(0, limit);
    const clean = !kind && !query && !n.late && !n.wait && !n.gap;
    $('#bt-list').innerHTML = shown.map(r => brandRow(r, open.has(r.b.id))).join('');
    $('#bt-foot').innerHTML = (clean ? `<p class="dk-empty">${icon('check')}Masan temiz: geciken, onay bekleyen ya da planı eksik marka yok.</p>` : '')
      + (!list.length ? `<p class="dk-empty">${icon('search')}${query ? 'Bu isimde marka bulunamadı.' : 'Bu seçimde bekleyen iş yok.'}</p>` : '')
      + (list.length > limit ? `<button type="button" class="btn btn-sm" data-dk="more">${list.length - limit} marka daha göster</button>` : '');
    box._open = open;
    thumbs(box);
  }

  // Tasarımlar satırlar çizildikten sonra gelir; her tasarım bir kez istenir
  const formatOf = p => state.meta.posts.formats[p.data.format] || state.meta.posts.formats['4:5'];
  function thumbs(root) {
    root.querySelectorAll('[data-thumb]').forEach(async cv => {
      const p = await getPost(seen.get(cv.dataset.thumb));
      if (!cv.isConnected) return;
      if (p && p.data && p.data.slides && p.data.slides[0]) return drawThumb(cv, p.data.slides[0], formatOf(p));
      cv.parentElement.classList.add('dk-ic'); cv.parentElement.innerHTML = icon('edit');
    });
  }

  function snack(text) { const s = $('#dk-snack'); s.hidden = !text; s.querySelector('[data-dk="made"]').hidden = !(undo && undo.c.stage === 'uretim'); s.querySelector('.dk-note').textContent = text; s.querySelector('[data-dk="undo"]').hidden = !undo; }
  // İş bitince özet yeniden alınır (küçük bir istektir); sayfa baştan yüklenmez, açık satırlar açık kalır
  async function settle(c, saved, message, prev) {
    Object.assign(c, { status: saved.status, done: saved.done, stage: saved.stage, scheduledAt: saved.scheduledAt });
    undo = prev ? { c, prev } : null;
    touched = new Set(box._open).add(c.brandId);
    const again = full.has(fullKey(c.brandId));
    full.clear();
    await Promise.all([onChange(), again && loadAll(c.brandId).catch(() => {})]);
    if (!box.isConnected) return;
    draw();
    snack(message);
    // Basılan düğme artık yok: klavye odağı kaybolmasın
    const next = undo ? $('[data-dk="undo"]') : box.querySelector(`[data-toggle="${CSS.escape(c.brandId)}"]`);
    if (next && !document.querySelector('.modal-backdrop')) next.focus({ preventScroll: true });
  }
  const before = c => ({ status: c.status, scheduledAt: c.scheduledAt, ...(c.stage === 'uretim' ? { produced: false } : {}) });

  // Onaylandıysa true; açık adımlar sorusunda vazgeçilirse false
  async function approve(c) {
    const prev = before(c);
    let r;
    try { r = await api.reviewContent(c.id, { action: 'onayla' }); } catch (err) {
      if (err.code !== 'CHECKLIST_OPEN') throw err;
      // Yapılacaklar listesi hiç kullanılmadıysa sorulmaz; yarım kaldıysa açık adımlar sayılıp sorulur (yanlış onay geri alınabilir)
      const { content } = await api.content(c.id);
      if (content.checklist.some(i => i.done) && !confirm(err.message.replace(/ Yine de onaylamak için.*$/, '\n\nYine de onaylansın mı?'))) return false;
      r = await api.reviewContent(c.id, { action: 'onayla', force: true });
    }
    await settle(c, r.content, `“${c.title}” onaylandı.${c.postId && !r.content.done ? ' Tasarımın son hâli indirilince tamamlanır.' : ''}`, prev);
    return true;
  }
  function fix(c) {
    openModal({
      title: 'Düzeltme iste', submitLabel: 'Geri gönder',
      body: `<p class="small muted">${esc(c.title)}</p><div class="field mt-2"><label for="dk-fix">Ne değişsin?</label><textarea class="textarea" id="dk-fix" name="note" rows="3" maxlength="1000" required placeholder="Örn: Başlık daha kısa olsun, logo sağ alta gelsin"></textarea></div>`,
      onSubmit: async fd => { const prev = before(c); const r = await api.reviewContent(c.id, { action: 'duzelt', note: fd.get('note') }); await settle(c, r.content, `“${c.title}” düzeltmeye gönderildi.`, prev); }
    });
  }
  function reschedule(c) {
    const day = new Date(); day.setDate(day.getDate() + 1);
    const old = c.scheduledAt ? new Date(c.scheduledAt) : null;
    day.setHours(old ? old.getHours() : 12, old ? old.getMinutes() : 0, 0, 0);
    openModal({
      title: 'Yeni tarih ver', submitLabel: 'Tarihi kaydet',
      body: `<p class="small muted">${esc(c.title)}</p><div class="field mt-2"><label for="dk-date">Yayın tarihi ve saati</label><input class="input" type="datetime-local" id="dk-date" name="at" value="${localInput(day)}" required></div>`,
      onSubmit: async fd => { const prev = before(c); const { content } = await api.updateContent(c.id, { scheduledAt: new Date(fd.get('at')).toISOString() }); await settle(c, content, `“${c.title}” yeni tarihe alındı.`, prev); }
    });
  }
  // Büyük önizleme: bütün sayfalar ve açıklama; onay bekleyen iş buradan da onaylanır
  async function look(c) {
    const [{ content }, p] = await Promise.all([api.content(c.id), c.postId ? getPost(c) : null]);
    const slides = (p && p.data && p.data.slides) || [];
    const text = [content.caption, content.hashtags].filter(Boolean).join('\n\n') || content.notes || '';
    const wait = isWaiting(c);
    const edit = () => (c.postId ? go(`#/m/${c.brandId}/post/${c.postId}`) : contentModal({ content, onSaved: refresh }));
    const m = openModal({
      title: c.title, submitLabel: wait ? 'Onayla' : 'Düzenle',
      body: `<div class="dk-look">${slides.length ? `<div class="dk-slides" tabindex="0" role="group" aria-label="Tasarımın sayfaları">${slides.map(() => '<canvas></canvas>').join('')}</div>` : ''}
        <p class="dk-caption">${text ? esc(text) : '<span class="muted">Bu içerikte henüz açıklama metni yok.</span>'}</p>${wait ? '<button type="button" class="btn btn-sm" data-look-edit>Düzenlemek için aç</button>' : ''}</div>`,
      onSubmit: async () => { if (!wait) return void setTimeout(edit); if (!(await approve(c))) throw new Error('Onaylanmadı.'); }
    });
    m.form.querySelectorAll('.dk-slides canvas').forEach((cv, i) => drawThumb(cv, slides[i], formatOf(p)));
    const e = m.form.querySelector('[data-look-edit]');
    if (e) e.addEventListener('click', () => { m.close(); edit(); });
  }

  const focus = s => { const el = document.querySelector(s); if (el) el.focus({ preventScroll: true }); };
  function pick(k, sel) { kind = kind === k ? '' : k; limit = PAGE; touched = null; draw(); focus(sel); }
  stats.addEventListener('click', e => { const b = e.target.closest('[data-kind]'); if (b) pick(b.dataset.kind, `.cx-stat[data-kind="${b.dataset.kind}"]`); });
  $('#bt-q').addEventListener('input', e => { query = e.target.value; limit = PAGE; touched = null; draw(); });

  box.addEventListener('click', async e => {
    const at = s => e.target.closest(s);
    if (at('.chip')) return pick(at('.chip').dataset.kind, '#bt-chips .chip');
    if (at('[data-view]')) { try { localStorage.setItem(VIEW_KEY, at('[data-view]').dataset.view); } catch { /* tercih kaydedilemezse sorun değil */ } return draw(); }
    if (at('[data-sort]')) { const k = at('[data-sort]').dataset.sort; sort = sort.key !== k ? { key: k, dir: k === 'name' ? 1 : -1 } : sort.dir === (k === 'name' ? 1 : -1) ? { key: k, dir: -sort.dir } : { key: '', dir: 1 }; draw(); return focus(`[data-sort="${k}"]`); }
    const btn = at('[data-dk]');
    if (!btn) {
      // Satırın boş yerine tıklamak da açıp kapatır
      if (!at('.bt-head')) return;
      const id = at('.bt-row').dataset.row;
      touched = new Set(box._open); if (!touched.delete(id)) touched.add(id);
      draw(); return focus(`[data-toggle="${CSS.escape(id)}"]`);
    }
    const act = btn.dataset.dk;
    const c = btn.dataset.id ? seen.get(btn.dataset.id) : undo && undo.c;
    try {
      if (act === 'ok') await busy(btn, () => approve(c));
      else if (act === 'fix') fix(c);
      else if (act === 'date') reschedule(c);
      else if (act === 'look') await look(c);
      else if (act === 'shared') { const prev = before(c); const r = await busy(btn, () => api.updateContent(c.id, { status: 'yayinlandi' })); if (r) await settle(c, r.content, `“${c.title}” yayınlandı olarak işaretlendi.`, prev); }
      else if (act === 'made') { const prev = before(c); const r = await busy(btn, () => api.updateContent(c.id, { produced: true })); if (r) await settle(c, r.content, `“${c.title}” için üretim tamamlandı.`, prev); }
      else if (act === 'undo') { const u = undo; const r = await busy(btn, () => api.updateContent(u.c.id, u.prev)); if (r) await settle(u.c, r.content, `“${u.c.title}” geri alındı.`, null); }
      else if (act === 'snack-x') { undo = null; snack(''); }
      else if (act === 'open') { if (c.postId) return go(`#/m/${c.brandId}/post/${c.postId}`); const { content } = await api.content(c.id); contentModal({ content, onSaved: refresh }); }
      else if (act === 'fill') weekPlanModal(btn.dataset.b, true, refresh, { thisWeekFirst: [1, 2, 3].includes(new Date().getDay()) }); // 7 günün çoğu hangi haftadaysa o
      else if (act === 'jobs') { await busy(btn, () => loadAll(btn.dataset.b)); touched = new Set(box._open); draw(); focus(`[data-toggle="${CSS.escape(btn.dataset.b)}"]`); }
      else if (act === 'more') { limit += 20; touched = new Set(box._open); draw(); }
    } catch (err) { toast(err.message, 'error'); }
  });
  draw();
  // Dijital ofisten: seçilen işleri tabloda gösterir
  return { show: k => { kind = k; limit = PAGE; touched = null; draw(); box.scrollIntoView({ behavior: 'smooth', block: 'start' }); focus('#bt-chips .chip[aria-pressed="true"]'); } };
}
