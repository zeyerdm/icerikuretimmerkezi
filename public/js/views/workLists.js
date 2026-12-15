// İş listeleri: markaya ait kalıcı yapılacaklar (ör. "SEO / GEO yapılacaklar", toplantı kararları).
// Word tablosu ya da numaralı gündem yapıştırılarak toplu eklenir; maddeler öncelik grubuna göre gösterilir,
// rol + isteğe bağlı kişiyle sorumlu atanır ve seçilen maddeler tek tıkla haftalık kılavuza aktarılır.
import { api } from '../api.js';
import { esc, icon, toast, pageHead, emptyState, openModal } from '../ui.js';
import { downloadBlob, safeName } from '../titlePng.js';
import { bindShots, shotThumbs, shotAddButton, markShotTarget } from '../shots.js';

export const GROUPS = [
  { key: 'kritik', label: 'Kritik', hint: 'önce bunlar' },
  { key: 'onemli', label: 'Önemli', hint: '' },
  { key: 'kucuk', label: 'Küçük düzeltmeler', hint: '' },
  { key: 'surekli', label: 'Sürekli iş', hint: 'içerik ve güven' },
  { key: 'panel', label: 'Panel ve ölçüm', hint: '' },
  { key: 'genel', label: 'Genel', hint: '' }
];
export const ROLES = [
  { key: 'gelistirici', label: 'Geliştirici', emoji: '🛠' },
  { key: 'cloudflare', label: 'Cloudflare / alan adı', emoji: '☁️' },
  { key: 'pazarlama', label: 'Pazarlama', emoji: '👤' },
  { key: 'icerik', label: 'İçerik / hukukçu', emoji: '✍️' }
];
const STATUSES = [['yapilacak', 'Yapılacak'], ['devam', 'Devam ediyor'], ['tamamlandi', 'Tamamlandı']];
const groupLabel = k => (GROUPS.find(g => g.key === k) || GROUPS[5]).label;
const roleLabel = k => (ROLES.find(r => r.key === k) || { label: k }).label;
const clip = (t, n) => { const v = String(t || '').trim(); return v.length > n ? v.slice(0, n - 1).trimEnd() + '…' : v; };
export const ownerText = it => [...(it.roles || []).map(roleLabel), it.person].filter(Boolean).join(', ');

const moreMenu = (items, label = 'Diğer işlemler') => `<details class="bb-more"><summary class="btn btn-sm" aria-label="${esc(label)}" title="${esc(label)}">⋯</summary><div class="bb-menu" role="menu">${items.join('')}</div></details>`;

// Liste filtreleri sayfalar arası korunur
const filters = { status: 'acik', role: 'hepsi', q: '' };

