// Onay masası: bütün markalarda bekleyen işler tek listede (geciken, onay bekleyen, gelecek haftası boş marka).
// Yapay zekâ kullanmaz ve hiçbir yere paylaşım yapmaz; yalnız kayıtlı içeriklerin durumunu ve tarihini değiştirir.
import { api } from '../api.js';
import { esc, icon, toast, busy, openModal, startOfDay } from '../ui.js';
import { state, go } from '../app.js';
import { deskItems } from '../stats.js';
import { drawThumb } from '../postCanvas.js';
import { officeScene, teamNote, scoutNote } from '../office.js';
import { contentModal } from './forms.js';
import { weekPlanModal } from './calendar.js';

const HIDE_KEY = 'ium.office.hidden';
const sceneHidden = () => { try { return localStorage.getItem(HIDE_KEY) === '1'; } catch { return false; } };
const KINDS = { late: 'Geciken', wait: 'Onay', gap: 'Boş hafta' };
const FIRST = 6; // ilk açılışta görünen satır
const localInput = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

// box: bölümün öğesi · d: /api/dashboard yanıtı · onChange: içerik değişince üst özet yenilensin · refresh: sayfayı yeniden çiz
export function mountDesk(box, d, { onChange, refresh }) {
  let kind = '';
  let brandId = '';
  let all = false;
  let undo = null; // { c, prev, label }
  let note = '';
  let scout = null; // Fikirci'nin bugünkü dökümü
  let found = []; // notun yanında açılacak markalar: { id, name, found }
  const posts = new Map(); // küçük resimler: postId → kayıt
  const color = b => (b.colors && b.colors.primary) || '#7d6bf0';

  function row(x) {
    const thumb = x.c && x.c.postId ? `<span class="dk-thumb"><canvas data-thumb="${esc(x.c.postId)}" data-brand="${esc(x.brandId)}" aria-hidden="true"></canvas></span>`
      : `<span class="dk-thumb dk-ic">${icon(x.kind === 'gap' ? 'calendar' : 'edit')}</span>`;
    const meta = `<span class="dk-meta"><span class="brand-dot"><i style="background:${esc(x.brandColor || '#7d6bf0')}"></i>${esc(x.brandName)}</span>${x.c ? `<span class="dk-type">${esc(x.c.typeLabel)}</span>` : ''}<span class="dk-why ${x.kind}">${esc(x.why)}</span></span>`;
    if (x.kind === 'gap') return `<li class="dk-row">${thumb}<div class="dk-main"><b class="dk-title">${esc(x.brandName)}: gelecek hafta boş</b>${meta}</div><div class="dk-acts"><button class="btn btn-sm" data-dk="fill" data-b="${esc(x.brandId)}">Haftayı planla</button></div></li>`;
    const b = (a, label, primary) => `<button class="btn btn-sm ${primary ? 'btn-primary' : ''}" data-dk="${a}" data-id="${esc(x.c.id)}" aria-label="${label}: ${esc(x.c.title)}">${label}</button>`;
    const acts = x.c.status === 'onay' ? b('fix', 'Düzelt') + (x.kind === 'late' ? b('date', 'Tarih ver') : '') + b('ok', 'Onayla', true)
      : b('date', 'Tarih ver') + b('shared', 'Paylaşıldı') + (x.c.stage === 'uretim' ? b('made', 'Üretim tamam', true) : x.c.stage ? b('open', 'Aç ve indir', true) : '');
    return `<li class="dk-row">${thumb}<div class="dk-main"><button class="dk-title" data-dk="open" data-id="${esc(x.c.id)}">${esc(x.c.title)}</button>${meta}</div><div class="dk-acts">${acts}</div></li>`;
  }

  function draw() {
    const items = deskItems(d);
    if (brandId && !d.brands.some(b => b.id === brandId)) brandId = '';
    const inBrand = items.filter(x => !brandId || x.brandId === brandId);
    const list = inBrand.filter(x => !kind || x.kind === kind);
    const shown = all ? list : list.slice(0, FIRST);
    const hidden = sceneHidden();
    const of = id => items.filter(x => x.brandId === id);
    const say = own => { const n = k => own.filter(x => x.kind === k).length; return [n('late') && `${n('late')} gecikti`, n('wait') && `${n('wait')} onay`, n('gap') && 'haftası boş'].filter(Boolean).join(' · ') || 'Hepsi tamam'; };
    const brands = d.brands.map(b => ({ b, own: of(b.id) })).sort((a, z) => z.own.length - a.own.length || a.b.name.localeCompare(z.b.name, 'tr'));
    box.innerHTML = `
      <div class="card-head"><h2 class="dk-h">Onay masası <span class="count">${items.length}</span></h2>
        <button class="btn btn-sm btn-ghost dk-toggle" data-dk="scene" aria-expanded="${!hidden}">${icon('eye')}${hidden ? 'Ofisi göster' : 'Ofisi gizle'}</button></div>
      ${hidden ? '' : officeScene({ contents: d.contents, count: items.length, scout })}
      ${d.brands.length > 1 ? `<div class="dk-brands" role="group" aria-label="Marka seç"><button class="dk-brand" data-brand="" aria-pressed="${!brandId}"><b>Bütün markalar</b><span>${items.length ? `${items.length} iş` : 'Hepsi tamam'}</span></button>
        ${brands.map(({ b, own }) => `<button class="dk-brand" data-brand="${esc(b.id)}" aria-pressed="${brandId === b.id}" style="--c:${esc(color(b))}"><b>${esc(b.name)}</b><span>${say(own)}</span></button>`).join('')}</div>` : ''}
      <div class="dk-bar"><div class="dk-kinds" role="group" aria-label="İş türü">${[['', 'Hepsi'], ...Object.entries(KINDS)].map(([k, l]) => { const n = inBrand.filter(x => !k || x.kind === k).length; return `<button class="chip" data-kind="${k}" aria-pressed="${kind === k}">${l} <span>${n}</span></button>`; }).join('')}</div>
        <p class="dk-note" role="status">${esc(note)}</p>${found.map(b => `<button class="btn btn-sm" data-dk="ideas" data-b="${esc(b.id)}">${esc(b.name)}: ${b.found} fikri aç</button>`).join('')}${undo && undo.c.stage === 'uretim' ? `<button class="btn btn-sm btn-primary" data-dk="made" data-id="${esc(undo.c.id)}">Üretim tamam</button>` : ''}${undo ? `<button class="btn btn-sm" data-dk="undo">${icon('undo')}Geri al</button>` : ''}</div>
      ${shown.length ? `<ul class="dk-list">${shown.map(row).join('')}</ul>` : `<p class="dk-empty">${icon('check')}${items.length ? 'Bu seçimde bekleyen iş yok.' : 'Masan temiz: geciken, onay bekleyen ya da boş hafta yok.'}</p>`}
      ${list.length > shown.length ? `<button class="btn btn-sm btn-ghost dk-more" data-dk="more">${list.length - shown.length} iş daha göster</button>` : ''}`;
    thumbs();
  }

  // Tasarımlar satırlar çizildikten sonra gelir; her tasarım bir kez istenir
  function thumbs() {
    const formats = state.meta.posts.formats;
    box.querySelectorAll('[data-thumb]').forEach(async cv => {
      const id = cv.dataset.thumb;
      if (!posts.has(id)) posts.set(id, api.post(cv.dataset.brand, id).then(r => r.post).catch(() => null));
      const p = await posts.get(id);
      const slide = p && p.data && p.data.slides && p.data.slides[0];
      if (!cv.isConnected) return;
      if (slide) drawThumb(cv, slide, formats[p.data.format] || formats['4:5']);
      else { cv.parentElement.classList.add('dk-ic'); cv.parentElement.innerHTML = icon('edit'); }
    });
  }

  // Sunucudan dönen durum eldeki kayda işlenir; sayfa baştan yüklenmez
  function settle(c, saved, message, prev) {
    Object.assign(c, { status: saved.status, statusLabel: saved.statusLabel, done: saved.done, stage: saved.stage, scheduledAt: saved.scheduledAt, completedAt: saved.completedAt });
    undo = prev ? { c, prev } : null;
    note = message;
    found = [];
    draw();
    onChange();
    // Basılan düğme artık yok: klavye odağı kaybolmasın
    const next = box.querySelector('[data-dk="undo"]') || box.querySelector('.dk-title, .chip');
    if (next && !document.querySelector('.modal-backdrop')) next.focus({ preventScroll: true });
  }
  const before = c => ({ status: c.status, scheduledAt: c.scheduledAt, ...(c.stage === 'uretim' ? { produced: false } : {}) });

  async function approve(btn, c) {
    const prev = before(c);
    let r;
    try { r = await busy(btn, () => api.reviewContent(c.id, { action: 'onayla' })); } catch (err) {
      if (err.code !== 'CHECKLIST_OPEN') throw err;
      // Yapılacaklar listesi hiç kullanılmadıysa sorulmaz; yarım kaldıysa açık adımlar sayılıp sorulur (yanlış onay geri alınabilir)
      const { content } = await api.content(c.id);
      if (content.checklist.some(i => i.done) && !confirm(err.message.replace(/ Yine de onaylamak için.*$/, '\n\nYine de onaylansın mı?'))) return;
      r = await busy(btn, () => api.reviewContent(c.id, { action: 'onayla', force: true }));
    }
    if (r) settle(c, r.content, `“${c.title}” onaylandı.${c.postId && !r.content.done ? ' Tasarımın son hâli indirilince tamamlanır.' : ''}`, prev);
  }
  function fix(c) {
    openModal({
      title: 'Düzeltme iste', submitLabel: 'Geri gönder',
      body: `<p class="small muted">${esc(c.title)}</p><div class="field mt-2"><label for="dk-fix">Ne değişsin?</label><textarea class="textarea" id="dk-fix" name="note" rows="3" maxlength="1000" required placeholder="Örn: Başlık daha kısa olsun, logo sağ alta gelsin"></textarea></div>`,
      onSubmit: async fd => { const prev = before(c); const r = await api.reviewContent(c.id, { action: 'duzelt', note: fd.get('note') }); settle(c, r.content, `“${c.title}” düzeltmeye gönderildi.`, prev); }
    });
  }
  function reschedule(c) {
    const day = new Date(); day.setDate(day.getDate() + 1);
    const old = c.scheduledAt ? new Date(c.scheduledAt) : null;
    day.setHours(old ? old.getHours() : 12, old ? old.getMinutes() : 0, 0, 0);
    openModal({
      title: 'Yeni tarih ver', submitLabel: 'Tarihi kaydet',
      body: `<p class="small muted">${esc(c.title)}</p><div class="field mt-2"><label for="dk-date">Yayın tarihi ve saati</label><input class="input" type="datetime-local" id="dk-date" name="at" value="${localInput(day)}" required></div>`,
      onSubmit: async fd => { const prev = before(c); const { content } = await api.updateContent(c.id, { scheduledAt: new Date(fd.get('at')).toISOString() }); settle(c, content, `“${c.title}” yeni tarihe alındı.`, prev); }
    });
  }

  function team(id) {
    found = [];
    if (id === 'fikirci') { note = scoutNote(scout); found = scout && !scout.scanning ? scout.brands.filter(b => b.found).slice(0, 3) : []; }
    else if (id === 'sen') { brandId = ''; kind = ''; note = 'Bütün markaların işleri listede.'; } else note = teamNote(id);
    draw();
    const g = box.querySelector(`[data-team="${id}"]`); if (g) g.focus({ preventScroll: true });
  }

  // Fikirci'nin durumu gerçek taramayı izler: tarama sürerken sık, boştayken dakikada bir bakılır; sekme gizliyken istek gitmez
  async function watch() {
    if (!box.isConnected) return;
    if (!document.hidden) {
      const r = await api.scout(startOfDay(new Date()).toISOString()).catch(() => null);
      if (!box.isConnected) return;
      if (r && JSON.stringify(r) !== JSON.stringify(scout)) {
        scout = r;
        const old = box.querySelector('.of-scene');
        const at = old && old.contains(document.activeElement) ? document.activeElement.dataset.team : '';
        if (old) old.outerHTML = officeScene({ contents: d.contents, count: deskItems(d).length, scout });
        if (at) box.querySelector(`[data-team="${at}"]`).focus({ preventScroll: true });
      }
    }
    setTimeout(watch, scout && scout.scanning ? 4000 : 60000);
  }

  box.addEventListener('click', async e => {
    const t = e.target.closest('[data-team]');
    if (t) return team(t.dataset.team);
    const br = e.target.closest('[data-brand].dk-brand');
    if (br) { brandId = br.dataset.brand; all = false; note = ''; found = []; draw(); return box.querySelector(`.dk-brand[data-brand="${CSS.escape(brandId)}"]`).focus({ preventScroll: true }); }
    const k = e.target.closest('[data-kind]');
    if (k) { kind = k.dataset.kind; all = false; note = ''; found = []; draw(); return box.querySelector(`[data-kind="${kind}"]`).focus({ preventScroll: true }); }
    const btn = e.target.closest('[data-dk]');
    if (!btn) return;
    const act = btn.dataset.dk;
    const c = btn.dataset.id && d.contents.find(x => x.id === btn.dataset.id);
    try {
      if (act === 'ok') await approve(btn, c);
      else if (act === 'fix') fix(c);
      else if (act === 'date') reschedule(c);
      else if (act === 'shared') { const prev = before(c); const r = await busy(btn, () => api.updateContent(c.id, { status: 'yayinlandi' })); if (r) settle(c, r.content, `“${c.title}” yayınlandı olarak işaretlendi.`, prev); }
      else if (act === 'made') { const prev = before(c); const r = await busy(btn, () => api.updateContent(c.id, { produced: true })); if (r) settle(c, r.content, `“${c.title}” için üretim tamamlandı.`, prev); }
      else if (act === 'undo') { const u = undo; const r = await busy(btn, () => api.updateContent(u.c.id, u.prev)); if (r) settle(u.c, r.content, `“${u.c.title}” geri alındı.`, null); }
      else if (act === 'open') { if (c.postId) return go(`#/m/${c.brandId}/post/${c.postId}`); const { content } = await api.content(c.id); contentModal({ content, onSaved: refresh }); }
      else if (act === 'ideas') { try { sessionStorage.setItem('ium.ideas.status', 'yeni'); } catch { /* süzgeç seçilmeden açılır */ } go(`#/m/${btn.dataset.b}/fikirler`); }
      else if (act === 'fill') weekPlanModal(btn.dataset.b, true, refresh);
      else if (act === 'more') { all = true; draw(); }
      else if (act === 'scene') { try { localStorage.setItem(HIDE_KEY, sceneHidden() ? '0' : '1'); } catch { /* tercih kaydedilemezse sorun değil */ } draw(); box.querySelector('[data-dk="scene"]').focus({ preventScroll: true }); }
    } catch (err) { toast(err.message, 'error'); }
  });
  draw();
  watch();
}
