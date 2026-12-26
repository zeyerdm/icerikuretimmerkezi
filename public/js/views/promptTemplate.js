// Prompt stüdyosu · Şablondan: post, reklam ve ürün görselleri için yapay zekâ kullanmadan prompt. Metni sunucu kurar
// (services/promptTemplates.js); burada form, canlı önizleme ve takvimdeki içeriğe bağlama vardır.
import { api } from '../api.js';
import { esc, icon, toast, busy, dateKey } from '../ui.js';
import { state } from '../app.js';

const day = iso => (iso ? new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }) : 'tarihsiz');
// İçerik türüne göre başlangıç: [görsel türü, oran]
const FROM_TYPE = { reklam: ['reklam', ''], story: ['post', '9:16'], youtube: ['post', '16:9'] };
const LOOKS = [['kurgu', 'Ürün çekimi'], ['stil', 'Görsel stil'], ['isik', 'Işık'], ['cekim', 'Çekim'], ['his', 'His'], ['bosluk', 'Yazı için boşluk']];
// Görsel prompt bağlanabilen içerik: senaryosu yok, onaylanmamış, Reels değil
export const canHaveVisual = c => !c.approved && !c.reelsId && c.type !== 'reels' && !['senaryo', 'video'].includes(c.promptRole);

// "Kış indirimi reklamı" → "Kış indirimi": başlıktaki iş adı görsele girmesin
const topicOf = title => title.replace(/\s+(postu|gönderisi|görseli|tasarımı|reklamı|story['’]?si|story|hikâyesi|carousel['’]?i|carousel|post)$/iu, '');