export async function renderWorkLists(view, brand, sub = null, { embedded = false } = {}) {
  if (sub) return renderList(view, brand, sub);
  view.innerHTML = '<p class="muted">İş listeleri yükleniyor…</p>';
  let lists;
  try { lists = (await api.workLists(brand.id)).lists; } catch (err) { view.innerHTML = `<div class="notice"><div>${esc(err.message)}</div></div>`; return; }
  const base = `#/m/${esc(brand.id)}/is-listeleri`;
  const card = l => {
    const pct = l.counts.total ? Math.round((l.counts.done / l.counts.total) * 100) : 0;
    return `<a class="card wl-card" href="${base}/${esc(l.id)}">
      <h3>${esc(l.title)}</h3>
      <div class="bb-progress-row"><span>${l.counts.done} / ${l.counts.total} tamamlandı</span>${l.counts.total ? `<div class="bb-progress"><i style="width:${pct}%"></i></div>` : ''}</div>
      <p class="wl-card-meta">${l.counts.openCritical ? `<span class="wl-crit">${l.counts.openCritical} kritik açık</span>` : ''}${l.counts.doing ? `<span>${l.counts.doing} devam ediyor</span>` : ''}${!l.counts.total ? '<span class="muted">Henüz madde yok</span>' : ''}</p>
    </a>`;
  };
  view.innerHTML = `
    ${embedded
      ? `<div class="row mb-3 wrap"><p class="small muted grow" style="margin:0">Uzun soluklu yapılacakları öncelik ve sorumluyla takip et; seçilen maddeleri tek tıkla haftalık kılavuza aktar.</p><button type="button" class="btn btn-primary btn-sm" data-wl-new>${icon('plus')}Yeni liste</button></div>`
      : pageHead({ title: 'İş listeleri', desc: 'Uzun soluklu yapılacakları (SEO denetimi, toplantı kararları, kurulum işleri) öncelik ve sorumluyla takip et. Word tablosunu ya da numaralı gündemi yapıştırman yeterli.', actions: `<button type="button" class="btn btn-primary" data-wl-new>${icon('plus')}Yeni liste</button>` })}
    ${lists.length ? `<div class="wl-cards">${lists.map(card).join('')}</div>`
      : emptyState({ icon: 'tasks', title: 'Henüz iş listesi yok', text: 'Ör. “SEO / GEO yapılacaklar” listesini Word’den kopyalayıp yapıştır; maddeler, öncelik grupları ve sorumlular otomatik ayrılır.', action: `<button type="button" class="btn btn-primary" data-wl-new>${icon('plus')}İlk listeyi oluştur</button>`, card: true })}`;
  view.onclick = e => {
    if (e.target.closest('[data-wl-new]')) newListFlow(brand);
  };
}

// Yeni liste: ad + isteğe bağlı yapıştırılan metin → önizleme → oluştur
function newListFlow(brand) {
  openModal({
    title: 'Yeni iş listesi',
    submitLabel: 'Devam',
    body: `
      <label class="field"><span class="field-label">Liste adı</span><input class="input" name="title" maxlength="140" placeholder="Ör. SEO / GEO yapılacaklar"></label>
      <label class="field"><span class="field-label">Maddeleri yapıştır <small class="muted">(isteğe bağlı)</small></span>
        <textarea class="textarea" name="text" rows="9" placeholder="Word tablosunu (# · Sorun · Yapılacak · Kim) ya da numaralı listeyi buraya yapıştır. 🔴 Kritik, 🟠 Önemli gibi başlıklar grup olur; 🛠 ☁️ 👤 ✍️ işaretleri sorumlu rolü olur."></textarea></label>`,
    onSubmit: async fd => {
      const raw = String(fd.get('text') || '');
      let title = String(fd.get('title') || '').trim();
      if (!raw.trim()) {
        if (!title) throw new Error('Liste adı ya da yapıştırılacak metin gerekli.');
        const { list } = await api.createWorkList(brand.id, { title });
        location.hash = `#/m/${brand.id}/is-listeleri/${list.id}`;
        return;
      }
      const parsed = await api.parseWork(brand.id, raw);
      if (!parsed.items.length) throw new Error('Metinde madde bulunamadı. Numaralı liste ya da tablo satırları yapıştır.');
      title = title || parsed.title || 'Yeni iş listesi';
      setTimeout(() => previewModal(brand, parsed, async (items, extras) => {
        const { list } = await api.createWorkList(brand.id, { title, notes: extras, items });
        toast(`${items.length} madde eklendi.`, 'ok');
        location.hash = `#/m/${brand.id}/is-listeleri/${list.id}`;
      }, title), 0);
    }
  });
}

