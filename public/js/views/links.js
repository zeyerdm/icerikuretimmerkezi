// Kaynaklar: elindeki bağlantı listesini yapıştır; tekrarlar ayrılır, açılmayanlar bulunur, başlık ve tarih sayfadan okunur.
// Yapay zekâ yok. Kontrol küçük parçalarla ilerler; sayfadan çıkılırsa kalanlar "Kontrol edilmedi" olarak bekler.
import { api } from '../api.js';
import { esc, icon, toast, busy, pageHead, openModal, emptyState, timeAgo } from '../ui.js';
import { state } from '../app.js';

const BATCH = 5;
const KIND = { pdf: 'PDF', belge: 'Belge', medya: 'Medya' };
const FROM = { liste: 'yapıştırdığın listeden', adres: 'adresten', dosya: 'dosya adından', elle: 'elle yazıldı' };
const TONE = { calisiyor: 'ok', tasindi: 'ok', yok: 'bad', ulasilamadi: 'warn', engelli: 'warn' };
const broken = l => ['yok', 'ulasilamadi'].includes(l.state);
const FILTERS = [['', 'Tümü', () => true], ['sorun', 'Açılmayan', broken], ['tekrar', 'Tekrar', l => Boolean(l.twin)], ['tarihsiz', 'Tarihi yok', l => !l.date]];
const byTitle = (a, b) => (a.title || a.url).localeCompare(b.title || b.url, 'tr');
const SORTS = {
  yeni: ['Yeni tarihli önce', (a, b) => (b.date || '').localeCompare(a.date || '') || byTitle(a, b)],
  eski: ['Eski tarihli önce', (a, b) => (a.date || '9').localeCompare(b.date || '9') || byTitle(a, b)],
  baslik: ['Başlığa göre', byTitle],
  site: ['Siteye göre', (a, b) => a.site.localeCompare(b.site, 'tr') || byTitle(a, b)],
  eklenen: ['Eklenme sırası', () => 0]
};
const dateText = d => new Date(`${d}T00:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

export async function renderLinks(view, brand) {
  let { links, max } = await api.links(brand.id);
  let filter = ''; let sort = 'yeni'; let q = ''; let run = null; // run: süren kontrol { done, total, stop }
  const paste = state.linkPaste || ''; state.linkPaste = null;

  view.innerHTML = `${pageHead({ title: 'Kaynaklar', desc: `${esc(brand.name)} için elindeki bağlantıları yapıştır. Tekrarlar ayrılır, açılmayan sayfalar bulunur, başlık ve yayın tarihi sayfadan okunur.` })}
    <section class="card lk-add"><form>
      <label for="lk-text">Bağlantılar</label>
      <textarea class="textarea" id="lk-text" rows="4" maxlength="60000" placeholder="https://ornek.com/yazi-1&#10;Yazı adı - https://ornek.com/yazi-2"></textarea>
      <div class="row-between"><p class="small muted">Yapay zekâ kullanılmaz, takvime kayıt açılmaz. Düzenli taranacak siteler için <a class="link" href="#/m/${esc(brand.id)}/kimlik/baglantilar">Marka kimliği › Bağlantılar</a>.</p>
      <button class="btn btn-primary">${icon('plus')}Ekle ve kontrol et</button></div></form></section>
    <section class="card" id="lk-card" aria-label="Kayıtlı bağlantılar"></section>`;
  const card = view.querySelector('#lk-card'); const input = view.querySelector('#lk-text');
  input.value = paste;

  const shown = () => { const f = FILTERS.find(([k]) => k === filter)[2]; const n = q.toLocaleLowerCase('tr-TR').trim(); const list = links.filter(l => f(l) && (!n || `${l.title} ${l.url} ${l.site}`.toLocaleLowerCase('tr-TR').includes(n))); return sort === 'eklenen' ? list : [...list].sort(SORTS[sort][1]); };
  const rowHtml = l => `<li class="lk-row">
    <div class="lk-main"><a class="lk-title" href="${esc(l.finalUrl || l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.title || l.url)}</a>
      <p class="xsmall muted lk-meta">${esc(l.site)}${KIND[l.kind] ? ` · ${KIND[l.kind]}` : ''}${FROM[l.titleFrom] && l.title ? ` · başlık ${FROM[l.titleFrom]}` : ''}${l.checkedAt ? ` · ${esc(timeAgo(l.checkedAt))} kontrol edildi` : ''}</p>
      ${l.note ? `<p class="small lk-note">${esc(l.note)}</p>` : ''}
      ${l.twin ? `<p class="small lk-twin">${l.twin.sure ? 'Aynı sayfa listede var:' : 'Aynı başlıkta başka kayıt var:'} <b>${esc(l.twin.url.replace(/^https?:\/\/(?:www\.)?/, ''))}</b></p>` : ''}</div>
    <div class="lk-date">${l.date ? `<span>${esc(dateText(l.date))}</span>${FROM[l.dateFrom] ? `<span class="xsmall muted">${FROM[l.dateFrom]}</span>` : ''}` : '<span class="muted">Tarih yok</span>'}</div>
    <span class="lk-state ${TONE[l.state] || ''}">${esc(l.stateLabel)}</span>
    <div class="lk-acts"><button type="button" class="btn btn-sm btn-ghost icon-btn" data-lk-check="${esc(l.id)}" ${run ? 'disabled' : ''} aria-label="Yeniden kontrol et: ${esc(l.title || l.url)}" title="Yeniden kontrol et">${icon('refresh')}</button><button type="button" class="btn btn-sm btn-ghost icon-btn" data-lk-edit="${esc(l.id)}" aria-label="Düzenle: ${esc(l.title || l.url)}" title="Düzenle">${icon('edit')}</button><button type="button" class="btn btn-sm btn-ghost icon-btn" data-lk-del="${esc(l.id)}" aria-label="Sil: ${esc(l.title || l.url)}" title="Sil">${icon('trash')}</button></div></li>`;

  function drawList() {
    const list = shown();
    card.querySelector('#lk-list').innerHTML = list.length ? `<ul class="lk-list">${list.map(rowHtml).join('')}</ul>` : emptyState({ icon: 'search', title: 'Bu süzgece uyan bağlantı yok', compact: true });
  }
  function draw() {
    if (!links.length) { card.innerHTML = emptyState({ icon: 'inbox', title: 'Henüz bağlantı yok', text: 'Yukarıya bir liste yapıştır; her satırda bir adres olması yeterli.' }); return; }
    const fresh = links.filter(l => !l.state).length;
    const at = card.contains(document.activeElement) ? document.activeElement.id : '';
    card.innerHTML = `<div class="row-between lk-head"><h2>Bağlantılar <span class="muted small">${links.length} / ${max}</span></h2>
        <div class="row">${run ? `<span class="small" role="status">${run.done} / ${run.total} kontrol edildi</span><button type="button" class="btn btn-sm" data-lk-stop>Durdur</button>` : `<button type="button" class="btn btn-sm" data-lk-all>${icon('refresh')}${fresh ? `Kontrol edilmeyenlere bak (${fresh})` : 'Hepsini yeniden kontrol et'}</button>`}<button type="button" class="btn btn-sm" data-lk-copy>Listeyi kopyala</button></div></div>
      <div class="row-between lk-tools"><div class="chips" role="group" aria-label="Süzgeç">${FILTERS.map(([k, label, f]) => `<button type="button" class="chip ${k === filter ? 'active' : ''}" aria-pressed="${k === filter}" data-lk-filter="${k}">${label} ${links.filter(f).length}</button>`).join('')}</div>
        <div class="row"><select class="select" id="lk-sort" aria-label="Sıralama">${Object.entries(SORTS).map(([k, [l]]) => `<option value="${k}" ${k === sort ? 'selected' : ''}>${l}</option>`).join('')}</select><input class="input" id="lk-q" type="search" placeholder="Ara" aria-label="Bağlantılarda ara" value="${esc(q)}"></div></div>
      <div id="lk-list"></div>`;
    drawList();
    if (at && card.querySelector(`#${at}`)) card.querySelector(`#${at}`).focus();
  }

  async function check(ids) {
    if (run || !ids.length) return;
    const mine = { done: 0, total: ids.length, stop: false }; run = mine; draw();
    let failed = '';
    for (let i = 0; i < ids.length && !mine.stop && card.isConnected; i += BATCH) {
      try { links = (await api.checkLinks(brand.id, ids.slice(i, i + BATCH))).links; } catch (err) { failed = err.message; break; }
      mine.done = Math.min(i + BATCH, ids.length);
      if (card.isConnected) draw();
    }
    run = null;
    if (!card.isConnected) return;
    draw();
    if (failed) return toast(failed, 'error');
    const seen = links.filter(l => ids.slice(0, mine.done).includes(l.id)); const bad = seen.filter(broken).length; const twins = seen.filter(l => l.twin).length;
    toast(`${mine.done} bağlantı kontrol edildi${bad ? `, ${bad} tanesi açılmadı` : ''}${twins ? `, ${twins} tekrar var` : ''}.`, bad ? 'info' : 'success');
  }

  function edit(l) {
    openModal({
      title: 'Bağlantıyı düzenle',
      body: `<p class="small muted lk-url">${esc(l.url)}</p><div class="field"><label for="lk-t">Başlık</label><input class="input" id="lk-t" name="title" maxlength="200" value="${esc(l.title)}"></div>
        <div class="field"><label for="lk-d">Yayın tarihi</label><input class="input" id="lk-d" name="date" type="date" value="${esc(l.date)}"><p class="xsmall muted">Elle yazdığın bilgi sonraki kontrollerde değişmez. Boş bırakırsan sayfadan yeniden okunur.</p></div>`,
      onSubmit: async fd => { links = (await api.saveLink(brand.id, l.id, { title: fd.get('title') || '', date: fd.get('date') || '' })).links; draw(); }
    });
  }

  view.querySelector('.lk-add form').onsubmit = async e => {
    e.preventDefault();
    if (!input.value.trim()) return input.focus();
    if (run) return toast('Süren kontrol bitsin ya da durdur.', 'info');
    try {
      const r = await busy(e.submitter || e.target.querySelector('button'), () => api.addLinks(brand.id, input.value));
      links = r.links; input.value = ''; filter = ''; q = '';
      const skipped = r.repeated + r.known;
      toast(`${r.added ? `${r.added} bağlantı eklendi` : 'Yeni bağlantı yok'}${skipped ? `; ${[r.known && `${r.known} tanesi zaten kayıtlıydı`, r.repeated && `${r.repeated} tekrar atlandı`].filter(Boolean).join(', ')}` : ''}.`, r.added ? 'success' : 'info');
      draw(); check(r.ids);
    } catch (err) { toast(err.message, 'error'); }
  };
  card.oninput = e => { if (e.target.id === 'lk-q') { q = e.target.value; drawList(); } };
  card.onchange = e => { if (e.target.id === 'lk-sort') { sort = e.target.value; drawList(); } };
  card.onclick = async e => {
    const d = (e.target.closest('button') || { dataset: {} }).dataset;
    const get = id => links.find(l => l.id === id);
    if ('lkFilter' in d) { filter = d.lkFilter; draw(); card.querySelector(`[data-lk-filter="${filter}"]`).focus(); }
    else if ('lkStop' in d) { if (run) run.stop = true; }
    else if ('lkAll' in d) { const fresh = links.filter(l => !l.state); check((fresh.length ? fresh : links).map(l => l.id)); }
    else if (d.lkCheck) check([d.lkCheck]);
    else if (d.lkEdit && get(d.lkEdit)) edit(get(d.lkEdit));
    else if (d.lkDel) { try { await api.deleteLink(brand.id, d.lkDel); links = (await api.links(brand.id)).links; draw(); } catch (err) { toast(err.message, 'error'); } }
    else if ('lkCopy' in d) {
      const list = shown();
      try { await navigator.clipboard.writeText(list.map(l => [l.title, l.date && dateText(l.date), l.finalUrl || l.url].filter(Boolean).join(' - ')).join('\n')); toast(`${list.length} bağlantı görünen sırayla kopyalandı.`, 'success'); } catch { toast('Kopyalanamadı.', 'error'); }
    }
  };
  draw();
}