// seed: { contentId } ya da { topic }; onSaved(prompt, contentId)
export function promptTemplateForm(box, brand, { seed = {}, onSaved }) {
  const { kinds, options, aspects } = state.meta.prompts.templates;
  let kind = 'post'; let contents = []; let last = null; let turn = 0; let timer = null;
  const vals = { konu: seed.contentId ? '' : seed.topic || '' }; // tür değişince ortak alanlar korunur
  let contentId = seed.contentId || ''; let aspect = '';
  const opt = (map, cur, first) => `${first ? `<option value="">${esc(first)}</option>` : ''}${Object.entries(map).map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`).join('')}`;

  function draw() {
    const t = kinds[kind];
    box.innerHTML = `<div class="pt-grid">
      <form class="pt-form" novalidate>
        <div class="chips" role="radiogroup" aria-label="Görsel türü">${Object.entries(kinds).map(([k, v]) => `<button type="button" class="chip ${k === kind ? 'active' : ''}" role="radio" aria-checked="${k === kind}" data-pt-kind="${k}">${esc(v.label)}</button>`).join('')}</div>
        ${contents.length ? `<div class="field"><label for="pt-content">Takvimdeki içerik <span class="muted xsmall">isteğe bağlı</span></label><select class="select" id="pt-content"><option value="">İçeriğe bağlama</option>${contents.map(c => `<option value="${esc(c.id)}" ${c.id === contentId ? 'selected' : ''}>${esc(c.title)} · ${esc(day(c.scheduledAt))}</option>`).join('')}</select><p class="xsmall muted" id="pt-content-note"></p></div>` : ''}
        ${t.fields.map(f => `<div class="field"><label for="pt-${f.key}">${esc(f.label)}${f.required ? ' *' : ''}</label><input class="input" id="pt-${f.key}" data-pt-field="${f.key}" maxlength="${f.max}" value="${esc(vals[f.key] || '')}" placeholder="${esc(f.hint)}" ${f.required ? 'required' : ''}></div>`).join('')}
        <div class="field"><label for="pt-aspect">Oran</label><select class="select" id="pt-aspect" data-pt-look="aspect">${opt(aspects, aspect || t.aspect)}</select></div>
        <details class="disclosure" ${LOOKS.some(([k]) => vals[k]) ? 'open' : ''}><summary>Görünüm <span class="muted xsmall">seçmezsen marka kimliğinden gelir</span></summary>
          <div class="form-grid">${LOOKS.filter(([k]) => k !== 'kurgu' || t.scene).map(([k, l]) => `<div class="field"><label for="pt-${k}">${l}</label><select class="select" id="pt-${k}" data-pt-look="${k}">${opt(options[k], vals[k], k === 'bosluk' ? 'Türün varsayılanı' : k === 'cekim' && t.scene ? 'Ürün çekimine göre' : 'Marka kimliğine göre')}</select></div>`).join('')}</div></details>
      </form>
      <section class="pt-out" aria-label="Önizleme"><div id="pt-preview" aria-live="polite"></div></section>
    </div>`;
    note(); preview();
  }
  const note = () => {
    const el = box.querySelector('#pt-content-note'); if (!el) return;
    const c = contents.find(x => x.id === contentId);
    el.textContent = !c ? '' : c.promptId ? 'Bu içeriğe bağlı görsel promptun yerine geçer; eskisi stüdyoda kalır.' : 'Kaydedince bu içeriğe bağlanır. Takvime yeni kayıt açılmaz.';
  };
  const body = () => ({ kind, aspect, contentId: contentId || null, fields: Object.fromEntries(kinds[kind].fields.map(f => [f.key, vals[f.key] || ''])), ...Object.fromEntries(LOOKS.filter(([k]) => k !== 'kurgu' || kinds[kind].scene).map(([k]) => [k, vals[k] || ''])) });

  async function preview() {
    const out = box.querySelector('#pt-preview'); const mine = ++turn;
    if (!(vals.konu || '').trim()) {
      last = null;
      out.innerHTML = `<div class="pt-empty">${icon('wand')}<p>“${esc(kinds[kind].fields[0].label)}” alanını doldurunca prompt burada hazırlanır.</p><p class="xsmall muted">Yapay zekâ kullanılmaz, token harcanmaz.</p></div>`;
      return;
    }
    try {
      const r = (await api.promptTemplatePreview(brand.id, body())).preview;
      if (mine !== turn || !out.isConnected) return;
      last = r;
      out.innerHTML = `<div class="row-between"><h3 class="pt-title">Hazır prompt</h3><span class="xsmall muted">${esc(r.text.split(/\s+/).length)} kelime · Türkçe</span></div>
        <p class="pt-text prompt-text">${esc(r.text)}</p>
        ${r.quality.ok ? '' : `<div class="notice"><div>Kaydetmeden önce bak: ${esc(r.quality.missing.join('; '))}.</div></div>`}
        ${r.used.length ? `<p class="small"><b>Markandan alındı:</b> ${r.used.map(u => `<span class="tag" title="${esc(u.value)}">${esc(u.label)}</span>`).join(' ')}</p>` : ''}
        ${r.defaults.length ? `<p class="xsmall muted">Markada kayıtlı olmadığı için genel tercih kullanıldı: ${esc(r.defaults.join(', '))}. <a class="link" href="#/m/${esc(brand.id)}/kimlik/prompt">Prompt kimliğini doldur</a></p>` : ''}
        <div class="row pt-acts"><button type="button" class="btn btn-primary" data-pt-save>${contentId ? 'Kaydet ve içeriğe bağla' : 'Prompt\'u kaydet'}</button><button type="button" class="btn" data-pt-copy>Kopyala</button></div>
        <p class="xsmall muted">Yapay zekâ kullanılmadı, token harcanmadı.</p>`;
    } catch (err) { if (mine === turn && out.isConnected) { last = null; out.innerHTML = `<p class="small muted">${esc(err.message)}</p>`; } }
  }
  const useContent = id => {
    const c = contents.find(x => x.id === id);
    const old = contents.find(x => x.id === contentId);
    contentId = c ? c.id : '';
    if (c) {
      if (!vals.konu || (old && vals.konu === topicOf(old.title))) vals.konu = topicOf(c.title);
      [kind, aspect] = FROM_TYPE[c.type] || [kind === 'urun' ? 'urun' : 'post', ''];
    }
  };

  box.oninput = e => { const f = e.target.dataset.ptField; if (!f) return; vals[f] = e.target.value; clearTimeout(timer); timer = setTimeout(preview, 300); };
  box.onchange = e => {
    if (e.target.id === 'pt-content') { useContent(e.target.value); draw(); box.querySelector('#pt-content').focus(); return; }
    const k = e.target.dataset.ptLook; if (!k) return;
    if (k === 'aspect') aspect = e.target.value; else vals[k] = e.target.value;
    preview();
  };
  box.onsubmit = e => e.preventDefault();
  box.onclick = async e => {
    const k = e.target.closest('[data-pt-kind]');
    if (k) {
      const c = contents.find(x => x.id === contentId); const was = kind; kind = k.dataset.ptKind; aspect = '';
      // İçerik başlığı ürün adı değildir: ürün görseline geçince alan boşalır, dönünce yeniden dolar
      if (c && kind === 'urun' && vals.konu === topicOf(c.title)) vals.konu = ''; else if (c && was === 'urun' && !vals.konu) vals.konu = topicOf(c.title);
      draw(); box.querySelector(`[data-pt-kind="${kind}"]`).focus(); return; }
    if (e.target.closest('[data-pt-copy]') && last) { try { await navigator.clipboard.writeText(last.text); toast('Prompt kopyalandı.', 'success'); } catch { toast('Kopyalanamadı; metni seçip Ctrl+C ile kopyala.', 'error'); } return; }
    const save = e.target.closest('[data-pt-save]');
    if (save) {
      try {
        const { prompt } = await busy(save, () => api.promptFromTemplate(brand.id, body()));
        toast(contentId ? 'Prompt kaydedildi ve içeriğe bağlandı.' : 'Prompt kaydedildi.', 'success'); onSaved(prompt, contentId);
      } catch (err) { toast(err.message, 'error'); }
    }
  };
  draw();
  // Yaklaşan içerikler: geçmiş tarihliler listeyi doldurmasın; "Görsel prompt hazırla" ile gelinen içerik her durumda listede
  api.contents({ brandId: brand.id, open: 1, limit: 500 }).then(r => {
    if (!box.isConnected) return;
    const today = dateKey(new Date());
    contents = r.contents.filter(c => canHaveVisual(c) && (c.id === seed.contentId || !c.scheduledAt || dateKey(new Date(c.scheduledAt)) >= today))
      .sort((a, b) => String(a.scheduledAt || '9').localeCompare(String(b.scheduledAt || '9'))).slice(0, 50);
    if (!contents.length) { contentId = ''; return; }
    const at = document.activeElement && box.contains(document.activeElement) ? document.activeElement.id : '';
    if (seed.contentId) { contentId = ''; useContent(seed.contentId); }
    draw();
    const el = at && box.querySelector(`#${at}`); if (el) { el.focus(); if (el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); }
  }).catch(() => { /* içerik listesi gelmezse form bağsız çalışır */ });
}