// Önizleme: ayrıştırılan maddeler gruplarıyla; kullanıcı istemediklerinin işaretini kaldırır
function previewModal(brand, parsed, onConfirm, title = '') {
  const byGroup = GROUPS.map(g => ({ ...g, items: parsed.items.map((it, i) => ({ it, i })).filter(x => x.it.grp === g.key) })).filter(g => g.items.length);
  openModal({
    title: title ? `“${clip(title, 50)}” · ${parsed.items.length} madde bulundu` : `${parsed.items.length} madde bulundu`,
    submitLabel: 'Ekle',
    body: `
      <p class="muted wl-prev-hint">İstemediğin maddelerin işaretini kaldır. Grup, sorumlu ve notları sonra da düzenleyebilirsin.</p>
      <div class="wl-prev">
        ${byGroup.map(g => `<h4 class="wl-g wl-g-${g.key}"><i></i>${esc(g.label)} <small>${g.items.length}</small></h4>
          ${g.items.map(({ it, i }) => `<label class="wl-prev-row"><input type="checkbox" name="pick" value="${i}" checked>
            <span><b>${esc(clip(it.action, 160))}</b>${it.problem ? `<small>Sorun: ${esc(clip(it.problem, 120))}</small>` : ''}${it.note ? `<small>${esc(clip(it.note.replace(/\n/g, ' '), 140))}</small>` : ''}
            ${it.roles.length || it.person ? `<em>${esc(ownerText(it))}</em>` : ''}</span></label>`).join('')}`).join('')}
      </div>
      ${parsed.extras ? `<label class="wl-prev-extra"><input type="checkbox" name="extras" checked> Madde olmayan metni (${parsed.extras.split('\n').length} satır, ör. “${esc(clip(parsed.extras.split('\n')[0], 60))}”) liste notuna ekle</label>` : ''}`,
    onSubmit: async fd => {
      const picks = fd.getAll('pick').map(Number);
      if (!picks.length) throw new Error('En az bir madde seç.');
      await onConfirm(picks.map(i => parsed.items[i]), fd.get('extras') === 'on' ? parsed.extras : '');
    }
  });
}

