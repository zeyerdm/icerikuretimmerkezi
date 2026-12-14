// Bülten dökümü: markada bu hafta (ya da bu ay) neler yapıldı? Sistem tamamlanan içerikleri, işleri, kılavuz maddelerini,
// rakamları ve gelecek haftanın planını toplar; kullanıcı maddeleri düzenler, sıralar, bültene alır/çıkarır, sistem dışında
// yaptıklarını elle ekler. "Bültene aktar" seçilen bülten şablonundan tasarım açar (yapay zekâ kullanılmaz).
import { api } from '../api.js';
import { esc, icon, toast, pageHead } from '../ui.js';
import { go } from '../app.js';
import { downloadBlob, safeName } from '../titlePng.js';

const TEMPLATES = [
  ['hazir-bulten-aylik', 'Aylık sayı (dergi düzeni)'],
  ['hazir-bulten-haftalik', 'Haftalık özet (koyu)'],
  ['hazir-bulten-ferah-aylik', 'Kurum içi aylık (ferah mavi)'],
  ['hazir-bulten-duyuru', 'Yeni sayı duyurusu (tek görsel)']
];
const DAY = 86400000;
const ymd = t => new Date(t).toISOString().slice(0, 10);
const istToday = () => ymd(Date.now() + 3 * 3600000);
const mondayOf = d => { const t = Date.parse(d + 'T00:00:00Z'); return ymd(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY); };
const addDays = (d, n) => ymd(Date.parse(d + 'T00:00:00Z') + n * DAY);
const addMonths = (m, n) => { const [y, mo] = m.split('-').map(Number); const t = new Date(Date.UTC(y, mo - 1 + n, 1)); return t.toISOString().slice(0, 7); };
const shortDate = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }) : '';

// Sayfa durumu sayfalar arası korunur (geri dönünce aynı hafta/ay açılır)
const st = { mode: 'hafta', ws: null, month: null, tpl: TEMPLATES[0][0] };

