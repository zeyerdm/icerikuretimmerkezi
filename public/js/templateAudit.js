// Tasarımcı'nın şablon denetimi: seçilen markanın şablonları ile ortak kütüphane, o markanın renk ve yazı tipleriyle ölçülür.
// Yapay zekâ çağrılmaz, hiçbir şablon kendiliğinden değişmez; bulgular düzenleyicinin Kontrol paneliyle aynı kurallardan gelir.
import { api } from './api.js';
import { esc, icon, openModal, toast, busy } from './ui.js';
import { state, go } from './app.js';
import { checkDesign, layoutIssues } from './designCheck.js';
import { prepareSlide, drawThumb } from './postCanvas.js';

// Şablonda boş fotoğraf alanı ve sayfaların bilerek farklı kurulması hata değildir
const READABLE = ['contrast', 'overflow', 'outside', 'shrunk'];
const SEEN = 4; // bir şablonda açıkta duran bulgu sayısı
const KEY = 'ium.editor.panel';

export async function auditTemplate(t, F) {
  for (const s of t.data.slides) await prepareSlide(s);
  const found = [...checkDesign(t.data, { colors: {}, fonts: {} }, F, {}).filter(i => READABLE.includes(i.code)), ...layoutIssues(t.data, F)];
  return found.sort((a, b) => a.slide - b.slide);
}

const quote = (t, i) => {
  const l = i.layer && ['contrast', 'overflow', 'outside', 'shrunk'].includes(i.code) && t.data.slides[i.slide].layers.find(x => x.id === i.layer);
  const s = l && l.text ? String(l.text).replace(/\*/g, '').replace(/\s+/g, ' ').trim() : '';
  return s ? `"${s.length > 40 ? `${s.slice(0, 40)}…` : s}": ` : '';
};
const line = (t, i) => `<li>${t.data.slides.length > 1 ? `<b>Sayfa ${i.slide + 1}</b> ` : ''}${esc(quote(t, i) + i.msg)}</li>`;
const row = ({ t, issues }, n) => `<li class="ta-row"><canvas data-ta-thumb="${n}" aria-hidden="true"></canvas><div class="ta-body"><b>${esc(t.name)}</b><span class="small muted">${t.own ? 'Markanın şablonu' : t.builtin ? 'Hazır tasarım' : 'Ortak kütüphane'}</span>
  <ul>${issues.slice(0, SEEN).map(i => line(t, i)).join('')}</ul>${issues.length > SEEN ? `<details><summary class="link small">${issues.length - SEEN} bulgu daha</summary><ul>${issues.slice(SEEN).map(i => line(t, i)).join('')}</ul></details>` : ''}</div>
  <button type="button" class="btn btn-sm" data-ta-edit="${n}" aria-label="${esc(`${t.own ? 'Düzenle' : 'Kopyasını düzenle'}: ${t.name}`)}">${t.own ? 'Düzenle' : 'Kopyasını düzenle'}</button></li>`;

export function openTemplateAudit(brandId = '') {
  const brands = state.brands.filter(b => !b.archived);
  if (!brands.length) return toast('Önce bir marka ekle.', 'error');
  const formats = state.meta.posts.formats;
  const m = openModal({ title: 'Şablon denetimi', body: `<div class="ta"><div class="ta-top"><div class="field"><label for="ta-brand">Hangi markanın renkleriyle?</label>
      <select class="select" id="ta-brand">${brands.map(b => `<option value="${esc(b.id)}" ${b.id === brandId ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></div></div>
    <p class="ta-sum" role="status"></p><ul class="ta-list"></ul>
    <p class="xsmall muted">Okunmayan ya da çok küçük yazı, taşan ve üst üste binen metin, büyük boş alan aranır. Yapay zekâ kullanılmaz; şablonlar sen düzenlemeden değişmez.</p></div>`, submitLabel: 'Kapat', onSubmit: () => {} });
  m.form.closest('.modal').classList.add('ta-modal');
  m.form.querySelector('.modal-foot [data-close]').remove();
  const $ = s => m.form.querySelector(s); let run = 0; let bad = [];
  const scan = async () => {
    const my = ++run; const id = $('#ta-brand').value; const live = () => my === run && m.form.isConnected;
    bad = []; $('.ta-list').innerHTML = ''; $('.ta-sum').className = 'ta-sum'; $('.ta-sum').textContent = 'Şablonlar getiriliyor…';
    try {
      const [own, shared] = await Promise.all([api.postTemplates(id), api.sharedTemplates(id)]);
      const list = [...own.templates.map(t => ({ ...t, own: true })), ...shared.templates].filter(t => t.data && t.data.slides && t.data.slides.length);
      for (const [n, t] of list.entries()) {
        if (!live()) return;
        if (n % 8 === 0) { $('.ta-sum').textContent = `Denetleniyor: ${n} / ${list.length}`; await new Promise(r => setTimeout(r)); }
        const issues = await auditTemplate(t, formats[t.data.format] || formats['4:5']);
        if (issues.length) bad.push({ t, issues });
      }
      if (!live()) return;
      $('.ta-sum').classList.add(bad.length ? 'is-bad' : 'is-ok');
      $('.ta-sum').innerHTML = `${icon(bad.length ? 'alert' : 'check')}<span>${bad.length ? `${list.length} şablonun <b>${bad.length} tanesinde</b> düzeltilecek bir şey var.` : `${list.length} şablon denetlendi, sorun bulunmadı.`}</span>`;
      $('.ta-list').innerHTML = bad.map(row).join('');
      m.form.querySelectorAll('[data-ta-thumb]').forEach(c => { const { t, issues } = bad[c.dataset.taThumb]; drawThumb(c, t.data.slides[issues[0].slide], formats[t.data.format] || formats['4:5']); });
    } catch (err) { if (live()) { $('.ta-sum').classList.add('is-bad'); $('.ta-sum').textContent = `Denetim tamamlanamadı: ${err.message}`; } }
  };
  $('#ta-brand').addEventListener('change', scan);
  // Kendi şablonun düzenleme taslağında, ortak şablonun markaya eklenen kopyasında açılır; Kontrol paneli hazır gelir
  m.form.addEventListener('click', async e => {
    const b = e.target.closest('[data-ta-edit]'); if (!b) return;
    const { t } = bad[b.dataset.taEdit]; const id = $('#ta-brand').value;
    try {
      const post = await busy(b, async () => {
        const tid = t.own ? t.id : (await api.sharedToBrand(id, t.id, `${t.name} (kopya)`.slice(0, 80))).template.id;
        return (await api.createPost(id, { blank: true, templateId: tid, title: t.name, editTemplate: true })).post;
      });
      try { sessionStorage.setItem(KEY, 'kontrol'); } catch { /* düzenleyici ilk paneliyle açılır */ }
      m.close(); go(`#/m/${id}/post/${post.id}`);
    } catch (err) { toast(err.message, 'error'); }
  });
  scan();
  return m;
}