function itemForm(it = {}) {
  return `
    <div class="form-grid">
      <label class="field"><span class="field-label">Öncelik grubu</span><select class="select" name="grp">${GROUPS.map(g => `<option value="${g.key}" ${(it.grp || 'onemli') === g.key ? 'selected' : ''}>${esc(g.label)}</option>`).join('')}</select></label>
      <label class="field"><span class="field-label">Durum</span><select class="select" name="status">${STATUSES.map(([k, l]) => `<option value="${k}" ${(it.status || 'yapilacak') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>
    <label class="field"><span class="field-label">Yapılacak</span><textarea class="textarea" name="action" rows="3" maxlength="2000" required>${esc(it.action || '')}</textarea></label>
    <label class="field"><span class="field-label">Sorun <small class="muted">(isteğe bağlı)</small></span><textarea class="textarea" name="problem" rows="2" maxlength="1200">${esc(it.problem || '')}</textarea></label>
    <div class="field"><span class="field-label">Kim yapar? <small class="muted">(birden çok seçilebilir)</small></span><div class="chip-row">
      ${ROLES.map(r => `<label class="chip-check"><input type="checkbox" name="roles" value="${r.key}" ${(it.roles || []).includes(r.key) ? 'checked' : ''}><span>${r.emoji} ${esc(r.label)}</span></label>`).join('')}
    </div></div>
    <label class="field"><span class="field-label">Kişi <small class="muted">(isteğe bağlı, ör. Fatih)</small></span><input class="input" name="person" maxlength="80" value="${esc(it.person || '')}"></label>
    <label class="field"><span class="field-label">Not</span><textarea class="textarea" name="note" rows="2" maxlength="2000">${esc(it.note || '')}</textarea></label>`;
}
const formItem = fd => ({
  grp: fd.get('grp'), status: fd.get('status'), action: String(fd.get('action') || '').trim(), problem: String(fd.get('problem') || '').trim(),
  roles: fd.getAll('roles'), person: String(fd.get('person') || '').trim(), note: String(fd.get('note') || '').trim()
});

// Seçilen maddeleri en güncel haftalık kılavuzun gündemine ya da yapılacaklarına ekler (kaynak madde "ref" ile bağlı kalır)
export async function sendToWeek(brand, items, target) {
  const { guides } = await api.brandGuides(brand.id);
  const g = guides.find(x => x.status !== 'tamamlandi') || guides[0];
  if (!g) throw new Error('Önce Haftalık kılavuz bölümünde bir hafta başlat.');
  const key = target === 'todos' ? 'todos' : 'agenda';
  const have = new Set(g[key].map(x => x.ref).filter(Boolean));
  const fresh = items.filter(it => !have.has(it.id));
  if (!fresh.length) return { guide: g, added: 0 };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
  const add = fresh.map(it => key === 'todos'
    ? { id: uid(), ref: it.id, text: clip(it.action, 390), owner: clip(ownerText(it), 78), done: it.status === 'tamamlandi' }
    : { id: uid(), ref: it.id, text: clip(it.action, 390), note: clip([it.problem && `Sorun: ${it.problem}`, it.note].filter(Boolean).join('\n'), 590), done: it.status === 'tamamlandi' });
  await api.updateBrandGuide(brand.id, g.id, { [key]: [...g[key], ...add] });
  return { guide: g, added: add.length };
}

function listMarkdown(list) {
  const L = [`# ${list.title}`, ''];
  for (const g of GROUPS) {
    const xs = list.items.filter(i => i.grp === g.key);
    if (!xs.length) continue;
    L.push(`## ${g.label}`, '');
    xs.forEach(i => {
      L.push(`- [${i.status === 'tamamlandi' ? 'x' : ' '}] ${i.action}${ownerText(i) ? ` — ${ownerText(i)}` : ''}${i.status === 'devam' ? ' (devam ediyor)' : ''}`);
      if (i.problem) L.push(`  Sorun: ${i.problem}`);
      if (i.note) L.push(`  Not: ${i.note.replace(/\n/g, ' ')}`);
    });
    L.push('');
  }
  if (list.notes) L.push('## Notlar', '', list.notes, '');
  return L.join('\n');
}

async function renderList(view, brand, listId) {
  view.innerHTML = '<p class="muted">Liste yükleniyor…</p>';
  let list;
  try { list = (await api.workList(brand.id, listId)).list; } catch (err) {
    view.innerHTML = emptyState({ icon: 'search', title: 'Liste bulunamadı', text: esc(err.message), action: `<a class="btn btn-sm" href="#/m/${esc(brand.id)}/is-listeleri">Tüm listeler</a>`, card: true });
    return;
  }
  const selected = new Set();

  const reload = async () => { list = (await api.workList(brand.id, listId)).list; render(); };

  function visible() {
    const q = filters.q.toLocaleLowerCase('tr');
    return list.items.filter(i =>
      (filters.status === 'hepsi' || (filters.status === 'acik' ? i.status !== 'tamamlandi' : i.status === 'tamamlandi'))
      && (filters.role === 'hepsi' || (filters.role.startsWith('kisi:') ? i.person === filters.role.slice(5) : i.roles.includes(filters.role)))
      && (!q || [i.action, i.problem, i.note, i.person, ...(i.shots || []).map(s => s.text || '')].join(' ').toLocaleLowerCase('tr').includes(q)));
  }

  function render() {
    const c = list.items;
    const done = c.filter(i => i.status === 'tamamlandi').length;
    const pct = c.length ? Math.round((done / c.length) * 100) : 0;
    const persons = [...new Set(c.map(i => i.person).filter(Boolean))];
    const roleCount = k => c.filter(i => i.roles.includes(k) && (filters.status === 'hepsi' || (filters.status === 'acik') === (i.status !== 'tamamlandi'))).length;
    const shown = visible();
    for (const id of [...selected]) if (!shown.some(i => i.id === id)) selected.delete(id);
    const row = i => `
      <li class="wl-item st-${i.status}${selected.has(i.id) ? ' is-sel' : ''}" data-id="${esc(i.id)}" data-shot-key="${esc(i.id)}">
        <input type="checkbox" class="wl-sel" data-wl-sel="${esc(i.id)}" ${selected.has(i.id) ? 'checked' : ''} aria-label="Seç: ${esc(clip(i.action, 60))}">
        <div class="wl-body">
          <p class="wl-action">${esc(i.action)}</p>
          ${i.problem ? `<p class="wl-problem"><b>Sorun:</b> ${esc(i.problem)}</p>` : ''}
          ${i.note ? `<p class="wl-note">${esc(i.note)}</p>` : ''}
          ${i.roles.length || i.person ? `<p class="wl-owners">${i.roles.map(r => { const m = ROLES.find(x => x.key === r); return `<span class="wl-role">${m.emoji} ${esc(m.label)}</span>`; }).join('')}${i.person ? `<span class="wl-person">${esc(i.person)}</span>` : ''}</p>` : ''}
          ${shotThumbs(i.shots)}
        </div>
        ${shotAddButton('wl-shot-add')}
        <select class="wl-status" data-wl-status="${esc(i.id)}" aria-label="Durum">${STATUSES.map(([k, l]) => `<option value="${k}" ${i.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        ${moreMenu([
          `<button type="button" role="menuitem" data-wl-edit="${esc(i.id)}">${icon('edit')}Düzenle</button>`,
          `<button type="button" role="menuitem" data-wl-week="agenda" data-wl-one="${esc(i.id)}">${icon('tasks')}Haftanın gündemine ekle</button>`,
          `<button type="button" role="menuitem" data-wl-week="todos" data-wl-one="${esc(i.id)}">${icon('check')}Haftanın yapılacaklarına ekle</button>`,
          `<button type="button" role="menuitem" class="danger" data-wl-del="${esc(i.id)}">${icon('trash')}Sil</button>`
        ], 'Madde işlemleri')}
      </li>`;
    const groups = GROUPS.map(g => ({ ...g, all: c.filter(i => i.grp === g.key), items: shown.filter(i => i.grp === g.key) })).filter(g => g.items.length);
    view.innerHTML = `
      <p class="bb-back"><a class="link" href="#/m/${esc(brand.id)}/is-listeleri">${icon('back')}Tüm listeler</a></p>
      ${pageHead({ title: list.title, desc: c.length ? `${done} / ${c.length} madde tamamlandı` : 'Henüz madde yok.', actions: `
        <button type="button" class="btn" data-wl-paste>${icon('copy')}Yapıştırarak ekle</button>
        <button type="button" class="btn btn-primary" data-wl-add>${icon('plus')}Madde ekle</button>
        ${moreMenu([
          `<button type="button" role="menuitem" data-wl-rename>${icon('edit')}Adı ve notu düzenle</button>`,
          `<button type="button" role="menuitem" data-wl-md>${icon('download')}Metin olarak indir</button>`,
          `<button type="button" role="menuitem" class="danger" data-wl-remove>${icon('trash')}Listeyi sil</button>`
        ], 'Liste işlemleri')}` })}
      ${c.length ? `
        <div class="bb-progress wl-progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="İlerleme"><i style="width:${pct}%"></i></div>
        <div class="wl-toolbar">
          <div class="seg" role="group" aria-label="Durum filtresi">${[['acik', 'Açık'], ['tamamlandi', 'Tamamlanan'], ['hepsi', 'Hepsi']].map(([k, l]) => `<button type="button" data-wl-f="${k}" class="${filters.status === k ? 'active' : ''}">${l}</button>`).join('')}</div>
          <div class="chips" role="group" aria-label="Sorumlu filtresi">
            <button type="button" class="chip ${filters.role === 'hepsi' ? 'active' : ''}" data-wl-r="hepsi">Herkes</button>
            ${ROLES.filter(r => c.some(i => i.roles.includes(r.key))).map(r => `<button type="button" class="chip ${filters.role === r.key ? 'active' : ''}" data-wl-r="${r.key}">${r.emoji} ${esc(r.label)}<span class="muted">${roleCount(r.key)}</span></button>`).join('')}
            ${persons.map(p => `<button type="button" class="chip ${filters.role === 'kisi:' + p ? 'active' : ''}" data-wl-r="kisi:${esc(p)}">${esc(p)}</button>`).join('')}
          </div>
          <input class="input wl-search" type="search" placeholder="Listede ara…" aria-label="Listede ara" value="${esc(filters.q)}" data-wl-q>
        </div>
        <div class="wl-selbar ${selected.size ? '' : 'is-empty'}" aria-live="polite">
          ${selected.size ? `<b>${selected.size} madde seçildi</b>
            <button type="button" class="btn btn-sm btn-primary" data-wl-week="agenda">${icon('tasks')}Haftanın gündemine aktar</button>
            <button type="button" class="btn btn-sm" data-wl-week="todos">${icon('check')}Haftanın yapılacaklarına aktar</button>
            <button type="button" class="btn btn-sm btn-ghost" data-wl-clear>Seçimi kaldır</button>`
            : '<span class="muted">Maddeleri seçip haftalık kılavuzun gündemine ya da yapılacaklarına aktarabilirsin.</span>'}
        </div>
        ${groups.length ? groups.map(g => {
          const gd = g.all.filter(i => i.status === 'tamamlandi').length;
          return `<section class="wl-group">
            <h2 class="wl-g wl-g-${g.key}"><i></i>${esc(g.label)}${g.hint ? ` <small>${esc(g.hint)}</small>` : ''}<span class="wl-g-count">${gd} / ${g.all.length}</span>
              <button type="button" class="link wl-g-all" data-wl-selgroup="${g.key}">Gruptakileri seç</button></h2>
            <ul class="wl-items">${g.items.map(row).join('')}</ul>
          </section>`;
        }).join('') : `<div class="card empty compact"><h4>${filters.status === 'acik' ? 'Açık madde kalmadı 🎉' : 'Filtreye uyan madde yok'}</h4></div>`}`
        : emptyState({ icon: 'tasks', title: 'Liste boş', text: 'Word tablosunu ya da numaralı listeyi yapıştır, ya da tek tek madde ekle.', action: `<button type="button" class="btn btn-primary" data-wl-paste>${icon('copy')}Yapıştırarak ekle</button>`, card: true })}
      ${list.notes ? `<details class="card wl-notes"><summary>Liste notu</summary><p class="bb-pre">${esc(list.notes)}</p></details>` : ''}`;
  }

  const byId = id => list.items.find(i => i.id === id);
  const putItem = item => { list.items = list.items.map(i => (i.id === item.id ? item : i)); render(); markShotTarget(); };
  bindShots(view, {
    upload: async (id, file) => putItem((await api.addWorkItemShot(brand.id, id, file)).item),
    remove: async (id, sid) => putItem((await api.deleteWorkItemShot(brand.id, id, sid)).item),
    ocr: async (id, sid) => { const r = await api.workItemShotOcr(brand.id, id, sid); putItem(r.item); return r; }
  });

  view.onclick = async e => {
    const t = e.target;
    if (!t.closest('.bb-more')) view.querySelectorAll('.bb-more[open]').forEach(d => d.removeAttribute('open'));
    const btn = t.closest('button, a');
    if (!btn) return;
    if (btn.closest('.bb-menu')) btn.closest('.bb-more').removeAttribute('open');
    const d = btn.dataset;
    if (d.wlF) { filters.status = d.wlF; return render(); }
    if (d.wlR) { filters.role = d.wlR; return render(); }
    if (d.wlClear !== undefined) { selected.clear(); return render(); }
    if (d.wlSelgroup) {
      const ids = visible().filter(i => i.grp === d.wlSelgroup).map(i => i.id);
      const all = ids.every(id => selected.has(id));
      ids.forEach(id => (all ? selected.delete(id) : selected.add(id)));
      return render();
    }
    if (d.wlAdd !== undefined) {
      return openModal({ title: 'Madde ekle', submitLabel: 'Ekle', body: itemForm({}), onSubmit: async fd => { await api.addWorkItems(brand.id, list.id, [formItem(fd)]); await reload(); toast('Madde eklendi.', 'ok', 1600); } });
    }
    if (d.wlEdit) {
      const it = byId(d.wlEdit);
      return openModal({ title: 'Maddeyi düzenle', body: itemForm(it), onSubmit: async fd => { await api.updateWorkItem(brand.id, it.id, formItem(fd)); await reload(); } });
    }
    if (d.wlDel) {
      if (!confirm('Bu madde silinsin mi?')) return;
      try { await api.deleteWorkItem(brand.id, d.wlDel); selected.delete(d.wlDel); await reload(); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (d.wlWeek) {
      const items = d.wlOne ? [byId(d.wlOne)] : list.items.filter(i => selected.has(i.id));
      if (!items.length) return;
      try {
        const r = await sendToWeek(brand, items, d.wlWeek);
        const where = d.wlWeek === 'todos' ? 'yapılacaklarına' : 'gündemine';
        if (!r.added) toast(`Bu maddeler “${r.guide.title}” ${where} zaten eklenmiş.`, 'info');
        else toast(`${r.added} madde “${r.guide.title}” ${where} eklendi.`, 'ok');
        selected.clear(); render();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (d.wlPaste !== undefined) {
      return openModal({
        title: 'Yapıştırarak ekle', submitLabel: 'Devam',
        body: `<label class="field"><span class="field-label">Metin</span><textarea class="textarea" name="text" rows="10" required placeholder="Word tablosu, numaralı gündem ya da madde işaretli liste…"></textarea></label>`,
        onSubmit: async fd => {
          const parsed = await api.parseWork(brand.id, String(fd.get('text') || ''));
          if (!parsed.items.length) throw new Error('Metinde madde bulunamadı. Numaralı liste ya da tablo satırları yapıştır.');
          setTimeout(() => previewModal(brand, parsed, async (items, extras) => {
            await api.addWorkItems(brand.id, list.id, items);
            if (extras) await api.updateWorkList(brand.id, list.id, { notes: [list.notes, extras].filter(Boolean).join('\n\n') });
            await reload();
            toast(`${items.length} madde eklendi.`, 'ok');
          }), 0);
        }
      });
    }
    if (d.wlRename !== undefined) {
      return openModal({
        title: 'Liste adı ve notu',
        body: `<label class="field"><span class="field-label">Liste adı</span><input class="input" name="title" maxlength="140" required value="${esc(list.title)}"></label>
          <label class="field"><span class="field-label">Not</span><textarea class="textarea" name="notes" rows="8">${esc(list.notes)}</textarea></label>`,
        onSubmit: async fd => { await api.updateWorkList(brand.id, list.id, { title: String(fd.get('title')).trim(), notes: String(fd.get('notes') || '') }); await reload(); }
      });
    }
    if (d.wlMd !== undefined) {
      downloadBlob(new Blob([listMarkdown(list)], { type: 'text/markdown;charset=utf-8' }), `${safeName(list.title)}.md`);
      return;
    }
    if (d.wlRemove !== undefined) {
      if (!confirm(`“${list.title}” listesi ve ${list.items.length} maddesi silinsin mi?`)) return;
      try { await api.deleteWorkList(brand.id, list.id); location.hash = `#/m/${brand.id}/is-listeleri`; } catch (err) { toast(err.message, 'error'); }
    }
  };

  view.onchange = async e => {
    const t = e.target;
    if (t.matches('[data-wl-sel]')) {
      if (t.checked) selected.add(t.dataset.wlSel); else selected.delete(t.dataset.wlSel);
      return render();
    }
    if (t.matches('[data-wl-status]')) {
      try {
        const { item } = await api.updateWorkItem(brand.id, t.dataset.wlStatus, { status: t.value });
        list.items = list.items.map(i => (i.id === item.id ? item : i));
        render();
      } catch (err) { toast(err.message, 'error'); }
    }
  };
  view.oninput = e => {
    if (!e.target.matches('[data-wl-q]')) return;
    filters.q = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const inp = view.querySelector('[data-wl-q]');
    if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
  };

  render();
}