export async function renderBulletin(view, brand, { embedded = false } = {}) {
  if (!st.ws) st.ws = mondayOf(istToday());
  if (!st.month) st.month = istToday().slice(0, 7);
  let cats = {};
  let weeks = []; // [{weekStart, label, title, note, items, stats, dismissedCount, dirty}]
  let stats = {};
  let label = '';

  async function load() {
    view.querySelector('[data-bd-body]').innerHTML = '<p class="muted">Döküm hazırlanıyor…</p>';
    try {
      if (st.mode === 'hafta') {
        const r = await api.bulletinWeek(brand.id, st.ws);
        cats = r.cats; weeks = [r.digest]; stats = r.digest.stats; label = r.digest.label;
      } else {
        const r = await api.bulletinMonth(brand.id, st.month);
        cats = r.cats; weeks = r.month.weeks; stats = r.month.stats; label = r.month.label;
      }
      weeks.forEach(w => { w.dirty = false; });
      draw();
    } catch (err) { view.querySelector('[data-bd-body]').innerHTML = `<div class="notice"><div>${esc(err.message)}</div></div>`; }
  }

  const dirty = () => weeks.some(w => w.dirty);
  const catOpts = sel => Object.entries(cats).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
  function badge(it) {
    if (it.source === 'elle') return '<span class="pill">Elle</span>';
    if (it.gone) return '<span class="pill pill-warn" title="Kaynak kayıt artık bu haftada görünmüyor; düzenlediğin için korundu">Kaynağı değişti</span>';
    if (it.edited) return '<span class="pill pill-ok">Sistem · düzenlendi</span>';
    if (it.fresh) return '<span class="pill pill-ok">Yeni</span>';
    return '<span class="pill">Sistem</span>';
  }
  function row(w, wi, it, i) {
    const showVal = it.cat === 'rakam' || it.value;
    return `<li class="bd-item${it.include === false ? ' off' : ''}" data-bd-item data-w="${wi}" data-i="${i}">
      <label class="bd-inc" title="Bültene al"><input type="checkbox" data-bd-f="include" ${it.include === false ? '' : 'checked'} aria-label="Bültene al"></label>
      <div class="bd-main">
        <div class="bd-line">
          <select class="select input-sm bd-cat" data-bd-f="cat" aria-label="Tür">${catOpts(it.cat)}</select>
          ${showVal ? `<input class="input input-sm bd-val" data-bd-f="value" value="${esc(it.value || '')}" placeholder="Sayı" aria-label="Sayı" maxlength="40">` : ''}
          <input class="input input-sm bd-title" data-bd-f="title" value="${esc(it.title)}" placeholder="Ne yaptık?" aria-label="Başlık" maxlength="200">
        </div>
        <textarea class="input input-sm bd-text" data-bd-f="text" rows="1" placeholder="Kısa açıklama (isteğe bağlı)" aria-label="Açıklama" maxlength="1000">${esc(it.text || '')}</textarea>
        <div class="bd-meta">${it.cat === 'rakam' ? '' : `<input type="date" class="input input-sm bd-date" data-bd-f="date" value="${esc(it.date || '')}" aria-label="Tarih">`} ${badge(it)}</div>
      </div>
      <div class="bd-tools no-print">
        <button type="button" class="btn btn-sm btn-ghost" data-bd-move="-1" title="Yukarı" aria-label="Yukarı" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="btn btn-sm btn-ghost" data-bd-move="1" title="Aşağı" aria-label="Aşağı" ${i === w.items.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="btn btn-sm btn-ghost" data-bd-del title="Çıkar" aria-label="Çıkar">✕</button>
      </div>
    </li>`;
  }
  function weekBlock(w, wi) {
    const inc = w.items.filter(i => i.include !== false).length;
    return `<section class="card bd-week" data-bd-week="${esc(w.weekStart)}" data-w="${wi}">
      <div class="bd-week-head">
        <div><h3>${esc(w.label)}</h3><p class="muted">${w.items.length} madde · ${inc} tanesi bültende${w.saved ? '' : ' · henüz kaydedilmedi'}</p></div>
        ${w.dismissedCount ? `<button type="button" class="btn btn-sm btn-ghost" data-bd-restore title="Listeden çıkardığın sistem maddelerini geri getirir">${icon('undo')}Çıkarılanları geri getir (${w.dismissedCount})</button>` : ''}
      </div>
      <label class="bd-lbl">Bülten başlığı <span class="muted">(boş kalırsa şablon “neler yaptık?” başlığını kullanır; *yıldız* arası vurgulanır)</span>
        <input class="input" data-bd-wf="title" value="${esc(w.title || '')}" maxlength="140" placeholder="Ör. Aralık’ta *birlikte* neler başardık?"></label>
      ${w.items.length ? `<ol class="bd-list">${w.items.map((it, i) => row(w, wi, it, i)).join('')}</ol>` : '<p class="muted bd-empty">Bu hafta için sistemde tamamlanan bir şey bulunamadı. Sistem dışında yaptıklarınızı aşağıdan ekleyebilirsin.</p>'}
      <button type="button" class="btn btn-sm" data-bd-add>${icon('plus')}Madde ekle</button>
      <label class="bd-lbl">Not <span class="muted">(yalnız sende kalır, bültene girmez)</span>
        <textarea class="input" data-bd-wf="note" rows="2" maxlength="4000">${esc(w.note || '')}</textarea></label>
    </section>`;
  }
  const statLine = () => [
    ['contents', 'içerik'], ['tasks', 'görev'], ['workItems', 'iş listesi maddesi'], ['guideItems', 'kılavuz maddesi'], ['posts', 'tasarım'], ['ideas', 'fikir']
  ].filter(([k]) => stats[k]).map(([k, l]) => `<span class="pill">${stats[k]} ${l}</span>`).join(' ') || '<span class="muted">Bu dönemde sistemde tamamlanan kayıt yok.</span>';

  function draw() {
    view.querySelector('[data-bd-label]').textContent = label;
    view.querySelector('[data-bd-body]').innerHTML = `
      <div class="bd-stats">${statLine()}</div>
      ${weeks.length ? weeks.map(weekBlock).join('') : '<p class="muted">Bu ayda hafta yok.</p>'}`;
    status();
  }
  function status(msg) {
    const el = view.querySelector('[data-bd-status]');
    if (!el) return;
    el.textContent = msg || (dirty() ? 'Kaydedilmemiş değişiklik var' : (weeks.some(w => w.saved) ? 'Kaydedildi' : 'Sistemden toplandı, henüz kaydedilmedi'));
    el.classList.toggle('warn', !msg && dirty());
  }

  async function save() {
    const todo = weeks.filter(w => w.dirty || (!w.saved && w.items.length));
    if (!todo.length) { status(); return true; }
    status('Kaydediliyor…');
    try {
      for (const w of todo) {
        const r = await api.saveBulletinWeek(brand.id, w.weekStart, { title: w.title, note: w.note, items: w.items });
        Object.assign(w, r.digest, { dirty: false });
      }
      if (st.mode === 'hafta') stats = weeks[0].stats;
      draw();
      return true;
    } catch (err) { status(); toast(err.message, 'error'); return false; }
  }

  function asText() {
    const lines = [`${label} bülten dökümü`, ''];
    for (const w of weeks) {
      const inc = w.items.filter(i => i.include !== false);
      if (!inc.length) continue;
      if (weeks.length > 1) lines.push(`— ${w.label}`);
      if (w.title) lines.push(w.title.replace(/\*/g, ''));
      for (const [k, v] of Object.entries(cats)) {
        const g = inc.filter(i => i.cat === k);
        if (!g.length) continue;
        lines.push(`${v}:`);
        g.forEach(i => lines.push(`• ${i.cat === 'rakam' && i.value ? i.value + ' ' : ''}${i.title}${i.text ? ` — ${i.text.replace(/\n+/g, ' ')}` : ''}${i.date ? ` (${shortDate(i.date)})` : ''}`));
      }
      lines.push('');
    }
    return lines.join('\n').trim() + '\n';
  }

  view.innerHTML = `
    ${embedded ? '' : pageHead({ title: 'Bülten dökümü', desc: 'Sistem her hafta tamamlanan içerikleri, işleri, kılavuz maddelerini ve rakamları toplar. Düzenle, sırala, sistem dışında yaptıklarınızı ekle; sonra tek tıkla bülten şablonuna aktar.' })}
    <div class="bd-bar card">
      <div class="seg" role="tablist" aria-label="Dönem">
        <button type="button" role="tab" data-bd-mode="hafta">Haftalık</button>
        <button type="button" role="tab" data-bd-mode="ay">Aylık</button>
      </div>
      <div class="bd-nav">
        <button type="button" class="btn btn-sm btn-ghost" data-bd-step="-1" aria-label="Önceki">${icon('back')}</button>
        <strong data-bd-label></strong>
        <button type="button" class="btn btn-sm btn-ghost bd-next" data-bd-step="1" aria-label="Sonraki">${icon('back')}</button>
        <button type="button" class="btn btn-sm btn-ghost" data-bd-now>Bugün</button>
      </div>
      <div class="bd-actions">
        <span class="muted bd-status" data-bd-status role="status"></span>
        <button type="button" class="btn btn-sm btn-primary" data-bd-save>${icon('check')}Kaydet</button>
      </div>
    </div>
    <div data-bd-body></div>
    <div class="card bd-export no-print">
      <div><h3>Bültene aktar</h3><p class="muted">Seçili maddeler şablonun başlık, öne çıkan, rakam ve “sırada ne var” kutularına yerleşir; açıklama metni de hazırlanır. Dolmayan kutular şablon örneği olarak kalır, yayından önce düzenle.</p></div>
      <div class="bd-export-row">
        <select class="select" data-bd-tpl aria-label="Bülten şablonu">${TEMPLATES.map(([id, n]) => `<option value="${id}" ${id === st.tpl ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <button type="button" class="btn btn-primary" data-bd-export>${icon('palette')}Tasarımı aç</button>
        <button type="button" class="btn" data-bd-copy>${icon('copy')}Metni kopyala</button>
        <button type="button" class="btn" data-bd-txt>${icon('download')}.txt indir</button>
      </div>
    </div>`;

  const setMode = () => view.querySelectorAll('[data-bd-mode]').forEach(b => { const on = b.dataset.bdMode === st.mode; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
  setMode();

  const itemOf = el => { const li = el.closest('[data-bd-item]'); return li ? { w: weeks[Number(li.dataset.w)], i: Number(li.dataset.i) } : null; };
  const weekOf = el => { const s = el.closest('[data-bd-week]'); return s ? weeks[Number(s.dataset.w)] : null; };
  const leaveOk = () => !dirty() || confirm('Kaydedilmemiş değişiklikler var. Kaydetmeden devam edilsin mi?');

  view.addEventListener('input', e => {
    const f = e.target.dataset.bdF; const wf = e.target.dataset.bdWf;
    if (f && f !== 'include' && f !== 'cat') { const x = itemOf(e.target); x.w.items[x.i][f] = e.target.value; x.w.dirty = true; status(); }
    if (wf) { const w = weekOf(e.target); w[wf] = e.target.value; w.dirty = true; status(); }
    if (e.target.matches('.bd-text')) { e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; }
  });
  view.addEventListener('change', e => {
    const f = e.target.dataset.bdF;
    if (f === 'include' || f === 'cat') {
      const x = itemOf(e.target); const it = x.w.items[x.i];
      if (f === 'include') it.include = e.target.checked; else it.cat = e.target.value;
      x.w.dirty = true; draw();
    }
    if (e.target.matches('[data-bd-tpl]')) st.tpl = e.target.value;
  });
  view.addEventListener('click', async e => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.bdMode) { if (t.dataset.bdMode === st.mode || !leaveOk()) return; st.mode = t.dataset.bdMode; if (st.mode === 'ay') st.month = addDays(st.ws, 3).slice(0, 7); setMode(); return load(); }
    if (t.dataset.bdStep) { if (!leaveOk()) return; const n = Number(t.dataset.bdStep); if (st.mode === 'hafta') st.ws = addDays(st.ws, 7 * n); else st.month = addMonths(st.month, n); return load(); }
    if (t.matches('[data-bd-now]')) { if (!leaveOk()) return; st.ws = mondayOf(istToday()); st.month = istToday().slice(0, 7); return load(); }
    if (t.matches('[data-bd-save]')) { if (await save()) toast('Bülten dökümü kaydedildi.', 'success'); return; }
    if (t.dataset.bdMove) {
      const x = itemOf(t); const j = x.i + Number(t.dataset.bdMove);
      if (j < 0 || j >= x.w.items.length) return;
      [x.w.items[x.i], x.w.items[j]] = [x.w.items[j], x.w.items[x.i]]; x.w.dirty = true; return draw();
    }
    if (t.matches('[data-bd-del]')) { const x = itemOf(t); x.w.items.splice(x.i, 1); x.w.dirty = true; return draw(); }
    if (t.matches('[data-bd-add]')) {
      const w = weekOf(t);
      w.items.push({ source: 'elle', cat: 'haber', title: '', text: '', date: '', value: '', include: true });
      w.dirty = true; draw();
      const rows = view.querySelectorAll(`[data-bd-week="${w.weekStart}"] [data-bd-item]`);
      const inp = rows[rows.length - 1] && rows[rows.length - 1].querySelector('[data-bd-f="title"]');
      if (inp) inp.focus();
      return;
    }
    if (t.matches('[data-bd-restore]')) {
      const w = weekOf(t);
      if (w.dirty && !(await save())) return;
      try { Object.assign(w, (await api.saveBulletinWeek(brand.id, w.weekStart, { restore: true })).digest, { dirty: false }); draw(); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (t.matches('[data-bd-copy]')) {
      try { await navigator.clipboard.writeText(asText()); toast('Döküm metni panoya kopyalandı.', 'success'); } catch { toast('Pano erişimi yok; .txt indir düğmesini kullan.', 'error'); }
      return;
    }
    if (t.matches('[data-bd-txt]')) { downloadBlob(new Blob([asText()], { type: 'text/plain;charset=utf-8' }), `${safeName('bulten-dokumu-' + label)}.txt`); return; }
    if (t.matches('[data-bd-export]')) {
      if (weeks.some(w => w.items.some(i => !String(i.title || '').trim()))) { toast('Başlığı boş maddeler var; doldur ya da çıkar.', 'error'); return; }
      t.disabled = true;
      try {
        if (!(await save())) return;
        const r = await api.bulletinToPost(brand.id, { period: st.mode, key: st.mode === 'hafta' ? st.ws : st.month, templateId: st.tpl });
        toast(`Tasarım açıldı: ${r.slots} kutu dökümden dolduruldu. Kalan kutular şablon örneği; yayından önce kontrol et.`, 'success', 7000);
        go(`#/m/${brand.id}/post/${r.post.id}`);
      } catch (err) { toast(err.message, 'error'); } finally { t.disabled = false; }
    }
  });

  await load();
}
