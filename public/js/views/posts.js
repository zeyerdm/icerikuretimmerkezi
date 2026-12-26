// Post stüdyosu (ilk sürüm): konudan carousel/post üretimi ve katmanlı editör.
// Katmanı tıkla seç, sürükle taşı (ok tuşlarıyla ince ayar); yazı, renk, font, boyut sağ panelden; logo/maskot/görsel kütüphaneden.
import { api } from '../api.js';
import { esc, icon, toast, pageHead, emptyState, busy, openModal, errorNotice, timeAgo, fontPickerHtml } from '../ui.js';
import { state, go, route, noMascot, simpleMenu } from '../app.js';
import { planBanner, claimPlan, scheduleDialog } from './planLink.js';
import { aiModels, modelSelect, busyTimer, streamBusy, aiNote, bindCostHint, aiOffText, aiMayAutoRun } from '../aiPicker.js';
import { drawSlide, resolveImages, pendingFocus, slideBlob, hitTest, layerBox, handlesOf, imageRect, fitText, textMetrics, THUMB, drawThumb } from '../postCanvas.js';
import { downloadBlob, safeName, drawTitle, ensureTitleFonts } from '../titlePng.js';
import { reviewBox } from './review.js';
import { canvasesToPdf } from '../pdf.js';
import { exportText } from '../exportState.js';
import { vibrantPalette } from '../colors.js';
import { filesToZip } from '../zip.js';
import { openColorPicker, gradCss } from '../colorPicker.js';
import { checkDesign, applyFix, layoutIssues } from '../designCheck.js';
import { openTemplateAudit } from '../templateAudit.js';
import { svgUrl } from '../stockPacks.js';
import { TEMPLATE_BACKGROUNDS } from '../templateBackgrounds.js';
import { previewSlideWithSamples } from '../templateSamples.js';
import { notifyDone } from '../notify.js';
import { applyCrop, clearCrop, visiblePart, cropHandles, dragFrame, panImage, zoomOf, zoomImage, ratioFrame, drawCrop, MAX_CROP_ZOOM } from '../crop.js';
import { loadRegistry, itemsFor, allItems, search as searchEls, usage as elUsage, markUsed, toggleFav, byIds, ratioOf, previewSvg, loadCustom } from '../elements.js';

// Şablon alanları: post üretilirken bu rollerdeki kutular yeni metinle dolar, gerisi aynen kalır
// Şablon alanları: her alanın kimliği (MAIN_TITLE gibi) görünür; aynı alan birden çok kutuda ve sayfada olabilir
const TEXT_ROLES = [['text', 'Sabit yazı (değişmez)'], ['title', 'Ana başlık · MAIN_TITLE'], ['subtitle', 'Alt başlık · SUB_TITLE'], ['body', 'Açıklama · DESCRIPTION'], ['stat', 'İstatistik / sayı · STAT'], ['item', 'Madde · ITEM'], ['cta', 'Buton yazısı · CTA'], ['closing', 'Kapanış cümlesi · CLOSING'], ['speech', 'Maskot konuşması · SPEECH'], ['topic', 'Konu etiketi · TOPIC'], ['num', 'Slayt numarası · PAGE_NUMBER'], ['page', 'Slayt sayısı (/ 06) · PAGE_TOTAL'], ['custom', 'Özel alan (kendi adın)']];
const FILL_ROLES = ['title', 'subtitle', 'body', 'stat', 'item', 'cta', 'closing', 'speech', 'custom'];
// Hazır zeminler: düz renkler ve gradyanlar
const BG_PRESETS = [
  { n: 'Gece', c: '#0b1020' }, { n: 'Krem', c: '#fff1e6' }, { n: 'Kağıt', c: '#f4f1ea' }, { n: 'Pastel pembe', c: '#fbe4ee' }, { n: 'Adaçayı', c: '#6d8a86' }, { n: 'Siyah', c: '#111111' },
  { n: 'Gün batımı', g: { type: 'linear', angle: 45, stops: [{ c: '#ff7a59', p: 0 }, { c: '#ffd166', p: 100 }] } },
  { n: 'Mor gece', g: { type: 'linear', angle: 135, stops: [{ c: '#1e1b4b', p: 0 }, { c: '#7c3aed', p: 100 }] } },
  { n: 'Okyanus', g: { type: 'linear', angle: 90, stops: [{ c: '#0ea5e9', p: 0 }, { c: '#1e3a8a', p: 100 }] } },
  { n: 'Pastel', g: { type: 'linear', angle: 60, stops: [{ c: '#fbcfe8', p: 0 }, { c: '#c7d2fe', p: 100 }] } },
  { n: 'Nane', g: { type: 'linear', angle: 120, stops: [{ c: '#d1fae5', p: 0 }, { c: '#34d399', p: 100 }] } },
  { n: 'Spot ışık', g: { type: 'radial', angle: 0, stops: [{ c: '#3b3f70', p: 0 }, { c: '#0b1020', p: 100 }] } },
  { n: 'Turuncu ışık', g: { type: 'radial', angle: 0, stops: [{ c: '#ff9a3c', p: 0 }, { c: '#c2410c', p: 100 }] } },
  { n: 'Gri', g: { type: 'linear', angle: 90, stops: [{ c: '#f8fafc', p: 0 }, { c: '#cbd5e1', p: 100 }] } }
];
const MASCOT_OPTS = [['auto', 'Otomatik'], ['manual', 'Ben yerleştiririm'], ['none', 'Kullanma']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
const IMAGE_ROLES = [['', 'Sabit görsel (değişmez)'], ['mascot', 'Maskot yeri · MASCOT (poz konuya göre seçilir)'], ['logo', 'Logo · LOGO'], ['main', 'Ana görsel · MAIN_IMAGE (her içerikte değiştirilecek)']];
// Şablonun hangi alanları her postta doluyor (kartta gösterilir)
const ROLE_NAMES = { title: 'Ana başlık', subtitle: 'Alt başlık', body: 'Açıklama', stat: 'İstatistik', item: 'Madde', cta: 'Buton', closing: 'Kapanış cümlesi', speech: 'Maskot konuşması', topic: 'Konu', num: 'Slayt no', mascot: 'Maskot yeri', main: 'Ana görsel' };
// Katmanlar panelindeki ad: verilen ad, yoksa yazının başı ya da türü
function layerName(l) {
  if (l.name) return l.name;
  if (l.type === 'text') return `T  ${String(l.text || '').replace(/[*\n]/g, ' ').trim().slice(0, 28) || 'Metin'}`;
  if (l.type === 'image') return l.role === 'mascot' ? 'Maskot' : l.role === 'logo' ? 'Logo' : 'Görsel';
  if (l.type === 'qr') return 'QR kod';
  return l.role === 'bubble' ? 'Konuşma balonu' : ({ circle: 'Daire', triangle: 'Üçgen', star: 'Yıldız', arrow: 'Ok' })[l.shape] || 'Şekil';
}
function tplFields(t) {
  const set = new Set();
  const CODE = { MAIN_TITLE: 'title', SUB_TITLE: 'subtitle', DESCRIPTION: 'body', STAT: 'stat', ITEM: 'item', CTA: 'cta', SPEECH: 'speech', TOPIC: 'topic', PAGE_NUMBER: 'num' };
  (t.data.slides || []).forEach(s => (s.layers || []).forEach(l => { if (l.fixed) return; if (l.field && l.type === 'text') set.add(ROLE_NAMES[CODE[l.field]] || l.field); else if (ROLE_NAMES[l.role] && (l.type === 'text' || l.role === 'mascot' || l.role === 'main')) set.add(ROLE_NAMES[l.role]); }));
  return [...set];
}
import { youtubePreview } from './youtube.js';
import { renderDesignWizard } from './designWizard.js';

const base = brand => `#/m/${encodeURIComponent(brand.id)}/post`;
const uid = () => Math.random().toString(36).slice(2, 10);
// Kopyalanan katman(lar): düzenleyiciden çıkıp başka bir tasarıma girince de durur (marka değişince boşalır)
let clip = null;
let clipMarked = false; // kopya sistem panosuna da yazıldı mı
const CLIP_TAG = 'zanvas-katman:';
let clipBrand = null;
// Stok araması: son arama ve sonuçlar panel kapanıp açılınca (ve tasarım değişince) durur
const stockState = { tab: 'photo', status: null, photo: { q: '', items: [], page: 1, more: false, busy: false, err: '', done: false }, icon: { q: '', items: [], page: 1, more: false, busy: false, err: '', done: false } };

// Tasarımı şablon olarak kaydet: yeni şablon mu, kayıtlı bir şablonun yeni sürümü mü (önceki üretimler değişmez)
async function saveAsTemplateModal(brand, post, { currentTplId = null, beforeSave = null, done = null } = {}) {
  const { templates: own } = await api.postTemplates(brand.id);
  const list = own.filter(t => !String(t.id).startsWith('post:'));
  const packs = [...new Set(list.map(x => x.pack).filter(Boolean))];
  const sel = currentTplId && list.some(t => t.id === currentTplId) ? currentTplId : '';
  const m = openModal({
    title: 'Şablon olarak kaydet', submitLabel: 'Kaydet',
    body: `<div class="tpl-choice" role="radiogroup" aria-label="Kayıt biçimi">
        <label class="fi-design ${sel ? '' : 'on'}"><input type="radio" name="mode" value="new" ${sel ? '' : 'checked'}><span><b>Yeni şablon</b><small>Bu tasarım ayrı bir şablon olur (V1).</small></span></label>
        <label class="fi-design ${sel ? 'on' : ''} ${list.length ? '' : 'is-off'}"><input type="radio" name="mode" value="update" ${sel ? 'checked' : ''} ${list.length ? '' : 'disabled'}><span><b>Kayıtlı şablonu güncelle</b><small>${list.length ? 'Seçtiğin şablonun yeni sürümü olur; önceki üretimler değişmez.' : 'Henüz kayıtlı şablon yok.'}</small></span></label>
      </div>
      <div class="form-grid mt-3" data-mode-box="new" ${sel ? 'hidden' : ''}><div class="field"><label for="st-name">Şablon adı</label><input class="input" id="st-name" name="name" maxlength="80" value="${esc(String(post.title || '').slice(0, 80))}"></div>
        <div class="field"><label for="st-pack">Paket (isteğe bağlı)</label><input class="input" id="st-pack" name="pack" maxlength="60" list="st-packs" placeholder="Ör. Teknoloji carousel"><datalist id="st-packs">${packs.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div></div>
      <div class="field mt-3" data-mode-box="update" ${sel ? '' : 'hidden'}><label for="st-tpl">Hangi şablon?</label><select class="select" id="st-tpl" name="tpl">${list.map(t => `<option value="${esc(t.id)}" ${t.id === sel ? 'selected' : ''}>${esc(t.name)}${t.version ? ` · V${t.version}` : ''}${t.id === currentTplId ? ' (bu tasarımın şablonu)' : ''}</option>`).join('')}</select></div>`,
    onSubmit: async fd => {
      if (beforeSave) await beforeSave();
      if (fd.get('mode') === 'update') {
        const { template } = await api.updateTemplateFrom(brand.id, fd.get('tpl'), post.id);
        toast(`"${template.name}" şablonu V${template.version} oldu; önceki üretimler değişmedi.`, 'success', 4000);
      } else {
        const name = String(fd.get('name') || '').trim();
        await api.saveTemplate(brand.id, post.id, name, String(fd.get('pack') || '').trim());
        toast(`${name ? `"${name}"` : 'Tasarım'} yeni şablon olarak kaydedildi (V1).`, 'success');
      }
      if (done) done();
    }
  });
  m.form.addEventListener('change', e => {
    if (e.target.name !== 'mode') return;
    m.form.querySelectorAll('.tpl-choice .fi-design').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
    m.form.querySelectorAll('[data-mode-box]').forEach(b => { b.hidden = b.dataset.modeBox !== e.target.value; });
  });
}

export async function renderPosts(view, brand, sub) {
  view.onclick = view.onchange = view.oninput = view.onkeydown = view.ondblclick = view.ondragstart = view.ondragover = view.ondrop = null;
  const models = await aiModels();
  if (sub === 'izgara') return renderGrid(view, brand);
  if (sub === 'yeni') return renderDesignWizard(view, brand);
  if (sub) return renderEditor(view, brand, sub, models);
  const aiReady = models.ov.providers.some(p => p.configured);
  const [{ posts }, { templates }, { templates: sharedTpls }] = await Promise.all([api.posts(brand.id), api.postTemplates(brand.id), api.sharedTemplates(brand.id)]);
  const meta = state.meta.posts;
  // Son seçilen tasarım hatırlanır (her post için yeniden seçmek gerekmesin)
  const tplKey = `ium.lastTpl.${brand.id}`;
  let lastTpl = '';
  try { lastTpl = localStorage.getItem(tplKey) || ''; } catch { /* gizli pencere */ }
  if (!templates.some(t => t.id === lastTpl && !t.match.frame)) lastTpl = '';
  // Varsayılan şablon seçili gelir: AI yalnızca metni yazar, tasarım sabit kalır
  const defTpl = templates.find(t => t.match.isDefault && !t.match.frame);
  if (!lastTpl && defTpl) lastTpl = defTpl.id;
  view.innerHTML = `
    ${pageHead({
      title: simpleMenu(brand) ? 'Tasarımlarım' : 'Post stüdyosu',
      actions: `<button type="button" class="btn" data-story-news title="Kurumların seni anlattığı haber / blog yazısından duyuru story'si">${icon('link')}Haberden story</button>
        <a class="btn btn-primary" href="${base(brand)}/yeni">${icon('plus')}Yeni tasarım</a>
        <details class="menu-dd"><summary class="btn">Diğer ▾</summary><div class="menu-dd-list" role="menu">
          <button type="button" role="menuitem" data-blank><b>${icon('plus')} Boş tasarım</b><span class="xsmall muted">Sıfırdan kendin kur</span></button>
          <button type="button" role="menuitem" data-upload-design><b>${icon('upload')} Tasarım yükle</b><span class="xsmall muted">Hazır görselini içeri al</span></button>
          <button type="button" role="menuitem" data-visual-lib><b>${icon('image')} Görsel kütüphanesi</b><span class="xsmall muted">Markanın görselleri</span></button>
          ${aiReady ? `<button type="button" role="menuitem" data-ref><b>${icon('image')} Referanstan şablon</b><span class="xsmall muted">Beğendiğin bir tasarımdan şablon çıkar</span></button>
          <button type="button" role="menuitem" data-new><b>${icon('sparkle')} Konudan üret (gelişmiş)</b><span class="xsmall muted">Tür, boyut ve model seçerek</span></button>` : ''}
          <a role="menuitem" href="${base(brand)}/izgara"><b>${icon('grid')} Izgara önizlemesi</b><span class="xsmall muted">Profilde nasıl görüneceğini gör</span></a>
        </div></details>`
    })}
    ${aiReady ? `<section class="ps-start mb-4">
      <form class="card ps-topic" id="quick-post">
        <div class="ps-topic-row"><input class="input grow" id="qp-topic" name="topic" maxlength="1000" required placeholder="Ne hakkında post üretelim? Ör. Sınav haftasında kahve nasıl içilir?" aria-label="Post konusu"><button class="btn" type="button" data-from-idea title="Fikir havuzundan bir fikir seç">${icon('idea')}Havuzdan seç</button><button class="btn btn-primary" type="submit">${icon('sparkle')}Üret</button></div>
        <details class="ps-notes ps-set"><summary class="small">Ayarlar <span class="muted" id="qp-sum"></span></summary>
        <div class="ps-opts mt-2">
          <label>Tasarım<select class="select input-sm" name="templateId" id="qp-tpl" aria-label="Tasarım"><option value="">Otomatik</option>${templates.filter(t => !t.match.frame).map(t => `<option value="${esc(t.id)}" ${t.id === lastTpl ? 'selected' : ''}>${t.match.isDefault ? '★ ' : ''}${esc(t.name)}</option>`).join('')}</select></label>
          <label>Sayfa<select class="select input-sm" name="slides" id="qp-slides" aria-label="Slayt sayısı">${[['1', '1 (Tek / Afiş)'], ...[3, 4, 5, 6, 7, 8].map(n => [String(n), String(n)])].map(([v, l]) => `<option value="${v}" ${v === '5' ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          ${noMascot(brand) ? '<input type="hidden" name="mascot" value="none">' : `<label>Maskot<select class="select input-sm" name="mascot" aria-label="Maskot" title="Maskot kullanımı">${MASCOT_OPTS}</select></label>`}
        </div></details>
        <details class="ps-notes"><summary class="small">Kendi maddelerini ekle</summary>
          <textarea class="textarea mt-2" name="notes" rows="4" maxlength="3000" aria-label="Kendi maddelerin" placeholder="Her satıra bir madde. Ör.&#10;Kahveyi aç karnına içme&#10;Günde en çok 3 fincan&#10;Sınavdan 1 saat önce son fincan"></textarea>
          <span class="xsmall muted">Slaytlar bu maddelerden kurulur; yapay zekâ özünü korur, kanca ve kapanışı ekler.</span></details>
      </form>
    </section>` : ''}
    <section class="card mb-4 gen-queue" id="gen-queue" hidden></section>
    ${aiReady ? '' : '<div class="notice mb-4"><div><strong>${aiOffText(models.ov)}</strong> Boş tasarımla ya da hazır şablonla başlayabilirsin.</div><a class="btn btn-sm" href="#/ai/modeller">AI bağla</a></div>'}
    ${posts.length ? `<h3 class="ps-h">Tasarımlarım <span class="small muted">${posts.filter(p => !p.archived).length}</span></h3>${[[posts.filter(p => !p.archived), ''], [posts.filter(p => p.archived), 'Arşivlenen tasarımlar']].filter(([l]) => l.length).map(([list, head]) => `${head ? `<details class="post-archive mt-4"><summary class="ed-sub">${head} (${list.length})</summary>` : ''}<div class="post-grid">${list.map(p => `
      <div class="post-card-wrap"><a class="card post-card" href="${base(brand)}/${esc(p.id)}">
        <div class="post-thumb"><canvas data-thumb="${esc(p.id)}" aria-hidden="true"></canvas></div>
        <div class="strong truncate">${esc(p.title)}</div>
        <div class="xsmall muted">${esc(p.kindLabel)} · ${p.data.slides.length} slayt · ${timeAgo(p.updatedAt)}</div>
      </a><button type="button" class="post-menu-btn" data-post-menu="${esc(p.id)}" aria-haspopup="menu" aria-label="${esc(p.title)}: işlemler" title="İşlemler">⋯</button></div>`).join('')}</div>${head ? '</details>' : ''}`).join('')}`
      : emptyState({ icon: 'palette', title: 'Henüz tasarım yok', text: 'Bir konu yaz; carousel slaytları marka renkleri, fontları, logosu ve maskotuyla hazırlansın. Sonra her şeyi düzenleyebilirsin.', action: aiReady ? `<button class="btn btn-primary" data-new>${icon('sparkle')}Konudan üret</button>` : '', card: true })}`;

  // Sabit metin havuzları: buton, kapanış cümlesi ve maskot konuşması AI'ya gitmeden havuzdan sırayla dolar
  const tp = brand.textPools || { cta: [], closing: [], speech: [] };
  const qpTopicEl = view.querySelector('#qp-topic');
  // Ayarlar kapalıyken seçili değerler özet olarak görünür
  const qpSum = () => { const f = view.querySelector('#quick-post'); const o = view.querySelector('#qp-sum'); if (!f || !o) return; const tpl = f.querySelector('#qp-tpl'); o.textContent = `· ${tpl.selectedOptions[0].textContent.trim()} · ${f.querySelector('#qp-slides').value} sayfa`; };
  qpSum(); if (qpTopicEl) qpTopicEl.form.addEventListener('change', qpSum);
  if (qpTopicEl && location.hash.includes('konu=')) {
    const k = new URLSearchParams(location.hash.split('?')[1] || '').get('konu');
    if (k) qpTopicEl.value = k;
  }
  api.sources(brand.id).then(sr => {
    const qpForm = view.querySelector('#quick-post');
    if (!qpForm || !qpForm.isConnected || !(sr.items && sr.items.length)) return;
    qpForm.insertAdjacentHTML('beforeend', `<details class="ps-notes mt-2"><summary class="small">Güncel sektör kaynaklarından başlık seç (${sr.items.length})</summary>
      <div class="chip-row mt-2">${sr.items.slice(0, 8).map(it => `<button type="button" class="chip chip-sm" data-pick-src-topic="${esc(it.title)}" title="${esc(it.summary || it.title)}">${esc(it.title.slice(0, 56))}${it.title.length > 56 ? '…' : ''}</button>`).join('')}</div></details>`);
  }).catch(() => {});
  // Sabit metinler tasarımların üstünde (önce kurulur, sonra tasarımlar ve şablonlar)
  const poolAnchor = view.querySelector('.ps-h') || view.querySelector('.ps-start');
  const poolPos = view.querySelector('.ps-h') ? 'beforebegin' : poolAnchor ? 'afterend' : 'beforeend';
  (poolAnchor || view).insertAdjacentHTML(poolPos, `<section class="card mt-4" id="text-pools"><details><summary class="card-head" title="Açmak için tıkla"><h3>Sabit metinler <span class="small muted">yapay zekâya gitmez</span></h3><span class="small muted">${tp.cta.length + tp.closing.length + tp.speech.length} cümle</span></summary>
    <p class="small muted mb-3">Her satıra bir cümle; boş bırakırsan yapay zekâ yazar.</p>
    <form id="pool-form" class="form-grid">
      ${[['cta', 'Buton / CTA', 'Kaydet ve paylaş\nHemen dene\nProfildeki linke tıkla'], ['closing', 'Kapanış cümlesi', 'Daha fazlası için takipte kal.\nSoruların varsa yoruma yaz.'], ['speech', 'Maskot konuşması', 'Kaydırarak incele 👀\nBunu bilmiyordun değil mi?\nKaydetmeyi unutma!']].map(([k, l, ph]) => `<div class="field"><label for="pool-${k}">${l} <span class="xsmall muted">${tp[k].length}</span></label><textarea class="textarea" id="pool-${k}" name="${k}" rows="5" placeholder="${ph}">${esc(tp[k].join('\n'))}</textarea></div>`).join('')}
      <div class="full"><button class="btn btn-primary btn-sm" type="submit">${icon('check')}Havuzları kaydet</button></div>
    </form></details></section>`);
  view.querySelector('#pool-form').addEventListener('submit', async e => {
    e.preventDefault(); const f = new FormData(e.target);
    try { const r = await busy(e.target.querySelector('[type=submit]'), () => api.setTextPools(brand.id, { cta: f.get('cta'), closing: f.get('closing'), speech: f.get('speech') })); brand.textPools = r.textPools; toast('Sabit metinler kaydedildi. Sonraki üretimlerde bu alanlar havuzdan dolar.', 'success'); }
    catch (err) { toast(err.message, 'error'); }
  });

  if (templates.length) {
    view.insertAdjacentHTML('beforeend', `<section class="card mt-4"><div class="card-head"><h3>Şablonlarım <span class="small muted">${templates.length}</span></h3><details class="menu-dd tpl-help"><summary class="link small">Nasıl şablon yaparım?</summary><div class="menu-dd-list tpl-help-box small"><ol><li>Bir tasarımı düzenleyicide hazırla.</li><li>Yazı kutularını <b>Başlık / Açıklama / Maskot konuşması</b>, maskotu <b>Maskot yeri</b> diye işaretle.</li><li>Dosya → <b>Marka şablonu olarak kaydet</b>.</li></ol>Post üretirken bu şablonu seçersen yalnızca yazılar değişir, yerleşim aynı kalır.</div></details></div>
      ${[...new Set(templates.map(t => t.pack || ''))].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b, 'tr')).map(pk => `${pk || templates.some(t => t.pack) ? `<h4 class="tpl-pack-head">${pk ? `${icon('grid')}${esc(pk)}` : 'Pakete eklenmemiş'}</h4>` : ''}
      <div class="post-grid tpl-pack-grid">${templates.filter(t => (t.pack || '') === pk).map(t => `<div class="post-card-wrap"><div class="post-card tpl-card">
        <div class="post-thumb"><canvas data-tpl-thumb="${esc(t.id)}" aria-hidden="true"></canvas></div>
        <div class="strong truncate" title="${esc(tplFields(t).length ? `Dolan alanlar: ${tplFields(t).join(', ')}` : 'İşaretli alan yok')}">${t.match.isDefault ? '<span class="badge badge-def" title="Eşleşen şablon yoksa üretim bununla yapılır">★</span> ' : ''}${esc(t.name)}</div>
        <div class="xsmall muted">${esc(t.kindLabel)} · ${(t.data.slides || []).length} slayt${t.usedIn ? ` · <button type="button" class="link-btn" data-tpl-usage="${esc(t.id)}">${t.usedIn} içerik</button>` : ''}${t.match.frame ? ` · ${t.match.frame === 'acilis' ? 'sabit açılış' : 'sabit kapanış'}` : ''}${tplFields(t).length ? '' : ' · <span class="text-warn">alan işaretli değil</span>'}</div>
        <button class="btn btn-sm mt-2 w-full" data-use-tpl="${esc(t.id)}">Bu şablonla başla</button>
      </div><button type="button" class="post-menu-btn" data-tpl-menu="${esc(t.id)}" aria-haspopup="menu" aria-label="${esc(t.name)}: şablon işlemleri" title="İşlemler">⋯</button></div>`).join('')}</div>`).join('')}</section>`);
    for (const t of templates) {
      const c = view.querySelector(`[data-tpl-thumb="${CSS.escape(t.id)}"]`);
      if (c && t.data.slides) drawThumb(c, previewSlideWithSamples(t.data.slides[0], t.id), meta.formats[t.data.format] || meta.formats['4:5']);
    }
  }

  // Ortak şablon kütüphanesi: bütün markalarda kullanılır; önizleme bu markanın renk, font, logo ve maskotuyla
  // Bülten şablonları (aylık / haftalık bülten, gündem notu, yeni sayı duyurusu) kendi kategorisinde ve en başta
  const shCatOf = t => (t.builtin ? (String(t.id).startsWith('hazir-bulten-') ? 'Bülten' : String(t.id).startsWith('hazir-story-') ? 'Duyuru story' : String(t.id).startsWith('hazir-yilsonu-') ? 'Yıl sonu' : t.kindLabel) : 'Markalardan');
  const shCats = [...sharedTpls.reduce((m, t) => m.set(shCatOf(t), (m.get(shCatOf(t)) || 0) + 1), new Map())].sort((a, b) => (a[0] === 'Markalardan') - (b[0] === 'Markalardan') || (b[0] === 'Bülten') - (a[0] === 'Bülten') || b[1] - a[1]);
  view.insertAdjacentHTML('beforeend', `<section class="card mt-4"><div class="card-head sh-head"><h3>Ortak şablon kütüphanesi</h3><span class="small muted" title="Önizlemeler bu markanın renkleri, yazı tipleri, logosu ve maskotuyla gösterilir">${sharedTpls.length} · bütün markalarda · ${sharedTpls.filter(t => t.builtin).length} hazır tasarım</span><button type="button" class="btn btn-sm btn-ghost" id="sh-stock" title="Şablonlardaki fotoğraf alanlarını markana uygun stok fotoğraflarla doldurur">${icon('image')} Şablon görselleri</button><button type="button" class="btn btn-sm btn-ghost" id="sh-audit" title="Okunmayan yazı, taşma ve boş alan aranır; yapay zekâ kullanılmaz">${icon('check')} Şablonları denetle</button></div>
    ${sharedTpls.length ? `<div class="chips mb-3" id="sh-cats" role="group" aria-label="Şablon kategorisi"><button type="button" class="chip active" data-sh-cat="">Tümü <small>${sharedTpls.length}</small></button>${shCats.map(([k, n]) => `<button type="button" class="chip" data-sh-cat="${esc(k)}">${esc(k)} <small>${n}</small></button>`).join('')}</div><div class="post-grid" id="sh-grid">${sharedTpls.map(t => `<div class="post-card tpl-card" data-sh-item="${esc(shCatOf(t))}">
      <div class="post-thumb"><canvas data-shared-thumb="${esc(t.id)}" aria-hidden="true"></canvas></div>
      <div class="strong truncate">${t.builtin ? '<span class="badge">Hazır</span> ' : ''}${esc(t.name)}</div><div class="xsmall muted">${esc(t.kindLabel)} · ${(t.data && t.data.slides.length) || 1} slayt${t.sourceBrandName ? ` · ${esc(t.sourceBrandName)} markasından` : ''}</div>
      <div class="row mt-2"><button class="btn btn-sm" data-use-shared="${esc(t.id)}">Tasarım aç</button><button class="btn btn-sm btn-ghost" data-shared-tobrand="${esc(t.id)}">Şablonlarıma ekle</button>${t.builtin ? '' : `<button class="btn btn-sm btn-ghost icon-btn" data-del-shared="${esc(t.id)}" aria-label="Ortak şablonu sil">${icon('trash')}</button>`}</div>
    </div>`).join('')}</div><button type="button" class="btn btn-sm btn-ghost w-full mt-3" id="sh-more" hidden></button>` : '<p class="card-text">Henüz ortak şablon yok. Bir tasarımın düzenleyicisinde Dosya → "Ortak şablon kütüphanesine kaydet" ile ekle; sonra her markada o markanın kimliğiyle kullanılır.</p>'}</section>`);
  // Kategori süzgeci: seçilen türde ilk 8 tasarım görünür, gerisi düğmeyle açılır
  let shCat = ''; let shAll = false;
  const shApply = () => {
    const more = view.querySelector('#sh-more'); if (!more) return;
    let n = 0; let total = 0;
    view.querySelectorAll('[data-sh-item]').forEach(el => { const ok = !shCat || el.dataset.shItem === shCat; if (ok) total++; el.hidden = !ok || (!shAll && ++n > 8); });
    more.hidden = total <= 8; more.textContent = shAll ? 'Daha az göster' : `Tümünü göster (${total})`;
    view.querySelectorAll('[data-sh-cat]').forEach(b => b.classList.toggle('active', b.dataset.shCat === shCat));
  };
  shApply();
  const shBox = view.querySelector('#sh-cats');
  if (shBox) { shBox.addEventListener('click', e => { const b = e.target.closest('[data-sh-cat]'); if (!b) return; shCat = b.dataset.shCat; shAll = false; shApply(); }); view.querySelector('#sh-more').addEventListener('click', () => { shAll = !shAll; shApply(); }); }
  // Sabit metinler bir kez doldurulan ayardır: sayfanın en altında durur
  const poolsEl = view.querySelector('#text-pools'); if (poolsEl) view.appendChild(poolsEl);
  // Markada 3'ten az farklı fotoğraf varsa bütün kartlarda aynı tek fotoğrafı tekrarlamak yerine editöryal örnek fotoğraflar gösterilir
  const shPhotoSrcs = new Set(sharedTpls.flatMap(t => ((t.data && t.data.slides && t.data.slides[0] && t.data.slides[0].layers) || [])
    .filter(l => l.type === 'image' && !['logo', 'mascot', 'sticker'].includes(l.role) && /^\/api\/brands\//.test(String(l.src || ''))).map(l => l.src)));
  const shForceSamples = shPhotoSrcs.size < 3;
  for (const t of sharedTpls) {
    const c = view.querySelector(`[data-shared-thumb="${CSS.escape(t.id)}"]`);
    if (c && t.data) drawThumb(c, previewSlideWithSamples(t.data.slides[0], t.id, { forceSamples: shForceSamples }), meta.formats[t.data.format] || meta.formats['4:5']);
  }

  // Şablon görselleri: markanın konusunda stok fotoğraf aranır, 8 tanesi markanın kütüphanesine iner; şablonlardaki
  // fotoğraf alanları bunlarla dolu görünür. Stok anahtarı bağlıysa ve şablonlar boşsa ilk açılışta kendiliğinden çalışır.
  const shHasEmpty = sharedTpls.some(t => t.data && t.data.slides.some(sl => sl.layers.some(l => l.type === 'text' && l.text === 'Görsel alanı')));
  const shStock = async q => {
    const st = await api.stockStatus();
    if (!st.providers.some(p => p.connected)) throw new Error('Önce Ayarlar → Stok fotoğraf bağlantıları bölümünden Pexels ya da Pixabay anahtarını gir (ücretsiz).');
    const r = await api.stockPhotos(q);
    if (!r.items.length) throw new Error('Bu konuda fotoğraf bulunamadı; başka bir kelime dene.');
    // Yatay, dikey ve kare karışık gelsin: sırayla birer tane
    const kinds = [r.items.filter(i => i.w > i.h * 1.15), r.items.filter(i => i.h > i.w * 1.15), r.items.filter(i => i.w <= i.h * 1.15 && i.h <= i.w * 1.15)];
    const picks = []; for (let i = 0; picks.length < 8 && i < 30; i++) for (const k of kinds) if (k[i] && picks.length < 8) picks.push(k[i]);
    let n = 0;
    for (const it of picks) { try { await api.stockImportPhoto(brand.id, it.provider, it.id); n++; } catch (err) { if (!n) throw err; } }
    return n;
  };
  view.querySelector('#sh-audit').addEventListener('click', () => openTemplateAudit(brand.id));
  const shStockBtn = view.querySelector('#sh-stock');
  if (shStockBtn) shStockBtn.addEventListener('click', () => openModal({ title: 'Şablon görselleri', submitLabel: 'Görselleri getir',
    body: `<p class="small muted mb-3">Yazdığın konuda 8 stok fotoğraf markanın kütüphanesine iner; şablonlardaki fotoğraf alanları bunlarla dolar.</p><div class="field"><label for="shs-q">Ne fotoğrafı?</label><input class="input" id="shs-q" name="q" required minlength="2" maxlength="100" value="${esc(brand.sector || '')}" placeholder="Ör. zeytin, kahve, ofis, doğa"></div>`,
    onSubmit: async fd => { const n = await shStock(String(fd.get('q')).trim()); toast(`${n} görsel eklendi; şablonlar yenileniyor.`, 'success'); renderPosts(view, brand, sub); } }));
  const shAutoKey = 'kh-sh-stock-' + brand.id;
  if (shHasEmpty && String(brand.sector || '').trim().length >= 2 && !localStorage.getItem(shAutoKey)) {
    localStorage.setItem(shAutoKey, '1');
    api.stockStatus().then(st => { if (!st.providers.some(p => p.connected)) { localStorage.removeItem(shAutoKey); return null; } return shStock(String(brand.sector).trim()); })
      .then(n => { if (n && view.isConnected && view.querySelector('#sh-stock')) { toast(`Şablonlara markana uygun ${n} stok görsel eklendi.`, 'success', 4000); renderPosts(view, brand, sub); } }).catch(() => {});
  }

  // Uzun listeler tek satırda kalır; gerisi "Daha fazla gör" ile açılır (sayfa aşağı doğru uzamasın)
  const clampRow = grid => {
    const kids = grid ? [...grid.children] : []; if (kids.length < 2) return;
    const top = kids[0].offsetTop; const extra = kids.filter(el => el.offsetTop > top + 4);
    if (!extra.length) return;
    extra.forEach(el => { el.hidden = true; });
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-sm btn-ghost w-full mt-3'; let open = false;
    const lab = () => { btn.textContent = open ? 'Daha az göster' : `Daha fazla gör (${extra.length})`; };
    lab(); btn.addEventListener('click', () => { open = !open; extra.forEach(el => { el.hidden = !open; }); lab(); });
    grid.after(btn);
  };
  clampRow(view.querySelector('.ps-h + .post-grid'));
  view.querySelectorAll('.tpl-pack-grid').forEach(clampRow);
  // Küçük resimler: ilk slayt
  for (const p of posts) {
    const c = view.querySelector(`[data-thumb="${CSS.escape(p.id)}"]`);
    if (!c) continue;
    drawThumb(c, p.data.slides[0], meta.formats[p.data.format]);
  }

  // Tür seçilince boyut o türün varsayılanına geçer; slayt sayısı yalnız carousel'de görünür
  const wireKind = m => {
    const k = m.form.querySelector('[name=kind]');
    const f = m.form.querySelector('[name=format]');
    const sl = m.form.querySelector('[data-slides-field]');
    const sync = () => { if (f) f.value = meta.kindDefaults[k.value].format; if (sl) sl.hidden = !['carousel', 'linkedin'].includes(k.value); };
    k.addEventListener('change', sync);
    sync();
  };
  // Üretim kuyruğu: toplu üretimlerin durumu (çalışırken 3 sn'de bir yenilenir)
  const qToken = {}; view._qToken = qToken;
  async function drawQueue() {
    const box = view.querySelector('#gen-queue');
    if (!box || view._qToken !== qToken) return;
    let res;
    try { res = await api.genJobs(brand.id); } catch { return; }
    if (!box.isConnected) return;
    const { jobs, batches } = res;
    box.hidden = !batches.length;
    if (!batches.length) return;
    const open = new Set([...box.querySelectorAll('details[open]')].map(d => d.dataset.batch));
    box.innerHTML = `<div class="card-head"><h3>Üretim kuyruğu</h3><span class="small muted">Her fikir ayrı tasarım olarak üretilir; bir hata diğerlerini durdurmaz</span></div>
      ${batches.map((bt, bi) => { const mine = jobs.filter(j => j.batchId === bt.batchId); const pct = Math.round(bt.done / bt.total * 100); return `<details class="q-batch" data-batch="${esc(bt.batchId)}" ${open.has(bt.batchId) || (bi === 0 && (bt.waiting || bt.working)) ? 'open' : ''}>
        <summary><span class="q-bar"><span style="width:${pct}%"></span></span><b>${bt.done}/${bt.total}</b> tamamlandı${bt.working ? ' · <span class="q-st q-isleniyor">işleniyor</span>' : ''}${bt.waiting ? ` · ${bt.waiting} bekliyor` : ''}${bt.paused ? ` · ${bt.paused} durduruldu` : ''}${bt.failed ? ` · <span class="q-st q-hata">${bt.failed} hata</span>` : ''}<span class="xsmall muted"> · ${timeAgo(bt.createdAt)}</span>
          <span class="row q-ctl">${bt.waiting ? `<button type="button" class="btn btn-sm btn-ghost" data-q-act="pause" data-q-batch="${esc(bt.batchId)}">Durdur</button>` : ''}${bt.paused ? `<button type="button" class="btn btn-sm" data-q-act="resume" data-q-batch="${esc(bt.batchId)}">Devam et</button>` : ''}${bt.waiting || bt.paused ? `<button type="button" class="btn btn-sm btn-ghost" data-q-act="cancel" data-q-batch="${esc(bt.batchId)}">Bekleyenleri iptal et</button>` : ''}</span></summary>
        <ul class="q-jobs">${mine.map(j => `<li><span class="q-st q-${j.status}">${esc(j.statusLabel)}</span><span class="grow truncate">${esc(j.ideaTitle)}${j.error ? ` <span class="xsmall danger-text">· ${esc(j.error)}</span>` : ''}</span>
          ${j.postId ? `<a class="btn btn-sm btn-ghost" href="${base(brand)}/${esc(j.postId)}">Aç</a><button type="button" class="btn btn-sm btn-ghost" data-q-preview="${esc(j.postId)}">Önizle</button>` : ''}${['hata', 'durduruldu', 'yeniden'].includes(j.status) ? `<button type="button" class="btn btn-sm btn-ghost" data-q-retry="${esc(j.id)}">Yeniden dene</button>` : ''}</li>`).join('')}</ul></details>`; }).join('')}`;
    const busyNow = batches.some(bt => bt.waiting || bt.working);
    // Kuyruk çalışırken izlendiyse bitince ses ve (sekme arka plandaysa) masaüstü bildirimi
    if (view._qBusy && !busyNow) { const last = batches[0]; notifyDone('Toplu üretim bitti', { body: `${last.done}/${last.total} tasarım hazır${last.failed ? `, ${last.failed} hata` : ''}.`, ok: !last.failed }); }
    view._qBusy = busyNow;
    if (busyNow) setTimeout(drawQueue, 3000);
  }
  drawQueue();
  // Hızlı üret (eski sistemdeki gibi tek satır): kart düzeninde carousel veya seçilen tek sayfa/afiş şablonu; metin akarak gelir
  const qp = view.querySelector('#quick-post');
  const qpTpl = view.querySelector('#qp-tpl');
  const qpSlides = view.querySelector('#qp-slides');
  const syncQuickSlides = () => {
    if (!qpTpl || !qpSlides) return;
    const t = templates.find(x => x.id === qpTpl.value);
    if (t) qpSlides.value = ['afis', 'reklam', 'grafik', 'story', 'kapak', 'youtube', 'post'].includes(t.kind) || (t.data && (t.data.slides || []).length === 1) ? '1' : '5';
  };
  if (qpTpl) { qpTpl.addEventListener('change', syncQuickSlides); if (qpTpl.value) syncQuickSlides(); }
  if (qp) qp.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(qp);
    const topic = String(fd.get('topic') || '').trim();
    if (!topic) return;
    try {
      const templateId = fd.get('templateId') || null;
      const tpl = templateId ? templates.find(x => x.id === templateId) : null;
      const slidesN = Number(fd.get('slides'));
      const kind = tpl ? tpl.kind : (slidesN === 1 ? 'post' : 'carousel');
      try { localStorage.setItem(tplKey, templateId || ''); } catch { /* gizli pencere */ }
      const res = await streamBusy(e.submitter, st => api.createPost(brand.id, { topic, kind, slides: slidesN, templateId, mascot: fd.get('mascot') || 'auto', notes: String(fd.get('notes') || '').trim() }, st));
      if (!res) return;
      toast(aiNote(res.post.ai), 'success', 5000);
      previewPost(brand, res.post);
    } catch (err) { toast(err.message, 'error'); }
  });
  view.onclick = async e => {
    const spt = e.target.closest('[data-pick-src-topic]');
    if (spt) { const inp = view.querySelector('#qp-topic'); if (inp) { inp.value = spt.dataset.pickSrcTopic; inp.focus(); } return; }
    // Tasarım kartı menüsü (⋯): aç, çoğalt, sil (yalnızca kendi tasarımlarında; hazır şablonlarda yok)
    const pm = e.target.closest('[data-post-menu]');
    if (pm) {
      e.preventDefault();
      document.querySelectorAll('.post-menu').forEach(x => x.remove());
      const id = pm.dataset.postMenu;
      const menu = document.createElement('div');
      menu.className = 'post-menu'; menu.setAttribute('role', 'menu');
      menu.innerHTML = `<a role="menuitem" href="${base(brand)}/${esc(id)}">${icon('edit')}Aç ve düzenle</a><button type="button" role="menuitem" data-enrich-post="${esc(id)}">${icon('sparkle')}Zenginleştir (AI)</button><button type="button" role="menuitem" data-dup-post="${esc(id)}">${icon('copy')}Çoğalt</button><button type="button" role="menuitem" data-tpl-post="${esc(id)}">${icon('grid')}Şablon olarak kaydet</button><a role="menuitem" href="#/m/${esc(brand.id)}/linkedin/post-${esc(id)}">${icon('send')}LinkedIn'e uyarla</a><button type="button" role="menuitem" data-arch-post="${esc(id)}">${icon('archive')}${(posts.find(x => x.id === id) || {}).archived ? 'Arşivden çıkar' : 'Arşivle'}</button><button type="button" role="menuitem" class="danger" data-del-post="${esc(id)}">${icon('trash')}Sil</button>`;
      pm.parentElement.appendChild(menu);
      const close = ev => { if (!menu.contains(ev.target) && ev.target !== pm) { menu.remove(); document.removeEventListener('click', close, true); } };
      setTimeout(() => document.addEventListener('click', close, true), 0);
      return;
    }
    const enp = e.target.closest('[data-enrich-post]');
    if (enp) {
      const p = posts.find(x => x.id === enp.dataset.enrichPost); if (!p) return;
      document.querySelectorAll('.post-menu').forEach(x => x.remove());
      try {
        toast('AI postu zenginleştiriyor…', 'info', 4000);
        const res = await api.rewritePost(brand.id, p.id, { enrich: true });
        toast(`Zenginleştirildi · ${aiNote(res.post.ai)}`, 'success', 4500);
        openPreview(res.post);
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const tpp = e.target.closest('[data-tpl-post]');
    if (tpp) {
      const p = posts.find(x => x.id === tpp.dataset.tplPost); if (!p) return;
      try { await saveAsTemplateModal(brand, p, { currentTplId: p.data && p.data.template ? p.data.template.id : null, done: () => route() }); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const arc = e.target.closest('[data-arch-post]');
    if (arc) { const p = posts.find(x => x.id === arc.dataset.archPost); if (!p) return; try { await api.archivePost(brand.id, p.id, !p.archived); toast(p.archived ? 'Arşivden çıkarıldı.' : 'Arşivlendi. Listenin altındaki "Arşivlenen tasarımlar" bölümünde.', 'success'); route(); } catch (err) { toast(err.message, 'error'); } return; }
    const dup = e.target.closest('[data-dup-post]');
    if (dup) {
      const p = posts.find(x => x.id === dup.dataset.dupPost); if (!p) return;
      try {
        const { post: np } = await api.createPost(brand.id, { blank: true, title: `${p.title} (kopya)`.slice(0, 120), kind: p.kind });
        await api.savePost(brand.id, np.id, { data: p.data });
        toast('Tasarım çoğaltıldı.', 'success'); route();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    // Kendi tasarımını sil: çöp kutusuna gider, bildirimdeki "Geri al" ile döner (hazır şablonlarda silme yok)
    const dp = e.target.closest('[data-del-post]');
    if (dp) {
      e.preventDefault();
      const p = posts.find(x => x.id === dp.dataset.delPost);
      if (!p || !confirm(`"${p.title}" tasarımı silinsin mi? Çöp kutusundan geri alabilirsin.`)) return;
      try { await api.deletePost(brand.id, p.id); dp.closest('.post-card-wrap').remove(); posts.splice(posts.indexOf(p), 1); if (!posts.length) route(); }
      catch (err) { toast(err.message, 'error'); }
      return;
    }
    // 10.8: şablonu fikir türü ve kategorileriyle eşleştir
    const tm = e.target.closest('[data-tpl-menu]');
    if (tm) {
      document.querySelectorAll('.post-menu').forEach(x => x.remove());
      const t = templates.find(x => x.id === tm.dataset.tplMenu); if (!t) return;
      const id = esc(t.id);
      const menu = document.createElement('div'); menu.className = 'post-menu'; menu.setAttribute('role', 'menu');
      menu.innerHTML = `<button type="button" role="menuitem" data-edit-tpl="${id}">${icon('edit')}Şablonu düzenle</button>${t.match.frame ? '' : `<button type="button" role="menuitem" data-tpl-default="${id}" data-on="${t.match.isDefault ? '0' : '1'}">★ ${t.match.isDefault ? 'Varsayılanı kaldır' : 'Varsayılan yap'}</button>`}
        <button type="button" role="menuitem" data-rename-tpl="${id}">${icon('edit')}Adını değiştir</button>
        <button type="button" role="menuitem" data-match-tpl="${id}">${icon('idea')}Fikirlerle eşleştir</button>
        <button type="button" role="menuitem" data-tpl-versions="${id}">${icon('refresh')}Versiyonlar</button>
        <button type="button" role="menuitem" data-tpl-pack="${id}">${icon('grid')}Pakete taşı</button>
        <button type="button" role="menuitem" class="danger" data-del-tpl="${id}">${icon('trash')}Sil</button>`;
      tm.parentElement.appendChild(menu);
      const close = ev => { if (!menu.contains(ev.target) && ev.target !== tm) { menu.remove(); document.removeEventListener('click', close, true); } };
      setTimeout(() => document.addEventListener('click', close, true), 0);
      return;
    }
    const td = e.target.closest('[data-tpl-default]');
    if (td) { try { await api.setTemplateDefault(brand.id, td.dataset.tplDefault, td.dataset.on === '1'); toast(td.dataset.on === '1' ? 'Varsayılan şablon: fikirden ve konudan üretimde bu tasarım kullanılır, AI yalnızca metni yazar.' : 'Varsayılan kaldırıldı.', 'success'); renderPosts(view, brand, null); } catch (err) { toast(err.message, 'error'); } return; }
    const mt = e.target.closest('[data-match-tpl]');
    if (mt) {
      const t = templates.find(x => x.id === mt.dataset.matchTpl);
      const box = (name, dict, sel) => `<div class="chip-row">${Object.entries(dict).map(([k, v]) => `<label class="chip-check"><input type="checkbox" name="${name}" value="${k}" ${sel.includes(k) ? 'checked' : ''}><span>${esc(v)}</span></label>`).join('')}</div>`;
      openModal({
        title: `"${t.name}" şablonu hangi fikirlerle kullanılsın?`, submitLabel: 'Kaydet',
        body: `<p class="small muted mb-3">"Havuzdan fikir çek" bu türdeki ya da kategorideki bir fikri seçtiğinde tasarım bu şablonla hazırlanır. Ör. "Haftalık bilgi" şablonu → Post + Bilgilendirici.</p>
          <fieldset class="field"><legend class="field-label">Fikir türleri</legend>${box('formats', state.meta.ideaFormats, t.match.formats)}</fieldset>
          <fieldset class="field mt-3"><legend class="field-label">Kategoriler</legend>${box('categories', state.meta.ideaCategories, t.match.categories)}</fieldset>
          <fieldset class="field mt-3"><legend class="field-label">Sabit açılış / kapanış (11.12)</legend>
            <div class="chip-row">${[['', 'Normal şablon'], ['acilis', 'Açılış slaytı (her carousel\'in başına)'], ['kapanis', 'Kapanış slaytı (her carousel\'in sonuna)']].map(([k, v]) => `<label class="chip-check"><input type="radio" name="frame" value="${k}" ${t.match.frame === k ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div>
            <label class="check mt-2"><input type="checkbox" name="autoTitle" ${t.match.autoTitle ? 'checked' : ''}> Başlık her postta konuya göre değişsin (açılışta post başlığı, kapanışta harekete çağrı)</label>
            <p class="xsmall muted mt-1">Şablonun ilk slaytı kullanılır. Bir markada tek açılış ve tek kapanış olur; yenisini seçince eskisi normal şablona döner.</p></fieldset>`,
        onSubmit: async fd => { await api.setTemplateMatch(brand.id, t.id, { formats: fd.getAll('formats'), categories: fd.getAll('categories'), frame: fd.get('frame') || '', autoTitle: fd.get('autoTitle') === 'on' }); toast('Kaydedildi.', 'success'); renderPosts(view, brand, null); }
      });
      return;
    }
    if (e.target.closest('[data-from-idea]')) return fromIdeaFlow(brand, models, templates, posts);
    // Şablonu düzenle: tasarım listesine düşmeyen bir taslakta açılır; Kaydet'te şablonun üzerine / yeni şablon / yeni tasarım sorulur
    const editTpl = e.target.closest('[data-edit-tpl]');
    if (editTpl) {
      document.querySelectorAll('.post-menu').forEach(x => x.remove());
      const t = templates.find(x => x.id === editTpl.dataset.editTpl);
      try { const { post } = await api.createPost(brand.id, { blank: true, templateId: t.id, title: t.name, editTemplate: true }); go(base(brand) + '/' + post.id); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const useTpl = e.target.closest('[data-use-tpl]');
    if (useTpl) {
      const t = templates.find(x => x.id === useTpl.dataset.useTpl);
      try { const { post } = await api.createPost(brand.id, { blank: true, templateId: t.id, title: t.name }); go(base(brand) + '/' + post.id); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const useSh = e.target.closest('[data-use-shared]');
    if (useSh) {
      try { const { post } = await api.useSharedTemplate(brand.id, useSh.dataset.useShared); go(base(brand) + '/' + post.id); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const tb = e.target.closest('[data-shared-tobrand]');
    if (tb) {
      try { const { template } = await busy(tb, () => api.sharedToBrand(brand.id, tb.dataset.sharedTobrand)); toast(`"${template.name}" şablonlarına eklendi; post üretirken Tasarım listesinden seç.`, 'success', 5000); renderPosts(view, brand, null); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const delSh = e.target.closest('[data-del-shared]');
    if (delSh) {
      if (!confirm('Ortak şablon bütün markalardan kaldırılsın mı? Ondan oluşturulan tasarımlar etkilenmez.')) return;
      try { await api.deleteSharedTemplate(delSh.dataset.delShared); renderPosts(view, brand, null); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const qa = e.target.closest('[data-q-act]');
    if (qa) { e.preventDefault(); if (qa.dataset.qAct === 'cancel' && !confirm('Bekleyen işler kuyruktan çıkarılsın mı? Tamamlananlar kalır.')) return; try { await api.genBatchAction(brand.id, qa.dataset.qBatch, qa.dataset.qAct); drawQueue(); } catch (err) { toast(err.message, 'error'); } return; }
    const qr = e.target.closest('[data-q-retry]');
    if (qr) { e.preventDefault(); try { await api.genRetry(brand.id, qr.dataset.qRetry); drawQueue(); } catch (err) { toast(err.message, 'error'); } return; }
    const qp = e.target.closest('[data-q-preview]');
    if (qp) { e.preventDefault(); try { const { post: pp } = await api.post(brand.id, qp.dataset.qPreview); return previewPost(brand, pp); } catch (err) { return toast(err.message, 'error'); } }
    const tv = e.target.closest('[data-tpl-versions]');
    if (tv) return templateVersionsModal(brand, templates.find(x => x.id === tv.dataset.tplVersions), () => renderPosts(view, brand, null));
    const tpk = e.target.closest('[data-tpl-pack]');
    if (tpk) {
      const t = templates.find(x => x.id === tpk.dataset.tplPack);
      const packs = [...new Set(templates.map(x => x.pack).filter(Boolean))];
      return openModal({ title: `"${t.name}" hangi pakette?`, submitLabel: 'Kaydet',
        body: `<p class="small muted mb-2">Paketler markanın şablonlarını gruplar (ör. "Teknoloji haberleri carousel", "Tekli duyuru", "Reels kapakları").</p><div class="field"><label for="tp-pack">Paket adı</label><input class="input" id="tp-pack" name="pack" maxlength="60" list="tp-packs" value="${esc(t.pack || '')}" placeholder="Boş bırakırsan paketten çıkar"><datalist id="tp-packs">${packs.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div>`,
        onSubmit: async fd => { await api.setTemplatePack(brand.id, t.id, fd.get('pack')); toast('Paket güncellendi.', 'success'); renderPosts(view, brand, null); } });
    }
    const tu = e.target.closest('[data-tpl-usage]');
    if (tu) {
      const t = templates.find(x => x.id === tu.dataset.tplUsage);
      try { const { posts: used } = await api.templateUsage(brand.id, t.id); return openModal({ title: `"${t.name}" ile üretilenler`, submitLabel: 'Kapat', body: `<ul class="pool-list">${used.map(u => `<li class="pool-item"><span class="badge">V${u.version}</span><a class="grow" href="${base(brand)}/${esc(u.id)}">${esc(u.title)}</a><span class="xsmall muted">${timeAgo(u.updatedAt)}</span></li>`).join('')}</ul>`, onSubmit: async () => {} }); } catch (err) { return toast(err.message, 'error'); }
    }
    const rn = e.target.closest('[data-rename-tpl]');
    if (rn) {
      const t = templates.find(x => x.id === rn.dataset.renameTpl);
      return openModal({
        title: 'Şablonun adı', submitLabel: 'Kaydet',
        body: `<div class="field"><label for="tpl-name">Ad</label><input class="input" id="tpl-name" name="name" maxlength="80" required value="${esc(t.name)}" placeholder="Ör. Haftalık ipucu, Bayram tasarımı"></div>`,
        onSubmit: async fd => { await api.renameTemplate(brand.id, t.id, fd.get('name')); toast('Şablonun adı değişti.', 'success'); renderPosts(view, brand, null); }
      });
    }
    const delTpl = e.target.closest('[data-del-tpl]');
    if (delTpl) {
      if (!confirm('Şablon silinsin mi? Ondan oluşturulan tasarımlar etkilenmez.')) return;
      try { await api.deleteTemplate(brand.id, delTpl.dataset.delTpl); renderPosts(view, brand, null); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (e.target.closest('[data-ref]')) return referenceFlow(brand, models, () => renderPosts(view, brand, null));
    if (e.target.closest('[data-new]')) {
      const m = openModal({
        title: 'Konudan üret', submitLabel: 'Üret',
        body: `<div class="form-grid">
          <div class="field full"><label for="pc-topic">Konu *</label><textarea class="textarea" id="pc-topic" name="topic" required maxlength="1000" placeholder="Ör. Sınav haftasında odaklanmak için 5 ipucu"></textarea></div>
          <div class="field"><label for="pc-kind">Tür</label><select class="select" id="pc-kind" name="kind">${Object.entries(meta.kinds).filter(([k]) => k !== 'seri').map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></div>
          <div class="field"><label for="pc-format">Boyut</label><select class="select" id="pc-format" name="format">${Object.entries(meta.formats).filter(([, v]) => !v.cols).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></div>
          <div class="field" data-slides-field><label for="pc-slides">Slayt sayısı (carousel)</label><input class="input" id="pc-slides" name="slides" type="number" min="3" max="10" value="6"></div>
          ${templates.length ? `<div class="field full"><label for="pc-tpl">Şablon (isteğe bağlı)</label><select class="select" id="pc-tpl" name="templateId"><option value="">Şablonsuz (marka yerleşimi)</option>${templates.filter(t => !t.match.frame).map(t => `<option value="${esc(t.id)}">${esc(t.name)} · ${esc(t.kindLabel)}</option>`).join('')}</select><span class="hint">Seçersen metin bu şablonun yerleşimine, renklerine ve görsellerine yazılır.</span></div>` : ''}
          <div class="field"><label for="pc-model">Model</label>${modelSelect(models, 'yazim', { id: 'pc-model' })}</div>
          <p class="hint full cost-hint" data-cost></p>
        </div>`,
        onSubmit: async (fd, form) => {
          const res = await streamBusy(form.querySelector('[type=submit]'), st => api.createPost(brand.id, { topic: fd.get('topic'), kind: fd.get('kind'), format: fd.get('format'), slides: Number(fd.get('slides')), templateId: fd.get('templateId') || null, model: form.querySelector('#pc-model').value || null }, st));
          toast(aiNote(res.post.ai), 'success', 5000);
          previewPost(brand, res.post);
        }
      });
      const pm = m.form.querySelector('#pc-model');
      bindCostHint(m.form.querySelector('[data-cost]'), models, () => ({ task: 'yazim', ref: pm ? pm.value : '', job: 'post' }), [pm]);
      return wireKind(m);
    }
    if (e.target.closest('[data-visual-lib]')) { openVisualLibraryModal(brand); return; }
    if (e.target.closest('[data-story-news]')) { openStoryNewsModal(brand); return; }
    if (e.target.closest('[data-upload-design]')) {
      const m = openModal({
        title: 'Tasarım yükle ve metinleri düzenle', submitLabel: 'Yükle ve düzenle',
        body: `<div class="form-grid">
          <div class="field full"><label for="ud-file">Tasarım görseli (PNG, JPG, WebP) *</label><input class="input" id="ud-file" name="file" type="file" accept="image/png,image/jpeg,image/webp" required></div>
          <div class="field full"><label for="ud-title">Tasarım adı *</label><input class="input" id="ud-title" name="title" required maxlength="120" placeholder="Ör. Bahar kampanyası afişi"></div>
          <div class="field"><label for="ud-kind">Tür</label><select class="select" id="ud-kind" name="kind">${Object.entries(meta.kinds).filter(([k]) => k !== 'seri').map(([k, v]) => `<option value="${k}" ${k === 'afis' ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
          <div class="field"><label for="ud-format">Boyut</label><select class="select" id="ud-format" name="format">${Object.entries(meta.formats).filter(([, v]) => !v.cols).map(([k, v]) => `<option value="${k}" ${k === 'A4' ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select></div>
          <div class="field full"><label class="check"><input type="checkbox" name="addTexts" id="ud-add-texts" checked> Üzerine düzenlenebilir metin katmanları ekle</label></div>
          <div class="field full" id="ud-texts-box">
            <label for="ud-t1">Başlık</label><input class="input mb-2" id="ud-t1" name="t1" maxlength="200" placeholder="Afiş / post başlığı (boş bırakırsan tasarım adı yazılır)">
            <label for="ud-t2">Alt metin / Tarih & Detay</label><input class="input mb-2" id="ud-t2" name="t2" maxlength="300" placeholder="Ör. 15 Mayıs · Saat 19:00 · Tüm şubelerde">
            <label for="ud-t3">Alt bilgi / İletişim</label><input class="input" id="ud-t3" name="t3" maxlength="200" placeholder="Ör. ${esc(brand.website || 'Detaylı bilgi için profilimizdeki linke tıkla')}">
          </div>
        </div>`,
        onSubmit: async fd => {
          const file = m.form.querySelector('#ud-file').files[0];
          if (!file) throw new Error('Lütfen bir tasarım görseli seç.');
          const title = String(fd.get('title') || '').trim();
          const kind = fd.get('kind') || 'afis';
          const format = fd.get('format') || 'A4';
          const { asset } = await api.uploadAsset(brand.id, file, 'reference', title);
          const addTexts = Boolean(m.form.querySelector('#ud-add-texts').checked);
          const texts = addTexts
            ? [{ title: String(fd.get('t1') || '').trim() || title, body: String(fd.get('t2') || '').trim(), cta: String(fd.get('t3') || '').trim() }]
            : [{ title: false }];
          const { post } = await api.createPost(brand.id, { blank: true, title, kind, format, bgAsset: { id: asset.id, url: asset.url }, texts });
          go(base(brand) + '/' + post.id);
        }
      });
      const fileEl = m.form.querySelector('#ud-file');
      const titleEl = m.form.querySelector('#ud-title');
      const chkEl = m.form.querySelector('#ud-add-texts');
      const boxEl = m.form.querySelector('#ud-texts-box');
      fileEl.addEventListener('change', () => {
        const f = fileEl.files[0];
        if (f && !titleEl.value.trim()) titleEl.value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120);
      });
      chkEl.addEventListener('change', () => { boxEl.hidden = !chkEl.checked; });
      return wireKind(m);
    }
    if (e.target.closest('[data-blank]')) {
      const m = openModal({
        title: 'Boş tasarım', submitLabel: 'Oluştur',
        body: `<div class="form-grid">
          <div class="field full"><label for="pb-title">Ad *</label><input class="input" id="pb-title" name="title" required maxlength="120" placeholder="Ör. Yeni menü duyurusu"></div>
          <div class="field"><label for="pb-kind">Tür</label><select class="select" id="pb-kind" name="kind">${Object.entries(meta.kinds).filter(([k]) => k !== 'seri').map(([k, v]) => `<option value="${k}" ${k === 'post' ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
          <div class="field"><label for="pb-format">Boyut</label><select class="select" id="pb-format" name="format">${Object.entries(meta.formats).filter(([, v]) => !v.cols).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></div>
          ${templates.length ? `<div class="field full"><label for="pb-tpl">Şablon (isteğe bağlı)</label><select class="select" id="pb-tpl" name="templateId"><option value="">Marka şablonuyla boş başla</option>${templates.map(t => `<option value="${esc(t.id)}">${esc(t.name)} · ${esc(t.kindLabel)}</option>`).join('')}</select></div>` : ''}
        </div>`,
        onSubmit: async fd => { const { post } = await api.createPost(brand.id, { blank: true, title: fd.get('title'), kind: fd.get('kind'), format: fd.get('format'), templateId: fd.get('templateId') || null }); go(base(brand) + '/' + post.id); }
      });
      return wireKind(m);
    }
  };
  // İçerik fikirlerinden "Post üret": havuzdan fikir penceresi o fikir seçili açılır
  planBanner(view, brand, posts);
  const hand = state.ideaHandoff;
  if (hand && hand.to === 'post' && hand.brandId === brand.id) { state.ideaHandoff = null; fromIdeaFlow(brand, models, templates, posts, { idea: hand.idea }); }
}

// ------------------------------------------------------------ 10.8 Fikir havuzundan tasarım
// Kullanılmamış bir fikir rastgele seçilir (tür seçilebilir, varsayılan Post); "Başka fikir" yenisini çeker. Tasarım, fikre
// eşleşen şablonla (ya da seçilen şablonla, yoksa marka yerleşimiyle) hazırlanır; fikir "kullanıldı" olur.
async function fromIdeaFlow(brand, models, templates, designs = [], { idea: firstIdea = null } = {}) {
  const seen = [];
  let idea = null;
  // Markanın kendi tasarımları da şablon gibi seçilebilir: önce takvime girmemiş taslaklar, sonra en yeniler (seri panosu hariç)
  const drafts = designs.filter(p => p.kind !== 'seri' && p.data && Array.isArray(p.data.slides) && p.data.slides.length)
    .sort((a, b) => Number(Boolean(a.content)) - Number(Boolean(b.content)) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  const m = openModal({
    title: 'Havuzdan fikir çek', submitLabel: 'Tasarımı üret',
    body: `<div class="fi-wrap">
      <section class="fi-step"><div class="fi-step-head"><span class="fi-n">1</span><b>Fikir</b><select class="select input-sm w-auto ml-auto" id="fi-format" name="format" aria-label="Fikir türü">${Object.entries(state.meta.ideaFormats).map(([k, v]) => `<option value="${k}" ${k === 'post' ? 'selected' : ''}>${esc(v)} fikirleri</option>`).join('')}</select></div>
        <div class="pool-pick fi-hero" id="fi-idea"><span class="small muted">Seçiliyor…</span></div></section>
      <section class="fi-step"><div class="fi-step-head"><span class="fi-n">2</span><b>Hangi tasarım?</b><span class="xsmall muted">Yerleşim sabit kalır, yapay zekâ yalnız metni yazar</span></div>
        ${templates.filter(t => !t.match.frame).length ? '' : '<p class="xsmall muted mb-2">Henüz şablonun yok. Beğendiğin bir tasarımın ⋯ menüsünden "Şablon olarak kaydet" de; burada seçilebilir olur.</p>'}
        <div class="fi-designs" role="radiogroup" aria-label="Tasarım">
          ${(() => { const tpls = templates.filter(t => !t.match.frame); const def = tpls.find(t => t.match.isDefault); const opt = (val, name, sub, on) => `<label class="fi-design ${on ? 'on' : ''}"><input type="radio" name="design" value="${esc(val)}" ${on ? 'checked' : ''}><span><b>${esc(name)}</b><small>${esc(sub)}</small></span></label>`;
            // Öncelik markanın kendi şablonunda: varsayılan (★), yoksa son kullanılan, o da yoksa en yenisi seçili gelir
            let last = ''; try { last = localStorage.getItem(`ium.lastTpl.${brand.id}`) || ''; } catch { /* gizli pencere */ }
            const pick = (def && def.id) || (tpls.some(t => t.id === last) ? last : '') || (tpls[0] ? tpls[0].id : '');
            const sorted = [...tpls].sort((a, b) => Number(b.id === pick) - Number(a.id === pick));
            return [...sorted.map(t => opt(`t:${t.id}`, `${t.match.isDefault ? '★ ' : ''}${t.name}`, `${t.kindLabel}${t.pack ? ` · ${t.pack}` : ""}`, t.id === pick)),
              opt('', 'Yeni tasarım (fikre uyan)', 'şablonlarını kullanmaz; fikre göre yeni yerleşim kurar', !pick)
              ].join(''); })()}
        </div>
        ${drafts.length ? `<button type="button" class="btn btn-sm btn-ghost mt-2" data-fi-drafts aria-expanded="false">${icon('image')}Taslaklardaki tasarımlardan seç</button>
        <div class="fi-drafts" id="fi-drafts" hidden><p class="xsmall muted mb-2">Seçtiğin tasarımın yerleşimi, renkleri ve görselleri aynen kalır; yapay zekâ yalnız metni fikre göre yazar. Tasarımın kendisi değişmez, yeni bir post oluşur.</p>
          <div class="fi-draft-grid">${drafts.map(p => `<button type="button" class="fi-draft" data-fi-draft="${esc(p.id)}" title="${esc(p.title)}"><canvas data-fi-dthumb="${esc(p.id)}" aria-hidden="true"></canvas><span class="truncate">${esc(p.title)}</span><small>${esc(p.kindLabel || '')}${p.content ? ' · takvimde' : ' · taslak'}</small></button>`).join('')}</div></div>` : ''}</section>
      <section class="fi-step"><div class="fi-step-head"><span class="fi-n">3</span><b>Kaç sayfa?</b><span class="xsmall muted">Kapak kanca, ortada gelişme, sonda kapanış</span></div>
        <div class="fi-count" role="radiogroup" aria-label="Sayfa sayısı">${[['1', 'Tek görsel'], ['3', '3 sayfa'], ['5', '5 sayfa'], ['7', '7 sayfa']].map(([v, l]) => `<label class="fi-design ${v === '5' ? 'on' : ''}"><input type="radio" name="count" value="${v}" ${v === '5' ? 'checked' : ''}><span><b>${l}</b></span></label>`).join('')}</div></section>
      <details class="fi-more"><summary>Kendi maddelerin (isteğe bağlı)</summary>
        <textarea class="textarea mt-2" id="fi-notes" name="notes" rows="4" maxlength="3000" aria-label="Kendi maddelerin" placeholder="Her satıra bir madde; slaytlar bu maddelerden kurulur, yapay zekâ özünü korur."></textarea></details>
      <details class="fi-more"><summary>Maskot ve model</summary><div class="form-grid mt-2">
        ${noMascot(brand) ? '<input type="hidden" name="mascot" value="none">' : `<div class="field"><label for="fi-mascot">Maskot</label><select class="select" id="fi-mascot" name="mascot">${MASCOT_OPTS}</select></div>`}
        <div class="field full"><label for="fi-model">Model</label>${modelSelect(models, 'yazim', { id: 'fi-model' })}</div>
      </div></details>
      <p class="fi-status" id="fi-status" role="status" hidden></p>
    </div>`,
    onSubmit: async (fd, form) => {
      if (!idea) throw new Error('Önce bir fikir çek.');
      // Hangi fikrin yazıldığı ve geçen süre açıkça görünür; metin model yazdıkça akar (İptal edilebilir)
      const status = form.querySelector('#fi-status');
      const started = Date.now();
      status.hidden = false;
      const tick = () => { status.innerHTML = `<span class="ob-spin" aria-hidden="true"></span> <b>"${esc(idea.title)}"</b> fikrinden post yazılıyor · ${Math.round((Date.now() - started) / 1000)} sn`; };
      tick();
      const timer = setInterval(tick, 1000);
      form.querySelectorAll('[data-fi-again], #fi-format').forEach(el => { el.disabled = true; });
      let r;
      try {
        const dv = String(fd.get('design') || '');
        if (dv.startsWith('t:')) { try { localStorage.setItem(`ium.lastTpl.${brand.id}`, dv.slice(2)); } catch { /* gizli pencere */ } }
        r = await streamBusy(form.querySelector('[type=submit]'), st => api.postFromIdea(brand.id, { ideaId: idea.id, templateId: dv.startsWith('t:') ? dv.slice(2) : null, designId: dv.startsWith('p:') ? dv.slice(2) : null, slides: Number(fd.get('count')) || null, mascot: fd.get('mascot') || 'auto', notes: String(fd.get('notes') || '').trim(), model: form.querySelector('#fi-model').value || null }, st), 'Yazıyor');
      } finally {
        clearInterval(timer);
        status.hidden = true;
        form.querySelectorAll('[data-fi-again], #fi-format').forEach(el => { el.disabled = false; });
      }
      if (!r) return;
      toast(`"${idea.title}" fikrinden ${r.template ? `"${r.template.name}" şablonuyla` : 'marka yerleşimiyle'} hazırlandı (${aiNote(r.post.ai)}). Fikir kullanıldı olarak işaretlendi.`, 'success', 7000);
      if (r.warning) toast(r.warning, 'info', 6000);
      previewPost(brand, r.post);
    }
  });
  const box = m.form.querySelector('#fi-idea');
  let given = firstIdea; // İçerik fikirlerinden "Post üret" ile gelen fikir: rastgele çekilmez, o fikir seçili gelir
  const pull = async () => {
    try {
      if (!given) box.innerHTML = '<span class="small muted">Yeni fikir çekiliyor…</span>';
      const r = given ? { idea: given } : await api.randomIdea(brand.id, { format: m.form.querySelector('#fi-format').value, exclude: seen });
      given = null;
      idea = r.idea;
      if (!idea) { box.innerHTML = `<span class="small muted">Bu türde kullanılmamış fikir kalmadı. <a class="link" href="#/m/${esc(brand.id)}/fikirler">İçerik fikirlerine</a> fikir ekle.</span>`; return; }
      seen.push(idea.id);
      box.innerHTML = `<div class="grow"><b>${esc(idea.title)}</b> <span class="tag">${esc(idea.formatLabel)}</span> <span class="tag tag-soft">${esc(idea.categoryLabel)}</span>${idea.description ? `<div class="small muted">${esc(idea.description)}</div>` : ''}
        <div class="row mt-2 fi-acts"><button type="button" class="btn btn-sm btn-ghost danger-text" data-fi-del title="Fikir havuzdan silinir (çöp kutusundan geri alınabilir), yenisi gelir">${icon('trash')}Beğenmedim, havuzdan sil</button>
          <button type="button" class="btn btn-sm btn-ghost" data-fi-similar title="Bu fikre benzeyen yeni fikirler havuza eklenir">${icon('sparkle')}Beğendim, benzerlerini üret</button></div></div>
        <button type="button" class="btn btn-sm" data-fi-again>Başka fikir</button>`;
    } catch (err) { box.innerHTML = `<span class="small">${esc(err.message)}</span>`; }
  };
  m.form.addEventListener('change', e => { if (e.target.name === 'design' || e.target.name === 'count') m.form.querySelectorAll(`input[name="${e.target.name}"]`).forEach(x => x.closest('.fi-design').classList.toggle('on', x.checked)); });
  m.form.addEventListener('click', async e => {
    if (e.target.closest('[data-fi-again]')) return pull();
    const dt = e.target.closest('[data-fi-drafts]');
    if (dt) {
      const panel = m.form.querySelector('#fi-drafts');
      panel.hidden = !panel.hidden;
      dt.setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden) panel.querySelectorAll('[data-fi-dthumb]').forEach(c => { const p = drafts.find(x => x.id === c.dataset.fiDthumb); if (p && !c.dataset.drawn) { c.dataset.drawn = '1'; drawThumb(c, p.data.slides[0], state.meta.posts.formats[p.data.format] || state.meta.posts.formats['4:5']); } });
      return;
    }
    const pickD = e.target.closest('[data-fi-draft]');
    if (pickD) {
      const p = drafts.find(x => x.id === pickD.dataset.fiDraft);
      const list = m.form.querySelector('.fi-designs');
      list.querySelectorAll('[data-fi-own]').forEach(x => x.remove()); // tek bir "kendi tasarımın" seçeneği tutulur
      list.insertAdjacentHTML('afterbegin', `<label class="fi-design" data-fi-own><input type="radio" name="design" value="p:${esc(p.id)}"><span><b>${esc(p.title)}</b><small>Taslaktaki tasarımın · ${esc(p.kindLabel || '')}</small></span></label>`);
      const r = list.querySelector('[data-fi-own] input');
      r.checked = true;
      r.dispatchEvent(new Event('change', { bubbles: true }));
      m.form.querySelectorAll('.fi-draft').forEach(x => x.classList.toggle('on', x === pickD));
      list.scrollTop = 0;
      return;
    }
    const del = e.target.closest('[data-fi-del]');
    if (del && idea) {
      const target = idea;
      idea = null;
      try {
        await busy(del, () => api.deleteIdea(brand.id, target.id));
        toast(`"${target.title}" havuzdan silindi (çöp kutusundan geri alınabilir).`, 'success');
        box.innerHTML = '<span class="small muted">Silindi, yeni fikir çekiliyor…</span>';
        await pull();
      } catch (err) {
        idea = target;
        toast(err.message, 'error');
      }
      return;
    }
    const sim = e.target.closest('[data-fi-similar]');
    if (sim && idea) {
      try {
        const r = await busyTimer(sim, () => api.similarIdeas(brand.id, idea.id, { count: 3 }), 'Üretiyor');
        toast(`${r.ideas.length} benzer fikir havuza eklendi${r.skipped ? `, ${r.skipped} çok benzeri atlandı` : ''}. Seçili fikir duruyor; istersen bununla üret.`, 'success', 6000);
      } catch (err) { toast(err.message, 'error'); }
    }
  });
  m.form.querySelector('#fi-format').addEventListener('change', () => { seen.length = 0; pull(); });
  if (firstIdea) { const fs = m.form.querySelector('#fi-format'); if ([...fs.options].some(o => o.value === firstIdea.format)) fs.value = firstIdea.format; }
  pull();
}

// ------------------------------------------------------------ Instagram ızgara önizlemesi
// Takvimdeki tasarımlar ve Reels, en yenisi sol üstte olacak şekilde profil ızgarasında (3 sütun, 4:5 hücre) gösterilir.
// 9:16 tasarımlar ve Reels kapakları Instagram'daki gibi ortadan kırpılır. Reels'in kapak tasarımı yoksa ekran başlığı
// marka renginde kapak gibi çizilir. Takvimde olmayan tasarımlar istenirse "taslak" olarak en üste eklenir.
async function renderGrid(view, brand) {
  view.onclick = view.onchange = null;
  const meta = state.meta.posts;
  let withDrafts = false;
  try { withDrafts = localStorage.getItem('ium.grid.drafts') === '1'; } catch { /* varsayılan */ }
  const [{ posts }, { reels }, { contents }, logos] = await Promise.all([api.posts(brand.id), api.reelsList(brand.id), api.contents({ brandId: brand.id }), api.assets(brand.id, 'logo')]);
  const logo = logos.assets[0];
  // YouTube ve LinkedIn kapakları Instagram ızgarasına girmez; seri tasarımlar kare kare açılır
  const igPosts = posts.filter(p => p.kind !== 'youtube' && p.kind !== 'linkedin');
  const postById = new Map(igPosts.map(p => [p.id, p]));
  const reelsById = new Map(reels.map(r => [r.id, r]));

  const expandEntry = e => {
    if (e.post && meta.formats[e.post.data.format] && meta.formats[e.post.data.format].cols) {
      const F = meta.formats[e.post.data.format];
      const cols = F.cols; const rows = F.rows || 1; const tw = Math.round(F.w / cols); const th = Math.round(F.h / rows);
      const out = [];
      for (let i = 0; i < cols * rows; i++) {
        out.push(Object.assign({}, e, { key: `${e.key}_t${i}`, title: `${e.title} (${i + 1}/${cols * rows})`, tile: { col: i % cols, row: Math.floor(i / cols), w: tw, h: th } }));
      }
      return out;
    }
    return [e];
  };

  // Sıra değiştirme: ızgaradaki yer paylaşım zamanından gelir (en yeni sol üstte). Bir kare sürüklenince takvimdeki
  // paylaşım saatleri yeni sıraya dağıtılır: aynı saat aralıkları kalır, yalnız hangi gönderinin hangi saatte çıkacağı değişir.
  // Yayınlanmış ve tarihsiz gönderiler yerinde kalır. Aynı saate düşen gönderiler 5'er dakika ayrılır (yoksa sıra belirsiz olur).
  const movable = c => Boolean(c.scheduledAt) && c.status !== 'yayinlandi';
  const order = () => contents.filter(c => ((c.postId && postById.has(c.postId)) || (c.reelsId && reelsById.has(c.reelsId))) && movable(c))
    .sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt));
  const seriesOf = c => { const p = c.postId && postById.get(c.postId); return p && p.data.series && p.data.series.boardId ? p.data.series : null; };
  let saving = false;
  async function applyOrder(next, msg) {
    if (saving) return;
    const cur = order();
    const slots = []; cur.forEach((c, i) => { const t = new Date(c.scheduledAt).getTime(); slots.push(i ? Math.min(t, slots[i - 1] - 5 * 60000) : t); });
    const ch = next.map((c, i) => ({ c, at: new Date(slots[i]).toISOString() })).filter(x => new Date(x.c.scheduledAt).getTime() !== new Date(x.at).getTime());
    if (!ch.length) return toast('Sıra zaten böyle.', 'info');
    saving = true;
    try {
      for (const x of ch) { await api.updateContent(x.c.id, { scheduledAt: x.at }); x.c.scheduledAt = x.at; }
      toast(msg || 'Sıra değişti; takvimdeki paylaşım saatleri buna göre güncellendi.', 'success', 5000);
    } catch (err) { toast(err.message, 'error', 6000); }
    finally { saving = false; draw(); }
  }
  // Serileri yan yana diz: aynı serinin kareleri 1 … n sırasıyla arka arkaya gelir ve satır başından başlar
  // (satır başına denk gelmiyorsa araya sonraki tekil gönderiler çekilir).
  function seriesOrder() {
    const cur = order(); const seen = new Set(); const units = [];
    for (const c of cur) {
      if (seen.has(c.id)) continue;
      const s = seriesOf(c);
      if (!s) { seen.add(c.id); units.push([c]); continue; }
      const block = cur.filter(x => { const sx = seriesOf(x); return sx && sx.boardId === s.boardId; }).sort((a, b) => seriesOf(a).index - seriesOf(b).index);
      block.forEach(x => seen.add(x.id)); units.push(block);
    }
    const out = [];
    while (units.length) {
      const u = units.shift();
      if (u.length > 1) while (out.length % 3) { const j = units.findIndex(x => x.length === 1); if (j < 0) break; out.push(units.splice(j, 1)[0][0]); }
      out.push(...u);
    }
    return out;
  }

  function items() {
    const sched = contents.filter(c => (c.postId && postById.has(c.postId)) || (c.reelsId && reelsById.has(c.reelsId)))
      .sort((a, b) => new Date(b.scheduledAt || 0) - new Date(a.scheduledAt || 0))
      .flatMap(c => expandEntry({ key: c.id, cid: movable(c) ? c.id : null, when: c.scheduledAt, status: c.statusLabel, post: c.postId ? postById.get(c.postId) : null, reels: c.reelsId ? reelsById.get(c.reelsId) : null, title: c.title }));
    if (!withDrafts) return sched;
    const used = new Set(sched.filter(x => x.post).map(x => x.post.id));
    const drafts = igPosts.filter(p => !used.has(p.id)).flatMap(p => expandEntry({ key: 'd' + p.id, when: null, status: 'Taslak', post: p, title: p.title, draft: true }));
    return drafts.concat(sched);
  }

  function draw() {
    const list = items();
    view.innerHTML = `
      ${pageHead({ title: 'Izgara önizlemesi', desc: 'Planlanan gönderilerin Instagram profilinde nasıl duracağı (en yeni sol üstte). Renk dengesi ve tekrar eden düzenleri paylaşmadan önce gör.',
        actions: `${order().some(seriesOf) ? `<button type="button" class="btn" id="gr-series" title="Aynı serinin kareleri 1, 2, 3 sırasıyla yan yana ve satır başından gelsin">${icon('grid')}Serileri yan yana diz</button>` : ''}<label class="check"><input type="checkbox" id="gr-drafts" ${withDrafts ? 'checked' : ''}> Takvimde olmayan tasarımları da göster</label><a class="btn btn-ghost" href="${base(brand)}">${icon('back')}Post stüdyosu</a>` })}
      ${order().length > 1 ? '<p class="small muted ig-hint">Sırayı değiştirmek için bir kareyi tutup başka bir karenin üstüne bırak. Takvimdeki paylaşım saatleri kendiliğinden yer değiştirir.</p>' : ''}
      <div class="ig-phone">
        <div class="ig-head">${logo ? `<img class="ig-avatar" src="${esc(logo.url)}" alt="">` : `<div class="ig-avatar ig-avatar-txt" style="background:${esc(brand.colors.primary || '#5b55e6')}">${esc(brand.name.charAt(0))}</div>`}
          <div><div class="strong">${esc(brand.name)}</div><div class="xsmall muted">${esc(brand.slogan || brand.sector || '')}</div><div class="xsmall">${list.length} gönderi</div></div></div>
        ${list.length ? `<div class="ig-grid">${list.map(x => `<a class="ig-cell ${x.draft ? 'is-draft' : ''} ${x.cid ? 'can-move' : ''}" ${x.cid ? `draggable="true" data-cid="${esc(x.cid)}"` : 'draggable="false"'} href="${x.post ? `${base(brand)}/${esc(x.post.id)}` : `#/m/${esc(brand.id)}/reels/${esc(x.reels.id)}`}" title="${esc(x.title)}${x.when ? ' · ' + esc(new Date(x.when).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })) : ''} · ${esc(x.status)}">
            <canvas data-cell="${esc(x.key)}" width="1080" height="1350"></canvas>
            ${x.reels ? `<span class="ig-badge">${icon('film')}</span>` : x.post && x.post.data.slides.length > 1 ? `<span class="ig-badge">${icon('grid')}</span>` : ''}
            <span class="ig-date">${x.draft ? 'taslak' : x.when ? esc(new Date(x.when).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })) : 'tarihsiz'}</span></a>`).join('')}</div>`
          : `<div class="p-4">${emptyState({ icon: 'grid', title: 'Izgarada gösterilecek gönderi yok', text: 'Post stüdyosundaki tasarımları ya da Reels senaryolarını takvime ekledikçe burada sıralanır. Yukarıdaki kutuyla takvimde olmayan tasarımları da görebilirsin.', compact: true })}</div>`}
      </div>`;
    list.forEach(x => drawCell(x));
  }

  // Hücre: tasarımın ilk slaytı ya da Reels kapağı, 4:5'e ortadan kırpılmış (cover)
  async function drawCell(x) {
    const c = view.querySelector(`[data-cell="${CSS.escape(x.key)}"]`);
    if (!c) return;
    const ctx = c.getContext('2d');
    const src = document.createElement('canvas');
    if (x.post) {
      const F = meta.formats[x.post.data.format];
      await resolveImages(x.post.data.slides[0]);
      drawSlide(src, x.post.data.slides[0], F, x.tile ? { tile: x.tile, maxSide: 540 } : { maxSide: 540 });
    } else {
      src.width = 1080; src.height = 1920;
      const s = src.getContext('2d');
      s.fillStyle = brand.colors.primary || '#5b55e6'; s.fillRect(0, 0, 1080, 1920);
      await ensureTitleFonts();
      const t = drawTitle(document.createElement('canvas'), { title: x.reels.screenTitle || x.reels.title, keyword: '', style: 'marka', colors: brand.colors });
      s.drawImage(t, 0, 0);
    }
    if (!c.isConnected) return;
    const k = Math.max(1080 / src.width, 1350 / src.height);
    const w = src.width * k; const h = src.height * k;
    ctx.drawImage(src, (1080 - w) / 2, (1350 - h) / 2, w, h);
  }

  let dragId = null;
  view.ondragstart = e => { const c = e.target.closest && e.target.closest('.ig-cell[data-cid]'); if (!c) return; dragId = c.dataset.cid; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', dragId); } catch { /* bazı tarayıcılar */ } c.classList.add('is-drag'); };
  view.ondragend = () => { dragId = null; view.querySelectorAll('.ig-cell.is-drag, .ig-cell.is-over').forEach(x => x.classList.remove('is-drag', 'is-over')); };
  view.ondragover = e => { const c = e.target.closest && e.target.closest('.ig-cell[data-cid]'); if (!dragId || !c) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; view.querySelectorAll('.ig-cell.is-over').forEach(x => { if (x !== c) x.classList.remove('is-over'); }); if (c.dataset.cid !== dragId) c.classList.add('is-over'); };
  view.ondrop = e => {
    const c = e.target.closest && e.target.closest('.ig-cell[data-cid]'); if (!dragId || !c) return;
    e.preventDefault();
    const cur = order(); const from = cur.findIndex(x => x.id === dragId); const to = cur.findIndex(x => x.id === c.dataset.cid);
    dragId = null;
    if (from < 0 || to < 0 || from === to) return;
    const next = cur.slice(); next.splice(to, 0, next.splice(from, 1)[0]);
    applyOrder(next);
  };
  view.ondblclick = e => { const c = e.target.closest('.ig-cell'); if (c && c.getAttribute('href')) { e.preventDefault(); location.hash = c.getAttribute('href'); } };
  view.onclick = e => { if (e.target.closest('#gr-series')) applyOrder(seriesOrder(), 'Seriler yan yana dizildi; takvimdeki paylaşım saatleri buna göre güncellendi.'); };
  view.onchange = e => {
    if (e.target.id !== 'gr-drafts') return;
    withDrafts = e.target.checked;
    try { localStorage.setItem('ium.grid.drafts', withDrafts ? '1' : '0'); } catch { /* tercih kaydedilemezse sorun değil */ }
    draw();
  };
  draw();
}

// ------------------------------------------------------------ Tasarım referansı → şablon
// Örnek tasarım (kütüphanedeki "Tasarım referansı" görselleri ya da yeni yüklenen) görseli okuyabilen modelle incelenir;
// renk paleti, font önerisi ve yerleşim çıkarılıp düzenlenebilir şablon olarak kaydedilir.
// Üretim sonrası önizleme ve kalite kontrol: bütün sayfalar kartlarda (kapak / iç sayfa / kapanış), her sayfanın
// denetim sonuçları (taşma, okunurluk, eksik görsel, tutarlılık), sürükleyerek sıralama; istenen sayfa düzenleyicide açılır
export async function previewPost(brand, post) {
  await claimPlan(brand, post);
  const fmts = state.meta.posts.formats;
  let data = JSON.parse(JSON.stringify(post.data));
  let changed = false;
  const F = fmts[data.format] || fmts['4:5'];
  const tag = i => (data.slides.length < 2 ? 'Tek sayfa' : i === 0 ? 'Kapak' : i === data.slides.length - 1 ? 'Kapanış' : `İç sayfa ${i}`);
  const m = openModal({ title: `Önizleme: ${post.title}`, submitLabel: 'Bütün tasarımı düzenle',
    body: `<p class="small muted mb-2">Sayfaları sürükleyerek sıralayabilir, sorunları görebilir, bir sayfaya tıklayıp düzenleyicide açabilirsin.</p>
      ${post.work ? `<details class="pv-work mb-2"><summary class="small"><b>Yapay zekâ ne yaptı, sistem ne yaptı?</b>${post.ai ? ` <span class="xsmall muted">· ${esc(aiNote(post.ai))}</span>` : ''}</summary><ul>${post.work.map(w => `<li><span class="pv-by pv-${w.by}">${w.by === 'ai' ? 'Yapay zekâ' : 'Sistem'}</span>${esc(w.label)}</li>`).join('')}</ul></details>` : ''}
      <div id="pv-sum" class="ck-sum"></div><div class="pv-grid" id="pv-grid"></div>
      <div class="row mt-3"><button type="button" class="btn btn-sm btn-primary" data-pv-enrich>${icon('sparkle')}Zenginleştir</button><button type="button" class="btn btn-sm btn-ghost" data-pv-close>Kaydet ve listeye dön</button></div>`,
    onSubmit: async () => { await persist(); go(base(brand) + '/' + post.id); } });
  m.form.closest('.modal').classList.add('modal-xl');
  async function persist() { if (changed) { await api.savePost(brand.id, post.id, { data }); changed = false; } }
  async function draw() {
    const issues = checkDesign(data, brand, F, brand.designLock || {});
    const serious = issues.filter(i => i.level !== 'info');
    m.form.querySelector('#pv-sum').innerHTML = serious.length ? `<span class="ck-pill ck-warn">${serious.length} sorun</span><span class="xsmall muted">Düzenleyicide "Kontrol" panelinden düzeltebilirsin.</span>` : '<span class="ck-pill ck-info">Sorun bulunmadı</span>';
    m.form.querySelector('#pv-grid').innerHTML = data.slides.map((s, i) => { const own = issues.filter(x => x.slide === i && x.level !== 'info'); return `<div class="pv-card" draggable="true" data-pv="${i}">
      <div class="pv-tag ${i === 0 ? 'cover' : i === data.slides.length - 1 && data.slides.length > 1 ? 'end' : ''}">${tag(i)}</div>
      <canvas data-pv-c="${i}" aria-hidden="true"></canvas>
      ${own.length ? `<ul class="pv-issues">${own.slice(0, 3).map(x => `<li class="ck-${x.level}">${esc(x.msg)}</li>`).join('')}${own.length > 3 ? `<li>+${own.length - 3} sorun</li>` : ''}</ul>` : '<div class="xsmall muted pv-ok">Sorun yok</div>'}
      <button type="button" class="btn btn-sm w-full" data-pv-edit="${i}">Bu sayfayı düzenle</button></div>`; }).join('');
    for (let i = 0; i < data.slides.length; i++) { const c = m.form.querySelector(`[data-pv-c="${i}"]`); await resolveImages(data.slides[i]); if (c && c.isConnected) drawSlide(c, data.slides[i], F); }
  }
  let from = null;
  const grid = m.form.querySelector('#pv-grid');
  grid.addEventListener('dragstart', e => { const c = e.target.closest('[data-pv]'); if (c) { from = Number(c.dataset.pv); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'sayfa'); } });
  grid.addEventListener('dragover', e => { if (e.target.closest('[data-pv]')) e.preventDefault(); });
  grid.addEventListener('drop', e => { const c = e.target.closest('[data-pv]'); if (!c || from == null) return; e.preventDefault(); const to = Number(c.dataset.pv); if (to !== from) { const [mv] = data.slides.splice(from, 1); data.slides.splice(to, 0, mv); changed = true; draw(); } from = null; });
  m.form.addEventListener('click', async e => {
    const ed2 = e.target.closest('[data-pv-edit]');
    if (ed2) { e.preventDefault(); await persist(); try { sessionStorage.setItem(`ium.openSlide.${post.id}`, ed2.dataset.pvEdit); } catch { /* yok */ } m.close(); return go(base(brand) + '/' + post.id); }
    const pven = e.target.closest('[data-pv-enrich]');
    if (pven) {
      e.preventDefault();
      try {
        const res = await busyTimer(pven, () => api.rewritePost(brand.id, post.id, { enrich: true }));
        post = res.post; data = JSON.parse(JSON.stringify(post.data)); changed = false;
        toast(`Metinler zenginleştirildi · ${aiNote(res.post.ai)}`, 'success', 4500);
        await draw();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (e.target.closest('[data-pv-close]')) { e.preventDefault(); await persist(); m.close(); if (location.hash === base(brand)) route(); else go(base(brand)); }
  });
  draw();
}

// Şablon versiyonları: önizleme, geri yükleme, eski versiyonla tasarım açma
async function templateVersionsModal(brand, t, done) {
  let versions;
  try { versions = (await api.templateVersions(brand.id, t.id)).versions; } catch (err) { return toast(err.message, 'error'); }
  const fmts = state.meta.posts.formats;
  const m = openModal({ title: `"${t.name}" versiyonları`, submitLabel: 'Kapat',
    body: `<p class="small muted mb-2">Şablonu güncellemek yeni versiyon oluşturur; daha önce üretilen tasarımlar değişmez. Eski bir versiyona dönmek de yeni versiyon olarak kaydedilir.</p>
      <div class="tpl-versions">${versions.map(v => `<div class="tpl-ver ${v.current ? 'on' : ''}"><canvas data-ver-c="${v.version}" aria-hidden="true"></canvas>
        <div class="grow"><div class="strong">V${v.version}${v.current ? ' <span class="badge">Güncel</span>' : ''}</div><div class="xsmall muted">${esc(v.note || '')} · ${timeAgo(v.createdAt)}</div></div>
        <div class="row">${v.current ? '' : `<button type="button" class="btn btn-sm" data-ver-restore="${v.version}">Bu versiyona dön</button>`}<button type="button" class="btn btn-sm btn-ghost" data-ver-open="${v.version}">Tasarım aç</button></div></div>`).join('')}</div>`,
    onSubmit: async () => {} });
  versions.forEach(v => { const c = m.form.querySelector(`[data-ver-c="${v.version}"]`); if (c && v.data.slides) resolveImages(v.data.slides[0]).then(() => { if (c.isConnected) drawSlide(c, v.data.slides[0], fmts[v.data.format] || fmts['4:5'], { maxSide: THUMB }); }); });
  m.form.addEventListener('click', async e => {
    const r = e.target.closest('[data-ver-restore]');
    if (r) { e.preventDefault(); try { const { template } = await api.restoreTemplate(brand.id, t.id, Number(r.dataset.verRestore)); toast(`V${r.dataset.verRestore} geri yüklendi; şablon artık V${template.version}.`, 'success'); m.close(); done(); } catch (err) { toast(err.message, 'error'); } return; }
    const o = e.target.closest('[data-ver-open]');
    if (o) { e.preventDefault(); const v = versions.find(x => x.version === Number(o.dataset.verOpen)); try { const { post } = await api.createPost(brand.id, { blank: true, title: `${t.name} V${v.version}`, kind: t.kind }); await api.savePost(brand.id, post.id, { data: v.data }); m.close(); go(base(brand) + '/' + post.id); } catch (err) { toast(err.message, 'error'); } }
  });
}

const REF_DESC = {
  carousel: 'Model seçtiklerinin ortak tasarım dilini çıkarır ve 3 yapı kurar: <b>kapak</b> (güçlü hook, kaydırma isteği), bütün ara sayfalarda tekrar eden <b>bilgi sayfası</b> ve <b>kapanış</b> (sonuç, istenirse çağrı). Üçü tek hikâyenin parçaları gibi aynı dili paylaşır. Metinler kopyalanmaz; logo, maskot ve balon yerlerine markanın kendi görselleri konur.',
  tekli: 'Tek bir 4:5 gönderi tasarımı kurulur. Mümkünse tek referans seç: çok referans tasarım kararlarını karıştırabilir.',
  kapak: 'Reels kapağı (9:16) kurulur: ızgarada da okunacak büyük başlık; üst ve alt arayüz alanı boş bırakılır.',
  story: 'Story (9:16) tasarımı kurulur: tek mesaj, etkileşim için boş alan.',
  diger: 'Görselin türüne uygun tek tasarım kurulur; oran görselden çıkarılır.'
};
const refCard = (a, on) => `<div class="asset-wrap"><button type="button" class="asset asset-pick ${on ? 'is-picked' : ''}" data-ref-pick="${esc(a.id)}"><div class="thumb"><img src="${esc(a.thumbUrl || a.url)}" alt=""></div><div class="meta small">${esc(a.label || 'Referans')}</div></button>
  <button type="button" class="asset-del" data-ref-del="${esc(a.id)}" aria-label="${esc(a.label || 'Referans')} referansını sil" title="Sil">${icon('trash')}</button></div>`;
async function referenceFlow(brand, models, refresh) {
  let refs;
  try { refs = (await api.assets(brand.id, 'reference')).assets; } catch (err) { return toast(err.message, 'error'); }
  // Birden çok referans seçilebilir: hepsi birlikte incelenir, en iyi tasarım dili seçilir (en fazla 6)
  const picked = new Set(refs[0] ? [refs[0].id] : []);
  // Önce tasarım türü: carousel 3 yapı (kapak, içerik, kapanış), diğerleri tek tasarım
  let type = 'carousel';
  let combine = true;
  const single = () => type !== 'carousel' && !combine;
  const syncPick = () => {
    // "Tek referanstan ilham al" modunda yalnızca bir seçim tutulur
    if (single() && picked.size > 1) { const first = [...picked][picked.size - 1]; picked.clear(); picked.add(first); }
    m.form.querySelectorAll('[data-ref-pick]').forEach(x => { x.classList.toggle('is-picked', picked.has(x.dataset.refPick)); x.setAttribute('aria-pressed', String(picked.has(x.dataset.refPick))); });
    m.form.querySelector('#ref-count').textContent = picked.size ? `${picked.size} referans seçili${picked.size > 1 ? ': ortak tasarım dili analiz edilir, hiçbiri birebir kopyalanmaz' : ''}` : 'Referans seçilmedi';
    m.form.querySelector('#ref-warn').hidden = !(type !== 'carousel' && combine && picked.size > 2);
    m.form.querySelector('#ref-mode').hidden = type === 'carousel';
    m.form.querySelector('#ref-desc').innerHTML = REF_DESC[type];
  };
  const m = openModal({
    title: 'Referanstan şablon', submitLabel: 'İncele ve şablona çevir',
    body: `<div class="field"><span class="field-label">1. Referans ne tür bir tasarım?</span><div class="chips" role="radiogroup">${[['carousel', 'Carousel / çoklu gönderi'], ['tekli', 'Tekli gönderi'], ['kapak', 'Reels kapağı'], ['story', 'Story'], ['diger', 'Diğer']].map(([k, v]) => `<button type="button" role="radio" class="chip ${k === 'carousel' ? 'active' : ''}" aria-checked="${k === 'carousel'}" data-ref-type="${k}">${v}</button>`).join('')}</div></div>
      <div class="field mt-2" id="ref-mode" hidden><span class="field-label">Çalışma biçimi</span><div class="seg seg-sm" role="radiogroup"><button type="button" role="radio" data-ref-combine="0">Tek referanstan ilham al</button><button type="button" role="radio" class="active" data-ref-combine="1">Seçtiklerimi birlikte değerlendir</button></div></div>
      <p class="small muted mt-2 mb-3" id="ref-desc"></p>
      <p class="notice small mb-2" id="ref-warn" hidden>Tek gönderide çok sayıda referans tasarım kararlarını karıştırabilir. En iyi sonuç için 1-2 referans seç ya da "Tek referanstan ilham al".</p>
      <span class="field-label">2. Referansları seç</span>
      <div class="asset-grid" id="ref-grid">${refs.map(a => refCard(a, picked.has(a.id))).join('')}</div>
      <p class="small strong mt-2" id="ref-count" role="status"></p>
      <p class="xsmall muted mt-1" id="ref-empty" ${refs.length ? 'hidden' : ''}>Henüz referans yok; aşağıdan yükle.</p>
      <label class="btn btn-sm mt-3">${icon('upload')}Referans yükle (birden çok seçilebilir)<input type="file" id="ref-file" accept="image/png,image/jpeg,image/webp" multiple class="sr-only"></label>
      <div class="form-grid mt-3">
        <div class="field"><label for="ref-name">Şablon adı</label><input class="input" id="ref-name" name="name" maxlength="80" placeholder="Ör. Minimal duyuru"></div>
        <div class="field"><label for="ref-model">Model (görseli okuyabilen)</label>${modelSelect(models, 'yazim', { id: 'ref-model' })}</div>
      </div>
      <p class="xsmall muted mt-1">Claude, GPT-5, Gemini ve görsel destekli OpenRouter modelleri görseli okur.</p>`,
    onSubmit: async (fd, form) => {
      if (!picked.size) throw new Error('Önce en az bir referans görsel seç ya da yükle.');
      if (picked.size > 6) throw new Error('En fazla 6 referans birlikte incelenebilir.');
      const res = await busyTimer(form.querySelector('[type=submit]'), () => api.analyzeDesign(brand.id, { assetIds: [...picked], type, combine, name: fd.get('name'), model: form.querySelector('#ref-model').value || null }), 'İnceliyor');
      showResult(res);
    }
  });
  syncPick();
  m.form.addEventListener('click', async e => {
    const rt = e.target.closest('[data-ref-type]');
    if (rt) { e.preventDefault(); type = rt.dataset.refType; m.form.querySelectorAll('[data-ref-type]').forEach(b => { b.classList.toggle('active', b === rt); b.setAttribute('aria-checked', String(b === rt)); }); if (type === 'carousel') combine = true; m.form.querySelectorAll('[data-ref-combine]').forEach(b => b.classList.toggle('active', (b.dataset.refCombine === '1') === combine)); return syncPick(); }
    const rc = e.target.closest('[data-ref-combine]');
    if (rc) { e.preventDefault(); combine = rc.dataset.refCombine === '1'; m.form.querySelectorAll('[data-ref-combine]').forEach(b => b.classList.toggle('active', b === rc)); return syncPick(); }
    const del = e.target.closest('[data-ref-del]');
    if (del) {
      e.preventDefault();
      const card = del.closest('.asset-wrap');
      if (!confirm(`"${card.querySelector('.meta').textContent}" referansı silinsin mi? Çöp kutusuna gider, Ctrl+Z ile geri alabilirsin.`)) return;
      try {
        await api.deleteAsset(brand.id, del.dataset.refDel);
        card.remove();
        picked.delete(del.dataset.refDel);
        syncPick();
        m.form.querySelector('#ref-empty').hidden = Boolean(m.form.querySelector('[data-ref-pick]'));
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const b = e.target.closest('[data-ref-pick]');
    if (!b) return;
    if (picked.has(b.dataset.refPick)) picked.delete(b.dataset.refPick); else picked.add(b.dataset.refPick);
    syncPick();
  });
  m.form.querySelector('#ref-file').addEventListener('change', async e => {
    const files = [...e.target.files];
    if (!files.length) return;
    // Toplu yükleme: yeni yüklenenler seçili olur (öncekiler bırakılır)
    picked.clear();
    for (const file of files.slice(0, 6)) {
      try {
        const { asset } = await api.uploadAsset(brand.id, file, 'reference', file.name.replace(/\.[^.]+$/, '').slice(0, 80));
        picked.add(asset.id);
        m.form.querySelector('#ref-grid').insertAdjacentHTML('afterbegin', refCard(asset, true));
      } catch (err) { toast(`${file.name}: ${err.message}`, 'error'); }
    }
    if (files.length > 6) toast('En fazla 6 referans birlikte incelenir; ilk 6 dosya yüklendi.', 'info');
    m.form.querySelector('#ref-empty').hidden = Boolean(m.form.querySelector('[data-ref-pick]'));
    syncPick();
    e.target.value = '';
  });

  function showResult(res) {
    const a = res.analysis;
    openModal({
      title: `Şablon hazır: ${res.template.name}`, submitLabel: 'Şablonu aç ve düzenle',
      body: `${a.summary ? `<p>${esc(a.summary)}</p>` : ''}
        <dl class="kv mt-3"><dt>Ruh hâli</dt><dd>${esc(a.mood || '—')}</dd><dt>Boyut</dt><dd>${esc(a.format)}</dd><dt>Fontlar</dt><dd>${esc(a.fonts.heading)} / ${esc(a.fonts.body)}</dd><dt>Yapı</dt><dd>${res.template.slides >= 3 ? 'Kapak + içerik (ara slaytlarda tekrar eder) + kapanış' : res.template.slides === 2 ? 'Kapak + içerik' : 'Tek slayt'}</dd></dl>
        ${a.palette.length ? `<div class="swatch-row mt-3">${a.palette.map(p => `<span class="swatch-btn" style="background:${esc(p.hex)}" title="${esc(p.hex)} · ${esc(p.role)}"></span>`).join('')}<span class="xsmall muted">${a.palette.map(p => esc(p.hex)).join(' ')}</span></div>` : ''}
        ${a.tips.length ? `<ul class="issue-list mt-3">${a.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
        <p class="xsmall muted mt-3">${esc(aiNote(res.ai).replace('yazıldı', 'incelendi'))} · Şablon Post stüdyosundaki "Şablonlar" listesine eklendi. Açıp düzelttiğinde Kaydet şablonun kendisini günceller; sonraki üretimler düzelttiğin hâliyle gelir.</p>`,
      onSubmit: async () => {
        const { post } = await api.createPost(brand.id, { blank: true, templateId: res.template.id, title: res.template.name, editTemplate: true });
        go(base(brand) + '/' + post.id);
      }
    });
    refresh();
  }
}

// Haberden story: kurumun (ör. üniversitenin) markayı anlattığı haber / blog yazısının adresi okunur, alanlar düzenlenir,
// haberin görseli ve bilgileriyle 9:16 duyuru story'si açılır. Yapay zekâ kullanılmaz.
function openStoryNewsModal(brand) {
  const m = openModal({
    title: 'Haberden story', submitLabel: "Story'yi oluştur",
    body: `<p class="small muted mb-3">Seni anlatan haberin ya da blog yazısının adresini yapıştır; başlık, kurum, tarih ve görsel sayfadan okunur. Hepsini değiştirebilirsin.</p>
      <div class="sn-url mb-3"><input class="input grow" id="sn-url" name="url" type="url" maxlength="1000" placeholder="https://universite.edu.tr/haber/..." aria-label="Haberin adresi"><button type="button" class="btn" data-sn-read>${icon('link')}Oku</button></div>
      <div class="sn-fields" hidden>
        <div class="sn-grid">
          <div class="sn-img"><img alt="Haberin görseli" hidden><span class="xsmall muted" data-sn-noimg>Sayfada görsel bulunamadı; markanın görselleri kullanılır.</span>
            <label class="check xsmall mt-2" data-sn-use hidden><input type="checkbox" name="useImage" checked> Haberin görselini kullan</label></div>
          <div class="form-grid">
            <div class="field full"><label for="sn-org">Kurum</label><input class="input" id="sn-org" name="org" maxlength="120" placeholder="Ör. Ankara Üniversitesi Hukuk Fakültesi"></div>
            <div class="field full"><label for="sn-title">Başlık *</label><textarea class="textarea" id="sn-title" name="title" rows="2" maxlength="240" required></textarea></div>
            <div class="field"><label for="sn-date">Tarih</label><input class="input" id="sn-date" name="date" maxlength="40" placeholder="20 Kasım 2026"></div>
            <div class="field"><label for="sn-kicker">Üst yazı</label><input class="input" id="sn-kicker" name="kicker" maxlength="60" value="BİZDEN BAHSETTİLER"></div>
            <div class="field full"><label for="sn-cta">Çağrı</label><input class="input" id="sn-cta" name="cta" maxlength="60" value="Haberin tamamı bağlantıda"></div>
            <div class="field full"><label for="sn-desc">Kısa metin <span class="xsmall muted">(paylaşım açıklamasına girer)</span></label><textarea class="textarea" id="sn-desc" name="desc" rows="3" maxlength="600"></textarea></div>
          </div>
        </div>
        <div class="field mt-3"><span class="small strong">Görünüm</span><div class="sn-tpls mt-2" role="radiogroup" aria-label="Story görünümü"></div></div>
        <input type="hidden" name="imageUrl">
      </div>`,
    onSubmit: async (fd, form) => {
      if (form.querySelector('.sn-fields').hidden) throw new Error('Önce haberin adresini yapıştırıp “Oku”ya bas.');
      const body = Object.fromEntries(['url', 'org', 'title', 'date', 'kicker', 'cta', 'desc', 'templateId', 'imageUrl'].map(k => [k, String(fd.get(k) || '')]));
      body.useImage = fd.get('useImage') === 'on';
      const r = await api.storyNewsCreate(brand.id, body);
      toast(r.imageError ? `Story hazır; haberin görseli alınamadı (${r.imageError}). Görseli düzenleyicide değiştirebilirsin.` : 'Story hazır; düzenleyicide son dokunuşları yapabilirsin.', r.imageError ? 'info' : 'success', 6000);
      go(base(brand) + '/' + r.post.id);
    }
  });
  const f = m.form;
  const showFields = () => { f.querySelector('.sn-fields').hidden = false; };
  const fillTpls = list => { const box = f.querySelector('.sn-tpls'); if (box.children.length || !list) return; box.innerHTML = list.map((t, i) => `<label class="sn-tpl"><input type="radio" name="templateId" value="${esc(t.id)}" ${i ? '' : 'checked'}><span><b>${esc(t.name)}</b><small>${esc(t.hint)}</small></span></label>`).join(''); };
  api.storyNewsTemplates(brand.id).then(r => fillTpls(r.templates)).catch(() => {});
  const read = async btn => {
    const url = f.querySelector('#sn-url').value.trim();
    if (!url) { f.querySelector('#sn-url').focus(); return; }
    try {
      const r = await busy(btn, () => api.storyNewsRead(brand.id, url));
      const a = r.article;
      fillTpls(r.templates);
      f.querySelector('#sn-url').value = a.url || url;
      f.querySelector('#sn-org').value = a.org || '';
      f.querySelector('#sn-title').value = a.title || '';
      f.querySelector('#sn-date').value = a.dateText || a.date || '';
      f.querySelector('#sn-desc').value = a.description || '';
      f.querySelector('[name=imageUrl]').value = a.image || '';
      const img = f.querySelector('.sn-img img');
      img.hidden = !a.image; if (a.image) img.src = a.preview;
      f.querySelector('[data-sn-noimg]').hidden = Boolean(a.image);
      f.querySelector('[data-sn-use]').hidden = !a.image;
      showFields();
      f.querySelector('#sn-title').focus();
    } catch (err) {
      toast(`${err.message} Bilgileri elle de yazabilirsin.`, 'error', 6000);
      showFields();
    }
  };
  f.querySelector('[data-sn-read]').addEventListener('click', e => read(e.currentTarget));
  f.querySelector('#sn-url').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); read(f.querySelector('[data-sn-read]')); } });
}

async function openVisualLibraryModal(brand, onApply = null) {
  let lib = await api.postVisualLibrary(brand.id).catch(() => ({ backgrounds: [], objects: [], defaults: {} }));
  const m = openModal({
    title: `${brand.name} · Post Stüdyosu Görsel Kütüphanesi`,
    body: `<div id="vl-body">Yükleniyor…</div>`,
    submitLabel: 'Kapat',
    onSubmit: () => true
  });
  const renderLib = () => {
    const defBg = (lib.defaults && lib.defaults.bgAssetId) || '';
    const defObj = (lib.defaults && lib.defaults.objectAssetId) || '';
    const card = (a, kind, isDef) => `
      <div class="card" style="padding:8px;display:flex;flex-direction:column;gap:6px;">
        <img src="${esc(a.url)}" alt="${esc(a.label)}" style="width:100%;height:92px;object-fit:cover;border-radius:8px;background:#f3f1ec;">
        <div class="xsmall truncate" title="${esc(a.label)}"><b>${esc(a.label || 'Görsel')}</b></div>
        <div class="row wrap" style="gap:4px;">
          ${onApply ? `<button type="button" class="btn btn-sm btn-primary" data-vl-use="${esc(a.id)}" data-vl-kind="${kind}">${kind === 'bg' ? 'Arka plana koy' : 'Sahneye ekle'}</button>` : ''}
          <button type="button" class="btn btn-sm ${isDef ? 'btn-primary' : 'btn-ghost'}" data-vl-def="${esc(a.id)}" data-vl-kind="${kind}" data-vl-cur="${isDef ? '1' : '0'}">${isDef ? 'Varsayılan ✓' : 'Varsayılan yap'}</button>
        </div>
      </div>`;
    m.form.querySelector('#vl-body').innerHTML = `
      <p class="small muted mb-3">Bu marka için arka planlar ve cisimler/objeler yükle. <b>Varsayılan</b> işaretlediğin görseller yeni post üretirken otomatik kullanılır.</p>
      <div class="row wrap mb-3" style="gap:8px;">
        <label class="btn btn-sm">${icon('upload')}Arka plan yükle<input type="file" accept="image/png,image/jpeg,image/webp" hidden data-vl-up="background"></label>
        <label class="btn btn-sm">${icon('upload')}Cisim / Obje yükle<input type="file" accept="image/png,image/jpeg,image/webp" hidden data-vl-up="sticker"></label>
      </div>
      <h4 class="ed-sub">Arka Planlar (${lib.backgrounds.length})</h4>
      ${lib.backgrounds.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:8px;" class="mb-3">${lib.backgrounds.map(a => card(a, 'bg', a.id === defBg)).join('')}</div>` : '<p class="xsmall muted mb-3">Henüz arka plan yüklenmemiş.</p>'}
      <h4 class="ed-sub">Cisimler & Objeler (${lib.objects.length})</h4>
      ${lib.objects.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:8px;">${lib.objects.map(a => card(a, 'obj', a.id === defObj)).join('')}</div>` : '<p class="xsmall muted">Henüz cisim/obje yüklenmemiş.</p>'}
    `;
  };
  renderLib();
  m.form.addEventListener('change', async ev => {
    const inp = ev.target.closest('[data-vl-up]');
    if (!inp || !inp.files[0]) return;
    const f = inp.files[0];
    const cat = inp.dataset.vlUp;
    try {
      await api.uploadAsset(brand.id, f, cat, f.name.replace(/\.[^.]+$/, '').slice(0, 80));
      lib = await api.postVisualLibrary(brand.id);
      renderLib();
      toast('Görsel kütüphaneye eklendi.', 'success');
    } catch (err) { toast(err.message, 'error'); }
  });
  m.form.addEventListener('click', async ev => {
    const defBtn = ev.target.closest('[data-vl-def]');
    if (defBtn) {
      const kind = defBtn.dataset.vlKind;
      const nextId = defBtn.dataset.vlCur === '1' ? '' : defBtn.dataset.vlDef;
      const body = kind === 'bg' ? { bgAssetId: nextId } : { objectAssetId: nextId };
      try {
        const r = await api.savePostVisualDefaults(brand.id, body);
        lib.defaults = r.defaults;
        renderLib();
        toast(nextId ? 'Varsayılan görsel ayarlandı.' : 'Varsayılan kaldırıldı.', 'success');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const useBtn = ev.target.closest('[data-vl-use]');
    if (useBtn && onApply) {
      const all = [...lib.backgrounds, ...lib.objects];
      const asset = all.find(x => x.id === useBtn.dataset.vlUse);
      if (asset) { onApply(asset, useBtn.dataset.vlKind); m.close(); }
    }
  });
}

// ------------------------------------------------------------ Editör (Canva benzeri yerleşim)
// Tam ekran: üstte Dosya / Yeniden boyutlandır / Paylaş menüleri; solda araç rayı ve tıklandıkça açılıp kapanan panel;
// ortada sabit tasarım alanı (sayfa kaymaz); altta sayfa şeridi ve yakınlaştırma; sağda yalnızca bir öğe seçiliyken ayarlar.
const RAIL = [
  ['metin', 'Metin', 'edit'], ['katmanlar', 'Katmanlar', 'layers'], ['ogeler', 'Öğeler', 'palette'], ['marka', 'Marka', 'identity'], ['yuklemeler', 'Yüklemeler', 'upload'], ['stok', 'Stok', 'search'],
  ['sablonlar', 'Şablonlar', 'grid'], ['zemin', 'Zemin', 'image'], ['kontrol', 'Kontrol', 'check'], ['ai', 'AI', 'sparkle'], ['aciklama', 'Açıklama', 'notes']
];

async function renderEditor(view, brand, id, models) {
  const meta = state.meta.posts;
  let post;
  try {
    post = (await api.post(brand.id, id)).post;
    if (await claimPlan(brand, post)) post = (await api.post(brand.id, id)).post;
  } catch (err) { view.innerHTML = errorNotice(err); return; }
  document.body.classList.add('editor-mode');
  const aiReady = models.ov.providers.some(p => p.configured);
  const driveReady = Boolean(state.settings && state.settings.drive && state.settings.drive.configured && brand.driveFolderId);
  const fontList = [...new Set([brand.fonts.heading, brand.fonts.body, ...state.meta.fonts].filter(Boolean))];
  const palette = [...new Set([brand.colors.primary, ...(brand.colors.secondary || []), ...(brand.colors.backgrounds || []), brand.colors.heading, brand.colors.body, '#ffffff', '#1b1f3b'].filter(Boolean))];
  let data = JSON.parse(JSON.stringify(post.data));
  // Önizlemeden belirli bir sayfayı düzenlemek için açıldıysa o sayfadan başlanır
  let current = 0;
  try { const want = Number(sessionStorage.getItem(`ium.openSlide.${post.id}`)); sessionStorage.removeItem(`ium.openSlide.${post.id}`); if (want > 0 && want < data.slides.length) current = want; } catch { /* yok */ }
  let selected = null;
  let multi = null; // Ctrl+A: slayttaki bütün katmanlar seçili (kopyala, kes, sil, taşı)
  let guides = []; // sürüklerken mıknatısın tuttuğu hizalama çizgileri
  let dirty = false;
  let panel = 'metin';
  // Şablon denetiminden gelindiyse Kontrol paneli açık başlar (bir kez)
  try { if (sessionStorage.getItem('ium.editor.panel') === 'kontrol') { panel = 'kontrol'; sessionStorage.removeItem('ium.editor.panel'); } } catch { /* ilk panel */ }
  let zoom = 100;
  let assetCache = null;
  const format = () => meta.formats[data.format];
  let activeTile = format().cols ? 0 : null; // seri tasarımlarda varsayılan olarak tek tek kare düzenleme
  const tileInfo = () => {
    const F = format();
    if (!F.cols || activeTile === null) return null;
    const rows = F.rows || 1;
    const total = F.cols * rows;
    const idx = Math.max(0, Math.min(total - 1, activeTile));
    return { idx, col: idx % F.cols, row: Math.floor(idx / F.cols), w: Math.round(F.w / F.cols), h: Math.round(F.h / rows), total, cols: F.cols };
  };
  const slide = () => data.slides[current];
  const layer = () => slide().layers.find(l => l.id === selected) || null;
  const $ = s => view.querySelector(s);
  const $$ = s => [...view.querySelectorAll(s)];

  function shell() {
    view.innerHTML = `
      <div class="ed">
        <header class="ed-top">
          <a class="ed-top-btn" href="${base(brand)}" title="Tasarımlar">${icon('back')}<span>Tasarımlar</span></a>
          <div class="ed-menu"><button type="button" class="ed-top-btn" data-menu="dosya" aria-haspopup="true">Dosya</button>
            <div class="ed-drop" data-drop="dosya" hidden>
              <div class="ed-drop-head"><b>${esc(post.title)}</b><span class="xsmall">${esc(post.kindLabel)} · ${esc(format().label)} · ${format().w}×${format().h} px</span></div>
              <button type="button" data-act="rename">${icon('edit')}Adını değiştir</button>
              <button type="button" data-act="save">${icon('check')}Kaydet <span class="ed-hint" id="ed-save-state">${dirty ? 'Kaydedilmemiş değişiklik' : 'Değişiklikler kaydedildi'}</span></button>
              <button type="button" data-act="template">${icon('grid')}Şablon olarak kaydet <span class="ed-hint">yeni ya da kayıtlı şablonun yeni sürümü</span></button>
              ${data.template ? `<button type="button" data-act="template-update">${icon('refresh')}Şablonu bu tasarımla güncelle <span class="ed-hint">${esc(data.template.name)} · yeni versiyon</span></button>` : ''}
              <button type="button" data-act="autosave">${icon('check')}Otomatik kayıt <span class="ed-hint" id="ed-autosave-state">${autoSaveOn() ? 'Açık' : 'Kapalı'}</span></button>
              <button type="button" data-act="share-template">${icon('grid')}Ortak şablon kütüphanesine kaydet <span class="ed-hint">bütün markalar</span></button>
              ${post.kind === 'seri' ? `<button type="button" data-act="split">${icon('grid')}Böl ve paylaş <span class="ed-hint">kare kare postlar, paylaşım sırası</span></button>` : post.content ? `<a href="#/m/${esc(brand.id)}/takvim">${icon('calendar')}Takvimde gör</a>` : `<button type="button" data-act="schedule">${icon('calendar')}Takvime ekle</button>`}
              <a href="${base(brand)}">${icon('plus')}Yeni tasarım oluştur</a>
              <hr><button type="button" class="danger" data-act="delete">${icon('trash')}Tasarımı sil</button>
            </div></div>
          <div class="ed-menu"><button type="button" class="ed-top-btn" data-menu="boyut" aria-haspopup="true">Yeniden boyutlandır</button>
            <div class="ed-drop" data-drop="boyut" hidden>${Object.entries(meta.formats).filter(([, v]) => Boolean(v.cols) === (post.kind === 'seri')).map(([k, v]) => `<button type="button" data-format="${k}" class="${k === data.format ? 'on' : ''}">${esc(v.label)} <span class="ed-hint">${v.w}×${v.h}</span></button>`).join('')}</div></div>
          <button type="button" class="ed-top-btn icon-only" data-act="undo" title="Geri al (Ctrl+Z)" aria-label="Geri al">${icon('undo')}</button>
          <button type="button" class="ed-top-btn icon-only" data-act="redo" title="Yinele (Ctrl+Shift+Z)" aria-label="Yinele">${icon('redo')}</button>
          <span class="spacer"></span>
          ${post.editingTemplate ? `<span class="ed-tpl-badge" title="Kaydet'e basınca şablonun üzerine, yeni şablon ya da yeni tasarım olarak kaydetmeyi seçersin">Şablon düzenleniyor</span>` : ''}<h1 class="ed-title" title="${esc(post.title)}${data.topic ? ` · Konu: ${esc(data.topic)}` : ''}">${esc(post.title)}</h1>${data.topic ? `<span class="ed-topic xsmall" title="${esc(data.topic)}">${esc(data.topic.length > 48 ? data.topic.slice(0, 48) + '…' : data.topic)}</span>` : ''}
          <button type="button" class="ed-top-btn ed-save" data-act="save">${dirty ? 'Kaydet •' : 'Kaydet'}</button>
          ${post.kind === 'seri' ? `<button type="button" class="ed-top-btn ed-save" data-act="split">Böl ve paylaş</button>` : ''}
          <div class="ed-menu"><button type="button" class="ed-share" data-menu="paylas" aria-haspopup="true">Paylaş</button>
            <div class="ed-drop right" data-drop="paylas" hidden>
              <div class="ed-drop-head"><b>Tasarımı paylaş</b><span class="xsmall" id="ed-export-state" role="status"></span></div>
              <div class="ed-share-grid">
                ${post.kind === 'youtube' ? `<button type="button" data-act="yt-preview">${icon('eye')}<span>YouTube önizlemesi</span></button>` : ''}
                <button type="button" data-png="one">${icon('download')}<span>Bu slaytı PNG indir</span></button>
                ${data.slides.length > 1 ? `<button type="button" data-png="all">${icon('download')}<span>Bütün slaytları indir</span></button>` : ''}
                ${data.slides.length > 1 ? `<button type="button" data-zip>${icon('download')}<span>Bütün slaytları ZIP indir</span></button>` : ''}
                <button type="button" data-pdf>${icon('download')}<span>${data.slides.length > 1 ? 'PDF olarak indir (bütün slaytlar)' : 'PDF olarak indir'}</span></button>
                <button type="button" data-drive="one">${icon('upload')}<span>Bu slaytı Drive'a gönder</span></button>${data.slides.length > 1 ? `<button type="button" data-drive="all">${icon('upload')}<span>Bütün slaytları Drive'a gönder</span></button>` : ''}
                ${post.kind === 'seri' ? `<button type="button" data-act="split">${icon('grid')}<span>Böl ve paylaş</span></button>` : post.content ? '' : `<button type="button" data-act="schedule">${icon('calendar')}<span>Takvime ekle</span></button>`}
                <button type="button" data-act="template">${icon('grid')}<span>Marka şablonu</span></button>
                <button type="button" data-act="share-template">${icon('grid')}<span>Ortak kütüphane</span></button>
              </div>
              ${driveReady ? '' : '<p class="xsmall muted mt-2">Drive\'a göndermek için markanın Drive klasörünü bağla.</p>'}
            </div></div>
        </header>
        <div class="ed-body ${panel ? 'has-panel' : ''} ${selected ? 'has-props' : ''}">
          <nav class="ed-rail" aria-label="Araçlar">${RAIL.map(([k, label, ic]) => `<button type="button" class="${panel === k ? 'active' : ''}" data-rail="${k}" aria-pressed="${panel === k}">${icon(ic)}<span>${label}</span></button>`).join('')}</nav>
          <aside class="ed-panel" ${panel ? '' : 'hidden'}><div id="ed-panel-body"></div><button type="button" class="ed-collapse" data-rail-close aria-label="Paneli kapat">${icon('chevronLeft')}</button></aside>
          <main class="ed-stage" id="ed-stage-area">
            ${format().cols ? (() => {
              const F = format(); const total = F.cols * (F.rows || 1);
              return `<div class="row wrap mb-2" id="ed-tile-bar" style="justify-content:center;gap:6px;">
                <span class="xsmall muted">Kare düzenle:</span>
                ${Array.from({ length: total }, (_, i) => `<button type="button" class="btn btn-sm ${activeTile === i ? 'btn-primary' : 'btn-ghost'}" data-tile-pick="${i}">${i + 1}</button>`).join('')}
                <button type="button" class="btn btn-sm ${activeTile === null ? 'btn-primary' : 'btn-ghost'}" data-tile-pick="all">Tüm pano</button>
                <button type="button" class="btn btn-sm" data-act="ig-series-preview">${icon('eye')}Instagram'da nasıl görünecek?</button>
              </div>`;
            })() : ''}
            <div class="ed-ctxbar" id="ed-ctxbar" role="toolbar" aria-label="Seçili öğe araçları" hidden></div>
            <div class="ed-canvas-wrap"><canvas id="stage" tabindex="0" aria-label="Slayt; öğe seçmek için tıkla, taşımak için sürükle, ince ayar için ok tuşları"></canvas></div>
          </main>
          <aside class="ed-props" id="layer-panel" ${selected ? '' : 'hidden'}></aside>
          <aside class="ed-props ed-props-hint" aria-label="İpuçları"><h3>Bir öğe seç</h3><p class="small muted">Ayarları burada açılır.</p><ul class="small"><li><b>Çift tıkla</b>: yazıyı düzenle, görseli kırp</li><li><b>Boş yerden sürükle</b>: birden çok öğe seç</li><li><b>Shift + sürükle</b>: düz çizgide taşı</li><li><b>Alt + sürükle</b>: mıknatıssız taşı</li><li><b>Ctrl+C / Ctrl+V</b>: kopyala, yapıştır</li><li><b>Ctrl+Z</b>: geri al</li></ul></aside>
        </div>
        <footer class="ed-bottom">
          <div class="ed-pages" id="slide-list"></div>
          <div class="ed-page-actions">
            <button type="button" class="btn btn-sm" data-slide-add ${data.slides.length >= 10 ? 'disabled' : ''} title="Slayt ekle">${icon('plus')}Slayt ekle</button>
            <button type="button" class="btn btn-sm btn-ghost" data-slide-dup ${data.slides.length >= 10 ? 'disabled' : ''}>Çoğalt</button>
            <button type="button" class="btn btn-sm btn-ghost icon-btn" data-slide-move="-1" aria-label="Sola taşı">${icon('chevronLeft')}</button>
            <button type="button" class="btn btn-sm btn-ghost icon-btn" data-slide-move="1" aria-label="Sağa taşı">${icon('chevronRight')}</button>
            <button type="button" class="btn btn-sm btn-ghost icon-btn" data-slide-del ${data.slides.length <= 1 ? 'disabled' : ''} aria-label="Slaytı sil">${icon('trash')}</button>
          </div>
          <span class="spacer"></span>
          <label class="ed-zoom"><input type="range" id="ed-zoom" min="40" max="200" step="10" value="${zoom}" aria-label="Yakınlaştırma"><span id="ed-zoom-val">%${zoom}</span></label>
          <span class="small muted" id="ed-page-n" title="Sayfa değiştirmek için ← → (öğe seçili değilken)">${current + 1} / ${data.slides.length}</span>
        </footer>
      </div>`;
    wireStage();
    drawPanelBody();
    redraw();
  }

  // 11.9 Geri al / yinele: her değişiklikten önceki hâl saklanır (en çok 100 adım, yalnız bu oturumda)
  const undoStack = [];
  const redoStack = [];
  let lastSnap = JSON.stringify(data);
  function restoreSnap(json) {
    data = JSON.parse(json);
    lastSnap = json;
    current = Math.min(current, data.slides.length - 1);
    if (selected && !slide().layers.some(l => l.id === selected)) selected = null;
    dirty = true;
    shell();
    markDirty(true);
  }
  function undo() { if (!undoStack.length) return toast('Geri alınacak değişiklik yok.', 'info', 1800); redoStack.push(JSON.stringify(data)); restoreSnap(undoStack.pop()); }
  function redo() { if (!redoStack.length) return toast('Yinelenecek değişiklik yok.', 'info', 1800); undoStack.push(JSON.stringify(data)); restoreSnap(redoStack.pop()); }

  // Marka kilidi: kilitli renk/yazı tipini marka dışına çekmek onay ister (onay bu düzenleme oturumu için geçerli)
  const lockOk = {};
  function lockAllows(prop, value) {
    const lock = brand.designLock || {};
    const colorProp = ['color', 'highlight', 'bgColor', 'strokeColor', 'shadowColor'].includes(prop);
    const kind = colorProp && lock.colors && !palette.map(c => String(c).toLowerCase()).includes(String(value).toLowerCase()) ? 'colors' : prop === 'font' && lock.fonts && ![brand.fonts.heading, brand.fonts.body].includes(value) ? 'fonts' : null;
    if (!kind || lockOk[kind]) return true;
    if (!confirm(kind === 'colors' ? 'Marka renkleri kilitli. Bu tasarımda marka dışı renk kullanmak için kilidi geçici olarak açalım mı?' : 'Marka yazı tipleri kilitli. Bu tasarımda başka yazı tipi kullanmak için kilidi geçici olarak açalım mı?')) return false;
    lockOk[kind] = true; return true;
  }
  // Dışa aktarma kapısı: denetim politikası "engelle" ise hata/uyarı varken dışa aktarılmaz; "uyar" ise sorar
  // Seri panosu → kare kare postlar. Profilde en yeni paylaşım sol üstte durduğu için paylaşım sırası kare sırasının tersidir.
  async function splitDialog() {
    if (!exportGate()) return;
    if (dirty) { post = (await api.savePost(brand.id, post.id, { data })).post; data = JSON.parse(JSON.stringify(post.data)); dirty = false; }
    const r = await api.splitSeries(brand.id, post.id);
    data = JSON.parse(JSON.stringify(r.board.data));
    const F = format(); const n = r.posts.length; const cell = meta.formats['4:5'];
    const order = r.postingOrder.map(id => r.posts.find(p => p.id === id));
    const start = new Date(); start.setDate(start.getDate() + 1); start.setHours(12, 0, 0, 0);
    const local = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    const m = openModal({ title: `Böl ve paylaş: ${post.title}`, submitLabel: 'Takvime sırayla ekle', body: `
      <p class="small muted">Pano ${n} posta bölündü (her biri 1080×1350). Kareler ayrı tasarım olarak Post stüdyosunda da durur; panoyu değiştirip yeniden bölersen aynı postlar güncellenir.</p>
      <div class="sr-profile" style="--cols:${F.cols}">${r.posts.map((p, i) => `<div class="sr-cell"><canvas data-sr-c="${i}"></canvas><span class="sr-badge">${n - i}. paylaşım</span></div>`).join('')}</div>
      <p class="notice small mt-2"><b>Sıra önemli:</b> Instagram'da en yeni paylaşım sol üstte durur. Bu yüzden önce ${n}. kareyi, en son 1. kareyi paylaş. Seri bitene kadar araya başka paylaşım girerse ya da profilde sabitlenmiş gönderi varsa dizilim kayar.</p>
      <ol class="sr-order">${order.map(p => `<li><b>${esc(p.title)}</b>${p.content ? ` <span class="badge">takvimde</span>` : ''}<div class="sr-cap small muted" data-sr-cap="${p.id}"></div></li>`).join('')}</ol>
      <div class="row mt-2">${aiReady ? `<button type="button" class="btn btn-sm" data-sr-capgen>${icon('sparkle')}Açıklamaları yeniden yaz</button>` : ''}<span class="small muted" id="sr-cap-note"></span></div>
      <div class="form-grid mt-2">
        <div class="field"><label for="sr-start">İlk paylaşım</label><input class="input" type="datetime-local" id="sr-start" name="start" value="${local(start)}" required></div>
        <div class="field"><label for="sr-gap">Aralık</label><select class="select" id="sr-gap" name="gap"><option value="5">5 dakika arayla (aynı gün)</option><option value="60">1 saat arayla</option><option value="1440">Günde bir</option></select></div>
      </div>
      <div class="sr-dl mt-2"><button type="button" class="btn btn-sm" data-sr-png>${icon('download')}Kareleri PNG indir</button><button type="button" class="btn btn-sm" data-sr-zip>${icon('download')}ZIP indir</button><a class="btn btn-sm btn-ghost" href="${base(brand)}/izgara">${icon('grid')}Izgara önizlemesi</a></div>`,
      onSubmit: async fd => {
        const t0 = new Date(String(fd.get('start'))); const gap = Number(fd.get('gap')) || 5;
        if (Number.isNaN(t0.getTime())) throw new Error('İlk paylaşım zamanını seç.');
        await capJob; // açıklamalar yazılıyorsa bitmesini bekle: takvime açıklamasıyla girsin
        let added = 0;
        for (let i = 0; i < order.length; i++) {
          if (order[i].content) continue; // zaten takvimde olan kare yeniden eklenmez
          await api.schedulePost(brand.id, order[i].id, new Date(t0.getTime() + i * gap * 60000).toISOString()); added++;
        }
        toast(added ? `${added} kare takvime paylaşım sırasıyla eklendi.` : 'Bütün kareler zaten takvimde.', 'success', 5000);
      } });
    // Karelerin açıklamaları: eksik olanlar pencere açılınca yazılır; her kare kendi açıklamasıyla takvime girer
    let capJob = Promise.resolve();
    const capNote = m.form.querySelector('#sr-cap-note');
    const showCaps = () => r.posts.forEach(p => {
      const el = m.form.querySelector(`[data-sr-cap="${p.id}"]`); if (!el) return;
      const c = String(p.data.caption || '').trim();
      el.innerHTML = c ? `${esc(c.length > 150 ? c.slice(0, 150) + '…' : c)} <button type="button" class="btn btn-sm btn-ghost" data-sr-copy="${p.id}">Kopyala</button>` : '<i>Açıklama yok</i>';
    });
    const genCaps = force => {
      const btn = m.form.querySelector('[data-sr-capgen]');
      capNote.textContent = 'Açıklamalar yazılıyor…'; if (btn) btn.disabled = true;
      capJob = api.splitCaptions(brand.id, post.id, { force }).then(x => {
        x.posts.forEach(np => { const o = r.posts.find(p => p.id === np.id); if (o) { o.data.caption = np.data.caption; o.data.hashtags = np.data.hashtags; } });
        capNote.textContent = x.written ? `${x.written} karenin açıklaması yazıldı; her kareyi açıp Açıklama sekmesinden düzenleyebilirsin.` : '';
        showCaps();
      }).catch(err => { capNote.textContent = 'Açıklamalar yazılamadı: ' + err.message; }).finally(() => { if (btn && btn.isConnected) btn.disabled = false; });
      return capJob;
    };
    showCaps();
    m.form.addEventListener('click', e => {
      const cp = e.target.closest('[data-sr-copy]');
      if (cp) { const p = r.posts.find(x => x.id === cp.dataset.srCopy); const txt = [String(p.data.caption || '').trim(), (p.data.hashtags || []).join(' ')].filter(Boolean).join('\n\n'); navigator.clipboard.writeText(txt).then(() => toast('Açıklama kopyalandı.', 'success'), () => toast('Kopyalanamadı.', 'error')); return; }
      if (e.target.closest('[data-sr-capgen]')) { if (confirm('Bütün karelerin açıklamaları yeniden yazılsın mı? Elle yaptığın düzeltmeler silinir.')) genCaps(true); }
    });
    if (aiReady && aiMayAutoRun(models.ov) && r.posts.some(p => !String(p.data.caption || '').trim())) genCaps(false);
    else if (aiReady && r.posts.some(p => !String(p.data.caption || '').trim())) capNote.textContent = 'Eksik açıklamaları yazdırmak için "Açıklamaları yeniden yaz" düğmesini kullan.';
    else if (!aiReady && r.posts.some(p => !String(p.data.caption || '').trim())) capNote.textContent = `Açıklamalar otomatik yazılmadı: ${aiOffText(models.ov)}`;
    // Kaydırmalı karelerde bütün sayfalar iner: 01-1, 01-2 …
    const blobs = async () => { const out = []; for (let i = 0; i < r.posts.length; i++) { const ss = r.posts[i].data.slides; for (let j = 0; j < ss.length; j++) out.push({ bl: await slideBlob(ss[j], cell), name: `${String(i + 1).padStart(2, '0')}${ss.length > 1 ? '-' + (j + 1) : ''}-${safeName(post.title)}.png` }); } return out; };
    r.posts.forEach((p, i) => { const c = m.form.querySelector(`[data-sr-c="${i}"]`); resolveImages(p.data.slides[0]).then(() => { if (c && c.isConnected) drawSlide(c, p.data.slides[0], cell); }); });
    // Her kare ayrı bir tasarımdır; kaydı da ayrı tutulur
    const logAll = kind => Promise.all(r.posts.map(p => api.recordExport(brand.id, p.id, { kind }))).catch(() => toast('Dosyalar hazır, ancak dışa aktarma kaydı yazılamadı.', 'info'));
    m.form.querySelector('[data-sr-png]').onclick = e => busy(e.currentTarget, async () => { (await blobs()).forEach(x => downloadBlob(x.bl, x.name)); await logAll('png'); }).catch(err => toast(err.message, 'error'));
    m.form.querySelector('[data-sr-zip]').onclick = e => busy(e.currentTarget, async () => {
      const files = []; const bl = await blobs();
      for (const x of bl) files.push({ name: x.name, bytes: new Uint8Array(await x.bl.arrayBuffer()) });
      downloadBlob(filesToZip(files), `${safeName(post.title)}.zip`);
      await logAll('zip');
    }).catch(err => toast(err.message, 'error'));
  }

  function exportGate() {
    const lock = brand.designLock || {};
    if (lock.policy === 'off') return true;
    const serious = checkDesign(data, brand, format(), lock).filter(i => i.level !== 'info');
    if (!serious.length) return true;
    if (lock.policy === 'block' && serious.some(i => i.level === 'error' || ['color', 'font', 'logo', 'mascot', 'size'].includes(i.code))) { toast(`${serious.length} sorun var; marka kuralları gereği dışa aktarılamıyor. Kontrol panelinden düzelt.`, 'error', 5000); openPanel('kontrol'); return false; }
    if (confirm(`${serious.length} uyarı var (taşma, okunurluk ya da marka kuralı). Yine de dışa aktarılsın mı?`)) return true;
    openPanel('kontrol'); return false;
  }
  // Otomatik kayıt: son değişiklikten 4 sn sonra sessizce kaydeder (Dosya menüsünden kapatılabilir)
  function autoSaveOn() { try { return localStorage.getItem('ium.autosave') !== '0'; } catch { return true; } }
  let autoT = null; let autoBusy = false;
  function scheduleAutoSave() {
    if (!autoSaveOn()) return;
    clearTimeout(autoT);
    autoT = setTimeout(async () => {
      if (!dirty || autoBusy || !view.isConnected || !$('#stage')) return;
      autoBusy = true;
      const sent = JSON.stringify(data);
      try {
        post = (await api.savePost(brand.id, post.id, { data: JSON.parse(sent) })).post;
        if (JSON.stringify(data) === sent) {
          dirty = false;
          const b = $('.ed-save'); if (b) b.textContent = 'Kaydet';
          const st = $('#ed-save-state'); if (st) st.textContent = `Otomatik kaydedildi ${new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
        } else scheduleAutoSave();
      } catch { /* bağlantı yoksa bir sonraki değişiklikte tekrar denenir */ } finally { autoBusy = false; }
    }, 4000);
  }
  // Aynı alanda art arda yapılan değişiklikler (yazı yazma, kaydırıcı sürükleme) tek adım sayılır
  let lastKey = ''; let lastAt = 0;
  function markDirty(fromHistory = false, key = '') {
    if (!fromHistory) {
      if (slide()) syncPh(slide());
      const now = JSON.stringify(data);
      if (now !== lastSnap) {
        const merge = key && key === lastKey && Date.now() - lastAt < 1200 && undoStack.length;
        if (!merge) { undoStack.push(lastSnap); if (undoStack.length > 100) undoStack.shift(); }
        redoStack.length = 0; lastSnap = now;
      }
      lastKey = key; lastAt = Date.now();
    }
    dirty = true;
    const b = $('.ed-save'); if (b) b.textContent = 'Kaydet •';
    const st = $('#ed-save-state'); if (st) st.textContent = 'Kaydedilmemiş değişiklik';
    scheduleAutoSave();
  }

  // Tasarım alanı ekrana sığar; yakınlaştırma bunun yüzdesidir
  function fit() {
    const c = $('#stage');
    const area = $('#ed-stage-area');
    if (!c || !area) return;
    const F = tileInfo() || format();
    const k = Math.min((area.clientWidth - 48) / F.w, (area.clientHeight - 72 - 64 - ($('#ed-tile-bar') ? $('#ed-tile-bar').offsetHeight + 8 : 0)) / F.h) * (zoom / 100);
    c.style.width = `${Math.max(120, Math.round(F.w * k))}px`;
    c.style.height = `${Math.max(120, Math.round(F.h * k))}px`;
  }

  // Fotoğraf yerindeki örnek çizim ve etiket kendi kutusuna bağlıdır: kutu taşınınca birlikte gider, silinince kalkar
  function syncPh(s) {
    const arts = s.layers.filter(l => l.type === 'vector' && l.name === 'Örnek çizim' && l.id.endsWith('i')); if (!arts.length) return;
    const gone = new Set();
    for (const a of arts) {
      const key = a.id.slice(0, -1); const box = s.layers.find(l => l.id === key); const tag = s.layers.find(l => l.id === key + 't' && /alanı$/.test(l.text || ''));
      if (!box) { gone.add(a.id); if (tag) gone.add(tag.id); continue; }
      const was = { x: a.x, y: a.y, w: a.w, h: a.h }; // çizim, kutunun son bilinen yerindedir
      if (tag && (was.x !== box.x || was.y !== box.y || was.w !== box.w || was.h !== box.h)) { tag.x = Math.round(tag.x + box.x + box.w / 2 - was.x - was.w / 2); tag.y = Math.round(tag.y + box.y + box.h / 2 - was.y - was.h / 2); }
      Object.assign(a, { x: box.x, y: box.y, w: box.w, h: box.h, rot: box.rot || 0 });
    }
    if (gone.size) s.layers = s.layers.filter(l => !gone.has(l.id));
  }

  async function redraw({ keepProps = false } = {}) {
    const s = slide(); syncPh(s);
    const t = tileInfo();
    // Tuval, görsel ve yazı tipleri yüklenmeden önce de boyutunu alır (yerleşim sıçramasın)
    const c0 = $('#stage');
    if (c0) { const F = t || format(); if (c0.width !== F.w || c0.height !== F.h) { c0.width = F.w; c0.height = F.h; } fit(); }
    await resolveImages(s);
    const c = $('#stage');
    if (!c) return;
    drawSlide(c, s, format(), { selectedId: crop ? null : multi || selected, skipId: crop && crop.id, handles: true, showHidden: true, guides, tile: t });
    drawCropView(c);
    fit();
    drawList();
    // Panelden çıkarken (change) panel yeniden çizilmez: aynı anda basılan düğmenin tıklaması kaybolmasın
    if (!keepProps) drawProps();
    if (panel === 'katmanlar' || panel === 'kontrol') drawPanelBody();
  }
  // Hızlı yeniden çizim; vektör öğenin rengi/boyutu değiştiyse yeni hâli yüklenince bir kez daha çizilir
  const quick = () => {
    drawCtxBar();
    const c = $('#stage'); if (!c) return;
    const s = slide(); syncPh(s); const t = tileInfo(); const opts = () => ({ selectedId: crop ? null : multi || selected, skipId: crop && crop.id, handles: true, showHidden: true, guides, tile: t });
    drawSlide(c, s, format(), opts()); drawCropView(c);
    if (s.layers.some(l => l.type === 'vector')) resolveImages(s).then(() => { const c2 = $('#stage'); if (c2 && slide() === s) { drawSlide(c2, s, format(), opts()); drawCropView(c2); } });
    // Kutu oranı değişen görselin akıllı odağı, sürükleme bitince bir kez hesaplanır
    else if (pendingFocus(s)) { clearTimeout(view._focusT); view._focusT = setTimeout(() => resolveImages(s).then(() => { const c2 = $('#stage'); if (c2 && slide() === s) { drawSlide(c2, s, format(), opts()); drawCropView(c2); } }), 180); }
  };

  function drawList() {
    const list = $('#slide-list');
    const pn = $('#ed-page-n'); if (pn) pn.textContent = `${current + 1} / ${data.slides.length}`;
    list.innerHTML = data.slides.map((s, i) => `<button type="button" class="slide-thumb ${i === current ? 'active' : ''}" data-slide="${i}" draggable="true" aria-label="Slayt ${i + 1}" aria-current="${i === current}" title="Sürükleyerek sırala · sağ tık: sayfa işlemleri"><canvas></canvas><span>${i + 1}</span></button>`).join('');
    // Sürükle-bırak ile sayfa sıralama; sağ tıkla sayfa menüsü
    list.ondragstart = e => { const b = e.target.closest('[data-slide]'); if (!b) return; e.dataTransfer.setData('text/x-slide', b.dataset.slide); e.dataTransfer.effectAllowed = 'move'; };
    list.ondragover = e => { if (e.target.closest('[data-slide]')) { e.preventDefault(); list.querySelectorAll('.drop-to').forEach(x => x.classList.remove('drop-to')); e.target.closest('[data-slide]').classList.add('drop-to'); } };
    list.ondragleave = () => list.querySelectorAll('.drop-to').forEach(x => x.classList.remove('drop-to'));
    list.ondrop = e => {
      const b = e.target.closest('[data-slide]'); const from = Number(e.dataTransfer.getData('text/x-slide'));
      list.querySelectorAll('.drop-to').forEach(x => x.classList.remove('drop-to'));
      if (!b || !Number.isInteger(from)) return; e.preventDefault();
      const to = Number(b.dataset.slide); if (to === from) return;
      const [m] = data.slides.splice(from, 1); data.slides.splice(to, 0, m); current = to; setSelected(null); multi = null; markDirty(); shell();
    };
    list.oncontextmenu = e => {
      const b = e.target.closest('[data-slide]'); if (!b) return; e.preventDefault();
      view._ctxPage = Number(b.dataset.slide);
      ctxMenu(e.clientX, e.clientY, [['pg-dup', 'Sayfayı çoğalt'], ['pg-copy', 'Sayfayı kopyala'], ['pg-paste', 'Sayfayı yapıştır (sonrasına)', '', !pageClip], '-', ['pg-left', 'Sola taşı', '', view._ctxPage === 0], ['pg-right', 'Sağa taşı', '', view._ctxPage === data.slides.length - 1], '-', ['pg-del', 'Sayfayı sil', '', data.slides.length <= 1]]);
    };
    list.querySelectorAll('canvas').forEach((c, i) => resolveImages(data.slides[i]).then(() => drawSlide(c, data.slides[i], format())));
  }

  // Seçim değişince sağ panel açılır/kapanır (yerleşim değişir, tasarım alanı yeniden sığdırılır)
  // Seçim anındaki hâl: aynı öğenin öbür sayfalardaki eşleri (aynı yazı, aynı görsel, aynı yerdeki şekil) buna göre
  // bulunur. Öğe değişince araç çubuğunda "Diğer sayfalara da uygula" çıkar.
  let selSnap = null;
  const twinOf = (sl, ref) => sl.layers.find(o => o.type === ref.type && (ref.type === 'text'
    ? String(o.text || '').trim() === String(ref.text || '').trim()
    : ref.type === 'image' ? (o.src === ref.src || Boolean(ref.assetId && o.assetId === ref.assetId))
      : ((o.shape || '') === (ref.shape || '') && Math.abs(o.x - ref.x) < 60 && Math.abs(o.y - ref.y) < 60)));
  const twinChanged = l => {
    if (data.slides.length < 2 || !selSnap || selSnap.id !== l.id || l._editing) return false;
    if (JSON.stringify(l) === JSON.stringify(selSnap)) return false;
    return data.slides.some((sl, i) => i !== current && twinOf(sl, selSnap));
  };
  // Elle kırpma: görsele çift tıkla ya da Kırp. st = { id, f: çerçeve, r: görselin yeri, img, flip, ratio }
  let crop = null;
  const cropHs = c => Math.max(16, Math.round(c.width / 50));
  function drawCropView(c) {
    if (!crop) return;
    const ctx = c.getContext('2d'); const F = format();
    drawCrop(ctx, crop, F.w, F.h, cropHs(c));
  }
  async function startCrop(l) {
    if (!l || l.type !== 'image' || l.locked) return;
    await resolveImages(slide());
    const r = imageRect(l);
    if (!r) return toast('Görsel henüz yüklenmedi; bir saniye sonra yeniden dene.', 'info');
    if (selected !== l.id) setSelected(l.id);
    crop = { id: l.id, page: slide(), f: visiblePart(l, r), r: { x: r.x, y: r.y, w: r.w, h: r.h }, img: r.img, flip: Boolean(l.flipX), ratio: 0 };
    crop.c0 = { x: l.x + l.w / 2, y: l.y + l.h / 2 }; crop.first = JSON.stringify([crop.f, crop.r]);
    const c = $('#stage'); if (c) c.focus();
    quick();
  }
  function endCrop(save) {
    if (!crop) return;
    const st = crop; crop = null;
    const l = st.page.layers.find(x => x.id === st.id);
    if (save && l && JSON.stringify([st.f, st.r]) !== st.first) {
      const f = { ...st.f };
      applyCrop(l, f, st.r);
      // Döndürülmüş görsel: çerçevenin ortası, dönüş açısına göre taşınır (görsel yerinden oynamaz)
      if (l.rot) { const a = l.rot * Math.PI / 180; const dx = f.x + f.w / 2 - st.c0.x; const dy = f.y + f.h / 2 - st.c0.y; l.x = Math.round(st.c0.x + dx * Math.cos(a) - dy * Math.sin(a) - l.w / 2); l.y = Math.round(st.c0.y + dx * Math.sin(a) + dy * Math.cos(a) - l.h / 2); }
      markDirty();
    }
    redraw();
  }
  let pageSel = false; // boş tuvale tıklandı: araç çubuğunda sayfanın zemin rengi çıkar
  function setSelected(id) {
    if (crop && crop.id !== id) endCrop(true);
    pageSel = false;
    if (!id) selSnap = null;
    else if (!selSnap || selSnap.id !== id) { const sl0 = slide().layers.find(x => x.id === id); selSnap = sl0 ? JSON.parse(JSON.stringify(sl0)) : null; }
    selected = id;
    if (id) multi = null;
    $('.ed-body').classList.toggle('has-props', Boolean(id));
    $('#layer-panel').hidden = !id;
  }

  let replaceTarget = null;
  // Yer tutucunun yerine görsel koyar (aynı kutu, aynı köşe); etiketi ve simgesi kalkar
  const fillPh = (sl, ph, a) => {
    const s = ph.shape;
    const img = Object.assign({ id: uid(), type: 'image', src: a.url, assetId: a.id, x: s.x, y: s.y, w: s.w, h: s.h, fit: 'cover' }, s.shape === 'circle' ? { circle: true } : { radius: s.radius || 0 }, a.category === 'mascot' ? { role: 'mascot' } : {});
    sl.layers.splice(sl.layers.indexOf(s), 1, img);
    sl.layers = sl.layers.filter(x => x !== ph.label && x.id !== s.id + 'i');
    return img;
  };
  // Tasarımdaki bütün fotoğraf yer tutucuları ("Görsel alanı")
  const photoPhs = () => data.slides.flatMap(sl => sl.layers.filter(l => l.type === 'shape').map(l => { const label = sl.layers.find(x => x.id === l.id + 't' && x.type === 'text' && x.text === 'Görsel alanı'); return label ? { sl, shape: l, label } : null; }).filter(Boolean));
  // Stoktan doldur: konuya göre aranır, her alana oranı en uygun fotoğraf konur (fotoğraflar markanın kütüphanesine iner)
  function fillFromStock() {
    const list = photoPhs();
    if (!list.length) return toast('Bu tasarımda doldurulacak görsel alanı yok.', 'info');
    openModal({ title: 'Görsel alanlarını stok fotoğrafla doldur', submitLabel: `${list.length} alanı doldur`,
      body: `<p class="small muted mb-3">Yazdığın konuda Pexels / Pixabay'de aranır; ${list.length} fotoğraf markanın kütüphanesine iner ve alanlara yerleşir. Beğenmediğini seçip "Değiştir" ile değiştirebilirsin.</p><div class="field"><label for="fs-q">Ne fotoğrafı?</label><input class="input" id="fs-q" name="q" required maxlength="100" value="${esc(brand.sector || '')}" placeholder="Ör. zeytin, kahve, ofis, doğa"></div>`,
      onSubmit: async fd => {
        const st = await api.stockStatus();
        if (!st.providers.some(p => p.connected)) throw new Error('Önce Ayarlar → Stok fotoğraf bağlantıları bölümünden Pexels ya da Pixabay anahtarını gir.');
        const r = await api.stockPhotos(String(fd.get('q')).trim());
        if (!r.items.length) throw new Error('Bu konuda fotoğraf bulunamadı; başka bir kelime dene.');
        const pool = r.items.slice(0, Math.max(12, list.length * 2)); const used = new Set(); let n = 0;
        for (const ph of list) {
          const want = ph.shape.w / ph.shape.h;
          const cand = pool.filter(it => !used.has(it.provider + it.id)).sort((x, y) => Math.abs(Math.log((x.w / x.h) / want)) - Math.abs(Math.log((y.w / y.h) / want)))[0];
          if (!cand) break;
          used.add(cand.provider + cand.id);
          try { const { asset } = await api.stockImportPhoto(brand.id, cand.provider, cand.id); fillPh(ph.sl, ph, asset); n++; } catch (err) { if (!n) throw err; break; }
        }
        assetCache = null; setSelected(null); markDirty(); drawList(); redraw();
        toast(n === list.length ? `${n} görsel alanı dolduruldu. Geri almak için Ctrl+Z.` : `${n} / ${list.length} alan dolduruldu; kalanlar için farklı bir kelimeyle yeniden dene.`, 'success', 4000);
      } });
  }
  // Şablondaki yer tutucu: gri kutu ve üstündeki "… alanı" etiketi (etiketin kimliği kutununki + 't')
  const phOf = l => {
    if (!l) return null; const ls = slide().layers;
    if (l.type === 'shape') { const label = ls.find(x => x.id === l.id + 't' && x.type === 'text' && /alanı$/.test(x.text || '')); return label ? { shape: l, label } : null; }
    if (l.type === 'text' && /alanı$/.test(l.text || '') && l.id.endsWith('t')) { const shape = ls.find(x => x.type === 'shape' && x.id + 't' === l.id); return shape ? { shape, label: l } : null; }
    return null;
  };
  // Seçili öğenin üstündeki araç çubuğu (Canva benzeri): hızlı yazı boyutu, kalın, büyük harf, hizalama, renk, çevir, saydamlık, konum, çoğalt, kilitle, sil
  // Araç çubuğu tek satıra sığmıyorsa simgeli düğmelerin yazısı gizlenir (ipucu kalır); böylece tuvalin üstüne taşmaz
  function fitCtxBar(bar) {
    bar.classList.remove('tight'); if (!bar.hidden && bar.offsetHeight > 52) bar.classList.add('tight');
    // Yan panel açılıp kapanınca alan değişir: yeniden ölçülür
    if (!bar._ro && window.ResizeObserver && bar.parentElement) { bar._ro = new ResizeObserver(() => fitCtxBar(bar)); bar._ro.observe(bar.parentElement); }
  }
  function drawCtxBar() { drawCtxBar0(); const bar = $('#ed-ctxbar'); if (bar) fitCtxBar(bar); }
  function drawCtxBar0() {
    const bar = $('#ed-ctxbar'); if (!bar) return;
    const l = layer(); const many = multi && multi.length > 1;
    if (crop) {
      const z = Math.round(zoomOf(crop.r, crop.f) * 100); const cur = $('#crop-zoom');
      if (cur) { if (document.activeElement !== cur) cur.value = z; $('#crop-zoom-val').textContent = `%${z}`; return; }
      const rb = (v, label) => { const on = v === '0' ? !crop.ratio : Math.abs(crop.ratio - (v === 'o' ? crop.r.w / crop.r.h : Number(v))) < 0.001; return `<button type="button" class="cb-btn ${on ? 'is-on' : ''}" data-cb="crop-r${v}"><span>${label}</span></button>`; };
      bar.hidden = false;
      bar.innerHTML = `<span class="cb-label">Kırp</span>${rb('0', 'Serbest')}${rb('o', 'Asıl oran')}${rb('1', '1:1')}${rb('0.8', '4:5')}${rb('0.5625', '9:16')}<label class="cb-crop-zoom">Yakınlık <input type="range" id="crop-zoom" min="100" max="${MAX_CROP_ZOOM * 100}" step="1" value="${z}"><span id="crop-zoom-val">%${z}</span></label><button type="button" class="cb-btn" data-cb="crop-no"><span>Vazgeç</span></button><button type="button" class="cb-btn is-on" data-cb="crop-ok"><span>Tamam</span></button>`;
      $('#crop-zoom').addEventListener('input', e => { e.stopPropagation(); if (!crop) return; crop.r = zoomImage(crop.r, crop.f, e.target.value / 100); quick(); });
      return;
    }
    if (!l && !many && !pageSel) { bar.hidden = true; bar.innerHTML = ''; return; }
    const b = (k, ic, label, extra = '') => `<button type="button" class="cb-btn" data-cb="${k}" ${extra}>${ic ? icon(ic) : ''}<span>${label}</span></button>`;
    if (!l && !many) {
      const sl = slide(); const g = sl.bgGradient;
      bar.hidden = false;
      bar.innerHTML = `<span class="cb-label">Sayfa ${current + 1}</span><button type="button" class="cb-btn cb-color" data-cp-bg title="Zemin rengini değiştir" aria-label="Zemin rengi"><span class="cp-ring"><span class="cp-trigger-sw" style="background:${g ? gradCss(g) : esc(sl.bg || '#ffffff')}"></span></span><span>Zemin rengi</span><span class="sr-only">${g ? 'Gradyan' : esc(String(sl.bg || '').toUpperCase())}</span></button>${photoPhs().length ? b('ph-stock', 'search', `Görselleri doldur (${photoPhs().length})`, 'data-cb-apply title="Görsel alanlarını stok fotoğrafla doldur"') : ''}${b('bg-panel', 'image', 'Görsel / gradyan', 'title="Zemin panelini aç: görsel, gradyan, hazır zeminler"')}`;
      return;
    }
    const sep = '<span class="cb-sep" aria-hidden="true"></span>';
    const colorable = l && ['text', 'shape', 'qr'].includes(l.type) || (l && l.type === 'vector' && l.recolor);
    const alignLabel = l && l.align === 'center' ? 'Orta' : l && l.align === 'right' ? 'Sağ' : 'Sol';
    bar.hidden = false;
    bar.innerHTML = many ? [b('arrange', 'layers', 'Konumlandır'), b('group', 'group', 'Grupla'), sep, b('dup', 'copy', 'Çoğalt'), b('del', 'trash', 'Sil', 'class="cb-btn cb-danger"')].join('')
      : [phOf(l) ? b('ph-fill', 'image', 'Görsel ekle', 'data-cb-apply title="Bu alana kendi görselini koy"') + b('ph-stock', 'search', 'Stoktan doldur', 'title="Bütün görsel alanlarını stok fotoğrafla doldur"') + sep : '',
        twinChanged(l) ? b('apply-all', 'grid', 'Diğer sayfalara da uygula', 'data-cb-apply title="Bu öğe öbür sayfalarda da var: yaptığın değişiklik hepsine işlenir"') + sep : '',
        aiReady && l.type === 'text' ? b('ai', 'sparkle', "AI'ya sor") : '',
        l.type === 'text' ? b('edit', 'edit', 'Metni yaz') : b('edit', 'edit', 'Düzenle'),
        l.type === 'text' ? `<span class="cb-size-grp" title="Yazı boyutu"><button type="button" data-cb="size-" aria-label="Yazıyı küçült">−</button><span class="cb-size-val">${Math.round(l.size)}</span><button type="button" data-cb="size+" aria-label="Yazıyı büyüt">+</button></span>` : '',
        l.type === 'text' ? `<button type="button" class="cb-btn ${(l.weight || 700) >= 700 ? 'is-on' : ''}" data-cb="bold" title="Kalın"><b>B</b></button>` : '',
        l.type === 'text' ? `<button type="button" class="cb-btn ${l.italic ? 'is-on' : ''}" data-cb="italic" title="İtalik"><i>I</i></button>` : '',
        l.type === 'text' ? `<button type="button" class="cb-btn ${l.underline ? 'is-on' : ''}" data-cb="underline" title="Altı çizili"><u>U</u></button>` : '',
        l.type === 'text' ? `<button type="button" class="cb-btn ${l.strike ? 'is-on' : ''}" data-cb="strike" title="Üstü çizili"><s>S</s></button>` : '',
        l.type === 'text' ? `<button type="button" class="cb-btn ${l.upper ? 'is-on' : ''}" data-cb="upper" title="Büyük harf"><span>AA</span></button>` : '',
        l.type === 'text' ? b('align', '', alignLabel, 'title="Hizalama (Sol / Orta / Sağ)"') : '',
        l.type === 'image' ? b('crop', 'grid', 'Kırp', 'title="Kırp (görsele çift tıkla)"') : '',
        ['image', 'vector'].includes(l.type) ? b('replace', 'refresh', 'Değiştir') : '',
        colorable ? `<button type="button" class="cb-btn cb-color" data-cp="color" title="Renk" aria-label="Renk"><span class="cp-ring"><span class="cp-trigger-sw" style="background:${l.gradient ? gradCss(l.gradient) : esc(l.color || '#000000')}"></span></span><span class="sr-only">${esc(String(l.color || '').toUpperCase())}</span></button>` : '',
        ['image', 'vector'].includes(l.type) ? b('flip', 'refresh', 'Çevir') : '',
        b('opacity', 'eye', 'Saydamlık'), b('arrange', 'layers', 'Konumlandır'), sep,
        b('dup', 'copy', ''), b('lock', l.locked ? 'lock' : 'unlock', ''), b('del', 'trash', '', 'class="cb-btn cb-danger"')].join('');
    bar.querySelectorAll('.cb-btn').forEach(x => { if (!x.title) x.title = { dup: 'Çoğalt (Ctrl+D)', lock: l && l.locked ? 'Kilidi aç' : 'Kilitle', del: 'Sil (Delete)' }[x.dataset.cb] || x.textContent.trim(); if (!x.getAttribute('aria-label')) x.setAttribute('aria-label', x.title); });
  }
  function ctxBarAction(k, btn) {
    const l = layer();
    if (k === 'crop') return startCrop(l);
    if (k === 'crop-ok') return endCrop(true);
    if (k === 'crop-no') return endCrop(false);
    if (k.startsWith('crop-r')) {
      if (!crop) return;
      const v = k.slice(6); crop.ratio = v === '0' ? 0 : v === 'o' ? crop.r.w / crop.r.h : Number(v);
      if (crop.ratio) crop.f = ratioFrame(crop.f, crop.r, crop.ratio);
      $('#ed-ctxbar').innerHTML = ''; return quick();
    }
    if (k === 'ai') { aiScope = 'sel'; view._aiMore = true; if (panel !== 'ai') openPanel('ai'); else { const dm = $('#ai-more'); if (dm) dm.open = true; } return; }
    if (k === 'edit') {
      if (l && l.type === 'text' && !l.locked) return startInlineEdit(l);
      const t = $('#lp-text'); if (t) { t.focus(); t.select(); } else { const p = $('#layer-panel'); if (p) p.scrollIntoView({ block: 'nearest' }); }
      return;
    }
    if (k === 'size-' && l && l.type === 'text') { l.size = Math.max(10, Math.round(l.size - 4)); markDirty(false, `${l.id}:size`); return redraw({ keepProps: false }); }
    if (k === 'size+' && l && l.type === 'text') { l.size = Math.min(300, Math.round(l.size + 4)); markDirty(false, `${l.id}:size`); return redraw({ keepProps: false }); }
    if (k === 'bold' && l && l.type === 'text') { l.weight = (l.weight || 700) >= 700 ? 400 : 800; markDirty(); return redraw({ keepProps: false }); }
    if (k === 'bg-panel') return openPanel('zemin');
    if (k === 'ph-stock') return fillFromStock();
    if (k === 'ph-fill' && l) { replaceTarget = l.id; if (panel !== 'yuklemeler') openPanel('yuklemeler'); return toast('Yüklemelerden bir görsele tıkla; bu alana yerleşir.', 'info', 3500); }
    if (k === 'apply-all' && l) return applyAll();
    if (['italic', 'underline', 'strike'].includes(k) && l && l.type === 'text') { if (l[k]) delete l[k]; else l[k] = true; markDirty(); return redraw({ keepProps: false }); }
    if (k === 'upper' && l && l.type === 'text') { l.upper = !l.upper; markDirty(); return redraw({ keepProps: false }); }
    if (k === 'align' && l && l.type === 'text') { const ord = ['left', 'center', 'right']; l.align = ord[(ord.indexOf(l.align || 'left') + 1) % 3]; markDirty(); return redraw({ keepProps: false }); }
    if (k === 'replace' && l) {
      replaceTarget = l.id;
      const want = l.type === 'vector' ? 'ogeler' : 'yuklemeler';
      if (panel !== want) openPanel(want);
      return toast(l.type === 'vector' ? 'Öğeler panelinden yeni öğeye tıkla; seçili öğenin yerine geçer.' : 'Yüklemelerden bir görsele tıkla; seçili görselin yerine geçer.', 'info', 3500);
    }
    if (k === 'flip' && l) { l.flipX = !l.flipX; markDirty(); return redraw(); }
    if (k === 'opacity' && l) {
      document.querySelectorAll('.cb-pop').forEach(x => x.remove());
      const pop = document.createElement('div'); pop.className = 'cb-pop';
      pop.innerHTML = `<label class="small">Saydamlık <b data-op-v>${l.opacity != null ? l.opacity : 100}%</b><input type="range" min="0" max="100" step="5" value="${l.opacity != null ? l.opacity : 100}" aria-label="Saydamlık"></label>`;
      btn.parentElement.appendChild(pop); pop.style.left = `${btn.offsetLeft}px`;
      pop.querySelector('input').addEventListener('input', e => { l.opacity = Number(e.target.value); pop.querySelector('[data-op-v]').textContent = `${l.opacity}%`; markDirty(false, `${l.id}:opacity`); quick(); });
      const close = ev => { if (!pop.contains(ev.target) && ev.target !== btn) { pop.remove(); document.removeEventListener('mousedown', close, true); } };
      setTimeout(() => document.addEventListener('mousedown', close, true), 0);
      return;
    }
    if (k === 'arrange') { const r = btn.getBoundingClientRect(); return layerMenu(r.left, r.bottom + 4); }
    if (['dup', 'lock', 'del', 'group'].includes(k)) { runCtx(k); return drawCtxBar(); }
  }
  function drawProps() {
    drawCtxBar();
    const p = $('#layer-panel');
    const l = layer();
    if (!l) { p.innerHTML = ''; return; }
    if (l.type === 'image' && l.role === 'mascot') setTimeout(fillPoses, 0);
    const range = (key, label, value, min, max, step, unit = '') => `<div class="field"><label for="lp-${key}">${label}: <span data-val="${key}">${value}${unit}</span></label><input type="range" id="lp-${key}" min="${min}" max="${max}" step="${step}" data-prop="${key}" data-unit="${unit}" value="${value}"></div>`;
    // Hızlı renkler + seçili rengi gösteren ayrı düğme (açınca renk seçici; şekilde gradyan da)
    const swatches = (key, value) => { const g = key === 'color' && l.type === 'shape' && l.gradient; return `<div class="swatch-row">${palette.map(c => `<button type="button" class="swatch-btn ${!g && String(c).toLowerCase() === String(value).toLowerCase() ? 'on' : ''}" style="background:${esc(c)}" data-swatch="${key}" data-color="${esc(c)}" aria-label="${esc(c)}" title="${esc(c)}"></button>`).join('')}<button type="button" class="cp-trigger" data-cp="${key}" title="Renk seçici"><span class="cp-trigger-sw" style="background:${g ? gradCss(g) : esc(value)}"></span><span>${g ? 'Gradyan' : esc(String(value).toUpperCase())}</span></button></div>`; };
    p.innerHTML = `${data.slides.length > 1 || format().cols ? `<button type="button" class="btn btn-sm w-full mb-3" data-apply-all title="${l.type === 'text' ? 'Yazı stili (font, boyut, renk, hizalama, konum) aynı roldeki yazılara uygulanır; yazının kendisi değişmez' : 'Aynı görsel/şekil öbür slaytlarda da bu hâle gelir; olmayan slayta eklenir'}">${icon('grid')}${format().cols ? 'Tüm karelere uygula' : 'Tüm slaytlara uygula'}</button>` : ''}<div class="ed-props-head"><h3>${l.type === 'text' ? 'Metin' : l.type === 'image' ? 'Görsel' : l.type === 'vector' ? 'Öğe' : l.type === 'qr' ? 'QR kod' : ({ circle: 'Daire', triangle: 'Üçgen', star: 'Yıldız', arrow: 'Ok' })[l.shape] || 'Şekil'}</h3>
      <div class="row"><button type="button" class="btn btn-sm icon-btn btn-ghost" data-order="-1" aria-label="Geri gönder" title="Geri gönder">${icon('chevronLeft')}</button><button type="button" class="btn btn-sm icon-btn btn-ghost" data-order="1" aria-label="Öne getir" title="Öne getir">${icon('chevronRight')}</button><button type="button" class="btn btn-sm icon-btn btn-ghost" data-layer-dup aria-label="Çoğalt" title="Çoğalt">${icon('plus')}</button><button type="button" class="btn btn-sm icon-btn btn-ghost" data-layer-del aria-label="Katmanı sil" title="Sil">${icon('trash')}</button><button type="button" class="btn btn-sm icon-btn btn-ghost" data-deselect aria-label="Kapat" title="Kapat">${icon('x')}</button></div></div>
      <div class="stack-sm">
      ${l.type === 'text' ? `
        <div class="field"><label for="lp-text">Yazı</label><textarea class="textarea" id="lp-text" data-prop="text" rows="3" maxlength="1000">${esc(l.text)}</textarea></div>
        <div class="field sel-style"><span class="field-label" title="Yukarıdaki kutuda bir kelimeyi ya da bölümü seç, sonra buradan biçim ver. Yalnız seçtiğin kısım değişir.">Seçili kısım <span class="xsmall muted">· kelimeyi seç, biçim ver</span></span><div class="swatch-row"><button type="button" class="btn btn-sm sel-b" data-sel-style="bold" title="Seçili kısmı kalın yap" aria-label="Kalın"><b>K</b></button><button type="button" class="btn btn-sm sel-b" data-sel-style="italic" title="Seçili kısmı italik yap" aria-label="İtalik"><i>İ</i></button><button type="button" class="btn btn-sm sel-b" data-sel-style="underline" title="Seçili kısmın altını çiz" aria-label="Altı çizili"><u>A</u></button>${palette.slice(0, 6).map(c => `<button type="button" class="swatch-btn" data-sel-style="color" data-color="${esc(c)}" style="background:${esc(c)}" title="Seçili kısmı bu renge boya" aria-label="Renk ${esc(c)}"></button>`).join('')}<input type="color" data-sel-color aria-label="Seçili kısım için özel renk" title="Özel renk" value="${esc(brand.colors.primary || '#5b55e6')}"><button type="button" class="btn btn-sm btn-ghost" data-sel-style="clear" title="Seçili kısmın biçimini kaldır">Temizle</button></div></div>
        <details class="ed-fx ed-tplset" ${view._tplSetOpen ? 'open' : ''}><summary>Şablon ayarları <span class="xsmall muted">· ${esc((TEXT_ROLES.find(r => r[0] === (l.role || 'text')) || ['', 'Sabit yazı'])[1])}</span></summary><div class="stack-sm mt-2">
        <div class="form-grid tpl-field">
          <div class="field"><label for="lp-role">Şablon alanı</label><select class="select" id="lp-role" data-prop="role">${TEXT_ROLES.map(([k, v]) => `<option value="${k}" ${(l.field && !TEXT_ROLES.some(r => r[0] === l.role && r[0] !== 'text' && r[0] !== 'custom') ? 'custom' : (l.role || 'text')) === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <div class="field"><label for="lp-maxh">Kutu yüksekliği</label><input class="input" id="lp-maxh" type="number" min="0" max="4000" data-prop="maxH" value="${l.maxH || 0}" title="0 = sınırsız. Doluysa uzun yazı bu yüksekliğe sığana kadar küçülür."></div>
        </div>
        ${l.role === 'custom' || (l.field && l.role === 'text') ? `<div class="field"><label for="lp-field">Alan kimliği</label><input class="input" id="lp-field" data-field-name value="${esc(l.field || '')}" maxlength="30" placeholder="Ör. FIYAT, TARIH, SEHIR" title="Büyük harf, rakam ve alt çizgi. Aynı kimlik başka kutularda da varsa hepsi aynı değerle dolar."></div>` : ''}
        ${l.role && l.role !== 'text' ? `<label class="chip-check"><input type="checkbox" data-flag="fixed" ${l.fixed ? 'checked' : ''}><span>Sabit: yapay zekâ bu alanı değiştirmesin</span></label>` : ''}
        <p class="xsmall muted">Bu tasarımı şablon olarak kaydedince, post üretirken yalnızca işaretli ve sabit olmayan alanlar yeni içerikle dolar; yerleşim, renkler ve diğer öğeler aynen kalır.</p>
        </div></details>
        <div class="form-grid">
          <div class="field"><label for="lp-font">Font</label>${fontPickerHtml({ id: 'lp-font', value: l.font, fonts: fontList, attr: 'data-prop="font"' })}</div>
          <div class="field"><label for="lp-weight">Kalınlık</label><select class="select" id="lp-weight" data-prop="weight">${[400, 500, 600, 700, 800, 900].map(w => `<option value="${w}" ${w === l.weight ? 'selected' : ''}>${w}</option>`).join('')}</select></div>
          <div class="field"><label for="lp-size">Boyut</label><input class="input" id="lp-size" type="number" min="10" max="300" data-prop="size" value="${l.size}"></div>
          <div class="field"><label for="lp-w">Genişlik</label><input class="input" id="lp-w" type="number" min="40" max="2000" data-prop="w" value="${l.w}"></div>
        </div>
        <div class="field"><span class="field-label">Hizalama</span><div class="seg">${[['left', 'Sol'], ['center', 'Orta'], ['right', 'Sağ']].map(([k, v]) => `<button type="button" data-align="${k}" class="${l.align === k ? 'active' : ''}">${v}</button>`).join('')}</div></div>
        <div class="field"><span class="field-label">Renk</span>${swatches('color', l.color)}</div>
        <div class="field"><span class="field-label">Vurgu rengi <span class="xsmall muted">(kelimeyi *yıldız* içine al)</span></span>${swatches('highlight', l.highlight || brand.colors.primary || '#5b55e6')}</div>
        <details class="ed-fx" ${l.lineHeight || l.letterSpacing || l.upper || l.shadow || l.strokeW || l.bgColor ? 'open' : ''}><summary>Yazı efektleri</summary><div class="stack-sm mt-2">
          ${range('lineHeight', 'Satır aralığı', l.lineHeight || 1.2, 0.8, 2.5, 0.05)}
          ${range('letterSpacing', 'Harf aralığı', l.letterSpacing || 0, -5, 30, 1, 'px')}
          <label class="chip-check"><input type="checkbox" data-flag="upper" ${l.upper ? 'checked' : ''}><span>HEPSİ BÜYÜK HARF</span></label>
          ${range('shadow', 'Gölge', l.shadow || 0, 0, 60, 1)}
          ${l.shadow ? `<div class="field"><span class="field-label">Gölge rengi</span>${swatches('shadowColor', l.shadowColor || '#000000')}</div>` : ''}
          ${range('strokeW', 'Dış çizgi', l.strokeW || 0, 0, 20, 1, 'px')}
          ${l.strokeW ? `<div class="field"><span class="field-label">Çizgi rengi</span>${swatches('strokeColor', l.strokeColor || '#000000')}</div>` : ''}
          <label class="chip-check"><input type="checkbox" data-flag="bgBox" ${l.bgColor ? 'checked' : ''}><span>Yazının arkasına kutu</span></label>
          ${l.bgColor ? `<div class="field"><span class="field-label">Kutu rengi</span>${swatches('bgColor', l.bgColor)}</div>${range('bgPad', 'Kutu boşluğu', l.bgPad != null ? l.bgPad : 20, 0, 80, 1, 'px')}${range('bgRadius', 'Kutu köşesi', l.bgRadius || 0, 0, 80, 1, 'px')}` : ''}
        </div></details>`
      : l.type === 'qr' ? `
        <div class="field"><label for="lp-qr">Link ya da metin</label><textarea class="textarea" id="lp-qr" data-prop="text" rows="2" maxlength="200">${esc(l.text)}</textarea></div>
        <div class="field"><label for="lp-qw">Boyut</label><input class="input" id="lp-qw" type="number" min="80" max="2000" data-prop="w" value="${l.w}"></div>
        <div class="field"><span class="field-label">Renk (koyu renk seç; zemin her zaman beyaz kalır)</span>${swatches('color', l.color || '#000000')}</div>
        <p class="xsmall muted">Paylaşmadan önce telefon kamerasıyla okutup dene.</p>`
      : l.type === 'vector' ? `
        <div class="form-grid"><div class="field"><label for="lp-vw">Genişlik</label><input class="input" id="lp-vw" type="number" min="4" max="4000" data-prop="w" value="${l.w}"></div>
          <div class="field"><label for="lp-vh">Yükseklik</label><input class="input" id="lp-vh" type="number" min="4" max="4000" data-prop="h" value="${l.h}"></div></div>
        ${l.recolor ? `<div class="field"><span class="field-label">Renk</span>${swatches('color', l.color || '#1b1f3b')}</div>` : '<p class="xsmall muted">Çok renkli öğe: renkleri değiştirilemez, vektör olarak kalır.</p>'}
        <label class="chip-check"><input type="checkbox" data-flag="stretch" ${l.fit === 'stretch' ? 'checked' : ''}><span>Serbest esnet (oranı koruma)</span></label>
        <label class="chip-check"><input type="checkbox" data-flag="flipX" ${l.flipX ? 'checked' : ''}><span>Aynala</span></label>
        <p class="xsmall muted">Kenar tutamaçları genişliği ya da yüksekliği tek başına değiştirir; köşe tutamaçları oranı korur (Shift ile serbest).</p>`
      : l.type === 'image' ? `
        <div class="form-grid"><div class="field"><label for="lp-iw">Genişlik</label><input class="input" id="lp-iw" type="number" min="10" max="4000" data-prop="w" value="${l.w}"></div>
          <div class="field"><label for="lp-ih">Yükseklik</label><input class="input" id="lp-ih" type="number" min="10" max="4000" data-prop="h" value="${l.h}"></div></div>
        <details class="ed-fx" open><summary>Görsel ayarları</summary><div class="stack-sm mt-2">
          <label class="chip-check"><input type="checkbox" data-flag="fit" ${l.fit === 'cover' ? 'checked' : ''}><span>Kutuyu doldur (taşanı kırp)</span></label>
          <label class="chip-check" title="Kırparken görselin ortasını değil en ilgi çekici bölgesini (kişiler, sahne) kutuya getirir"><input type="checkbox" data-flag="smartCrop" ${l.smartCrop !== false ? 'checked' : ''}><span>Akıllı kırpma</span></label>
          ${range('radius', 'Köşe yuvarlaklığı', l.radius || 0, 0, Math.round(Math.min(l.w, l.h) / 2), 1, 'px')}
          <div class="row"><label class="chip-check"><input type="checkbox" data-flag="circle" ${l.circle ? 'checked' : ''}><span>Daire</span></label><label class="chip-check"><input type="checkbox" data-flag="flipX" ${l.flipX ? 'checked' : ''}><span>Aynala</span></label></div>
          ${range('brightness', 'Parlaklık', l.brightness != null ? l.brightness : 100, 0, 200, 5, '%')}
          ${range('contrast', 'Kontrast', l.contrast != null ? l.contrast : 100, 0, 200, 5, '%')}
          ${range('saturate', 'Doygunluk', l.saturate != null ? l.saturate : 100, 0, 200, 5, '%')}
          ${range('grayscale', 'Siyah-beyaz', l.grayscale || 0, 0, 100, 5, '%')}
          ${range('blur', 'Bulanıklık', l.blur || 0, 0, 20, 1, 'px')}
          ${range('shadow', 'Gölge', l.shadow || 0, 0, 60, 1)}
          <button type="button" class="btn btn-sm btn-ghost" data-fx-reset>Ayarları sıfırla</button>
        </div></details>
        ${l.role === 'mascot' ? `<div class="field"><span class="field-label">Maskot pozu</span><div class="pose-grid" id="lp-poses"><span class="xsmall muted">Pozlar yükleniyor…</span></div></div>
          <div class="stack-sm">${data.slides.length > 1 ? `<button type="button" class="btn btn-sm" data-mascot-all>${icon('grid')}Bu konumu bütün sayfalarda kullan</button>` : ''}
          <label class="chip-check"><input type="checkbox" data-flag="pin" ${l.pin ? 'checked' : ''}><span>Yeni sayfalarda aynı yerde tekrarla</span></label></div>` : ''}
        <div class="field"><label for="lp-irole">Şablonda bu görsel</label><select class="select" id="lp-irole" data-prop="role">${IMAGE_ROLES.map(([k, v]) => `<option value="${k}" ${(l.role || '') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="row"><button type="button" class="btn btn-sm" data-cb="crop">Kırp</button><button type="button" class="btn btn-sm" data-replace-image>Görseli değiştir</button><button type="button" class="btn btn-sm" data-remove-bg title="Düz renkli zemini (ör. logonun beyaz arka planı) siler">Arka planı kaldır</button></div>`
      : `<div class="form-grid"><div class="field"><label for="lp-sw">Genişlik</label><input class="input" id="lp-sw" type="number" min="1" max="4000" data-prop="w" value="${l.w}"></div>
          <div class="field"><label for="lp-sh">Yükseklik</label><input class="input" id="lp-sh" type="number" min="1" max="4000" data-prop="h" value="${l.h}"></div>
          ${l.shape && l.shape !== 'rect' ? '' : `<div class="field"><label for="lp-r">Köşe</label><input class="input" id="lp-r" type="number" min="0" max="1000" data-prop="radius" value="${l.radius || 0}"></div>`}</div>
        ${l.shape && l.shape !== 'rect' ? '' : `<div class="field"><label for="lp-tail">Balon kuyruğu</label><select class="select" id="lp-tail" data-prop="tail">${[['', 'Yok (düz kutu)'], ['bl', 'Sol altta'], ['br', 'Sağ altta'], ['tl', 'Sol üstte'], ['tr', 'Sağ üstte']].map(([k, v]) => `<option value="${k}" ${(l.tail || '') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>`}
        <label class="chip-check"><input type="checkbox" data-bubble ${l.role === 'bubble' ? 'checked' : ''}><span>Maskotun konuşma balonu (konuşma yoksa gizlenir)</span></label>
        <div class="field"><span class="field-label">Renk</span>${swatches('color', l.color)}</div>`}
      <div class="field"><label for="lp-rot">Döndür: <span data-val="rot">${l.rot || 0}°</span></label><div class="row"><input type="range" id="lp-rot" min="-180" max="180" step="1" data-prop="rot" data-unit="°" value="${l.rot || 0}" class="grow"><button type="button" class="btn btn-sm btn-ghost" data-rot="-90" title="90° sola">↺</button><button type="button" class="btn btn-sm btn-ghost" data-rot="90" title="90° sağa">↻</button><button type="button" class="btn btn-sm btn-ghost" data-rot="0" title="Sıfırla">0°</button></div></div>
      <div class="field"><label for="lp-op">Saydamlık: ${l.opacity != null ? l.opacity : 100}%</label><input type="range" id="lp-op" min="10" max="100" step="5" data-prop="opacity" value="${l.opacity != null ? l.opacity : 100}"></div>
      <div class="form-grid"><div class="field"><label for="lp-x">X</label><input class="input" id="lp-x" type="number" data-prop="x" value="${l.x}"></div><div class="field"><label for="lp-y">Y</label><input class="input" id="lp-y" type="number" data-prop="y" value="${l.y}"></div></div>
      </div>`;
  }

  // ---- Sol panel içerikleri
  async function assets() { if (!assetCache) assetCache = (await api.assets(brand.id)).assets; return assetCache; }
  const assetGrid = (list, empty) => (list.length
    ? `<div class="ed-asset-grid">${list.map(a => `<button type="button" class="ed-asset" draggable="true" data-add-asset="${esc(a.id)}" title="${esc(a.label || a.categoryLabel)}"><img src="${esc(a.thumbUrl || a.url)}" alt="${esc(a.label || '')}" loading="lazy"></button>`).join('')}</div>`
    : `<p class="small muted">${empty}</p>`);

  // Öğeler paneli: kategori ağacı, Türkçe arama, son kullanılanlar, favoriler, popüler ve yeni öğeler
  const el = { view: 'home', cat: null, sub: null, q: '', color: brand.colors.primary || '#1b1f3b', limit: 120 };
  const elMap = new Map();
  const elCell = it => { elMap.set(it.id, it); const fav = elUsage().fav.includes(it.id); const src = it.svg ? svgUrl(previewSvg(it, el.color)) : esc(it.url);
    return `<div class="el-cell"><button type="button" class="el-item" data-el="${esc(it.id)}" draggable="true" title="${esc(it.name)}" aria-label="${esc(it.name)} ekle"><img src="${src}" alt="" loading="lazy" draggable="false"></button><button type="button" class="el-fav ${fav ? 'on' : ''}" data-el-fav="${esc(it.id)}" aria-pressed="${fav}" aria-label="${fav ? 'Favorilerden çıkar' : 'Favorilere ekle'}" title="${fav ? 'Favorilerden çıkar' : 'Favorilere ekle'}">★</button></div>`; };
  const elGrid = (list, more) => (list.length ? `<div class="el-grid">${list.map(elCell).join('')}</div>${more ? `<button type="button" class="btn btn-sm btn-ghost mt-2" data-el-more>Daha fazla (${more})</button>` : ''}` : '<p class="small muted">Sonuç yok. Başka bir kelime dene.</p>');
  async function drawElements() {
    const box = $('#ed-el'); if (!box) return;
    let reg;
    try { reg = await loadRegistry(); } catch (err) { box.innerHTML = `<p class="small muted">${esc(err.message)}</p>`; return; }
    const custom = await loadCustom(api);
    const cats = [...reg.categories];
    if (custom.length) {
      const groups = [...new Map(custom.map(it => [it.group, it.custom.categoryLabel || it.group])).entries()];
      cats.unshift({ id: 'custom', name: 'Yüklenen öğeler', count: custom.length, subs: [{ id: 'custom:*', pack: 'custom', group: '*', name: 'Tümü' }, ...groups.map(([g, n]) => ({ id: `custom:${g}`, pack: 'custom', group: g, name: n }))] });
    }
    let html = '';
    try {
      if (el.view === 'search' && el.q.trim()) {
        box.innerHTML = '<p class="small muted">Aranıyor…</p>';
        const res = searchEls(await allItems(api), el.q);
        html = `<div class="el-nav"><button type="button" class="btn btn-sm el-back" data-el-home aria-label="Aramayı temizle, kategorilere dön">${icon('back')}Geri</button><span class="xsmall muted grow">"${esc(el.q)}" · ${res.length} sonuç</span></div>${elGrid(res.slice(0, el.limit), Math.max(0, res.length - el.limit))}`;
      } else if (el.view === 'cat' && el.cat) {
        const cat = cats.find(c => c.id === el.cat) || cats[0];
        const sub = cat.subs.find(x => x.id === el.sub) || null;
        const lists = await Promise.all((sub ? [sub] : cat.subs).map(x => itemsFor(x, api).catch(() => [])));
        const all = lists.flat();
        html = `<div class="el-nav"><button type="button" class="btn btn-sm el-back" data-el-home aria-label="Kategorilere dön">${icon('back')}Geri</button><strong class="grow truncate">${esc(cat.name)}</strong></div>
          ${cat.subs.length > 1 ? `<div class="chips mb-2"><button type="button" class="chip ${!sub ? 'active' : ''}" data-el-sub="">Tümü</button>${cat.subs.map(x => `<button type="button" class="chip ${sub && sub.id === x.id ? 'active' : ''}" data-el-sub="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div>` : ''}
          ${elGrid(all.slice(0, el.limit), Math.max(0, all.length - el.limit))}`;
      } else {
        const u = elUsage();
        const recent = await byIds(u.recent.slice(0, 12), api);
        const favs = await byIds(u.fav.slice(0, 24), api);
        const popular = await byIds(Object.entries(u.count).sort((x, y) => y[1] - x[1]).slice(0, 12).map(x => x[0]), api);
        const fresh = [...custom].sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt))).slice(0, 12);
        // Şeritler tek satırdır ve yana kayar (panel aşağı doğru uzamasın); çok kullanılanlar son kullanılanlarla birleşir
        const seen = new Set(recent.map(x => x.id));
        const used = [...recent, ...popular.filter(x => !seen.has(x.id))].slice(0, 16);
        const strip = (title, list) => (list.length ? `<h4 class="ed-sub">${title}</h4>${elGrid(list).replace('class="el-grid"', 'class="el-grid el-strip"')}` : '');
        html = `${strip('Son kullanılanlar', used)}${strip('Favoriler', favs)}
          <h4 class="ed-sub">Kategoriler</h4>
          <div class="el-cats el-tiles">${cats.map(c => `<button type="button" class="el-cat el-tile" data-el-cat="${esc(c.id)}"><span class="el-tile-pv" data-el-pv="${esc(c.id)}"></span><span class="el-tile-name">${esc(c.name)}</span></button>`).join('')}</div>
          ${strip('Yeni eklenenler', fresh)}`;
        // Kategori kutularının önizlemesi sonradan dolar (paketler yüklenirken panel beklemez)
        cats.forEach(c => { if (c.subs && c.subs[0]) itemsFor(c.subs[0], api).then(list => { const it = list[0]; const pv = $(`[data-el-pv="${CSS.escape(c.id)}"]`); if (it && pv) pv.innerHTML = `<img src="${it.svg ? svgUrl(previewSvg(it, el.color)) : esc(it.url)}" alt="" loading="lazy">`; }).catch(() => {}); });
      }
    } catch (err) { html = `<p class="small muted">${esc(err.message)}</p>`; }
    const host = $('#ed-el'); if (!host) return;
    host.innerHTML = html;
    // Yana kayan çip satırında seçili olan görünür kalsın
    const ac = host.querySelector('.chips .chip.active'); if (ac && ac.previousElementSibling) { const row = ac.parentElement; row.scrollLeft = Math.max(0, ac.offsetLeft - row.offsetLeft - 40); }
    host.ondragstart = e => { const b = e.target.closest('[data-el]'); if (!b) return; e.dataTransfer.setData('text/x-element', b.dataset.el); e.dataTransfer.effectAllowed = 'copy'; };
  }
  // Öğeyi tuvale ekler (at: tuval koordinatı; replaceTarget varsa yerinde değiştirir; yoksa ortaya)
  // Stok paneli: internetten ücretsiz fotoğraf (Pexels, Pixabay) ve ikon (Iconify) araması. Seçilen fotoğraf markanın
  // kütüphanesine, ikon ortak öğe kütüphanesine iner ve tasarıma eklenir. Arama sunucudan geçer.
  async function drawStock(box, head) {
    const S = stockState;
    if (!S.status || !S.status.providers.some(p => p.connected)) { try { S.status = await api.stockStatus(); } catch (err) { box.innerHTML = `${head}<p class="small muted">${esc(err.message)}</p>`; return; } }
    const provs = S.status.providers; const conn = provs.filter(p => p.connected);
    const photo = S.tab === 'photo'; const cur = S[S.tab];
    const keyForm = provs.filter(p => !p.connected).map(p => `<div class="field mb-2"><label for="ed-stock-key-${p.id}">${esc(p.label)} anahtarı</label>
        <div class="row"><input class="input input-sm grow" id="ed-stock-key-${p.id}" type="password" autocomplete="off" placeholder="Anahtarı yapıştır"><button type="button" class="btn btn-sm" data-stock-key="${p.id}">Bağla</button></div>
        <a class="link xsmall" href="${esc(p.keyUrl)}" target="_blank" rel="noopener noreferrer">Ücretsiz anahtar al (${esc(p.label)})</a></div>`).join('');
    box.innerHTML = `${head}
      <div class="chips mb-2"><button type="button" class="chip ${photo ? 'active' : ''}" data-stock-tab="photo">Fotoğraf</button><button type="button" class="chip ${photo ? '' : 'active'}" data-stock-tab="icon">İkon</button></div>
      ${photo && !conn.length ? `<p class="small mb-2">Fotoğraf aramak için Pexels ya da Pixabay'in <b>ücretsiz</b> anahtarı gerekiyor. Birini bağlaman yeterli; bir kez girilir, <b>bütün markalarda</b> geçerlidir ve bu bilgisayarda şifreli saklanır. <a class="link" href="#/ayarlar">Ayarlar</a>'dan da girebilirsin.</p>${keyForm}`
        : `<div class="row mb-2"><input class="input input-sm grow" id="ed-stock-q" type="search" maxlength="100" placeholder="${photo ? 'Fotoğraf ara (ör. zeytin, kahvaltı, ofis)' : 'İkon ara, İngilizce (ör. heart, leaf, phone)'}" value="${esc(cur.q)}" aria-label="Stok ara"><button type="button" class="btn btn-sm" data-stock-go>Ara</button></div>
          <div id="ed-stock-res"></div>
          ${photo ? `<p class="xsmall muted mt-3">Fotoğraflar ${conn.map(p => `<a class="link" href="${esc(p.site)}" target="_blank" rel="noopener noreferrer">${esc(p.label)}</a>`).join(' ve ')} üzerinden gelir; ticari kullanımı ücretsizdir. Tıkladığın fotoğraf kütüphanene iner.</p>
            <details class="mt-2"><summary class="xsmall">Bağlantılar</summary>${conn.map(p => `<div class="row mt-2"><span class="small grow">${esc(p.label)} bağlı</span><button type="button" class="btn btn-sm btn-ghost" data-stock-unkey="${p.id}">Kaldır</button></div>`).join('')}<div class="mt-2">${keyForm}</div></details>`
            : '<p class="xsmall muted mt-3">İkonlar <a class="link" href="https://iconify.design" target="_blank" rel="noopener noreferrer">Iconify</a> üzerindeki açık kaynak setlerden gelir; yalnız atıf yazmadan kullanılabilen lisanslar listelenir. Tıkladığın ikon Öğeler kütüphanesine de eklenir, rengi değiştirilebilir.</p>'}`}`;
    const res = () => {
      const el = box.querySelector('#ed-stock-res'); if (!el) return;
      if (cur.busy && !cur.items.length) { el.innerHTML = '<p class="small muted">Aranıyor…</p>'; return; }
      if (cur.err) { el.innerHTML = `<p class="small" role="alert">${esc(cur.err)}</p>`; return; }
      if (!cur.items.length) { el.innerHTML = `<p class="small muted">${cur.done ? 'Sonuç bulunamadı; başka bir kelime dene' + (photo ? '.' : ' (ikon araması İngilizce çalışır).') : 'Aramak istediğini yaz ve Enter\'a bas.'}</p>`; return; }
      el.innerHTML = `<div class="ed-asset-grid">${cur.items.map((it, i) => `<button type="button" class="ed-asset" data-stock-pick="${i}" title="${esc([it.name, it.author].filter(Boolean).join(' · '))}"><img src="${esc(it.thumb)}" alt="${esc(it.name || '')}" loading="lazy"></button>`).join('')}</div>
        ${cur.more ? `<button type="button" class="btn btn-sm w-full mt-2" data-stock-more ${cur.busy ? 'disabled' : ''}>${cur.busy ? 'Yükleniyor…' : 'Daha fazla göster'}</button>` : ''}`;
    };
    const search = async page => {
      const q = (box.querySelector('#ed-stock-q') || {}).value || cur.q;
      if (String(q).trim().length < 2) return toast('Aramak için en az iki harf yaz.', 'info');
      if (page === 1) cur.items = [];
      Object.assign(cur, { q, busy: true, err: '', done: false }); res();
      try {
        const r = photo ? await api.stockPhotos(q, page) : await api.stockIcons(q);
        cur.items = cur.items.concat(r.items); cur.page = page; cur.more = Boolean(r.more);
        if (r.notes && r.notes.length) toast(r.notes[0], 'info', 4000);
      } catch (err) { cur.err = err.message; }
      cur.busy = false; cur.done = true; res();
    };
    res();
    const qi = box.querySelector('#ed-stock-q');
    if (qi) qi.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); search(1); } });
    box.onclick = async e => {
      if (panel !== 'stok') { box.onclick = null; return; }
      const t = e.target;
      const tab = t.closest('[data-stock-tab]');
      if (tab) { S.tab = tab.dataset.stockTab; return drawStock(box, head); }
      if (t.closest('[data-stock-go]')) return search(1);
      if (t.closest('[data-stock-more]')) return search(cur.page + 1);
      const kb = t.closest('[data-stock-key]');
      if (kb) {
        const v = (box.querySelector(`#ed-stock-key-${kb.dataset.stockKey}`) || {}).value || '';
        if (!v.trim()) return toast('Önce anahtarı yapıştır.', 'info');
        try { S.status = await busy(kb, () => api.stockSetKey(kb.dataset.stockKey, v.trim())); toast('Bağlandı; artık fotoğraf arayabilirsin.', 'success'); drawStock(box, head); } catch (err) { toast(err.message, 'error', 6000); }
        return;
      }
      const un = t.closest('[data-stock-unkey]');
      if (un) { try { S.status = await api.stockClearKey(un.dataset.stockUnkey); drawStock(box, head); } catch (err) { toast(err.message, 'error'); } return; }
      const pk = t.closest('[data-stock-pick]');
      if (!pk || pk.disabled) return;
      const it = cur.items[Number(pk.dataset.stockPick)]; if (!it) return;
      pk.disabled = true; pk.classList.add('is-busy');
      try {
        if (photo) {
          const { asset } = await api.stockImportPhoto(brand.id, it.provider, it.id);
          assetCache = null;
          if (replaceTarget) addAssetLayer(asset);
          else {
            const F = format(); const k = Math.min((F.w * 0.7) / (it.w || 1), (F.h * 0.7) / (it.h || 1));
            const w = Math.round((it.w || 800) * k); const h = Math.round((it.h || 800) * k);
            addLayer({ id: uid(), type: 'image', src: asset.url, assetId: asset.id, x: Math.round((F.w - w) / 2), y: Math.round((F.h - h) / 2), w, h });
          }
          toast(`Fotoğraf eklendi${it.author ? ' (' + it.author + ')' : ''}; kütüphanende de duruyor.`, 'success', 3500);
        } else {
          const { element } = await api.stockImportIcon(it.id);
          const item = (await loadCustom(api, true)).find(x => x.id === `custom:${element.id}`);
          if (item) addElement(item); else toast('İkon kütüphaneye eklendi; Öğeler panelinde bulabilirsin.', 'info');
        }
      } catch (err) { toast(err.message, 'error', 6000); }
      pk.disabled = false; pk.classList.remove('is-busy');
    };
  }
  function addElement(it, at) {
    const F = format(); markUsed(it.id);
    const rep = replaceTarget ? slide().layers.find(x => x.id === replaceTarget) : null;
    replaceTarget = null;
    if (rep && rep.type === 'vector' && it.svg) {
      rep.svg = it.svg(); rep.elementId = it.id; rep.name = it.name.slice(0, 40);
      if (it.recolor) rep.recolor = true; else delete rep.recolor;
      markDirty(); return redraw();
    }
    const isPattern = /^temel:(desenler|dokular)-/.test(it.id);
    if (!it.svg) { // yüklenen PNG/WebP/GIF öğe: görsel katmanı
      const s = 300; const x = at ? at.x - s / 2 : F.w / 2 - s / 2; const y = at ? at.y - s / 2 : F.h / 2 - s / 2;
      return addLayer({ id: uid(), type: 'image', src: it.url, elementId: it.id, name: it.name.slice(0, 40), x: Math.round(x), y: Math.round(y), w: s, h: s }, Boolean(at));
    }
    const r = ratioOf(it.vb);
    const w = isPattern ? F.w : 300; const h = isPattern ? F.h : Math.round(300 * r);
    const l = { id: uid(), type: 'vector', svg: it.svg(), w, h, elementId: it.id, name: it.name.slice(0, 40), color: el.color, ...(it.recolor ? { recolor: true } : {}),
      x: isPattern ? 0 : Math.round(at ? at.x - w / 2 : F.w / 2 - w / 2), y: isPattern ? 0 : Math.round(at ? at.y - h / 2 : F.h / 2 - h / 2) };
    if (isPattern) { Object.assign(l, { fit: 'cover', opacity: 20 }); slide().layers.unshift(l); setSelected(l.id); markDirty(); return redraw(); }
    addLayer(l, Boolean(at));
  }

  // Katman küçük önizlemeleri: katman tek başına çizilir, kapladığı alan 44 px kareye sığdırılır
  // Maskot pozları (seçili maskotun pozunu değiştirmek için)
  async function fillPoses() {
    const box = $('#lp-poses'); const l = layer();
    if (!box || !l) return;
    const list = (await assets()).filter(a => a.category === 'mascot');
    box.innerHTML = list.length ? list.map(a => `<button type="button" class="pose ${a.url === l.src ? 'on' : ''}" data-pose="${esc(a.id)}" title="${esc(a.label || 'Poz')}"><img src="${esc(a.thumbUrl || a.url)}" alt="${esc(a.label || '')}"></button>`).join('') : '<span class="xsmall muted">Kütüphanede maskot pozu yok.</span>';
  }

  async function drawLayerThumbs(box) {
    const s = slide();
    await resolveImages(s);
    const off = document.createElement('canvas');
    const F = format();
    for (const l of s.layers) {
      const c = box.querySelector(`[data-ly-thumb="${CSS.escape(l.id)}"]`);
      if (!c) continue;
      drawSlide(off, { bg: 'rgba(0,0,0,0)', layers: [Object.assign({}, l, { hidden: false, opacity: 100 })] }, F);
      const b = layerBox(off.getContext('2d'), l);
      const pad = 8; const sx = Math.max(0, b.x - pad); const sy = Math.max(0, b.y - pad); const sw = Math.max(1, Math.min(F.w - sx, b.w + pad * 2)); const sh = Math.max(1, Math.min(F.h - sy, b.h + pad * 2));
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 44, 44);
      ctx.fillStyle = l.type === 'text' && /^#f|^#e|^#d|^#fff/i.test(l.color || '') ? '#3b3f52' : '#f1f2f6'; ctx.fillRect(0, 0, 44, 44);
      const k = Math.min(40 / sw, 40 / sh);
      ctx.drawImage(off, sx, sy, sw, sh, (44 - sw * k) / 2, (44 - sh * k) / 2, sw * k, sh * k);
    }
    // Sürükle-bırak sıralama (grup başlığı bütün grubu taşır)
    const ul = box.querySelector('#ly-list');
    if (!ul) return;
    let dragIds = null;
    ul.ondragstart = e => {
      const r = e.target.closest('[data-ly],[data-ly-group]'); if (!r) return;
      dragIds = r.dataset.lyGroup ? groupIds(r.dataset.lyGroup) : [r.dataset.ly];
      e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'katman');
    };
    ul.ondragover = e => { const r = e.target.closest('[data-ly],[data-ly-group]'); if (!r || !dragIds) return; e.preventDefault(); ul.querySelectorAll('.drop-to').forEach(x => x.classList.remove('drop-to')); r.classList.add('drop-to'); };
    ul.ondragleave = () => ul.querySelectorAll('.drop-to').forEach(x => x.classList.remove('drop-to'));
    ul.ondrop = e => {
      const r = e.target.closest('[data-ly],[data-ly-group]'); ul.querySelectorAll('.drop-to').forEach(x => x.classList.remove('drop-to'));
      if (!r || !dragIds) return; e.preventDefault();
      const target = r.dataset.lyGroup ? groupIds(r.dataset.lyGroup) : [r.dataset.ly];
      if (target.some(id => dragIds.includes(id))) { dragIds = null; return; }
      // Liste en öndekinden başlar: bir satırın üstüne bırakılan, o satırın önüne geçer
      const arr = slide().layers;
      const moving = arr.filter(l => dragIds.includes(l.id));
      const rest = arr.filter(l => !dragIds.includes(l.id));
      const topIdx = Math.max(...target.map(id => rest.findIndex(l => l.id === id)));
      rest.splice(topIdx + 1, 0, ...moving);
      slide().layers = rest; dragIds = null; markDirty(); redraw();
    };
  }

  // Markanın kütüphanesindeki arka planlar (kategori: Arka plan) Zemin panelinde tek tıkla seçilir; toplu yükleme de buradan
  let ownBgs = null;
  async function drawOwnBackgrounds(box) {
    if (!ownBgs) ownBgs = (await api.assets(brand.id, 'background').catch(() => ({ assets: [] }))).assets;
    const el = box.querySelector('#bg-own'); if (!el) return;
    const cur = (slide().bgImage || {}).src;
    el.innerHTML = `<h4 class="ed-sub">Markanın arka planları${ownBgs.length ? ` (${ownBgs.length})` : ''}</h4>
      ${ownBgs.length ? `<div class="bg-presets bg-own-list">${ownBgs.map(a => `<button type="button" class="bg-preset bg-preset-img ${cur === a.url ? 'on' : ''}" data-bg-own="${esc(a.id)}" title="${esc(a.label)}" aria-label="${esc(a.label)}" aria-pressed="${cur === a.url}"><img src="${esc(a.thumbUrl || a.url)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
      <label class="btn btn-sm mt-2">${icon('upload')}Arka plan yükle (görseller ya da ZIP)<input type="file" class="sr-only" id="bg-own-up" multiple accept=".zip,application/zip,image/png,image/jpeg,image/webp"></label>`;
    el.querySelector('#bg-own-up').addEventListener('change', async e => {
      const files = [...e.target.files]; if (!files.length) return;
      let added = 0; let skipped = 0; let why = '';
      toast('Arka planlar yükleniyor…');
      for (const f of files) {
        try {
          if (/\.zip$/i.test(f.name)) { const r = await api.uploadAssetPack(brand.id, f, 'background', f.name.replace(/\.zip$/i, '').slice(0, 60)); added += r.added.length; skipped += r.skipped; }
          else { await api.uploadAsset(brand.id, f, 'background', f.name.replace(/\.[^.]+$/, '').slice(0, 80)); added++; }
        } catch (err) { skipped++; why = err.message; }
      }
      toast(added ? `${added} arka plan markanın kütüphanesine eklendi${skipped ? `, ${skipped} dosya atlandı` : ''}.` : why || 'Arka plan eklenemedi.', added ? 'success' : 'error', 5000);
      ownBgs = null; drawOwnBackgrounds(box);
    });
  }
  async function drawPanelBody() {
    const box = $('#ed-panel-body');
    if (!box || !panel) return;
    const title = (RAIL.find(r => r[0] === panel) || [])[1];
    const head = `<h3 class="ed-panel-title">${esc(title)}</h3>`;
    if (panel === 'kontrol') {
      const lock = brand.designLock || {};
      // Şablon düzenlenirken Tasarımcı'nın düzen bulguları da (boş alan, küçük yazı) burada görünür
      const issues = [...checkDesign(data, brand, format(), lock), ...(post.editingTemplate ? layoutIssues(data, format()) : [])];
      const lv = { error: 'Hata', warn: 'Uyarı', info: 'Öneri' };
      const fixable = issues.filter(i => i.fix && i.level !== 'info');
      const ckItem = (it, i) => `<li class="ck-item ck-${it.level}"><span class="ck-dot" aria-hidden="true"></span><div class="grow"><div class="small">${esc(it.msg)}</div><div class="xsmall muted">Sayfa ${it.slide + 1} · ${lv[it.level]}</div></div>
          <div class="row"><button type="button" class="btn btn-sm btn-ghost" data-ck-go="${i}">Git</button>${it.fix ? `<button type="button" class="btn btn-sm" data-ck-fix="${i}">Düzelt</button>` : ''}${aiReady && ['overflow', 'shrunk'].includes(it.code) ? `<button type="button" class="btn btn-sm" data-ai-short="${i}">${icon('sparkle')}Kısalt (AI)</button>` : ''}</div></li>`;
      const rows = lvl => issues.map((it, i) => (lvl(it) ? ckItem(it, i) : '')).join('');
      const nSerious = issues.filter(i => i.level !== 'info').length; const nInfo = issues.length - nSerious;
      box.innerHTML = `${head}<div class="ck-sum">${['error', 'warn'].map(k => `<span class="ck-pill ck-${k}">${issues.filter(i => i.level === k).length} ${lv[k].toLocaleLowerCase('tr')}</span>`).join('')}</div>
        ${aiReady ? `<button type="button" class="btn btn-sm w-full mb-2" data-ai-cmd="kontrol">${icon('sparkle')}Metinleri AI ile kontrol et</button><div id="ai-result" class="mb-2"></div>` : ''}
        ${nSerious ? `${fixable.length ? `<button type="button" class="btn btn-sm w-full mb-2" data-ck-fixall>${icon('check')}Düzeltilebilenleri düzelt (${fixable.length})</button>` : ''}
        <ul class="ck-list">${rows(it => it.level !== 'info')}</ul>`
        : '<p class="small">Önemli bir sorun yok: metinler okunuyor ve sayfalar tutarlı.</p>'}
        ${nInfo ? `<details class="ed-fx mt-2" ${view._ckInfoOpen ? 'open' : ''} data-ck-info><summary>Öneriler (${nInfo}) <span class="xsmall muted">· zorunlu değil</span></summary><ul class="ck-list mt-2">${rows(it => it.level === 'info')}</ul></details>` : ''}
        <details class="ed-fx mt-3" ${lock.colors || lock.fonts || lock.margin ? '' : ''}><summary>Marka tasarım kuralları (${esc(brand.name)})</summary>
          <form class="stack-sm mt-2" id="ck-lock">
            <label class="chip-check"><input type="checkbox" name="colors" ${lock.colors ? 'checked' : ''}><span>Renkler kilitli (yalnız marka renkleri)</span></label>
            <label class="chip-check"><input type="checkbox" name="fonts" ${lock.fonts ? 'checked' : ''}><span>Yazı tipleri kilitli (${esc([brand.fonts.heading, brand.fonts.body].filter(Boolean).join(' / ') || 'marka fontu yok')})</span></label>
            <label class="chip-check"><input type="checkbox" name="logo" ${lock.logo ? 'checked' : ''}><span>Logo konumu sabit</span></label>
            <label class="chip-check"><input type="checkbox" name="mascot" ${lock.mascot ? 'checked' : ''}><span>Maskot konumu sabit</span></label>
            <div class="form-grid"><div class="field"><label>Kenar boşluğu (px)</label><input class="input input-sm" type="number" name="margin" min="0" max="300" value="${lock.margin || 0}"></div>
              <div class="field"><label>Denetim</label><select class="select" name="policy">${[['off', 'Kapalı'], ['warn', 'Dışa aktarırken uyar'], ['block', 'Hata varsa dışa aktarmayı engelle']].map(([k, v]) => `<option value="${k}" ${lock.policy === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
              <div class="field"><label>Başlık en az / en çok</label><div class="row"><input class="input input-sm" type="number" name="titleMin" value="${lock.titleMin || ''}" placeholder="px"><input class="input input-sm" type="number" name="titleMax" value="${lock.titleMax || ''}" placeholder="px"></div></div>
              <div class="field"><label>Açıklama en az / en çok</label><div class="row"><input class="input input-sm" type="number" name="bodyMin" value="${lock.bodyMin || ''}" placeholder="px"><input class="input input-sm" type="number" name="bodyMax" value="${lock.bodyMax || ''}" placeholder="px"></div></div></div>
            <div class="field"><label>Tasarım dili ve yerleşim kuralları</label><textarea class="textarea" name="notes" rows="3" maxlength="1500" placeholder="Ör. Başlık hep sol üstte, maskot sağ altta; bol boşluk; en fazla iki renk.">${esc(lock.notes || '')}</textarea></div>
            <button type="button" class="btn btn-sm btn-primary" data-ck-save>Kuralları kaydet</button>
            <p class="xsmall muted">Kilitli özelliklere yapay zekâ dokunmaz. Düzenleyicide kilitli bir özelliği değiştirmek istersen onay sorulur.</p>
          </form></details>`;
      box._issues = issues;
      return;
    }
    if (panel === 'katmanlar') {
      // En öndeki katman en üstte; aynı gruptakiler bir başlık altında toplanır
      const list = slide().layers.slice().reverse();
      const sel = new Set(selIds());
      const row = (l, inGroup) => `<li class="ly-row${sel.has(l.id) ? ' on' : ''}${l.hidden ? ' is-hidden' : ''}${inGroup ? ' in-group' : ''}" data-ly="${esc(l.id)}" draggable="true">
          <span class="ly-grip" aria-hidden="true">⋮⋮</span><canvas class="ly-thumb" data-ly-thumb="${esc(l.id)}" width="44" height="44" aria-hidden="true"></canvas>
          <button type="button" class="ly-name" data-ly-pick title="Seç · çift tıkla: adını değiştir">${esc(layerName(l))}${l.pin ? ' <span class="ly-tag" title="Her yeni sayfada tekrarlanır">sabit</span>' : ''}</button>
          <button type="button" class="ly-btn" data-ly-vis aria-label="${l.hidden ? 'Göster' : 'Gizle'}" title="${l.hidden ? 'Göster' : 'Gizle (dışa aktarılmaz)'}">${icon(l.hidden ? 'eyeOff' : 'eye')}</button>
          <button type="button" class="ly-btn${l.locked ? ' on' : ''}" data-ly-lock aria-label="${l.locked ? 'Kilidi aç' : 'Kilitle'}" title="${l.locked ? 'Kilidi aç' : 'Kilitle'}">${icon(l.locked ? 'lock' : 'unlock')}</button></li>`;
      const parts = []; const seen = new Set();
      for (const l of list) {
        if (l.group) {
          if (seen.has(l.group)) continue;
          seen.add(l.group);
          const members = list.filter(x => x.group === l.group);
          if (members.length > 1) {
            parts.push(`<li class="ly-group${members.every(m => sel.has(m.id)) ? ' on' : ''}" data-ly-group="${esc(l.group)}" draggable="true"><span class="ly-grip" aria-hidden="true">⋮⋮</span>${icon('group')}<button type="button" class="ly-name" data-ly-gpick>Grup · ${members.length} öğe</button><button type="button" class="ly-btn" data-ly-ungroup title="Grubu çöz" aria-label="Grubu çöz">${icon('x')}</button></li>`);
            members.forEach(m => parts.push(row(m, true)));
            continue;
          }
        }
        parts.push(row(l, false));
      }
      box.innerHTML = `${head}${list.length ? `<div class="row mb-2 ly-tools"><button type="button" class="btn btn-sm btn-ghost" data-ly-tool="group" title="Ctrl+G">${icon('group')}Grupla</button><button type="button" class="btn btn-sm btn-ghost" data-ly-tool="front" title="En öne">${icon('chevronUp')}Öne</button><button type="button" class="btn btn-sm btn-ghost" data-ly-tool="back" title="En arkaya">${icon('chevronDown')}Arkaya</button></div>
          <ul class="ly-list" role="list" id="ly-list">${parts.join('')}</ul>
          <p class="xsmall muted mt-2">Sürükleyerek sırala; üstteki önde görünür. Shift+tık ile çoklu seç. Gizli katman dışa aktarılmaz, kilitli katman tuvalde tıklanmaz.</p>` : '<p class="small muted">Bu slaytta katman yok.</p>'}`;
      drawLayerThumbs(box);
      return;
    }
    if (panel === 'metin') {
      box.innerHTML = `${head}<div class="stack-sm">
        <button type="button" class="ed-text-add h1" data-add="text" data-preset="title">Başlık ekle</button>
        <button type="button" class="ed-text-add h2" data-add="text" data-preset="sub">Alt başlık ekle</button>
        <button type="button" class="ed-text-add" data-add="text" data-preset="body">Gövde metni ekle</button>
        <button type="button" class="ed-text-add" data-add="speech">💬 Maskot konuşma balonu ekle</button></div>
        <p class="xsmall muted mt-2">Konuşma balonu şablonda her postta konuya göre yeni bir cümleyle dolar; konuşma yoksa gizlenir.</p>
        <p class="xsmall muted mt-3">Fontlar: ${esc(brand.fonts.heading || 'Poppins')} / ${esc(brand.fonts.body || 'Inter')} (marka kimliğinden)</p>`;
      return;
    }
    if (panel === 'ogeler') {
      const list = await assets();
      const stickers = list.filter(a => a.category === 'sticker');
      const packs = [...new Set(stickers.map(a => a.pack).filter(Boolean))];
      const sw = [...new Set([brand.colors.primary, ...(brand.colors.secondary || []), brand.colors.heading, '#ffffff', '#111111'].filter(c => /^#[0-9a-f]{6}$/i.test(c || '')))];
      box.innerHTML = `${head}
        <div class="row mb-2"><input class="input input-sm grow" id="ed-el-q" type="search" placeholder="Öğe ara (ör. kalp, ok, çerçeve, kahve)" value="${esc(el.q)}" aria-label="Öğe ara"></div>
        <div class="el-colorbar mb-2"><button type="button" class="cp-trigger el-color-btn" data-el-cp title="Öğe rengi: seçtiğin renk tek renkli öğelere uygulanır. Öğeye tıkla ya da tuvale sürükle" aria-label="Öğe rengi ${esc(String(el.color).toUpperCase())}"><span class="cp-ring"><span class="cp-trigger-sw" style="background:${esc(el.color)}"></span></span><span>Öğe rengi</span><b>${esc(String(el.color).toUpperCase())}</b></button></div>
        <div id="ed-el"><p class="small muted">Yükleniyor…</p></div>
        <h4 class="ed-sub mt-3" title="Çerçeveyi ekle, sonra Yüklemeler'den bir görseli içine sürükle: görsel çerçevenin biçimini alır">Çerçeve <span class="xsmall muted">· içine görsel sürükle</span></h4>
        <div class="ed-shapes ed-frames mb-3"><button type="button" data-add="frame" data-preset="circle" title="Daire çerçeve"><span class="sh circle"></span></button><button type="button" data-add="frame" data-preset="square" title="Kare çerçeve"><span class="sh"></span></button><button type="button" data-add="frame" data-preset="rounded" title="Yuvarlak köşeli çerçeve"><span class="sh rounded"></span></button><button type="button" data-add="frame" data-preset="portrait" title="Dikey çerçeve"><span class="sh rounded fr-p"></span></button><button type="button" data-add="frame" data-preset="wide" title="Yatay çerçeve"><span class="sh rounded fr-w"></span></button></div>
        <h4 class="ed-sub mt-3">Basit şekil</h4>
        <div class="ed-shapes"><button type="button" data-add="shape" title="Dikdörtgen"><span class="sh rect"></span></button><button type="button" data-add="shape" data-preset="rounded" title="Yuvarlak köşe"><span class="sh rounded"></span></button><button type="button" data-add="circle" title="Daire"><span class="sh circle"></span></button><button type="button" data-add="shape" data-preset="line" title="Çizgi"><span class="sh line"></span></button><button type="button" data-add="poly" data-preset="triangle" title="Üçgen"><span class="sh triangle"></span></button><button type="button" data-add="poly" data-preset="star" title="Yıldız"><span class="sh star"></span></button><button type="button" data-add="poly" data-preset="arrow" title="Ok"><span class="sh arrow"></span></button></div>
        <h4 class="ed-sub">QR kod</h4>
        <div class="row mb-3"><input class="input input-sm" id="ed-qr-text" placeholder="Link ya da metin (ör. kampanya sayfası)" maxlength="200" aria-label="QR kod metni"><button type="button" class="btn btn-sm" data-add="qr">${icon('plus')}Ekle</button></div>
        <h4 class="ed-sub mt-3">Kütüphanedeki sticker'lar</h4>
        ${packs.length ? `<div class="chips mb-2"><button type="button" class="chip active" data-sticker-pack="">Tümü</button>${packs.map(p => `<button type="button" class="chip" data-sticker-pack="${esc(p)}">${esc(p)}</button>`).join('')}</div>` : ''}
        <div id="ed-stickers">${assetGrid(stickers, `Henüz sticker yok. <a class="link" href="#/m/${esc(brand.id)}/kutuphane">Kütüphaneye</a> paket olarak yükleyebilirsin.`)}</div>
        <p class="xsmall muted mt-3"><a class="link" href="#/ayarlar/ogeler">Öğe yükle</a> · <a class="link" href="#/ayarlar/lisanslar">Lisanslar</a></p>`;
      drawElements();
      return;
    }
    if (panel === 'marka') {
      const list = await assets();
      box.innerHTML = `${head}<h4 class="ed-sub">Logo</h4>${assetGrid(list.filter(a => a.category === 'logo'), 'Logo yüklenmemiş.')}
        <h4 class="ed-sub">Maskot pozları</h4>${assetGrid(list.filter(a => a.category === 'mascot'), 'Maskot pozu yok.')}
        <h4 class="ed-sub">Marka renkleri</h4><div class="swatch-row">${palette.map(c => `<button type="button" class="swatch-btn" style="background:${esc(c)}" data-brand-color="${esc(c)}" title="Seçili öğeye ya da zemine uygula" aria-label="${esc(c)}"></button>`).join('')}</div>
        <p class="xsmall muted mt-1">Renge tıklayınca seçili öğeye, öğe seçili değilse slayt zeminine uygulanır.</p>
        <div id="ed-img-cols"></div>`;
      // Bu slayttaki fotoğrafların renkleri (Vibrant): yazıyı ya da zemini fotoğrafla uyumlu boyamak için
      const imgs = [...new Set(slide().layers.filter(l => l.type === 'image' && l.src && l.role !== 'logo').map(l => l.src))].slice(0, 3);
      if (imgs.length) Promise.all(imgs.map(vibrantPalette)).then(pals => {
        const el = box.querySelector('#ed-img-cols'); if (!el) return;
        const seen = new Set(); const sw = pals.flat().filter(p => !seen.has(p.hex) && seen.add(p.hex)).slice(0, 12);
        if (sw.length) el.innerHTML = `<h4 class="ed-sub mt-3">Görsellerdeki renkler</h4><div class="swatch-row">${sw.map(p => `<button type="button" class="swatch-btn" style="background:${esc(p.hex)}" data-brand-color="${esc(p.hex)}" title="${esc(p.name)} · ${esc(p.hex)}" aria-label="${esc(p.name)} ${esc(p.hex)}"></button>`).join('')}</div><p class="xsmall muted mt-1">Bu slayttaki fotoğraflardan çıkarıldı.</p>`;
      });
      return;
    }
    if (panel === 'stok') return drawStock(box, head);
    if (panel === 'yuklemeler') {
      const list = await assets();
      const cats = [...new Map(list.map(a => [a.category, a.categoryLabel])).entries()];
      box.innerHTML = `${head}<label class="btn btn-sm w-full mb-3">${icon('upload')}Dosya yükle<input type="file" id="ed-upload" accept="image/png,image/jpeg,image/webp,image/gif" multiple class="sr-only"></label>
        ${cats.length > 1 ? `<div class="chips mb-2"><button type="button" class="chip active" data-up-cat="">Tümü</button>${cats.map(([k, v]) => `<button type="button" class="chip" data-up-cat="${esc(k)}">${esc(v)}</button>`).join('')}</div>` : ''}
        <div id="ed-uploads">${assetGrid(list, 'Kütüphane boş.')}</div>`;
      box.querySelector('#ed-upload').addEventListener('change', async e => {
        for (const f of e.target.files) { try { await api.uploadAsset(brand.id, f, 'brand_image', f.name.replace(/\.[^.]+$/, '').slice(0, 80)); } catch (err) { toast(`${f.name}: ${err.message}`, 'error'); } }
        assetCache = null; drawPanelBody();
      });
      return;
    }
    if (panel === 'sablonlar') {
      const [{ templates: own }, { templates: sh }] = await Promise.all([api.postTemplates(brand.id), api.sharedTemplates(brand.id)]);
      const templates = own.map(t => Object.assign(t, { scope: 'Marka' })).concat(sh.map(t => Object.assign(t, { scope: 'Ortak' })));
      box.innerHTML = `${head}<button type="button" class="btn btn-sm w-full mb-2" data-act="template">${icon('plus')}Marka şablonu olarak kaydet</button><button type="button" class="btn btn-sm w-full mb-3" data-act="share-template">${icon('plus')}Ortak kütüphaneye kaydet</button>
        ${templates.length ? `<div class="ed-tpl-grid">${templates.map(t => `<button type="button" class="ed-tpl" data-apply-tpl="${esc(t.id)}" title="Bu slayta uygula"><canvas data-tpl-c="${esc(t.id)}"></canvas><span>${esc(t.name)} <em class="muted">· ${t.scope}</em></span></button>`).join('')}</div>
          <p class="xsmall muted mt-2">Şablona tıklayınca ilk slaydı bu slaydın yerine konur (geri almak için kaydetmeden çık).</p>` : '<p class="small muted">Henüz şablon yok. Post stüdyosunda "Referanstan şablon" ile ya da bu tasarımı kaydederek oluşturabilirsin.</p>'}`;
      box._tpls = templates;
      templates.forEach(t => { const c = box.querySelector(`[data-tpl-c="${CSS.escape(t.id)}"]`); if (c && t.data.slides) resolveImages(t.data.slides[0]).then(() => drawSlide(c, t.data.slides[0], meta.formats[t.data.format] || format(), { maxSide: THUMB })); });
      return;
    }
    if (panel === 'zemin') {
      const sl = slide(); const bi = sl.bgImage; const g = sl.bgGradient;
      box.innerHTML = `${head}<div class="field"><span class="field-label">Zemin rengi</span><div class="swatch-row">${palette.map(c => `<button type="button" class="swatch-btn ${!g && String(c).toLowerCase() === String(sl.bg).toLowerCase() ? 'on' : ''}" style="background:${esc(c)}" data-bg-color="${esc(c)}" aria-label="${esc(c)}" title="${esc(c)}"></button>`).join('')}
          <button type="button" class="cp-trigger" data-cp-bg title="Renk seçici ve gradyan"><span class="cp-trigger-sw" style="background:${g ? gradCss(g) : esc(sl.bg)}"></span><span>${g ? 'Gradyan' : esc(String(sl.bg).toUpperCase())}</span></button></div></div>
        <h4 class="ed-sub">Hazır zeminler</h4>
        <div class="bg-presets">${BG_PRESETS.map((p, i) => `<button type="button" class="bg-preset" data-bg-preset="${i}" style="background:${p.g ? gradCss(p.g) : p.c}" title="${esc(p.n)}" aria-label="${esc(p.n)}"></button>`).join('')}</div>
        <h4 class="ed-sub">Hazır zemin görselleri</h4>
        <div class="bg-presets">${TEMPLATE_BACKGROUNDS.map(b => `<button type="button" class="bg-preset bg-preset-img ${bi && bi.src === b.src ? 'on' : ''}" data-bg-ready="${esc(b.src)}" style="background-image:url('${esc(b.src)}')" title="${esc(b.name)}" aria-label="${esc(b.name)}"></button>`).join('')}</div>
        <div id="bg-own"></div>
        <h4 class="ed-sub">Zemin görseli</h4>
        ${bi ? `<div class="seg mb-2">${[['cover', 'Kapla'], ['contain', 'Sığdır']].map(([k, v]) => `<button type="button" data-bg-fit="${k}" class="${bi.fit === k ? 'active' : ''}">${v}</button>`).join('')}</div>
          <label class="small" for="bg-zoom">Ölçek</label><input type="range" id="bg-zoom" min="100" max="300" step="5" value="${bi.zoom || 100}" data-bg-img="zoom">
          <label class="small" for="bg-ox">Yatay konum</label><input type="range" id="bg-ox" min="-50" max="50" step="1" value="${bi.ox || 0}" data-bg-img="ox">
          <label class="small" for="bg-oy">Dikey konum</label><input type="range" id="bg-oy" min="-50" max="50" step="1" value="${bi.oy || 0}" data-bg-img="oy">
          <label class="small" for="bg-dim">Karartma</label><input type="range" id="bg-dim" min="0" max="80" step="5" value="${bi.dim || 0}">
          <div class="row mt-2"><button type="button" class="btn btn-sm" data-bg-image>Değiştir</button><button type="button" class="btn btn-sm btn-ghost" data-bg-remove>Kaldır</button></div>`
        : `<button type="button" class="btn btn-sm" data-bg-image>${icon('image')}Kütüphaneden zemin görseli seç</button>`}
        <button type="button" class="btn btn-sm mt-2" data-ed-visual-lib>${icon('image')}Görsel kütüphanesi (Arka plan & Cisimler)</button>
        <h4 class="ed-sub">Bütün sayfalar</h4>
        <div class="stack-sm">${data.slides.length > 1 ? `<button type="button" class="btn btn-sm" data-bg-all>${icon('grid')}Bu zemini bütün sayfalara uygula</button>` : ''}
        <label class="chip-check"><input type="checkbox" id="bg-pin" ${data.bgPin ? 'checked' : ''}><span>Zemini sabitle (yeni sayfalar bu zeminle açılır)</span></label></div>`;
      drawOwnBackgrounds(box);
      return;
    }
    if (panel === 'ai') {
      const cmds = [['kisalt', 'Kısalt'], ['kanca', 'Güçlü kanca'], ['samimi', 'Samimi'], ['resmi', 'Resmi'], ['cta', "CTA'yı güçlendir"], ['sade', 'Sadeleştir'], ['yazim', 'Yazımı düzelt'], ['kontrol', 'Kontrol et']];
      box.innerHTML = `${head}
        <h4 class="ed-sub">Marka bilgileriyle doldur</h4>
        <input class="input mb-2" id="bf-topic" maxlength="200" aria-label="Bu post ne hakkında?" placeholder="Bu post ne hakkında? (ör. içtihat arama modülü)" value="${esc(view._fillTopic || '')}">
        <button type="button" class="btn btn-primary w-full mb-3" data-brand-fill title="Logoyu yerine koyar, boş görsel alanlarını markanın görselleriyle doldurur, örnek metinleri marka için yeniden yazar (metinleri onayına sunar)">${icon('sparkle')}Markaya göre doldur</button>
        ${aiReady ? `<h4 class="ed-sub" title="Kendi yazdığın metni yapıştır; başlık, açıklama, madde ve düğme kutularına dağıtılır. Yeni bilgi eklenmez.">Kendi metnini yerleştir</h4>
        <textarea class="textarea mb-2" id="bf-own" rows="4" maxlength="6000" aria-label="Hazır metnin" placeholder="Hazır metnini buraya yapıştır; ilgili kutulara yerleştirilir.">${esc(view._ownText || '')}</textarea>
        <button type="button" class="btn w-full mb-3" data-own-fill>${icon('edit')}Metni yerleştir</button>` : ''}
        <details class="ai-more" id="ai-more" ${view._aiMore ? 'open' : ''}><summary>Diğer araçlar <span class="xsmall muted">· hızlı düzen, metni düzenle, yeniden yaz</span></summary>
        <h4 class="ed-sub">Hızlı düzen <span class="xsmall muted">· AI'sız</span></h4>
        <div class="chips chips-wrap mb-3">
          <button type="button" class="chip" data-quick="mascot-right">Maskot sağ alta</button><button type="button" class="chip" data-quick="mascot-left">Maskot sol alta</button>
          <button type="button" class="chip" data-quick="dup">Sayfayı çoğalt</button><button type="button" class="chip" data-quick="center-title">Başlığı ortala</button><button type="button" class="chip" data-quick="cta-page">Kapanış (CTA) sayfası</button>
        </div>
        ${aiReady ? `<h4 class="ed-sub" title="Yalnızca metinler değişir; yerleşim, renk, yazı tipi ve marka kilidi korunur. Sonucu görüp onaylarsın.">AI ile metin düzenle</h4>
        <div class="seg seg-sm seg-fill mb-2" role="group" aria-label="Kapsam">${[['sel', 'Seçili metin'], ['page', 'Bu sayfa'], ['all', 'Tüm sayfalar']].map(([k, v]) => `<button type="button" class="${aiScope === k ? 'active' : ''}" data-ai-scope="${k}">${v}</button>`).join('')}</div>
        <div class="chips chips-wrap mb-2">${cmds.map(([k, v]) => `<button type="button" class="chip" data-ai-cmd="${k}">${v}</button>`).join('')}</div>
        <div class="field"><textarea class="textarea" id="ai-free" aria-label="Ne yapayım?" rows="2" maxlength="400" placeholder="Ya da kendin yaz: başlığı soru cümlesi yap · maskotu sola taşı"></textarea></div>
        <div class="ai-go">${modelSelect(models, 'yazim', { id: 'pw-model' })}<button type="button" class="btn btn-primary" data-ai-cmd="serbest">${icon('sparkle')}Uygula</button></div>
        <div id="ai-result" class="mt-3"></div>
        <h4 class="ed-sub mt-3" title="Bütün slayt metinleri seçtiğin modelle yeniden yazılır ya da daha ayrıntılı metinlerle zenginleştirilir; şablonlu tasarımda yerleşim korunur.">Bütün metinler</h4>
        <div class="row"><button type="button" class="btn btn-primary" data-enrich>${icon('sparkle')}Zenginleştir</button><button type="button" class="btn" data-rewrite>${icon('refresh')}Metni yeniden yaz</button></div>`
        : '<div class="notice"><div>AI bağlı değil. Hızlı düzen komutları AI olmadan çalışır.</div><a class="btn btn-sm" href="#/ai/modeller">AI bağla</a></div>'}</details>`;
      { const dm = $('#ai-more'); if (dm) dm.addEventListener('toggle', () => { view._aiMore = dm.open; }); const ow = $('#bf-own'); if (ow) ow.addEventListener('input', () => { view._ownText = ow.value; }); const tp = $('#bf-topic'); if (tp) tp.addEventListener('input', () => { view._fillTopic = tp.value.trim(); }); }
      return;
    }
    if (panel === 'aciklama') {
      box.innerHTML = `${head}${aiReady ? `<div class="ai-go mb-3">${modelSelect(models, 'yazim', { id: 'pc-model' })}<button type="button" class="btn btn-primary" id="pc-gen">${icon('sparkle')}${data.caption ? 'Yeniden üret' : 'Açıklama üret'}</button></div><p class="small muted mb-3">Tasarımdaki yazılardan (yazı yoksa görselden) ve marka bilgilerinden yazılır.${post.kind === 'seri' ? ' Bölünen karelerin açıklamaları "Böl ve paylaş" adımında ayrıca yazılır.' : ''}</p><p class="notice mb-3" id="pc-err" role="alert" hidden></p>` : '<div class="notice mb-3"><div>Açıklamayı otomatik yazdırmak için AI bağla.</div><a class="btn btn-sm" href="#/ai/modeller">AI bağla</a></div>'}<div class="field"><label for="pc-caption">${post.kind === 'linkedin' ? 'LinkedIn paylaşım metni' : post.kind === 'youtube' ? 'YouTube açıklaması' : 'Instagram açıklaması'}</label><textarea class="textarea" id="pc-caption" rows="8" maxlength="3000">${esc(data.caption || '')}</textarea></div>
        <div class="field mt-3"><label for="pc-tags">Hashtag'ler</label><input class="input" id="pc-tags" value="${esc((data.hashtags || []).join(' '))}" maxlength="400"></div>
        <button type="button" class="btn btn-primary btn-sm w-full mt-3" id="pc-copy">${icon('copy')}Açıklamayı ve hashtag'leri kopyala</button>
        <div id="pc-review" class="mt-3"></div>`;
      const gen = box.querySelector('#pc-gen');
      if (gen) gen.addEventListener('click', async () => {
        const texts = data.slides.flatMap((s, i) => s.layers.filter(l => l.type === 'text' && String(l.text || '').trim().length > 2).map(l => ({ slide: i, text: l.text })));
        // Yazı yok ya da çok azsa tasarımın görselleri okutulur (logo ve maskot dışında, büyükten küçüğe)
        const images = texts.reduce((n, t) => n + t.text.length, 0) >= 40 ? [] : [...new Set(data.slides.flatMap(s => [...(s.bgImage ? [{ src: s.bgImage.src, a: Infinity }] : []), ...s.layers.filter(l => l.type === 'image' && !l.hidden && !['logo', 'mascot'].includes(l.role)).map(l => ({ src: l.src, a: l.w * l.h })).sort((x, y) => y.a - x.a)]).map(x => x.src).filter(x => /^\/api\/brands\//.test(x)))].slice(0, 4);
        const note = m => { const n = box.querySelector('#pc-err'); if (n) { n.hidden = !m; n.textContent = m || ''; } };
        note('');
        if (!texts.length && !images.length) return note('Bu tasarımda okunacak yazı ya da görsel yok. Bir yazı ya da kütüphaneden görsel ekleyip yeniden dene.');
        if ((data.caption || '').trim() && !confirm('Mevcut açıklamanın yerine yenisi yazılsın mı?')) return;
        try {
          const r = await busyTimer(gen, () => api.postCaption(brand.id, { texts, images, topic: data.topic || view._fillTopic || post.title, kind: post.kind, modelRef: (box.querySelector('#pc-model') || {}).value || null }));
          data.caption = r.caption; data.hashtags = r.hashtags; markDirty(); drawPanelBody();
          toast('Açıklama yazıldı; okuyup düzenleyebilirsin. Kaydet\'e basmayı unutma.', 'success', 5000);
        } catch (err) { note(`Açıklama yazılamadı: ${err.message}`); toast(err.message, 'error', 6000); }
      });
      if (gen && !(data.caption || '').trim() && view._capAuto !== post.id && data.slides.some(s => s.layers.some(l => l.type === 'text' && String(l.text || '').trim().length > 2))) { view._capAuto = post.id; gen.click(); }
      box.querySelector('#pc-copy').addEventListener('click', async () => {
        const txt = [box.querySelector('#pc-caption').value.trim(), box.querySelector('#pc-tags').value.trim()].filter(Boolean).join('\n\n');
        if (!txt) return toast('Kopyalanacak açıklama yok.', 'info');
        try { await navigator.clipboard.writeText(txt); }
        catch { const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } finally { ta.remove(); } }
        toast('Açıklama ve hashtag\'ler kopyalandı; Instagram\'a yapıştırabilirsin.', 'success', 3000);
      });
      reviewBox(box.querySelector('#pc-review'), brand, models, () => `${box.querySelector('#pc-caption').value}\n\n${box.querySelector('#pc-tags').value}`, 'caption',
        improved => { box.querySelector('#pc-caption').value = improved; data.caption = improved; markDirty(); });
    }
  }

  // ---- A6 AI komutları
  let aiScope = 'page';
  let aiPending = null;
  // Bir metin kutusunun alabileceği yaklaşık karakter sayısı (kutu yüksekliği varsa satır × satır başı karakter)
  const capacity = l => { const len = (l.text || '').length; if (!(l.maxH > 0)) return Math.max(20, Math.ceil(len * 1.25)); const per = Math.max(4, Math.floor(l.w / ((l.size || 40) * 0.52))); const lines = Math.max(1, Math.floor(l.maxH / ((l.size || 40) * (l.lineHeight || 1.2)))); return Math.max(8, per * lines); };
  function aiTexts(scope, cmd, only) {
    const pick = (s, i) => s.layers.filter(l => l.type === 'text' && !l.hidden && !l.fixed && !l.locked && (l.text || '').trim()).map(l => ({ l, i }));
    let list = scope === 'all' ? data.slides.flatMap(pick) : pick(slide(), current);
    if (only) list = list.filter(x => x.l.id === only);
    else if (scope === 'sel') { const ids = multi || (selected ? [selected] : []); list = list.filter(x => ids.includes(x.l.id)); }
    return list.map(({ l, i }) => { const cap = capacity(l); const len = (l.text || '').length; return { id: l.id, role: l.role, field: l.field, text: l.text, slide: i, max: cmd === 'kisalt' ? Math.max(4, Math.min(cap, Math.ceil(len * 0.7))) : cap }; });
  }
  // AI'sız düzen komutları (serbest komut metninden de tanınır)
  function quickCmd(k) {
    const F = format();
    if (k === 'mascot-right' || k === 'mascot-left') {
      const m = slide().layers.find(l => l.type === 'image' && l.role === 'mascot');
      if (!m) { toast('Bu sayfada maskot yok. Marka panelinden maskot ekle.', 'info'); return true; }
      m.x = k === 'mascot-right' ? F.w - m.w - 20 : 20; m.y = F.h - m.h - 20; setSelected(m.id); markDirty(); redraw(); toast('Maskot taşındı.', 'success', 1200); return true;
    }
    if (k === 'dup') { view._ctxPage = current; pageAction('dup'); view._ctxPage = null; return true; }
    if (k === 'center-title') {
      const t = slide().layers.find(l => l.type === 'text' && (l.role === 'title' || l.field === 'MAIN_TITLE'));
      if (!t) { toast('Bu sayfada başlık yok.', 'info'); return true; }
      t.align = 'center'; t.x = Math.round((F.w - t.w) / 2); setSelected(t.id); markDirty(); redraw(); return true;
    }
    if (k === 'cta-page') { newPage('kapanis'); return true; }
    return false;
  }
  const intentOf = q => { const s = q.toLocaleLowerCase('tr'); if (/maskot/.test(s) && /sağ/.test(s)) return 'mascot-right'; if (/maskot/.test(s) && /sol/.test(s)) return 'mascot-left'; if (/(sayfa|slayt)\w*\s+çoğalt|çoğalt/.test(s) && !/metin|yazı/.test(s)) return 'dup'; if (/başlı\w*\s+ortala/.test(s)) return 'center-title'; if (/(kapanış|cta)\s+sayfa/.test(s)) return 'cta-page'; return null; };
  async function runAi(cmd, btn, only = null) {
    const free = cmd === 'serbest' ? ($('#ai-free') || {}).value || '' : '';
    if (cmd === 'serbest') { const it = intentOf(free); if (it && quickCmd(it)) return; }
    const texts = aiTexts(only || cmd === 'kontrol' ? 'all' : aiScope, cmd, only);
    if (!texts.length) return toast(aiScope === 'sel' && !only ? 'Önce tuvalde bir metin seç.' : 'Değiştirilecek metin yok.', 'info');
    const modelRef = ($('#pw-model') || {}).value || null;
    try {
      const r = await busy(btn, () => api.postAiEdit(brand.id, { command: cmd, instruction: free, texts, topic: data.topic || post.title, kind: post.kind, modelRef }));
      if (!r.changes.length) return toast('Değişiklik önerilmedi; metinler zaten uygun.', 'info');
      if (only) { applyAi(r.changes); drawPanelBody(); return toast('Metin kısaltıldı. Geri almak için Ctrl+Z.', 'success'); }
      aiPending = r.changes; drawAiResult(r.note);
    } catch (err) { toast(err.message, 'error'); }
  }
  // Parça biçimi: yazının seçilen bölümüne renk / italik / kalın / altı çizili verilir (l.spans: [{ s, e, ... }]).
  // Yazı düzenlenince aralıklar kayar: değişen yerin öncesi aynı kalır, sonrası fark kadar ötelenir.
  function shiftSpans(l, a, b) {
    if (!Array.isArray(l.spans) || !l.spans.length || a === b) return;
    const m = Math.min(a.length, b.length); let p = 0; while (p < m && a[p] === b[p]) p++;
    let q = 0; while (q < m - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
    const oe = a.length - q; const d = b.length - a.length;
    l.spans = l.spans.map(x => Object.assign({}, x, { s: x.s < p ? x.s : x.s >= oe ? x.s + d : p, e: x.e <= p ? x.e : x.e >= oe ? x.e + d : p })).filter(x => x.e > x.s);
    if (!l.spans.length) delete l.spans;
  }
  function styleSel(kind, value) {
    const l = layer(); if (!l || l.type !== 'text') return;
    const lp = $('#lp-text');
    const r = lp && lp.selectionEnd > lp.selectionStart ? { s: lp.selectionStart, e: lp.selectionEnd } : (view._selRange && view._selRange.id === l.id ? view._selRange : null);
    if (!r || r.e > String(l.text || '').length) return toast('Önce "Yazı" kutusunda biçim vermek istediğin kelimeyi fareyle seç.', 'info', 4000);
    if (kind === 'color' && !lockAllows('color', value)) return;
    view._selRange = { id: l.id, s: r.s, e: r.e };
    const parts = [];
    (l.spans || []).forEach(x => { [[x.s, Math.min(x.e, r.s), 0], [Math.max(x.s, r.s), Math.min(x.e, r.e), 1], [Math.max(x.s, r.e), x.e, 0]].forEach(([s, e, inn]) => { if (e > s) parts.push(Object.assign({}, x, { s, e, _in: inn })); }); });
    let pos = r.s;
    parts.filter(x => x._in).sort((x, y) => x.s - y.s).forEach(x => { if (x.s > pos) parts.push({ s: pos, e: x.s, _in: 1 }); pos = Math.max(pos, x.e); });
    if (pos < r.e) parts.push({ s: pos, e: r.e, _in: 1 });
    const ins = parts.filter(x => x._in);
    if (kind === 'clear') ins.forEach(x => { delete x.color; delete x.italic; delete x.bold; delete x.underline; });
    else if (kind === 'color') ins.forEach(x => { x.color = value; });
    else { const all = ins.every(x => x[kind]); ins.forEach(x => { if (all) delete x[kind]; else x[kind] = true; }); }
    const out = [];
    parts.filter(x => x.color || x.italic || x.bold || x.underline).sort((x, y) => x.s - y.s).forEach(x => {
      const o = { s: x.s, e: x.e }; ['color', 'italic', 'bold', 'underline'].forEach(k => { if (x[k]) o[k] = x[k]; });
      const last = out[out.length - 1];
      if (last && last.e === o.s && ['color', 'italic', 'bold', 'underline'].every(k => last[k] === o[k])) last.e = o.e; else out.push(o);
    });
    if (out.length) l.spans = out; else delete l.spans;
    markDirty(); quick();
  }
  // Yeniden dizme: metin değişince satır sayısı da değişir. Yazı kısaldıysa altındaki yazı / düğme / çizgi yukarı çekilir
  // (boşluk kalmaz), uzadıysa aşağı itilir (üst üste binmez). Yalnız aynı karede, hemen altında dizili olan öğeler oynar;
  // araya büyük boşluk giren alt bilgi (marka adı, "Kaydır") ve süs şekilleri yerinde kalır.
  function reflowTexts(before) {
    const ctx = document.createElement('canvas').getContext('2d');
    const F = format(); const tw = F.cols ? F.w / F.cols : F.w;
    const hOf = l => (l.type === 'text' ? textMetrics(ctx, l).h : (l.h || 0));
    const colOf = l => Math.floor((l.x + (l.w || 0) / 2) / tw);
    data.slides.forEach(sl => {
      sl.layers.filter(l => l.type === 'text' && before.has(l.id)).sort((a, b) => a.y - b.y).forEach(T => {
        const hOld = hOf(Object.assign({}, T, { text: before.get(T.id) })); const d = Math.round(hOf(T) - hOld);
        if (Math.abs(d) < 8) return;
        const col = colOf(T);
        const cand = sl.layers.filter(L => L !== T && !L.locked && !L.hidden && (L.type === 'text' || ((L.type === 'shape' || L.type === 'vector') && (L.h || 0) <= 140 && (L.w || 0) <= tw * 0.95))
          && colOf(L) === col && L.y >= T.y + hOld - 12).sort((a, b) => a.y - b.y);
        let last = T.y + hOld; let x0 = T.x - 200; let x1 = T.x + (T.w || 0) + 200; const move = [];
        for (const L of cand) {
          if (L.x + (L.w || 0) < x0 || L.x > x1) continue;
          if (L.y - last > 170) break;
          move.push(L); last = Math.max(last, L.y + hOf(L)); x0 = Math.min(x0, L.x - 200); x1 = Math.max(x1, L.x + (L.w || 0) + 200);
        }
        move.forEach(L => { L.y += d; });
      });
    });
  }
  function applyAi(changes, opts = {}) {
    const all = data.slides.flatMap(s => s.layers);
    const before = new Map();
    changes.forEach(c => { const l = all.find(x => x.id === c.id); if (l) { before.set(l.id, l.text); if (l.text !== c.text) delete l.spans; l.text = c.text; } });
    if (opts.reflow) { try { reflowTexts(before); } catch { /* ölçülemezse yerleşim olduğu gibi kalır */ } }
    markDirty(); redraw(); drawProps();
  }
  function drawAiResult(note) {
    const host = $('#ai-result'); if (!host || !aiPending) return;
    host.innerHTML = `<div class="ai-diff">${note ? `<p class="xsmall muted mb-2">${esc(note)}</p>` : ''}${aiPending.map((c, i) => `<label class="ai-diff-row"><input type="checkbox" data-ai-pick="${i}" checked><span><s class="muted">${esc(c.before)}</s><br><b>${esc(c.text)}</b></span></label>`).join('')}
      <div class="row mt-2"><button type="button" class="btn btn-sm btn-primary" data-ai-apply>Seçilenleri uygula</button><button type="button" class="btn btn-sm btn-ghost" data-ai-cancel>Vazgeç</button></div></div>`;
  }

  function openPanel(k) {
    panel = panel === k ? null : k; // aynı araca tekrar tıklayınca panel kapanır
    view.querySelectorAll('[data-rail]').forEach(b => { b.classList.toggle('active', b.dataset.rail === panel); b.setAttribute('aria-pressed', String(b.dataset.rail === panel)); });
    $('.ed-panel').hidden = !panel;
    $('.ed-body').classList.toggle('has-panel', Boolean(panel));
    drawPanelBody();
    fit();
  }

  // Tuval: tıklayınca seç, sürükleyince taşı, ok tuşlarıyla kaydır
  // Tutamaçla boyutlandırma. Görsel/QR: oran korunur (Shift ile serbest); şekil: serbest (Shift ile oran);
  // yazı: köşeler yazıyı büyütür/küçültür, sağ/sol kenar yalnızca genişliği değiştirir.
  function resizeLayer(l, d, p, shift) {
    const o = d.orig; const b = d.box; const h = d.resize;
    const dx = p.x - d.start.x; const dy = p.y - d.start.y;
    const west = h.includes('w'); const north = h.includes('n');
    const sx = h.includes('e') ? dx : west ? -dx : 0;
    const sy = h.includes('s') ? dy : north ? -dy : 0;
    if (l.type === 'text') {
      if (h === 'e' || h === 'w') { l.w = Math.max(60, Math.round(o.w + sx)); if (west) l.x = Math.round(o.x + o.w - l.w); return; }
      const k = Math.max(0.15, Math.abs(sx / b.w) >= Math.abs(sy / b.h) ? (b.w + sx) / b.w : (b.h + sy) / b.h);
      l.size = Math.max(10, Math.min(300, Math.round(o.size * k))); l.w = Math.max(60, Math.round(o.w * k));
      if (o.maxH) l.maxH = Math.round(o.maxH * k);
      if (west) l.x = Math.round(o.x + o.w - l.w);
      if (north) l.y = Math.round(o.y + b.h - b.h * k);
      return;
    }
    const keep = l.type === 'qr' || ((l.type === 'image' || l.type === 'vector') !== shift);
    // Öğe (vektör) kenar tutamacıyla ya da Shift + köşeyle serbest esner: basıklık/genişlik ayarlanır (Canva gibi);
    // köşe tutamacı oranı korur
    if (l.type === 'vector' && (h.length === 1 || shift)) l.fit = 'stretch';
    let w = Math.max(12, o.w + sx); let hh = Math.max(12, o.h + sy);
    if (keep && h.length === 2) { const k = Math.max(12 / Math.min(o.w, o.h), Math.abs(sx / o.w) >= Math.abs(sy / o.h) ? (o.w + sx) / o.w : (o.h + sy) / o.h); w = o.w * k; hh = o.h * k; }
    if (l.type === 'qr') hh = w;
    l.w = Math.round(w); l.h = Math.round(hh);
    if (west) l.x = Math.round(o.x + o.w - l.w);
    if (north) l.y = Math.round(o.y + o.h - l.h);
  }
  // Boyutlandırırken mıknatıs: çekilen kenar diğer öğelerin kenar/ortasına ve sayfanın kenar/ortasına yapışır,
  // hizalama çizgisi görünür. Oranı korunan köşe çekişinde tek kenar yapışır, öbür ölçü orana göre gelir.
  function snapResize(c, l, d, shift) {
    const h = d.resize; const isText = l.type === 'text';
    if (l.type === 'qr' || (isText && h.length === 2)) return [];
    const ctx = c.getContext('2d');
    const F = format(); const T = Math.max(6, (F.cols ? F.w / F.cols : F.w) / 135);
    const xs = [0, F.w / 2, F.w]; const ys = [0, F.h / 2, F.h];
    for (const o of slide().layers) { if (o.id === l.id || o.hidden) continue; const ob = layerBox(ctx, o); xs.push(ob.x, ob.x + ob.w / 2, ob.x + ob.w); ys.push(ob.y, ob.y + ob.h / 2, ob.y + ob.h); }
    const near = (v, list) => { let best = null; for (const t of list) { const dd = t - v; if (Math.abs(dd) <= T && (best === null || Math.abs(dd) < Math.abs(best - v))) best = t; } return best; };
    const west = h.includes('w'); const east = h.includes('e'); const north = h.includes('n'); const south = h.includes('s');
    const keep = !isText && h.length === 2 && ((l.type === 'image' || l.type === 'vector') !== shift);
    const out = []; const ratio = l.h / l.w; const right = l.x + l.w; const bottom = l.y + l.h;
    const setW = w => { if (w < 12) return false; if (west) l.x = Math.round(right - w); l.w = Math.round(w); return true; };
    const setH = hh => { if (hh < 12) return false; if (north) l.y = Math.round(bottom - hh); l.h = Math.round(hh); return true; };
    let tx = null;
    if (west || east) { tx = near(west ? l.x : right, xs); if (tx !== null && setW(west ? right - tx : tx - l.x)) { out.push({ x: tx }); if (keep) setH(l.w * ratio); } else tx = null; }
    if (!isText && (north || south) && !(keep && tx !== null)) {
      const ty = near(north ? l.y : bottom, ys);
      if (ty !== null && setH(north ? bottom - ty : ty - l.y)) { out.push({ y: ty }); if (keep) setW(l.h / ratio); }
    }
    return out;
  }
  function snapLayer(c, l) {
    const ctx = c.getContext('2d');
    const F = format(); const T = Math.max(6, (F.cols ? F.w / F.cols : F.w) / 135);
    const b = layerBox(ctx, l);
    const xs = [0, F.w / 2, F.w]; const ys = [0, F.h / 2, F.h];
    for (const o of slide().layers) { if (o.id === l.id || o.hidden) continue; const ob = layerBox(ctx, o); xs.push(ob.x, ob.x + ob.w / 2, ob.x + ob.w); ys.push(ob.y, ob.y + ob.h / 2, ob.y + ob.h); }
    const out = [];
    const pick = (edges, targets) => { let best = null; for (const e of edges) for (const t of targets) { const dd = t - e; if (Math.abs(dd) <= T && (!best || Math.abs(dd) < Math.abs(best.d))) best = { d: dd, t }; } return best; };
    const bx = pick([b.x, b.x + b.w / 2, b.x + b.w], xs);
    if (bx) { l.x = Math.round(l.x + bx.d); out.push({ x: bx.t }); }
    const by = pick([b.y, b.y + b.h / 2, b.y + b.h], ys);
    if (by) { l.y = Math.round(l.y + by.d); out.push({ y: by.t }); }
    return out;
  }

  // Canva tarzı tuval üstü doğrudan metin düzenleme: çift tıklayınca metin kutusu tam yerinde açılır
  function startInlineEdit(l) {
    if (!l || l.type !== 'text' || l.locked) return;
    const old = $('#ed-inline-edit'); if (old) old.blur();
    const c = $('#stage'); const wrap = c && c.parentElement;
    if (!c || !wrap) return;
    const F = format();
    const scale = c.clientWidth / F.w;
    const ctx = c.getContext('2d');
    const fitted = fitText(ctx, l);
    const b = layerBox(ctx, l);
    l._editing = true;
    quick();
    const ta = document.createElement('textarea');
    ta.id = 'ed-inline-edit';
    ta.className = 'ed-inline-edit';
    ta.value = l.text || '';
    const lh = l.lineHeight > 0 ? l.lineHeight : 1.2;
    Object.assign(ta.style, {
      left: `${c.offsetLeft + l.x * scale}px`,
      top: `${c.offsetTop + fitted.y * scale}px`,
      width: `${Math.max(48, l.w * scale)}px`,
      height: `${Math.max(32, b.h * scale + 12)}px`,
      fontSize: `${fitted.size * scale}px`,
      fontFamily: `"${l.font || 'Inter'}", system-ui, sans-serif`,
      fontWeight: String(l.weight || 700),
      lineHeight: String(lh),
      letterSpacing: `${(l.letterSpacing || 0) * scale}px`,
      textAlign: l.align || 'left',
      color: l.color || '#1b1f3b',
      textTransform: l.upper ? 'uppercase' : 'none',
      fontStyle: l.italic ? 'italic' : 'normal',
      textDecoration: [l.underline ? 'underline' : '', l.strike ? 'line-through' : ''].filter(Boolean).join(' ') || 'none',
      transform: l.rot ? `rotate(${l.rot}deg)` : ''
    });
    const grow = () => { ta.style.height = 'auto'; ta.style.height = `${Math.max(32, ta.scrollHeight)}px`; };
    ta.addEventListener('input', () => {
      shiftSpans(l, String(l.text || ''), ta.value);
      l.text = ta.value;
      const lp = $('#lp-text'); if (lp) lp.value = l.text;
      markDirty(false, `${l.id}:text`);
      grow();
    });
    const finish = () => {
      if (!ta.isConnected) return;
      if (ta.selectionEnd > ta.selectionStart) view._selRange = { id: l.id, s: ta.selectionStart, e: ta.selectionEnd };
      ta.remove();
      delete l._editing;
      redraw({ keepProps: false });
    };
    ta.addEventListener('blur', finish);
    ta.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); finish(); }
    });
    wrap.appendChild(ta);
    grow();
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  function wireStage() {
    const c = $('#stage');
    let drag = null;
    const unrot = (p, rc) => { if (!rc) return p; const dx = p.x - rc.cx; const dy = p.y - rc.cy; return { x: rc.cx + dx * Math.cos(rc.a) - dy * Math.sin(rc.a), y: rc.cy + dx * Math.sin(rc.a) + dy * Math.cos(rc.a) }; };
    const point = e => {
      const r = c.getBoundingClientRect();
      const t = tileInfo();
      return {
        x: (e.clientX - r.left) * (c.width / r.width) + (t ? t.col * t.w : 0),
        y: (e.clientY - r.top) * (c.height / r.height) + (t ? t.row * t.h : 0)
      };
    };
    // Öğeler panelinden sürükle-bırak
    c.addEventListener('dragover', e => { const ty = [...e.dataTransfer.types]; if (ty.includes('text/x-element') || ty.includes('text/x-asset') || ty.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; c.classList.add('drop-on'); } });
    c.addEventListener('dragleave', () => c.classList.remove('drop-on'));
    // Kütüphaneden ya da bilgisayardan bırakılan görsel: altındaki görsel alanına oturur, boş yere bırakılırsa oraya eklenir
    c.addEventListener('drop', async e => {
      c.classList.remove('drop-on');
      const aid = e.dataTransfer.getData('text/x-asset'); const files = e.dataTransfer.files;
      if (!aid && !(files && files.length)) return;
      e.preventDefault(); e.stopPropagation();
      const at = { clientX: e.clientX, clientY: e.clientY };
      if (aid) { const a = (await assets()).find(x => x.id === aid); if (a) dropAsset(a, at); return; }
      const up = await dropFiles(files); if (up.length) { dropAsset(up[0], at); if (up.length > 1) toast(`İlk görsel tasarıma kondu; ${up.length - 1} görsel daha Yüklemeler'de.`, 'info', 4000); }
    });
    c.addEventListener('drop', e => { const id = e.dataTransfer.getData('text/x-element'); const it = id && elMap.get(id); if (!it) return; e.preventDefault(); const p = point(e); const F = format(); addElement(it, { x: p.x * (F.w / c.width), y: p.y * (F.h / c.height) }); });
    // Sağ tık: tıklanan katman seçilir (çoklu seçimdeyse seçim korunur), bağlam menüsü açılır
    const openCtxAt = (cx, cy) => {
      const p = point({ clientX: cx, clientY: cy });
      const hit = hitTest(c, slide(), p.x, p.y);
      if (hit && !(multi && multi.includes(hit.id))) {
        if (hit.group && groupIds(hit.group).length > 1) { setSelected(null); multi = groupIds(hit.group); } else { multi = null; setSelected(hit.id); }
        redraw();
      } else if (!hit) { multi = null; setSelected(null); redraw(); }
      layerMenu(cx, cy);
    };
    c.addEventListener('contextmenu', e => { e.preventDefault(); if (drag) drag = null; openCtxAt(e.clientX, e.clientY); });
    // Dokunmatik: uzun basınca aynı menü
    let press = null;
    c.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') return; const sx = e.clientX; const sy = e.clientY; press = setTimeout(() => { press = null; drag = null; openCtxAt(sx, sy); }, 550); }, true);
    const cancelPress = e => { if (press && (e.type !== 'pointermove' || Math.hypot(e.movementX || 0, e.movementY || 0) > 4)) { clearTimeout(press); press = null; } };
    c.addEventListener('pointermove', cancelPress, true); c.addEventListener('pointerup', cancelPress, true); c.addEventListener('pointercancel', cancelPress, true);
    c.addEventListener('pointerdown', e => {
      if (e.button === 2) return; // sağ tık sürükleme başlatmaz
      const p = point(e);
      // Sürükleme ancak fare birkaç piksel oynayınca başlar; titreyen tıklama hiçbir şeyi yerinden oynatmaz. Fark ekran
      // pikselinden hesaplanır: seçim sırasında tuvalin yeri değişse de öğe farenin altından kaçmaz.
      const at = { cx: e.clientX, cy: e.clientY, slop: e.pointerType === 'touch' ? 9 : 4 };
      if (crop) {
        const q = p; const hs = Math.max(cropHs(c), 14 * c.width / c.getBoundingClientRect().width);
        const h = Object.entries(cropHandles(crop.f)).filter(([k]) => !crop.ratio || k.length === 2).map(([k, [x, y]]) => [k, Math.max(Math.abs(q.x - x), Math.abs(q.y - y))]).filter(x => x[1] <= hs).sort((x, y) => x[1] - y[1])[0];
        const r = crop.r;
        if (!h && !(q.x >= r.x && q.x <= r.x + r.w && q.y >= r.y && q.y <= r.y + r.h)) return endCrop(true); // dışına tıklayınca uygulanır
        drag = { ...at, crop: h ? h[0] : 'pan', f0: { ...crop.f }, r0: { ...r }, moved: false };
        c.setPointerCapture(e.pointerId); c.focus(); return;
      }
      // Seçili katmanın tutamacından tutulduysa boyutlandırma
      const sel = layer();
      if (sel && !multi && !sel.locked) {
        const ctx = c.getContext('2d');
        const b = layerBox(ctx, sel);
        const rc = sel.rot ? { cx: b.x + b.w / 2, cy: b.y + b.h / 2, a: -sel.rot * Math.PI / 180 } : null;
        const q = unrot(p, rc);
        const tol = Math.max(10, Math.min(Math.max(18, c.width / 45), Math.min(b.w, b.h) / 3 + 8));
        const hk = Object.entries(handlesOf(ctx, sel)).map(([k, [hx, hy]]) => [k, Math.max(Math.abs(q.x - hx), Math.abs(q.y - hy))]).filter(x => x[1] <= tol).sort((x, y) => x[1] - y[1])[0];
        if (hk) {
          drag = { ...at, resize: hk[0], id: sel.id, start: q, rc, orig: JSON.parse(JSON.stringify(sel)), box: b, start0: p, moved: false };
          if (sel.type === 'image' && sel.fit !== 'stretch' && hk[0].length === 1) {
            const r = imageRect(sel); const v = r && visiblePart(sel, r);
            if (r && v.w > 0 && v.h > 0) { drag.img = r; Object.assign(drag.orig, v); }
          }
          c.setPointerCapture(e.pointerId); c.focus(); return;
        }
      }
      let hit = hitTest(c, slide(), p.x, p.y);
      // Seçili öğenin üstünden tutulursa o taşınır (üstünde başka öğe olsa da); yalnız tıklanırsa üstteki seçilir
      let under = null;
      if (sel && !multi && !sel.locked && !sel.group && hit && hit !== sel && !e.shiftKey) {
        const b = layerBox(c.getContext('2d'), sel);
        if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h && b.w < format().w * 0.9) { under = hit; hit = sel; }
      }
      // Shift+tık: katmanı çoklu seçime ekler/çıkarır (birlikte taşı, kopyala, sil)
      if (e.shiftKey && hit) {
        const cur = multi || (selected ? [selected] : []);
        multi = cur.includes(hit.id) ? cur.filter(x => x !== hit.id) : [...cur, hit.id];
        if (multi.length < 2) { const one = multi[0] || null; multi = null; setSelected(one); return redraw(); }
        setSelected(null); multi = multi.slice(); c.focus(); return quick();
      }
      // Gruptaki bir katmana tıklanınca bütün grup seçilir (Alt ile tek katman)
      if (hit && hit.group && !e.altKey && !(multi && multi.includes(hit.id))) {
        const g = groupIds(hit.group);
        if (g.length > 1) { setSelected(null); multi = g; }
      }
      // Çoklu seçimdeki bir katmandan tutulursa hepsi birlikte taşınır
      if (multi && hit && multi.includes(hit.id)) {
        drag = { ...at, group: slide().layers.filter(l => multi.includes(l.id)).map(l => ({ l, x: l.x, y: l.y })), sx: p.x, sy: p.y, moved: false };
        c.setPointerCapture(e.pointerId); c.focus(); return;
      }
      multi = null;
      setSelected(hit ? hit.id : null);
      pageSel = !hit;
      if (hit) drag = { ...at, id: hit.id, x: hit.x, y: hit.y, under, moved: false };
      else drag = { ...at, marquee: p, moved: false };
      c.setPointerCapture(e.pointerId);
      c.focus();
      redraw();
    });
    c.addEventListener('pointermove', e => {
      if (!drag) return;
      if (!drag.moved) { if (Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) < drag.slop) return; drag.moved = true; }
      const rect = c.getBoundingClientRect(); const k = c.width / rect.width;
      let dx = (e.clientX - drag.cx) * k; let dy = (e.clientY - drag.cy) * k;
      if (drag.crop) {
        if (!crop) return;
        if (drag.crop === 'pan') crop.r = panImage(drag.r0, crop.f, dx, dy); else crop.f = dragFrame(drag.f0, crop.r, drag.crop, dx, dy, crop.ratio);
        return quick();
      }
      if (drag.marquee) {
        const p = point(e); const m = drag.marquee; drag.box = { x: Math.min(m.x, p.x), y: Math.min(m.y, p.y), w: Math.abs(p.x - m.x), h: Math.abs(p.y - m.y) };
        quick();
        const ctx = c.getContext('2d'); ctx.save(); ctx.fillStyle = 'rgba(91, 85, 230, .14)'; ctx.strokeStyle = '#5b55e6'; ctx.lineWidth = 2; ctx.fillRect(drag.box.x, drag.box.y, drag.box.w, drag.box.h); ctx.strokeRect(drag.box.x, drag.box.y, drag.box.w, drag.box.h); ctx.restore();
        return;
      }
      // Shift: yalnız yatay ya da yalnız dikey taşı
      if (e.shiftKey && !drag.resize) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      if (drag.group) { drag.group.forEach(g => { g.l.x = Math.round(g.x + dx); g.l.y = Math.round(g.y + dy); }); return quick(); }
      const l = slide().layers.find(x => x.id === drag.id);
      if (!l) return;
      if (drag.resize === 'rot') {
        const b = drag.box; const cx = b.x + b.w / 2; const cy = b.y + b.h / 2; const p = point(e);
        if (drag.a0 == null) { const q = drag.rc ? drag.start0 : drag.start; drag.a0 = Math.atan2(q.y - cy, q.x - cx); }
        let deg = (drag.orig.rot || 0) + (Math.atan2(p.y - cy, p.x - cx) - drag.a0) * 180 / Math.PI;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15; else if (!e.altKey) { const n = Math.round(deg / 45) * 45; if (Math.abs(n - deg) < 4) deg = n; }
        deg = Math.round(((deg + 180) % 360 + 360) % 360 - 180);
        if (deg) l.rot = deg; else delete l.rot;
        return quick();
      }
      if (drag.resize) {
        const p1 = { x: drag.start0.x + dx, y: drag.start0.y + dy };
        resizeLayer(l, drag, unrot(p1, drag.rc), e.shiftKey); guides = e.altKey ? [] : snapResize(c, l, drag, e.shiftKey);
        // Görselin kenar tutamacı kırpar: görsel yerinde ve aynı boyda kalır, kutu açılıp kapanır
        if (drag.img) applyCrop(l, { x: l.x, y: l.y, w: l.w, h: l.h }, drag.img);
        return quick();
      }
      l.x = Math.round(drag.x + dx); l.y = Math.round(drag.y + dy);
      // Mıknatıs: sayfanın ortası/kenarları ve diğer katmanların kenar/ortaları (Alt basılıysa kapalı)
      guides = e.altKey ? [] : snapLayer(c, l).filter(g => !e.shiftKey || (g.x != null ? dx : dy));
      if (e.shiftKey) { if (!dx) l.x = drag.x; if (!dy) l.y = drag.y; }
      quick();
    });
    const end = () => { guides = [];
      if (drag && drag.crop) { drag = null; return quick(); }
      if (drag && drag.marquee) {
        const m = drag.moved && drag.box; drag = null;
        if (m) {
          const ctx = c.getContext('2d');
          const ids = slide().layers.filter(l => !l.hidden && !l.locked).filter(l => { const b = layerBox(ctx, l); return b.x < m.x + m.w && b.x + b.w > m.x && b.y < m.y + m.h && b.y + b.h > m.y; }).map(l => l.id);
          if (ids.length === 1) setSelected(ids[0]); else if (ids.length) { setSelected(null); multi = ids; }
          return redraw();
        }
        return quick();
      }
      if (drag && drag.under && !drag.moved) { const u = drag.under; drag = null; const g = u.group ? groupIds(u.group) : []; if (g.length > 1) { setSelected(null); multi = g; } else setSelected(u.id); return redraw(); }
      if (drag && drag.moved) { markDirty(); redraw({ keepProps: false }); } else if (drag) quick(); drag = null; };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('dblclick', e => {
      const p = point(e);
      const hit = hitTest(c, slide(), p.x, p.y);
      const target = (hit && hit.type === 'text') ? hit : layer();
      if (target && target.type === 'text' && !target.locked) { setSelected(target.id); return startInlineEdit(target); }
      if (crop) return;
      const pic = layer() && layer().type === 'image' ? layer() : hit;
      if (pic && pic.type === 'image' && !pic.locked) { multi = null; return startCrop(pic); }
      if (hit && hit.type !== 'text' && !hit.locked) {
        multi = null; setSelected(hit.id); redraw();
        const many = data.slides.length > 1 || format().cols;
        return ctxMenu(e.clientX, e.clientY, [many ? ['all-slides', format().cols ? 'Tüm tasarıma uygula (bütün kareler)' : 'Tüm tasarıma uygula (bütün sayfalar)'] : null, ['pin', hit.pin ? 'Yeni sayfalarda tekrarlama' : 'Her yeni sayfada tekrarla'], '-', ['dup', 'Çoğalt', 'Ctrl+D'], ['pc-h', 'Sayfada yatay ortala'], ['pc-v', 'Sayfada dikey ortala']].filter(Boolean));
      }
      const t = $('#lp-text'); if (t) t.focus();
    });
    c.addEventListener('keydown', e => {
      if (multi) return; // çoklu seçim tuşları belge düzeyinde
      const l = layer();
      if (!l || l.locked) return;
      if (e.key === 'Enter' && l.type === 'text') { e.preventDefault(); return startInlineEdit(l); }
      const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (k) { e.preventDefault(); const s = e.shiftKey ? 10 : 1; l.x += k[0] * s; l.y += k[1] * s; markDirty(false, `${l.id}:move`); redraw(); }
      if (e.key === 'Delete') { slide().layers = slide().layers.filter(x => x.id !== l.id); setSelected(null); markDirty(); redraw(); }
      if (e.key === 'Escape') { setSelected(null); redraw(); }
    });
    c.addEventListener('keydown', e => { if (e.key === 'Escape' && pageSel) { pageSel = false; drawCtxBar(); } });
    c.addEventListener('wheel', e => { if (!crop) return; e.preventDefault(); crop.r = zoomImage(crop.r, crop.f, zoomOf(crop.r, crop.f) * (e.deltaY < 0 ? 1.06 : 1 / 1.06)); quick(); }, { passive: false });
    // Pencere boyutu değişince tasarım alanı yeniden sığdırılır
    if (view._ro) view._ro.disconnect();
    view._ro = new ResizeObserver(() => fit());
    view._ro.observe($('#ed-stage-area'));
  }

  function pickAsset(onPick, only = null) {
    assets().then(all => {
      const list = only ? all.filter(a => a.category === only) : all;
      const m = openModal({
        title: 'Kütüphaneden görsel', submitLabel: 'Kapat',
        body: list.length ? `<div class="asset-grid">${list.map(a => `<button type="button" class="asset asset-pick" data-pick="${esc(a.id)}"><div class="thumb"><img src="${esc(a.thumbUrl || a.url)}" alt=""></div><div class="meta small">${esc(a.label || a.categoryLabel)}</div></button>`).join('')}</div>`
          : emptyState({ icon: 'image', title: 'Kütüphane boş', text: `<a class="link" href="#/m/${esc(brand.id)}/kutuphane">Kütüphaneye</a> görsel yükle.`, compact: true }),
        onSubmit: async () => {}
      });
      m.form.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (!b) return; onPick(all.find(a => a.id === b.dataset.pick)); m.close(); });
    }).catch(err => toast(err.message, 'error'));
  }

  // Dışa aktarmadan önce tasarım kaydedilir; çıkan dosya ile kayıtlı sürüm aynı olsun. Bağlantı yoksa indirme yine çalışır, kaydı tutulmaz
  async function beginExport() {
    if (post.editingTemplate) return { data: JSON.parse(JSON.stringify(data)), done: async () => {} };
    let keys = null; let snap;
    try {
      let sent = JSON.stringify(data);
      if (dirty) {
        post = (await api.savePost(brand.id, post.id, { data: JSON.parse(sent) })).post;
        if (JSON.stringify(data) === sent) { dirty = false; const b = $('.ed-save'); if (b) b.textContent = 'Kaydet'; }
      }
      const r = await api.postExports(brand.id, post.id);
      keys = r.state.keys; snap = JSON.parse(sent);
    } catch { snap = JSON.parse(JSON.stringify(data)); toast('Tasarım kaydedilemedi; dosya hazırlanıyor ama dışa aktarma kaydı tutulmayacak.', 'info'); }
    return { data: snap, done: async (kind, pages = null) => {
      if (!keys) return;
      try { showExport((await api.recordExport(brand.id, post.id, { kind, pages: pages ? pages.map(i => keys[i]) : keys })).state); } catch { toast('Dosya hazır, ancak dışa aktarma kaydı yazılamadı.', 'info'); }
    } };
  }
  function showExport(s) { const el = $('#ed-export-state'); if (el) el.textContent = exportText(s); }
  async function loadExport() { if (post.editingTemplate) return; try { showExport((await api.postExports(brand.id, post.id)).state); } catch { /* durum okunamazsa menü yine çalışır */ } }

  async function exportSlides(which, to) {
    const at = current;
    const ex = await beginExport();
    const all = ex.data.slides;
    const list = which === 'all' ? all.map((s, i) => [s, i]) : [[all[at], at]];
    for (let idx = 0; idx < list.length; idx++) {
      const [s, i] = list[idx];
      const blob = await slideBlob(s, format());
      const name = `${post.title} ${list.length > 1 || all.length > 1 ? `slayt ${i + 1}` : ''}`.trim();
      if (to === 'drive') await api.driveUpload(brand.id, blob, name, 'image/png');
      else {
        downloadBlob(blob, `${safeName(name)}.png`);
        if (idx < list.length - 1) await new Promise(r => setTimeout(r, 250));
      }
    }
    await ex.done(to === 'drive' ? 'drive' : 'png', list.map(x => x[1]));
    if (to !== 'drive') toast(`${list.length} slayt İndirilenler klasörüne indirildi.`, 'success');
    offerIdeaDelete();
  }
  // Post bir fikirden üretildiyse: dışa aktarınca tekrara düşmemek için fikri havuzdan silme önerisi (oturumda bir kez)
  let ideaAsked = false;
  function offerIdeaDelete() {
    if (ideaAsked || !data.idea || !data.idea.id) return;
    ideaAsked = true;
    const host = document.getElementById('toasts');
    if (!host) return;
    const el = document.createElement('div');
    el.className = 'toast toast-info idea-del-toast';
    el.setAttribute('role', 'status');
    el.innerHTML = `<span>Bu post <b>"${esc(data.idea.title)}"</b> fikrinden. Tekrara düşmemek için fikri havuzdan silelim mi?</span>
      <span class="row"><button type="button" class="btn btn-sm btn-primary" data-yes>Havuzdan sil</button><button type="button" class="btn btn-sm" data-no>Kalsın</button></span>`;
    host.appendChild(el);
    const close = () => el.remove();
    const timer = setTimeout(close, 20000);
    el.querySelector('[data-no]').addEventListener('click', () => { clearTimeout(timer); close(); });
    el.querySelector('[data-yes]').addEventListener('click', async () => {
      clearTimeout(timer);
      try { await api.deleteIdea(brand.id, data.idea.id); toast('Fikir havuzdan silindi (çöp kutusundan geri alınabilir).', 'success'); } catch (err) { toast(/bulunamad/i.test(err.message) ? 'Fikir zaten havuzda yok.' : err.message, 'info'); }
      close();
    });
  }

  const closeMenus = () => view.querySelectorAll('[data-drop]').forEach(d => { d.hidden = true; });
  const intoTile = l => {
    const t = tileInfo(); if (!t) return l;
    const F = format(); const w = l.w || 0; const h = l.h || (l.type === 'qr' ? w : 0);
    const ox = t.col * t.w; const oy = t.row * t.h;
    if (w <= t.w) l.x = Math.round(Math.abs(l.x + w / 2 - F.w / 2) < 3 ? ox + (t.w - w) / 2 : l.x + w / 2 > F.w / 2 ? ox + t.w - (F.w - l.x) : ox + l.x);
    if (F.h > t.h * 1.05 && h <= t.h) l.y = Math.round(Math.abs(l.y + h / 2 - F.h / 2) < 3 ? oy + (t.h - h) / 2 : l.y + h / 2 > F.h / 2 ? oy + t.h - (F.h - l.y) : oy + l.y);
    return l;
  };
  // placed: yer zaten açık kareye göre verildi (fareyle bırakma, yapıştırma, çoğaltma)
  const addLayer = (l, placed = false) => { slide().layers.push(placed ? l : intoTile(l)); setSelected(l.id); markDirty(); redraw(); };
  // Gruplar: aynı "group" değerini taşıyan katmanlar birlikte seçilir ve taşınır
  const groupIds = g => slide().layers.filter(l => l.group === g).map(l => l.id);
  const selIds = () => multi || (selected ? [selected] : []);
  function groupSel() {
    const ids = selIds();
    if (ids.length < 2) return toast('Gruplamak için en az iki katman seç (Shift+tık ya da Ctrl+A).', 'info', 2500);
    const g = 'g' + uid();
    slide().layers.forEach(l => { if (ids.includes(l.id)) l.group = g; });
    multi = ids; setSelected(null); markDirty(); redraw();
    toast(`${ids.length} katman gruplandı. Gruptaki tek katmanı seçmek için Alt+tık.`, 'success', 2500);
  }
  function ungroup() {
    const ids = selIds();
    const gs = new Set(slide().layers.filter(l => ids.includes(l.id) && l.group).map(l => l.group));
    if (!gs.size) return toast('Seçili katmanlarda grup yok.', 'info', 1800);
    slide().layers.forEach(l => { if (gs.has(l.group)) delete l.group; });
    markDirty(); redraw(); toast('Grup çözüldü.', 'success', 1800);
  }
  // Katman sırası: öne/arkaya (bir adım ya da en uca)
  function reorder(dir) {
    const ids = selIds(); if (!ids.length) return;
    const arr = slide().layers;
    const picked = arr.filter(l => ids.includes(l.id)); const rest = arr.filter(l => !ids.includes(l.id));
    if (dir === 'front') slide().layers = [...rest, ...picked];
    else if (dir === 'back') slide().layers = [...picked, ...rest];
    else {
      const idx = arr.findIndex(l => ids.includes(l.id));
      if (dir === 'up') { const last = arr.map((l, i) => (ids.includes(l.id) ? i : -1)).filter(i => i >= 0).pop(); if (last >= arr.length - 1) return; const nxt = arr[last + 1]; slide().layers = arr.filter(l => l !== nxt); slide().layers.splice(slide().layers.findIndex(l => ids.includes(l.id)), 0, nxt); }
      else { if (idx <= 0) return; const prv = arr[idx - 1]; slide().layers = arr.filter(l => l !== prv); const lastSel = slide().layers.map((l, i) => (ids.includes(l.id) ? i : -1)).filter(i => i >= 0).pop(); slide().layers.splice(lastSel + 1, 0, prv); }
    }
    markDirty(); redraw();
  }
  // Yeni sayfa: türüne göre mevcut sayfalardan yerleşim alınır; sabitlenen öğeler (pin) ve zemin korunur
  function newPage(kind) {
    if (data.slides.length >= 10) return toast('En fazla 10 slayt olabilir.', 'info');
    const clone = s => { const c = JSON.parse(JSON.stringify(s)); delete c.frame; c.layers.forEach(l => { l.id = uid(); }); return c; };
    const n = data.slides.length;
    let page;
    if (kind === 'kapak') page = clone(data.slides[0]);
    else if (kind === 'kapanis') page = clone(data.slides[n - 1]);
    else if (kind === 'bilgi') page = clone(data.slides[n >= 3 ? Math.min(current === 0 || current === n - 1 ? 1 : current, n - 2) : current]);
    else if (kind === 'cogalt') page = clone(slide());
    else {
      const cur = slide();
      page = { bg: cur.bg, layers: cur.layers.filter(l => l.pin).map(l => Object.assign(JSON.parse(JSON.stringify(l)), { id: uid() })) };
      if (cur.bgImage) page.bgImage = JSON.parse(JSON.stringify(cur.bgImage));
      if (cur.bgGradient) page.bgGradient = JSON.parse(JSON.stringify(cur.bgGradient));
    }
    // Zemin sabitlendiyse her yeni sayfa bu sayfanın zeminiyle açılır
    if (data.bgPin) { const cur = slide(); page.bg = cur.bg; if (cur.bgGradient) page.bgGradient = JSON.parse(JSON.stringify(cur.bgGradient)); else delete page.bgGradient; if (cur.bgImage) page.bgImage = JSON.parse(JSON.stringify(cur.bgImage)); else delete page.bgImage; }
    data.slides.splice(current + 1, 0, page); current++; setSelected(null); multi = null; markDirty(); shell();
    toast({ kapak: 'Kapak sayfası eklendi.', bilgi: 'Bilgi sayfası eklendi.', kapanis: 'Kapanış sayfası eklendi.', cogalt: 'Sayfa çoğaltıldı.' }[kind] || 'Sayfa eklendi; sabitlenen öğeler ve zemin korundu.', 'success', 2000);
  }
  // Sağ tık / uzun dokunma menüsü
  function ctxMenu(x, y, items) {
    document.querySelectorAll('.ctx-menu').forEach(m => m.remove());
    const m = document.createElement('div');
    m.className = 'ctx-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = items.map(it => (it === '-' ? '<hr>' : `<button type="button" role="menuitem" data-ctx="${it[0]}" ${it[3] ? 'disabled' : ''}>${it[1]}${it[2] ? `<span class="ed-hint">${it[2]}</span>` : ''}</button>`)).join('');
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = `${Math.min(x, innerWidth - r.width - 8)}px`; m.style.top = `${Math.min(y, innerHeight - r.height - 8)}px`;
    const close = ev => { if (ev && ev.type === 'keydown' && ev.key !== 'Escape') return; m.remove(); document.removeEventListener('mousedown', outside, true); document.removeEventListener('keydown', close, true); };
    const outside = ev => { if (!m.contains(ev.target)) close(); };
    setTimeout(() => { document.addEventListener('mousedown', outside, true); document.addEventListener('keydown', close, true); }, 0);
    m.addEventListener('click', ev => { const b = ev.target.closest('[data-ctx]'); if (!b) return; close(); runCtx(b.dataset.ctx); });
    const first = m.querySelector('button:not([disabled])'); if (first) first.focus();
  }
  function layerMenu(x, y) {
    const ids = selIds(); const one = layer();
    const grouped = slide().layers.some(l => ids.includes(l.id) && l.group);
    const anyLocked = slide().layers.some(l => ids.includes(l.id) && l.locked);
    const anyPin = slide().layers.some(l => ids.includes(l.id) && l.pin);
    if (!ids.length) return ctxMenu(x, y, [['paste', 'Yapıştır', 'Ctrl+V', !clip], ['all', 'Tümünü seç', 'Ctrl+A'], '-', ['page-dup', 'Sayfayı çoğalt'], ['page-new', 'Yeni boş sayfa (sabit öğelerle)']]);
    ctxMenu(x, y, [['copy', 'Kopyala', 'Ctrl+C'], ['paste', 'Yapıştır', 'Ctrl+V', !clip], ['dup', 'Çoğalt', 'Ctrl+D'], ['del', 'Sil', 'Delete'], '-',
      ['front', 'En öne getir'], ['up', 'Bir öne'], ['down', 'Bir arkaya'], ['back', 'En arkaya gönder'], '-',
      ['rot90', '90° sağa döndür'], '-',
      ['lock', anyLocked ? 'Kilidi aç' : 'Kilitle'], ['pin', anyPin ? 'Yeni sayfalarda tekrarlama' : 'Her yeni sayfada tekrarla'],
      ids.length > 1 ? ['group', 'Grupla', 'Ctrl+G'] : null,
      '-', ...(ids.length > 1
        ? [['al-l', 'Sola hizala'], ['al-c', 'Yatayda ortala'], ['al-r', 'Sağa hizala'], ['al-t', 'Üste hizala'], ['al-m', 'Dikeyde ortala'], ['al-b', 'Alta hizala'],
          ids.length > 2 ? ['ds-h', 'Yatayda eşit aralıkla dağıt'] : null, ids.length > 2 ? ['ds-v', 'Dikeyde eşit aralıkla dağıt'] : null]
        : []), ['pc-h', ids.length > 1 ? 'Sayfada yatay ortala (birlikte)' : 'Sayfada yatay ortala'], ['pc-v', ids.length > 1 ? 'Sayfada dikey ortala (birlikte)' : 'Sayfada dikey ortala'], grouped ? ['ungroup', 'Grubu çöz', 'Ctrl+Shift+G'] : null,
      one && (data.slides.length > 1 || format().cols) ? ['all-slides', format().cols ? 'Bütün karelere aynı yere uygula' : 'Bütün sayfalara aynı yere uygula'] : null].filter(Boolean));
  }
  // Hizalama ve eşit dağıtma: ölçü katmanın gerçek kutusundan alınır (yazıda satır sayısına göre yükseklik)
  function arrangeSel(a, items) {
    const ctx = $('#stage').getContext('2d'); const F = format();
    const bx = items.filter(l => !l.locked).map(l => ({ l, b: layerBox(ctx, l) }));
    if (!bx.length) return toast('Seçili öğeler kilitli.', 'info');
    const move = (o, dx, dy) => { o.l.x = Math.round(o.l.x + dx); o.l.y = Math.round(o.l.y + dy); };
    const minX = Math.min(...bx.map(o => o.b.x)); const maxX = Math.max(...bx.map(o => o.b.x + o.b.w));
    const minY = Math.min(...bx.map(o => o.b.y)); const maxY = Math.max(...bx.map(o => o.b.y + o.b.h));
    const spread = (k, d, lo, hi) => {
      const s = [...bx].sort((p, q) => p.b[k] - q.b[k]);
      const gap = (hi - lo - s.reduce((n, o) => n + o.b[d], 0)) / (s.length - 1);
      let cur = lo;
      s.forEach(o => { move(o, k === 'x' ? cur - o.b.x : 0, k === 'y' ? cur - o.b.y : 0); cur += o.b[d] + gap; });
    };
    const ti = tileInfo(); const A = ti ? { x: ti.col * ti.w, y: ti.row * ti.h, w: ti.w, h: ti.h } : { x: 0, y: 0, w: F.w, h: F.h };
    if (a === 'pc-h') bx.forEach(o => move(o, A.x + (A.w - (maxX - minX)) / 2 - minX, 0));
    else if (a === 'pc-v') bx.forEach(o => move(o, 0, A.y + (A.h - (maxY - minY)) / 2 - minY));
    else if (a === 'al-l') bx.forEach(o => move(o, minX - o.b.x, 0));
    else if (a === 'al-c') bx.forEach(o => move(o, (minX + maxX) / 2 - (o.b.x + o.b.w / 2), 0));
    else if (a === 'al-r') bx.forEach(o => move(o, maxX - (o.b.x + o.b.w), 0));
    else if (a === 'al-t') bx.forEach(o => move(o, 0, minY - o.b.y));
    else if (a === 'al-m') bx.forEach(o => move(o, 0, (minY + maxY) / 2 - (o.b.y + o.b.h / 2)));
    else if (a === 'al-b') bx.forEach(o => move(o, 0, maxY - (o.b.y + o.b.h)));
    else if (a === 'ds-h' && bx.length > 2) spread('x', 'w', minX, maxX);
    else if (a === 'ds-v' && bx.length > 2) spread('y', 'h', minY, maxY);
    markDirty(); redraw();
  }
  function runCtx(a) {
    if (a.startsWith('pt-')) return newPage(a.slice(3));
    const ids = selIds();
    const items = slide().layers.filter(l => ids.includes(l.id));
    if (/^(al|ds|pc)-/.test(a)) return arrangeSel(a, items);
    if (a === 'copy') { clip = JSON.parse(JSON.stringify(items.length > 1 ? items : items[0])); markClip(); return toast('Kopyalandı; Ctrl+V ile yapıştır.', 'info', 1500); }
    if (a === 'paste') return clip && pasteLayer(clip);
    if (a === 'dup') return pasteLayer(JSON.parse(JSON.stringify(items.length > 1 ? items : items[0])));
    if (a === 'del') { slide().layers = slide().layers.filter(l => !ids.includes(l.id)); multi = null; setSelected(null); markDirty(); return redraw(); }
    if (['front', 'back', 'up', 'down'].includes(a)) return reorder(a);
    if (a === 'lock') { const on = !items.some(l => l.locked); items.forEach(l => { if (on) l.locked = true; else delete l.locked; }); if (on) { multi = null; setSelected(null); } markDirty(); return redraw(); }
    if (a === 'pin') { const on = !items.some(l => l.pin); items.forEach(l => { if (on) l.pin = true; else delete l.pin; }); markDirty(); toast(on ? 'Yeni boş sayfalarda aynı yerde tekrarlanacak.' : 'Tekrarlama kaldırıldı.', 'success', 2200); return redraw(); }
    if (a === 'rot90') { items.forEach(l => { const r = ((((l.rot || 0) + 90) + 180) % 360 + 360) % 360 - 180; if (r) l.rot = r; else delete l.rot; }); markDirty(); return redraw(); }
    if (a === 'group') return groupSel();
    if (a === 'ungroup') return ungroup();
    if (a === 'all') { setSelected(null); multi = slide().layers.map(l => l.id); return quick(); }
    if (a === 'all-slides') return applyAll();
    if (a === 'page-dup') return newPage('cogalt');
    if (a === 'page-new') return newPage('bos');
    if (a.startsWith('pg-')) { pageAction(a.slice(3)); view._ctxPage = null; }
  }
  // Sayfa menüsü (slayt şeridinde sağ tık): çoğalt, kopyala, yapıştır, taşı, sil
  let pageClip = null;
  function pageAction(a) {
    const i = view._ctxPage != null ? view._ctxPage : current;
    if (a === 'dup' || a === 'paste') {
      if (data.slides.length >= 10) return toast('En fazla 10 slayt olabilir.', 'info');
      const src = a === 'dup' ? data.slides[i] : pageClip; if (!src) return;
      const c = JSON.parse(JSON.stringify(src)); c.layers.forEach(l => { l.id = uid(); });
      data.slides.splice(i + 1, 0, c); current = i + 1;
    } else if (a === 'copy') { pageClip = JSON.parse(JSON.stringify(data.slides[i])); return toast('Sayfa kopyalandı; sağ tık → Sayfayı yapıştır.', 'info', 1800); }
    else if (a === 'left' || a === 'right') { const j = i + (a === 'left' ? -1 : 1); if (j < 0 || j >= data.slides.length) return; [data.slides[i], data.slides[j]] = [data.slides[j], data.slides[i]]; current = j; }
    else if (a === 'del') { if (data.slides.length <= 1 || !confirm('Bu sayfa silinsin mi?')) return; data.slides.splice(i, 1); current = Math.max(0, Math.min(current, data.slides.length - 1)); }
    setSelected(null); multi = null; markDirty(); shell();
  }

  // 11.8 Tüm slaytlara uygula: seçili katmanın karşılığı öbür slaytlarda bulunur ve aynı hâle getirilir.
  // Yazı: aynı roldeki yazının stili (metni değil). Görsel: aynı kaynaklı (değiştirildiyse eski kaynaklı) ya da aynı yerdeki
  // görsel; hiç yoksa slayta eklenir (ör. logo). Şekil/QR: aynı türde ve yakın yerdeki katman.
  // Seri panosu: seçili katman her panonun her karesinde aynı göreli yere işlenir (logo, etiket, yazı stili).
  // Kareden geniş katmanlar (panoya yayılan çizgi, fotoğraf) bu yola girmez.
  function applyAllTiles(src, ref, F) {
    const rows = F.rows || 1; const tw = F.w / F.cols; const th = F.h / rows;
    const hOf = o => o.h || o.size || 0;
    const tileAt = o => ({ c: Math.max(0, Math.min(F.cols - 1, Math.floor((o.x + (o.w || 0) / 2) / tw))), r: Math.max(0, Math.min(rows - 1, Math.floor((o.y + hOf(o) / 2) / th))) });
    const near = (a, b) => Math.abs(a.x - b.x) < 60 && Math.abs(a.y - b.y) < 60;
    const st = tileAt(ref);
    const STYLE = ['font', 'weight', 'size', 'color', 'align', 'w', 'opacity'];
    let changed = 0; let added = 0;
    data.slides.forEach((sl, i) => {
      for (let r = 0; r < rows; r++) for (let c = 0; c < F.cols; c++) {
        if (i === current && c === st.c && r === st.r) continue;
        const dx = (c - st.c) * tw; const dy = (r - st.r) * th;
        const at = { x: ref.x + dx, y: ref.y + dy };
        const pool = sl.layers.filter(l => l !== src);
        let match;
        if (src.type === 'text') match = pool.find(l => l.type === 'text' && near(l, at) && Math.abs((l.size || 0) - (ref.size || 0)) < (ref.size || 40) * 0.5);
        else if (src.type === 'image') match = pool.find(l => l.type === 'image' && near(l, at) && Math.abs(l.w - ref.w) < 80)
          || pool.find(l => { if (l.type !== 'image' || !(l.src === ref.src || (src.prevSrc && l.src === src.prevSrc) || (ref.assetId && l.assetId === ref.assetId))) return false; const t = tileAt(l); return t.c === c && t.r === r && l.w <= tw * 1.1; });
        else match = pool.find(l => l.type === src.type && (l.shape || '') === (ref.shape || '') && near(l, at));
        if (match) {
          if (src.type === 'text') { STYLE.forEach(k => { if (src[k] !== undefined) match[k] = src[k]; }); ['italic', 'underline', 'strike', 'upper', 'highlight', 'lineHeight', 'letterSpacing'].forEach(k => { if (src[k] !== undefined) match[k] = src[k]; else delete match[k]; }); }
          else Object.assign(match, JSON.parse(JSON.stringify(Object.assign({}, src, { id: match.id }))));
          match.x = src.x + dx; match.y = src.y + dy; changed++;
        } else if (src.type !== 'text') {
          sl.layers.push(JSON.parse(JSON.stringify(Object.assign({}, src, { id: Math.random().toString(36).slice(2, 10), x: src.x + dx, y: src.y + dy }))));
          added++;
        }
      }
    });
    if (!changed && !added) return toast('Öbür karelerde bu katmanın karşılığı bulunamadı.', 'info');
    selSnap = JSON.parse(JSON.stringify(src));
    markDirty(); redraw();
    toast(`Bütün panolarda ${changed} karede güncellendi${added ? `, ${added} kareye eklendi` : ''}. Geri almak için Ctrl+Z.`, 'success', 4500);
  }
  function applyAll() {
    const src = layer();
    const ref = selSnap && selSnap.id === src.id ? selSnap : src;
    { const F = format(); if (F.cols && (src.w || 0) <= (F.w / F.cols) * 1.1) return applyAllTiles(src, ref, F); }
    const near = (a, b) => Math.abs(a.x - b.x) < 60 && Math.abs(a.y - b.y) < 60;
    const STYLE = ['font', 'weight', 'size', 'color', 'align', 'w', 'x', 'y', 'opacity'];
    let changed = 0; let added = 0;
    data.slides.forEach((sl, i) => {
      if (i === current) return;
      let match = null; let twin = false;
      // Önce birebir eş (seçildiği andaki hâliyle aynı olan) aranır: eşte yazının kendisi de güncellenir
      if (ref !== src) { match = twinOf(sl, ref) || null; twin = Boolean(match); }
      if (match) { /* eş bulundu */ }
      else if (src.type === 'text') match = sl.layers.find(l => l.type === 'text' && l.role && l.role !== 'text' && l.role === src.role) || sl.layers.find(l => l.type === 'text' && near(l, ref));
      else if (src.type === 'image') match = sl.layers.find(l => l.type === 'image' && (l.src === src.src || (src.prevSrc && l.src === src.prevSrc) || (src.prevAssetId && l.assetId === src.prevAssetId) || (src.assetId && l.assetId === src.assetId))) || sl.layers.find(l => l.type === 'image' && near(l, ref) && Math.abs(l.w - ref.w) < 80);
      else match = sl.layers.find(l => l.type === src.type && (l.shape || '') === (ref.shape || '') && near(l, ref));
      if (match) {
        if (src.type === 'text') { STYLE.forEach(k => { if (src[k] !== undefined) match[k] = src[k]; }); ['italic', 'underline', 'strike', 'upper', 'highlight', 'lineHeight', 'letterSpacing'].forEach(k => { if (src[k] !== undefined) match[k] = src[k]; else delete match[k]; }); if (twin) match.text = src.text; }
        else Object.assign(match, JSON.parse(JSON.stringify(Object.assign({}, src, { id: match.id }))));
        changed++;
      } else if (src.type !== 'text') {
        sl.layers.push(JSON.parse(JSON.stringify(Object.assign({}, src, { id: Math.random().toString(36).slice(2, 10) }))));
        added++;
      }
    });
    if (!changed && !added) return toast('Öbür slaytlarda bu katmanın karşılığı bulunamadı.', 'info');
    selSnap = JSON.parse(JSON.stringify(src));
    markDirty();
    redraw();
    toast(`${changed} slaytta güncellendi${added ? `, ${added} slayta eklendi` : ''}. Geri almak için Ctrl+Z.`, 'success', 4500);
  }

  // 11.9 Klavye kısayolları (yazı alanındayken tarayıcının kendi kısayolları çalışır):
  // Ctrl+C / Ctrl+X katmanı kopyalar / keser, Ctrl+V yapıştırır; panoda görsel varsa (ör. ekrandan kırpılan) tasarıma
  // görsel olarak eklenir. Ctrl+Z geri al, Ctrl+Y ya da Ctrl+Shift+Z yinele, Ctrl+D çoğalt, Delete sil.
  if (clipBrand !== brand.id) { clip = null; clipBrand = brand.id; }
  // Sistem panosunda eski bir görsel kalmışsa Ctrl+V onu yapıştırırdı: kopyalayınca panoya kısa bir not yazılır,
  // böylece son kopyalanan şey (katman) yapışır. Sonradan dışarıdan görsel kopyalanırsa yine görsel yapışır.
  // Not, katmanın kendisini de taşır: başka sekmede ya da sayfa yenilendikten sonra da yapıştırılabilir.
  const markClip = () => {
    clipMarked = false;
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(CLIP_TAG + JSON.stringify({ b: brand.id, l: clip })).then(() => { clipMarked = true; }, () => {}); } catch { /* pano izni yok */ }
  };
  // Panodaki nottan katmanlar; görseller yalnız bu markanın dosyasıysa alınır
  const readClip = text => {
    try {
      const { b, l } = JSON.parse(text.slice(CLIP_TAG.length));
      const all = [].concat(l).filter(x => x && typeof x === 'object' && ['text', 'image', 'shape', 'vector', 'qr'].includes(x.type) && [x.x, x.y].every(Number.isFinite));
      const ok = all.filter(x => x.type !== 'image' || b === brand.id || /^\/api\/elements\//.test(String(x.src)));
      if (ok.length < all.length) toast('Başka markanın görselleri yapıştırılmadı; yazı ve şekiller alındı.', 'info', 4000);
      return ok.length > 1 ? ok : ok[0] || null;
    } catch { return null; }
  };
  // Yalnızca yazı girilen alanlar "yazıyor" sayılır; renk, kaydırıcı, seçim, kutucuk ve sayı alanında kısayollar çalışır
  const typing = el => el && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && ['text', 'search', 'email', 'url', 'tel', 'password', ''].includes(el.type || '')));
  const alive = () => view.isConnected && $('#stage');
  const toOpenTile = list => {
    const ti = tileInfo(); if (!ti || !list.length) return;
    const a = list[0]; if ((a.w || 0) > ti.w * 1.1) return;
    const rowsN = Math.max(1, Math.round(ti.total / ti.cols));
    const col = Math.max(0, Math.min(ti.cols - 1, Math.floor((a.x + (a.w || 0) / 2) / ti.w)));
    const row = Math.max(0, Math.min(rowsN - 1, Math.floor((a.y + (a.h || a.size || 0) / 2) / ti.h)));
    const dx = (ti.col - col) * ti.w; const dy = (ti.row - row) * ti.h;
    list.forEach(c => { c.x += dx; c.y += dy; });
  };
  const pasteLayer = l => {
    // Çoklu kopya: hepsi birlikte yapıştırılır ve seçili kalır
    if (Array.isArray(l)) {
      const copies = l.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { id: Math.random().toString(36).slice(2, 10) }));
      toOpenTile(copies);
      const same = copies.every(c => slide().layers.some(o => o.x === c.x && o.y === c.y));
      copies.forEach(c => { if (same) { c.x += 24; c.y += 24; } slide().layers.push(c); });
      setSelected(null); multi = copies.map(c => c.id); markDirty(); return redraw();
    }
    // Tek katman: hedef sayfada o konum boşsa TAM AYNI yere yapışır (logoyu öbür sayfaya aynı yere koymak için);
    // aynı yerde zaten bir katman varsa üst üste binmesin diye biraz kaydırılır
    const c = JSON.parse(JSON.stringify(l)); c.id = Math.random().toString(36).slice(2, 10);
    toOpenTile([c]);
    if (slide().layers.some(o => o.x === c.x && o.y === c.y)) { c.x += 24; c.y += 24; }
    addLayer(c, true);
  };
  // Arka plan kaldırma. Zemin rengi görselin bütün kenarından okunur (iki tonlu zemin de tanınır); kenardan içeri doğru
  // zemine benzeyen pikseller silinir, hafif renk geçişleri (gölge, gradyan) izlenir. Kenar pikselleri yarı saydamlaşır ve
  // zemin renginden arındırılır (beyaz hale kalmaz). Önizleme penceresinde hassasiyet ayarlanır; istenirse içte kalan
  // zemin boşlukları da (harflerin içi) silinir. Karmaşık fotoğraf zemininde iyi sonuç vermez ve bunu açıkça söyler.
  function cutBg(d, w, h, o = {}) {
    const N = w * h;
    const bs = []; const sx = Math.max(1, w >> 8); const sy = Math.max(1, h >> 8);
    for (let x = 0; x < w; x += sx) bs.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y += sy) bs.push(y * w, y * w + w - 1);
    let clear = 0; const bins = new Map();
    for (const p of bs) { const i = p * 4; if (d[i + 3] < 20) { clear++; continue; } const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4); const v = bins.get(k) || [0, 0, 0, 0]; v[0]++; v[1] += d[i]; v[2] += d[i + 1]; v[3] += d[i + 2]; bins.set(k, v); }
    if (clear > bs.length * 0.6) return { already: true };
    const solidN = Math.max(1, bs.length - clear);
    const pal = [...bins.values()].sort((x, y) => y[0] - x[0]).filter((v, i) => i === 0 || (i < 4 && v[0] >= solidN * 0.08)).map(v => [v[1] / v[0], v[2] / v[0], v[3] / v[0]]);
    let NB = 0;
    const nd = i => { let m = 1e12; for (let k = 0; k < pal.length; k++) { const c = pal[k]; const dr = d[i] - c[0]; const dg = d[i + 1] - c[1]; const db = d[i + 2] - c[2]; const v = dr * dr + dg * dg + db * db; if (v < m) { m = v; NB = k; } } return Math.sqrt(m); };
    // Otomatik hassasiyet: kenardaki renk dalgalanmasına göre (JPEG gürültüsü, hafif gölge)
    let sum = 0; for (const p of bs) { if (d[p * 4 + 3] >= 20) sum += Math.min(80, nd(p * 4)); }
    const auto = Math.round(Math.max(24, Math.min(70, 26 + 2.2 * (sum / solidN))));
    const T = o.tol > 0 ? o.tol : auto; const T2 = T * 2.2; const G = Math.max(6, T * 0.22);
    let flatN = 0; for (const p of bs) { if (d[p * 4 + 3] >= 20 && nd(p * 4) < T) flatN++; }
    const seen = new Uint8Array(N); const st = new Int32Array(N); let sp = 0;
    const tryPush = (p, q) => {
      if (seen[p]) return; const i = p * 4;
      if (d[i + 3] < 20) { seen[p] = 1; st[sp++] = p; return; }
      const v = nd(i);
      if (v < T) { seen[p] = 1; st[sp++] = p; return; }
      if (q >= 0 && v < T2) { const j = q * 4; if (d[j + 3] >= 20 && Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]) < G) { seen[p] = 1; st[sp++] = p; } }
    };
    for (let x = 0; x < w; x++) { tryPush(x, -1); tryPush((h - 1) * w + x, -1); }
    for (let y = 0; y < h; y++) { tryPush(y * w, -1); tryPush(y * w + w - 1, -1); }
    let removed = 0;
    while (sp) {
      const p = st[--sp]; removed++;
      const x = p % w; const y = (p - x) / w;
      if (x > 0) tryPush(p - 1, p); if (x < w - 1) tryPush(p + 1, p); if (y > 0) tryPush(p - w, p); if (y < h - 1) tryPush(p + w, p);
    }
    // İçte kalan zemin boşlukları: zemine çok yakın renkli, yeterince büyük kapalı bölgeler
    if (o.holes) {
      const TH = T * 0.6; const minA = Math.max(24, Math.round(N * 0.0003)); const lab = new Uint8Array(N);
      for (let s0 = 0; s0 < N; s0++) {
        if (seen[s0] || lab[s0] || d[s0 * 4 + 3] < 20 || nd(s0 * 4) >= TH) continue;
        let n = 0; sp = 0; st[sp++] = s0; lab[s0] = 1; const first = removed;
        const comp = [];
        while (sp) {
          const p = st[--sp]; comp.push(p); n++;
          const x = p % w; const y = (p - x) / w;
          for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) { if (q < 0 || seen[q] || lab[q] || d[q * 4 + 3] < 20 || nd(q * 4) >= TH) continue; lab[q] = 1; st[sp++] = q; }
        }
        if (n >= minA) { for (const p of comp) seen[p] = 1; removed = first + n; }
      }
    }
    // Kenar: silinen bölgeye komşu pikseller zemine yakınlığı kadar saydamlaşır ve zemin renginden arındırılır
    const edge = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x; if (seen[p]) continue;
      if ((x > 0 && seen[p - 1]) || (x < w - 1 && seen[p + 1]) || (y > 0 && seen[p - w]) || (y < h - 1 && seen[p + w])) edge.push(p);
    }
    for (const p of edge) {
      const i = p * 4; const v = nd(i); const a = Math.max(0.12, Math.min(1, (v - T * 0.3) / (T * 1.5)));
      if (a >= 1) continue;
      const c = pal[NB];
      d[i] = Math.max(0, Math.min(255, Math.round((d[i] - c[0] * (1 - a)) / a))); d[i + 1] = Math.max(0, Math.min(255, Math.round((d[i + 1] - c[1] * (1 - a)) / a))); d[i + 2] = Math.max(0, Math.min(255, Math.round((d[i + 2] - c[2] * (1 - a)) / a)));
      d[i + 3] = Math.round(d[i + 3] * a);
    }
    for (let p = 0; p < N; p++) if (seen[p]) d[p * 4 + 3] = 0;
    return { removed: removed / N, flat: flatN / solidN, tol: T };
  }
  async function removeBg(btn) {
    const l = layer();
    if (!l || l.type !== 'image') return;
    let img;
    try {
      img = await busy(btn, async () => {
        const blob = await (await fetch(l.src)).blob();
        const im = new Image(); const u = URL.createObjectURL(blob); im.src = u;
        try { await im.decode(); } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
        return im;
      });
    } catch (err) { return toast(err.message, 'error'); }
    const grab = max => {
      const k = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round((img.naturalWidth || 600) * k)); const h = Math.max(1, Math.round((img.naturalHeight || 600) * k));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0, w, h);
      return { cv, cx, w, h, im: cx.getImageData(0, 0, w, h) };
    };
    const pv = grab(560);
    const first = cutBg(new Uint8ClampedArray(pv.im.data), pv.w, pv.h, {});
    if (first.already) return toast('Bu görselin arka planı zaten saydam.', 'info');
    const m = openModal({
      title: 'Arka planı kaldır', submitLabel: 'Uygula',
      body: `<div class="bgr-prev"><canvas id="bgr-cv" width="${pv.w}" height="${pv.h}"></canvas></div>
        <div class="field mt-3"><label for="bgr-tol">Hassasiyet <span class="xsmall muted">· zemin kalıyorsa artır, görselin kendisi siliniyorsa azalt</span></label><input type="range" id="bgr-tol" min="6" max="130" step="2" value="${first.tol}"></div>
        <label class="row small"><input type="checkbox" id="bgr-holes"> <span>İçte kalan zemin boşluklarını da sil (harflerin içi, kulp arası gibi)</span></label>
        <p class="small muted mt-2" id="bgr-note"></p>`,
      onSubmit: async () => {
        const full = grab(1800);
        const r = cutBg(full.im.data, full.w, full.h, { tol: Number(m.form.querySelector('#bgr-tol').value), holes: m.form.querySelector('#bgr-holes').checked });
        if (r.removed < 0.005) throw new Error('Silinecek zemin bulunamadı. Hassasiyeti artırıp yeniden dene.');
        if (r.removed > 0.985) throw new Error('Görselin neredeyse tamamı siliniyor. Hassasiyeti azalt.');
        full.cx.putImageData(full.im, 0, 0);
        const out = await new Promise(res => full.cv.toBlob(res, 'image/png'));
        const { asset } = await api.uploadAsset(brand.id, new File([out], 'arka-plansiz.png', { type: 'image/png' }), 'brand_image', 'Arka planı kaldırılmış görsel');
        assetCache = null;
        Object.assign(l, { prevSrc: l.prevSrc || l.src, prevAssetId: l.prevAssetId || l.assetId, src: asset.url, assetId: asset.id });
        markDirty(); redraw();
        toast('Arka plan kaldırıldı (asıl görsel kütüphanede duruyor; Ctrl+Z ile geri alınır).', 'success', 4500);
      }
    });
    const cvp = m.form.querySelector('#bgr-cv'); const cxp = cvp.getContext('2d'); const note = m.form.querySelector('#bgr-note');
    const draw = () => {
      const im = new ImageData(new Uint8ClampedArray(pv.im.data), pv.w, pv.h);
      const r = cutBg(im.data, pv.w, pv.h, { tol: Number(m.form.querySelector('#bgr-tol').value), holes: m.form.querySelector('#bgr-holes').checked });
      cxp.clearRect(0, 0, pv.w, pv.h); cxp.putImageData(im, 0, 0);
      note.textContent = r.removed < 0.005 ? 'Henüz silinen bir zemin yok; hassasiyeti artır.'
        : r.removed > 0.985 ? 'Görselin neredeyse tamamı siliniyor; hassasiyeti azalt.'
          : r.flat < 0.55 ? 'Bu görselin zemini tek renk değil (fotoğraf ya da desen). Bu araç düz ya da hafif geçişli zeminde iyi çalışır; sonuç kusurlu olabilir.'
            : `Görselin yüzde ${Math.round(r.removed * 100)} kadarı zemin olarak siliniyor. Damalı alan saydam kalacak yerdir.`;
    };
    m.form.querySelector('#bgr-tol').addEventListener('input', draw);
    m.form.querySelector('#bgr-holes').addEventListener('change', draw);
    draw();
  }
  async function pasteImage(file) {
    try {
      toast('Görsel ekleniyor…', 'info', 1500);
      const { asset } = await api.uploadAsset(brand.id, file, 'brand_image', (file.name || 'Yapıştırılan görsel').replace(/\.[^.]+$/, '').slice(0, 80) || 'Yapıştırılan görsel');
      assetCache = null;
      const F = format();
      const img = new Image(); img.src = asset.url; await img.decode().catch(() => {});
      const k = Math.min(1, (F.w * 0.6) / (img.naturalWidth || F.w), (F.h * 0.6) / (img.naturalHeight || F.h));
      const w = Math.round((img.naturalWidth || F.w * 0.5) * k); const h = Math.round((img.naturalHeight || F.h * 0.5) * k);
      addLayer({ id: Math.random().toString(36).slice(2, 10), type: 'image', assetId: asset.id, src: asset.url, x: Math.round((F.w - w) / 2), y: Math.round((F.h - h) / 2), w, h });
      toast('Görsel tasarıma eklendi (kütüphanede de saklandı).', 'success');
    } catch (err) { toast(err.message, 'error'); }
  }
  let pasteSeen = 0;
  const onKey = e => {
    if (!alive()) return document.removeEventListener('keydown', onKey, true);
    if (document.querySelector('.modal-backdrop') || typing(document.activeElement)) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (crop) {
      const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (e.key === 'Tab' || (document.activeElement && document.activeElement.id === 'crop-zoom' && mv)) return;
      if (e.key === 'Enter' && document.activeElement && document.activeElement.matches('[data-cb]')) return;
      if (e.key === 'Enter' || e.key === 'Escape' || (mod && k === 'z')) { e.preventDefault(); e.stopPropagation(); return endCrop(e.key === 'Enter'); }
      if (mv) { e.preventDefault(); e.stopPropagation(); const st = e.shiftKey ? 10 : 1; crop.r = panImage(crop.r, crop.f, mv[0] * st, mv[1] * st); return quick(); }
      if (['Delete', 'Backspace'].includes(e.key) || mod) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); return undo(); }
    if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); return redo(); }
    // Ctrl+G grupla, Ctrl+Shift+G grubu çöz
    if (mod && k === 'g') { e.preventDefault(); return e.shiftKey ? ungroup() : groupSel(); }
    // Ctrl+A: slayttaki bütün katmanları seç
    if (mod && k === 'a') {
      e.preventDefault();
      if (!slide().layers.length) return;
      setSelected(null); multi = slide().layers.map(l => l.id); quick();
      return toast(`${multi.length} katman seçildi: Ctrl+C / Ctrl+X, Delete, oklar ya da sürükle. Esc ile bırak.`, 'info', 2500);
    }
    // Hiçbir öğe seçili değilken sağ/sol ok (ve PageUp/PageDown, Home/End) sayfalar arasında gezdirir;
    // öğe seçiliyse oklar öğeyi taşır (Esc ile seçimi bırakınca yine sayfa değişir)
    const ae = document.activeElement;
    if (!multi && !layer() && !mod && !(ae && (ae.tagName === 'SELECT' || ae.type === 'range')) && ['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key) && data.slides.length > 1) {
      const n = data.slides.length;
      const to = { ArrowLeft: current - 1, PageUp: current - 1, ArrowRight: current + 1, PageDown: current + 1, Home: 0, End: n - 1 }[e.key];
      if (to < 0 || to >= n || to === current) return;
      e.preventDefault(); current = to; setSelected(null);
      if (panel === 'zemin') drawPanelBody();
      redraw();
      const th = view.querySelector(`[data-slide="${current}"]`); if (th) th.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    if (multi) {
      const group = slide().layers.filter(l => multi.includes(l.id));
      const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (mv) { e.preventDefault(); const st = e.shiftKey ? 10 : 1; group.forEach(l => { l.x += mv[0] * st; l.y += mv[1] * st; }); markDirty(); return quick(); }
      if (e.key === 'Escape') { multi = null; return quick(); }
      if (mod && (k === 'c' || k === 'x')) {
        e.preventDefault();
        clip = JSON.parse(JSON.stringify(group)); markClip();
        if (k === 'x') { slide().layers = slide().layers.filter(l => !multi.includes(l.id)); multi = null; markDirty(); redraw(); }
        return toast(`${clip.length} katman ${k === 'x' ? 'kesildi' : 'kopyalandı'}; Ctrl+V ile yapıştır.`, 'info', 1800);
      }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); slide().layers = slide().layers.filter(l => !multi.includes(l.id)); multi = null; markDirty(); return redraw(); }
    }
    if (mod && (k === 'c' || k === 'x') && layer()) {
      e.preventDefault();
      clip = JSON.parse(JSON.stringify(layer())); markClip();
      if (k === 'x') { slide().layers = slide().layers.filter(x => x.id !== selected); setSelected(null); markDirty(); redraw(); toast('Katman kesildi; Ctrl+V ile yapıştır.', 'info', 1800); }
      else toast('Katman kopyalandı; başka bir sayfaya ya da tasarıma geçip Ctrl+V ile aynı yere yapıştır.', 'info', 2600);
      return;
    }
    // Odak tuvalde değilken de (ör. panelden bir düğmeye basıldıysa) oklar seçili öğeyi taşır, Esc seçimi bırakır
    const ae2 = document.activeElement;
    if (!mod && layer() && ae2 !== $('#stage') && !(ae2 && ae2.matches('input, select, .menu-dd *, [role="menuitem"]'))) {
      const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (mv && !layer().locked) { e.preventDefault(); const st = e.shiftKey ? 10 : 1; const l = layer(); l.x += mv[0] * st; l.y += mv[1] * st; markDirty(false, `${l.id}:move`); return redraw({ keepProps: true }); }
    }
    if (mod && k === 'd' && layer()) { e.preventDefault(); return pasteLayer(layer()); }
    // Ctrl+V: asıl iş 'paste' olayında. Tarayıcı o olayı göndermezse (odak tuhaf bir yerdeyse) kopyalanan katman yine yapışır
    if (mod && k === 'v' && clip) { const t0 = Date.now(); setTimeout(() => { if (pasteSeen < t0 && alive() && !document.querySelector('.modal-backdrop')) pasteLayer(clip); }, 150); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && layer() && document.activeElement !== $('#stage')) { e.preventDefault(); slide().layers = slide().layers.filter(x => x.id !== selected); setSelected(null); markDirty(); redraw(); }
  };
  // Yapıştırma: önce panodaki görsel, yoksa kopyalanan katman. İlham rafı (marka geneli Ctrl+V) düzenleyicide devreye girmez.
  const onPaste = e => {
    if (!alive()) return document.removeEventListener('paste', onPaste, true);
    pasteSeen = Date.now();
    if (document.querySelector('.modal-backdrop') || typing(e.target) || typing(document.activeElement)) return;
    const file = [...(e.clipboardData ? e.clipboardData.files : [])].find(f => /^image\/(png|jpeg|webp|gif)$/.test(f.type));
    if (file) { e.preventDefault(); e.stopImmediatePropagation(); return pasteImage(file); }
    const text = (e.clipboardData ? e.clipboardData.getData('text/plain') : '').trim();
    if (text.startsWith(CLIP_TAG)) { const l = readClip(text); e.preventDefault(); e.stopImmediatePropagation(); return l && pasteLayer(l); }
    // Panoya yazılamadıysa (izin yok) uygulama içindeki kopya geçerlidir; yazıldıysa ve pano değiştiyse son kopyalanan metindir
    if (clip && !(clipMarked && text)) { e.preventDefault(); e.stopImmediatePropagation(); return pasteLayer(clip); }
    if (text) {
      e.preventDefault(); e.stopImmediatePropagation();
      const F = format(); const size = Math.round(F.w / (F.cols || 1) / 22); const w = Math.round(F.w / (F.cols || 1) * 0.7);
      return addLayer({ id: uid(), type: 'text', role: 'text', text: text.slice(0, 1000), x: Math.round((F.w - w) / 2), y: Math.round(F.h * 0.4), w, size, color: brand.colors.heading || '#1b1f3b', font: brand.fonts.body || 'Inter', weight: 500, align: 'left' });
    }
  };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('paste', onPaste, true);
  // Maskot: seçili bir maskot varsa yalnızca pozu değişir (yer ve boyut aynı); yoksa son kullanılan maskot yerine,
  // o da yoksa sağ alt köşeye yerleşir
  const mascotSpot = () => {
    const near = [slide(), ...data.slides].flatMap(s => s.layers).find(l => l.type === 'image' && l.role === 'mascot');
    if (near) return { x: near.x, y: near.y, w: near.w, h: near.h };
    if (data.mascotSpot) return data.mascotSpot;
    const F = format(); return { x: F.w - 470, y: F.h - 540, w: 450, h: 520 };
  };
  const placeMascot = a => {
    const cur = layer();
    if (cur && cur.type === 'image' && cur.role === 'mascot') { clearCrop(cur); cur.src = a.url; cur.assetId = a.id; markDirty(); drawProps(); return redraw(); }
    const sp = mascotSpot();
    addLayer(Object.assign({ id: uid(), type: 'image', role: 'mascot', src: a.url, assetId: a.id }, sp));
  };
  const addAssetLayer = async a => {
    const rep = replaceTarget ? slide().layers.find(x => x.id === replaceTarget) : null;
    replaceTarget = null;
    if (rep && rep.type === 'image') { clearCrop(rep); rep.src = a.url; rep.assetId = a.id; markDirty(); return redraw(); }
    const ph = phOf(rep || layer());
    if (ph) { const img = fillPh(slide(), ph, a); setSelected(img.id); markDirty(); drawList(); return redraw(); }
    if (a.category === 'mascot') return placeMascot(a);
    const F = format(); const small = a.category === 'logo' || a.category === 'sticker'; const s = small ? 240 : 480;
    if (a.category === 'logo' && data.slides.length > 1) toast('Logoyu yerine koyduktan sonra sağ tıkla → "Bütün sayfalara aynı yere ekle" ile öbür sayfalara da aynı konumda eklenir.', 'info', 6000);
    // Kutu görselin kendi oranında açılır (kare kutuda görünmeyen boş kenarlar hizalamayı ve tıklamayı bozuyordu)
    const im = new Image(); im.src = a.url; await im.decode().catch(() => {});
    const ar = (im.naturalWidth || 1) / (im.naturalHeight || 1); const w = Math.max(10, Math.round(ar >= 1 ? s : s * ar)); const h = Math.max(10, Math.round(ar >= 1 ? s / ar : s));
    addLayer({ id: uid(), type: 'image', src: a.url, assetId: a.id, ...(a.category === 'mascot' ? { role: 'mascot' } : a.category === 'logo' ? { role: 'logo' } : {}), x: Math.round((F.w - w) / 2), y: Math.round((F.h - h) / 2), w, h });
  };
  // Bırakılan görsel: altında görsel alanı (yer tutucu) ya da görsel varsa onun yerine geçer ve kutunun biçimini alır
  // (daire, kemer, oran); boş yere bırakılırsa kendi oranıyla oraya eklenir
  async function dropAsset(a, e) {
    const c = $('#stage'); const r = c.getBoundingClientRect(); const F = format(); const t = tileInfo();
    const x = (e.clientX - r.left) / r.width * (t ? t.w : F.w) + (t ? t.col * t.w : 0);
    const y = (e.clientY - r.top) / r.height * (t ? t.h : F.h) + (t ? t.row * t.h : 0);
    const sl = slide();
    const hit = [...sl.layers].reverse().find(l => !l.hidden && !l.locked && (l.type === 'image' || (l.type === 'shape' && (phOf(l) || l.shape === 'circle'))) && x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + (l.h || 0));
    if (hit && hit.type === 'shape') { const img = fillPh(sl, phOf(hit) || { shape: hit, label: null }, a); setSelected(img.id); markDirty(); drawList(); return redraw(); }
    if (hit) { Object.assign(clearCrop(hit), { src: a.url, assetId: a.id }, hit.role === 'logo' || hit.role === 'mascot' ? {} : { fit: 'cover' }); setSelected(hit.id); markDirty(); drawList(); return redraw(); }
    const im = new Image(); im.src = a.url; await im.decode().catch(() => {});
    const bw = t ? t.w : F.w; const bh = t ? t.h : F.h; const nw = im.naturalWidth || bw * 0.5; const nh = im.naturalHeight || bh * 0.5;
    const k = Math.min(1, (bw * 0.5) / nw, (bh * 0.5) / nh); const w = Math.round(nw * k); const h = Math.round(nh * k);
    addLayer({ id: uid(), type: 'image', src: a.url, assetId: a.id, ...(a.category === 'logo' ? { role: 'logo' } : a.category === 'mascot' ? { role: 'mascot' } : {}), x: Math.round(x - w / 2), y: Math.round(y - h / 2), w, h }, true);
    drawList();
  }
  // Bilgisayardan bırakılan görsel dosyaları markanın kütüphanesine yüklenir
  async function dropFiles(files) {
    const imgs = [...files].filter(f => /^image\/(png|jpeg|webp|gif)$/.test(f.type));
    if (!imgs.length) { toast('Yalnızca görsel dosyaları bırakılabilir (PNG, JPG, WebP, GIF).', 'info'); return []; }
    toast(imgs.length > 1 ? `${imgs.length} görsel yükleniyor…` : 'Görsel yükleniyor…', 'info', 1500);
    const out = [];
    for (const f of imgs) { try { out.push((await api.uploadAsset(brand.id, f, 'brand_image', f.name.replace(/\.[^.]+$/, '').slice(0, 80))).asset); } catch (err) { toast(`${f.name}: ${err.message}`, 'error'); } }
    assetCache = null; if (panel === 'yuklemeler') drawPanelBody();
    return out;
  }
  view.ondragstart = e => { const b = e.target.closest && e.target.closest('[data-add-asset]'); if (b) { e.dataTransfer.setData('text/x-asset', b.dataset.addAsset); e.dataTransfer.effectAllowed = 'copy'; } };
  // Tuvalin dışına (panele ya da sayfaya) bırakılan dosyalar Yüklemeler'e gider; tarayıcı dosyayı açıp sayfadan çıkmaz
  view.ondragover = e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } };
  view.ondrop = async e => {
    if (![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault();
    const up = await dropFiles(e.dataTransfer.files);
    if (up.length) { if (panel !== 'yuklemeler') openPanel('yuklemeler'); toast(`${up.length} görsel Yüklemeler'e eklendi; tuvale sürükleyebilirsin.`, 'success', 3500); }
  };

  // Markaya göre doldur: logo marka etiketinin yerine gelir, boş görsel alanları markanın görselleriyle dolar,
  // AI bağlıysa örnek metinler marka için yeniden yazılır (öneri olarak; onaylanınca uygulanır)
  async function brandFill(btn) {
    const list = await assets();
    const nrm = s => String(s || '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
    const F = format(); const logo = list.find(a => a.category === 'logo');
    let nLogo = 0; let nImg = 0;
    if (logo) {
      const im = new Image(); im.src = logo.url; await im.decode().catch(() => {});
      const ar = (im.naturalWidth || 1) / (im.naturalHeight || 1);
      for (const sl of data.slides) {
        if (sl.layers.some(l => l.type === 'image' && (l.role === 'logo' || l.assetId === logo.id))) continue;
        const tags = sl.layers.filter(l => l.type === 'text' && nrm(l.text) === nrm(brand.name) && (l.size || 40) <= 48);
        for (const tl of tags) {
          const h = Math.round(Math.max(64, (tl.size || 26) * 2.6)); const w = Math.round(h * ar);
          const x = tl.align === 'right' ? tl.x + tl.w - w : tl.align === 'center' ? tl.x + (tl.w - w) / 2 : tl.x;
          sl.layers.splice(sl.layers.indexOf(tl), 1, { id: uid(), type: 'image', role: 'logo', src: logo.url, assetId: logo.id, x: Math.round(x), y: Math.round(tl.y + (tl.size || 26) * 0.6 - h / 2), w, h });
          nLogo++;
        }
        if (!tags.length && !F.cols) { const h = Math.round(F.h * 0.06); sl.layers.push({ id: uid(), type: 'image', role: 'logo', src: logo.url, assetId: logo.id, x: Math.round(F.w * 0.06), y: Math.round(F.h * 0.045), w: Math.round(h * ar), h }); nLogo++; }
      }
    }
    const pool = [...list.filter(a => a.category === 'brand_image' && (a.tags || []).includes('site')), ...list.filter(a => a.category === 'brand_image' && (a.tags || []).includes('stok')), ...list.filter(a => a.category === 'product')];
    if (pool.length) photoPhs().forEach((ph, i) => { fillPh(ph.sl, ph, pool[i % pool.length]); nImg++; });
    const emptyPh = pool.length ? 0 : photoPhs().length;
    if (nLogo || nImg) { setSelected(null); markDirty(); drawList(); redraw(); }
    // Metinler: markanın kimliği, bilgi kartları ve eklenen web sitesi / kaynaklarından yazılır ve doğrudan uygulanır
    let nText = 0; let srcNote = '';
    if (aiReady) {
      const texts = aiTexts('all', 'serbest');
      if (texts.length) {
        try {
          const r = await busyTimer(btn, () => api.postBrandFill(brand.id, { texts, topic: view._fillTopic || '', modelRef: ($('#pw-model') || {}).value || null }));
          if (r.changes.length) { applyAi(r.changes, { reflow: true }); nText = r.changes.length; drawList(); }
          if (!r.usedSources) srcNote = 'Markada okunmuş web sitesi ya da kaynak içeriği bulunamadı; yalnız marka kimliği kullanıldı.';
          if (r.failedParts) srcNote += ' Bazı sayfalar yazılamadı; yeniden dene.';
        } catch (err) { toast(err.message, 'error', 6000); }
      }
    }
    const parts = [nLogo ? `logo ${nLogo} yere kondu` : '', nImg ? `${nImg} görsel alanı doldu` : '', nText ? `${nText} metin marka için yeniden yazıldı (geri almak için Ctrl+Z)` : ''].filter(Boolean);
    const notes = [!logo ? 'Markada logo yok (Kütüphane → Logo).' : '', emptyPh ? `${emptyPh} görsel alanı boş kaldı; Stok'tan ya da Yüklemeler'den sürükle.` : '', !aiReady ? `Metinler yazılmadı: ${aiOffText(models.ov)}` : '', aiReady && !nText ? 'Metinler değişmedi.' : '', srcNote].filter(Boolean);
    toast((parts.length ? 'Markaya göre dolduruldu: ' + parts.join(', ') + '. ' : 'Doldurulacak bir şey bulunamadı. ') + notes.join(' '), parts.length ? 'success' : 'info', 7000);
  }

  // Yerleşim imzası: yazıların içeriği dışındaki her şey (konum, boyut, renk, görsel, zemin). Şablondan üretilen bir
  // tasarımda bu değiştiyse Kaydet'te "ana şablona da işlensin mi" diye sorulur; yalnız metin değiştiyse sorulmaz.
  const shapeSig = () => JSON.stringify(data.slides.map(s => [s.bg, s.bgImage || null, s.layers.map(l => Object.assign({}, l, { id: '' }, l.type === 'text' ? { text: '' } : {}))]));
  let tplSig = shapeSig();
  async function save(btn) {
    post = (await busy(btn, () => api.savePost(brand.id, post.id, { data }))).post;
    data = JSON.parse(JSON.stringify(post.data)); dirty = false;
    if (post.editingTemplate) return finishTemplateEdit();
    toast('Tasarım kaydedildi.', 'success');
    shell();
    if (data.template && data.template.id && shapeSig() !== tplSig) { tplSig = shapeSig(); askTemplateSync(); }
  }
  function askTemplateSync() {
    const tname = data.template.name || 'Şablon';
    openModal({
      title: 'Bu düzenlemeler ana şablona da işlensin mi?', submitLabel: 'Evet, şablonu güncelle',
      body: `<p>Bu tasarım <b>"${esc(tname)}"</b> şablonundan üretildi ve yerleşimini değiştirdin.</p>
        <p class="small muted mt-2">Evet dersen şablon bu hâliyle yeni sürüm olur; bundan sonra bu şablonla üretilen tasarımlar düzelttiğin hâliyle gelir. Daha önce üretilenler değişmez, Versiyonlar'dan geri dönülebilir. Vazgeç dersen değişiklik yalnız bu tasarımda kalır.</p>`,
      onSubmit: async () => {
        const { template } = await api.updateTemplateFrom(brand.id, data.template.id, post.id);
        data.template.version = template.version;
        toast(`"${template.name}" şablonu V${template.version} oldu; sonraki üretimler bu hâliyle gelir.`, 'success', 4500);
      }
    });
  }
  // Şablon düzenlemesini kaydet: şablonun üzerine (yeni sürüm), yeni şablon ya da yeni tasarım
  function finishTemplateEdit() {
    const tname = (data.template && data.template.name) || post.title;
    const m = openModal({
      title: 'Şablon değişikliğini nasıl kaydedeyim?', submitLabel: 'Kaydet',
      body: `<div class="tpl-choice tpl-choice-3" role="radiogroup" aria-label="Kayıt biçimi">
          <label class="fi-design on"><input type="radio" name="mode" value="update" checked><span><b>Şablonun üzerine kaydet</b><small>"${esc(tname)}" yeni sürüm olur; önceki üretimler değişmez, Versiyonlar'dan geri dönülür.</small></span></label>
          <label class="fi-design"><input type="radio" name="mode" value="template"><span><b>Yeni şablon olarak kaydet</b><small>Asıl şablon olduğu gibi kalır; bu hâli ayrı bir şablon olur.</small></span></label>
          <label class="fi-design"><input type="radio" name="mode" value="design"><span><b>Yeni tasarım olarak kaydet</b><small>Şablon değişmez; bu hâli tasarımlarına eklenir.</small></span></label>
        </div>
        <div class="field mt-3" data-mode-box="template" hidden><label for="ft-name">Yeni şablonun adı</label><input class="input" id="ft-name" name="name" maxlength="80" value="${esc(`${tname} (kopya)`.slice(0, 80))}"></div>`,
      onSubmit: async fd => {
        const mode = fd.get('mode');
        const r = await api.finishTemplateEdit(brand.id, post.id, { mode, name: String(fd.get('name') || '').trim() });
        if (mode === 'design') { post = r.post; data = JSON.parse(JSON.stringify(post.data)); toast('Yeni tasarım olarak kaydedildi; şablon değişmedi.', 'success'); shell(); return; }
        toast(mode === 'update' ? `"${r.template.name}" şablonu V${r.template.version} oldu.` : `"${r.template.name}" yeni şablon olarak kaydedildi.`, 'success', 4000);
        go(base(brand));
      }
    });
    m.form.addEventListener('change', e => {
      if (e.target.name !== 'mode') return;
      m.form.querySelectorAll('.tpl-choice .fi-design').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
      m.form.querySelectorAll('[data-mode-box]').forEach(b => { b.hidden = b.dataset.modeBox !== e.target.value; });
    });
  }

  view.oninput = e => {
    const t = e.target;
    if (t.id === 'pc-caption') { data.caption = t.value; markDirty(); return; }
    if (t.id === 'pc-tags') { data.hashtags = t.value.split(/[\s,]+/).filter(Boolean).map(h => h.replace(/^#?/, '#')); markDirty(); return; }
    if (t.id === 'slide-bg') { slide().bg = t.value; markDirty(); quick(); return; }
    if (t.id === 'bg-dim' && slide().bgImage) { slide().bgImage.dim = Number(t.value); markDirty(false, 'bgdim'); quick(); return; }
    if (t.dataset.bgImg && slide().bgImage) { slide().bgImage[t.dataset.bgImg] = Number(t.value); markDirty(false, 'bgimg:' + t.dataset.bgImg); quick(); return; }
    if (t.id === 'bg-pin') { if (t.checked) data.bgPin = true; else delete data.bgPin; markDirty(); return; }
    if (t.id === 'ed-zoom') { zoom = Number(t.value); $('#ed-zoom-val').textContent = `%${zoom}`; fit(); return; }
    if (t.matches('[data-field-name]') && layer()) {
      const v = t.value.toLocaleUpperCase('en').replace(/[^A-Z0-9_]/g, '_').replace(/^[^A-Z]+/, '').slice(0, 30);
      if (v !== t.value) t.value = v;
      const lf = layer(); if (v.length >= 2) lf.field = v; else delete lf.field;
      markDirty(false, `${lf.id}:field`); return;
    }
    if (t.id === 'ed-el-q') { clearTimeout(view._stockT); view._stockT = setTimeout(() => { el.q = t.value; el.limit = 120; el.view = el.q.trim() ? 'search' : 'home'; drawElements(); }, 250); return; }
    if (t.id === 'ed-el-color') { el.color = t.value; clearTimeout(view._stockT); view._stockT = setTimeout(drawElements, 150); return; }
    // Efekt kutucukları
    if (t.matches('[data-flag]') && layer()) {
      const lf = layer(); const f = t.dataset.flag;
      if (f === 'bgBox') { if (t.checked) lf.bgColor = lf.bgColor || '#ffffff'; else delete lf.bgColor; }
      else if (f === 'fit') { if (t.checked) lf.fit = 'cover'; else { delete lf.fit; clearCrop(lf); } }
      else if (f === 'stretch') { if (t.checked) lf.fit = 'stretch'; else delete lf.fit; }
      else if (f === 'smartCrop') { if (t.checked) delete lf.smartCrop; else lf.smartCrop = false; clearCrop(lf); resolveImages(slide()).then(() => { markDirty(); quick(); }); drawProps(); return; }
      else if (t.checked) lf[f] = true; else delete lf[f];
      markDirty(); quick(); drawProps(); return;
    }
    if (t.matches('[data-bubble]') && layer()) { const lb = layer(); if (t.checked) lb.role = 'bubble'; else delete lb.role; markDirty(); return; }
    if (t.matches('[data-sel-color]')) return styleSel('color', t.value);
    const prop = t.dataset.prop;
    const l = layer();
    if (!prop || !l) return;
    if (prop === 'text' && l.type === 'text') { shiftSpans(l, String(l.text || ''), t.value); view._selRange = null; }
    l[prop] = ['text', 'font', 'color', 'role', 'shadowColor', 'strokeColor', 'bgColor', 'tail'].includes(prop) ? t.value : Number(t.value);
    if (prop === 'tail' && !l.tail) delete l.tail;
    if (l.type === 'vector' && (prop === 'w' || prop === 'h')) l.fit = 'stretch'; // elle yazılan genişlik/yükseklik öğeyi esnetir
    view._propKey = `${l.id}:${prop}`;
    if (!lockAllows(prop, t.value)) { drawProps(); return; }
    const vl = $(`[data-val="${prop}"]`); if (vl) vl.textContent = `${t.value}${t.dataset.unit || ''}`;
    if (prop === 'maxH' && !(l.maxH > 0)) delete l.maxH;
    // Özel alan: rol "custom" olarak saklanmaz; kimlik (field) ile tanınır. Başka bir role geçince kimlik silinir
    if (prop === 'role') { if (l.role === 'custom') { l.role = 'text'; l.field = l.field || 'ALAN_' + (slide().layers.indexOf(l) + 1); drawProps(); } else { delete l.field; if (l.role === 'text') delete l.fixed; } }
    // Doldurulacak bir kutu seçilince yüksekliği şimdiki hâlinden alınır: uzun metin buna sığdırılır
    if (prop === 'role' && l.type === 'text' && FILL_ROLES.includes(l.role) && !l.maxH) {
      const ctx = document.createElement('canvas').getContext('2d');
      l.maxH = Math.round(Math.max(layerBox(ctx, l).h, l.size * 2.4));
      const mh = $('#lp-maxh'); if (mh) mh.value = l.maxH;
    }
    if (l.type === 'qr' && prop === 'w') l.h = l.w;
    markDirty(false, view._propKey);
    quick();
  };
  // Gölge/çizgi açılınca renk seçicisi görünsün diye panel yeniden çizilir
  // Yana kayan satırlar (çipler, öğe şeritleri) fare tekerleğiyle de kayar
  view.addEventListener('wheel', e => { const row = e.target.closest && e.target.closest('.ed-panel .chips, .el-strip'); if (row && row.scrollWidth > row.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { row.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  // Seçili kısma biçim: düğmeye basınca yazı kutusundaki seçim kaybolmasın; seçim aralığı hatırlanır
  view.addEventListener('mousedown', e => { if (e.target.closest && e.target.closest('[data-sel-style]')) e.preventDefault(); });
  view.addEventListener('select', e => { const ta = e.target; const l = layer(); if (ta && ta.id === 'lp-text' && l && ta.selectionEnd > ta.selectionStart) view._selRange = { id: l.id, s: ta.selectionStart, e: ta.selectionEnd }; }, true);
  // "Şablon ayarları" açıksa panel yeniden çizilince de açık kalır
  view.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('ed-tplset')) view._tplSetOpen = e.target.open; if (e.target.dataset && 'ckInfo' in e.target.dataset) view._ckInfoOpen = e.target.open; }, true);
  view.onchange = e => { const pr = e.target.dataset.prop; if (pr || e.target.id === 'slide-bg') redraw({ keepProps: Boolean(pr) && !['shadow', 'strokeW'].includes(pr) }); };

  // Katmanlar paneli: ada çift tıklayınca yeniden adlandır
  view.ondblclick = e => {
    const nm = e.target.closest('[data-ly-pick]');
    if (!nm) return;
    const l = slide().layers.find(x => x.id === nm.closest('[data-ly]').dataset.ly);
    const v = l && prompt('Katmanın adı (boş bırakırsan otomatik)', l.name || '');
    if (v == null || !l) return;
    if (v.trim()) l.name = v.trim().slice(0, 40); else delete l.name;
    markDirty(); drawPanelBody();
  };
  view.onclick = async e => {
    const t = e.target;
    const menu = t.closest('[data-menu]');
    if (menu) { const d = view.querySelector(`[data-drop="${menu.dataset.menu}"]`); const was = d.hidden; closeMenus(); d.hidden = !was; if (was && menu.dataset.menu === 'paylas') loadExport(); return; }
    if (!t.closest('.ed-drop')) closeMenus();
    const rail = t.closest('[data-rail]');
    if (rail) return openPanel(rail.dataset.rail);
    if (t.closest('[data-rail-close]')) return openPanel(panel);
    const ckg = t.closest('[data-ck-go]');
    if (ckg) { const it = $('#ed-panel-body')._issues[Number(ckg.dataset.ckGo)]; current = it.slide; multi = null; setSelected(it.layer || null); drawList(); return redraw(); }
    const ckf = t.closest('[data-ck-fix]');
    if (ckf) { const it = $('#ed-panel-body')._issues[Number(ckf.dataset.ckFix)]; if (applyFix(data, it, format())) { markDirty(); drawList(); redraw(); drawPanelBody(); } return; }
    if (t.closest('[data-ck-fixall]')) { let n = 0; for (const it of $('#ed-panel-body')._issues.filter(i => i.fix && i.level !== 'info')) if (applyFix(data, it, format())) n++; if (n) { markDirty(); drawList(); redraw(); drawPanelBody(); toast(`${n} sorun düzeltildi. Geri almak için Ctrl+Z.`, 'success', 2500); } return; }
    if (t.closest('[data-ck-save]')) {
      const fd = new FormData($('#ck-lock'));
      const body = { colors: fd.get('colors') === 'on', fonts: fd.get('fonts') === 'on', logo: fd.get('logo') === 'on', mascot: fd.get('mascot') === 'on', margin: Number(fd.get('margin')) || 0, policy: fd.get('policy'), titleMin: Number(fd.get('titleMin')) || 0, titleMax: Number(fd.get('titleMax')) || 0, bodyMin: Number(fd.get('bodyMin')) || 0, bodyMax: Number(fd.get('bodyMax')) || 0, notes: fd.get('notes') };
      try { brand.designLock = (await api.setDesignLock(brand.id, body)).designLock; toast('Marka tasarım kuralları kaydedildi.', 'success'); drawPanelBody(); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const ec = t.closest('[data-el-cat]');
    if (ec) { el.view = 'cat'; el.cat = ec.dataset.elCat; el.sub = null; el.limit = 120; return drawElements(); }
    const es = t.closest('[data-el-sub]');
    if (es) { el.sub = es.dataset.elSub || null; el.limit = 120; return drawElements(); }
    if (t.closest('[data-el-home]')) { el.view = 'home'; el.cat = null; el.q = ''; const q = $('#ed-el-q'); if (q) q.value = ''; return drawElements(); }
    if (t.closest('[data-el-more]')) { el.limit += 240; return drawElements(); }
    const ecp = t.closest('[data-el-cp]');
    if (ecp) {
      return openColorPicker(ecp, { value: el.color, brandColors: palette, designColors: data.slides.flatMap(sl => [sl.bg, ...sl.layers.map(x => x.color)]), brandHref: `#/m/${encodeURIComponent(brand.id)}/kimlik/gorsel`,
        onChange: h => { el.color = h; ecp.querySelector('.cp-trigger-sw').style.background = h; ecp.querySelector('b').textContent = h.toUpperCase(); clearTimeout(view._stockT); view._stockT = setTimeout(drawElements, 150); } });
    }
    const eco = t.closest('[data-el-color]');
    if (eco) { el.color = eco.dataset.elColor; $$('[data-el-color]').forEach(b => b.classList.toggle('on', b === eco)); const ci = $('#ed-el-color'); if (ci) ci.value = el.color; return drawElements(); }
    const ef = t.closest('[data-el-fav]');
    if (ef) { const on = toggleFav(ef.dataset.elFav); ef.classList.toggle('on', on); ef.setAttribute('aria-pressed', on); toast(on ? 'Favorilere eklendi.' : 'Favorilerden çıkarıldı.', 'success', 1200); return; }
    const ei = t.closest('[data-el]');
    if (ei) { const it = elMap.get(ei.dataset.el); if (it) addElement(it); return; }
    const ly = t.closest('[data-ly]');
    if (ly) {
      const l = slide().layers.find(x => x.id === ly.dataset.ly);
      if (!l) return;
      if (t.closest('[data-ly-vis]')) { if (l.hidden) delete l.hidden; else l.hidden = true; markDirty(); return redraw(); }
      if (t.closest('[data-ly-lock]')) { if (l.locked) delete l.locked; else l.locked = true; markDirty(); return redraw(); }
      const mv = t.closest('[data-ly-move]');
      if (mv) { const arr = slide().layers; const i = arr.indexOf(l); const j = i + Number(mv.dataset.lyMove); if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; markDirty(); return redraw(); }
      // Seçim: liste yeniden çizilmez (çift tıklayıp adlandırma bozulmasın), yalnızca işaret güncellenir; Shift ile çoklu
      if (t.closest('[data-ly-pick]')) {
        if (e.shiftKey) { const cur = selIds(); multi = cur.includes(l.id) ? cur.filter(x => x !== l.id) : [...cur, l.id]; if (multi.length < 2) { const one = multi[0] || null; multi = null; setSelected(one); } else setSelected(null); }
        else { multi = null; setSelected(l.id); }
        const ids = selIds(); view.querySelectorAll('.ly-row').forEach(r => r.classList.toggle('on', ids.includes(r.dataset.ly)));
        drawProps(); quick(); fit(); return;
      }
      return;
    }
    const lg = t.closest('[data-ly-group]');
    if (lg) {
      if (t.closest('[data-ly-ungroup]')) { setSelected(null); multi = groupIds(lg.dataset.lyGroup); return ungroup(); }
      setSelected(null); multi = groupIds(lg.dataset.lyGroup); return redraw();
    }
    const lt = t.closest('[data-ly-tool]');
    if (lt) { const a = lt.dataset.lyTool; return a === 'group' ? groupSel() : reorder(a); }
    const s = t.closest('[data-slide]');
    if (s) { current = Number(s.dataset.slide); setSelected(null); if (panel === 'zemin') drawPanelBody(); return redraw(); }
    const sa = t.closest('[data-slide-add]');
    if (sa) { const r = sa.getBoundingClientRect(); return ctxMenu(r.left, r.top - 230, [['pt-kapak', 'Kapak sayfası', 'ilk sayfanın düzeni'], ['pt-bilgi', 'Bilgi sayfası', 'ara sayfa düzeni'], ['pt-kapanis', 'Kapanış sayfası', 'son sayfanın düzeni'], ['pt-cogalt', 'Bu sayfayı çoğalt'], ['pt-bos', 'Boş sayfa', 'zemin + sabit öğeler']]); }
    if (t.closest('[data-slide-dup]')) { const copy = JSON.parse(JSON.stringify(slide())); copy.layers.forEach(l => { l.id = uid(); }); data.slides.splice(current + 1, 0, copy); current++; markDirty(); return shell(); }
    if (t.closest('[data-slide-del]')) { if (!confirm('Bu slayt silinsin mi?')) return; data.slides.splice(current, 1); current = Math.max(0, current - 1); setSelected(null); markDirty(); return shell(); }
    const mv = t.closest('[data-slide-move]');
    if (mv) { const j = current + Number(mv.dataset.slideMove); if (j < 0 || j >= data.slides.length) return; [data.slides[current], data.slides[j]] = [data.slides[j], data.slides[current]]; current = j; markDirty(); return redraw(); }
    const fmt = t.closest('[data-format]');
    if (fmt) { data.format = fmt.dataset.format; closeMenus(); markDirty(); return shell(); }
    const add = t.closest('[data-add]');
    if (add) {
      const F = format();
      const pr = add.dataset.preset;
      // Çerçeve: boş görsel alanı (şablonlardaki "Görsel alanı" ile aynı); içine sürüklenen görsel biçimini alır
      if (add.dataset.add === 'frame') {
        const ti = tileInfo(); const aw = ti ? ti.w : F.w; const ah = ti ? ti.h : F.h; const ox = ti ? ti.col * ti.w : 0; const oy = ti ? ti.row * ti.h : 0;
        const [w, h, radius] = pr === 'portrait' ? [432, 540, 28] : pr === 'wide' ? [640, 360, 24] : pr === 'rounded' ? [480, 480, 48] : [480, 480, 0];
        const sid = uid();
        const shape = { id: sid, type: 'shape', shape: pr === 'circle' ? 'circle' : 'rect', x: Math.round(ox + (aw - w) / 2), y: Math.round(oy + (ah - h) / 2), w, h, color: '#e5e7eb', radius, gradient: { type: 'linear', angle: 135, stops: [{ c: '#eef0f3', p: 0 }, { c: '#d5d9df', p: 100 }] } };
        const label = { id: sid + 't', type: 'text', role: 'text', text: 'Görsel alanı', x: shape.x, y: Math.round(shape.y + h / 2 - 16), w, size: 28, color: '#6b7280', font: 'Inter', weight: 600, align: 'center' };
        slide().layers.push(shape, label); setSelected(sid); markDirty(); drawList(); redraw();
        return toast('Çerçeve eklendi. Yüklemelerden bir görseli içine sürükle.', 'info', 3500);
      }
      if (add.dataset.add === 'text') {
        const spec = pr === 'title' ? { text: 'Başlık', size: 96, weight: 800, font: brand.fonts.heading } : pr === 'sub' ? { text: 'Alt başlık', size: 56, weight: 700, font: brand.fonts.heading } : { text: 'Yeni metin', size: 40, weight: 500, font: brand.fonts.body };
        return addLayer(Object.assign({ id: uid(), type: 'text', role: pr === 'title' ? 'title' : pr === 'body' ? 'body' : 'text', x: 90, y: Math.round(F.h / 2), w: 800, color: brand.colors.heading || '#1b1f3b', align: 'left' }, spec, { font: spec.font || 'Poppins' }));
      }
      if (add.dataset.add === 'speech') {
        // Balon (şekil) + içindeki konuşma yazısı; ikisi de şablon rolüyle işaretli
        const bx = Math.round(F.w * 0.18); const by = Math.round(F.h * 0.62);
        slide().layers.push({ id: uid(), type: 'shape', shape: 'rect', role: 'bubble', x: bx, y: by, w: 420, h: 110, color: '#ffffff', radius: 40 });
        return addLayer({ id: uid(), type: 'text', role: 'speech', text: 'Kaydırarak incele 👀', x: bx + 34, y: by + 34, w: 360, size: 36, maxH: 50, color: '#0b132b', font: brand.fonts.heading || 'Poppins', weight: 800, align: 'left' });
      }
      if (add.dataset.add === 'qr') {
        const text = ($('#ed-qr-text') || {}).value || '';
        if (!text.trim()) { toast('QR kod için bir link ya da metin yaz.', 'error'); return $('#ed-qr-text') && $('#ed-qr-text').focus(); }
        if (new TextEncoder().encode(text.trim()).length > 200) return toast('QR metni en fazla 200 karakter olabilir.', 'error');
        const s = Math.round(Math.min(F.w, F.h) * 0.28);
        return addLayer({ id: uid(), type: 'qr', text: text.trim(), x: F.w - s - 70, y: F.h - s - 70, w: s, h: s, color: '#000000' });
      }
      if (add.dataset.add === 'poly') { const sp = add.dataset.preset; const dim = sp === 'arrow' ? { w: 420, h: 150 } : { w: 280, h: sp === 'star' ? 280 : 250 }; return addLayer(Object.assign({ id: uid(), type: 'shape', shape: sp, x: 120, y: 120, color: brand.colors.primary || '#5b55e6', radius: 0 }, dim)); }
      if (add.dataset.add === 'circle') return addLayer({ id: uid(), type: 'shape', shape: 'circle', x: 120, y: 120, w: 260, h: 260, color: brand.colors.primary || '#5b55e6', radius: 0 });
      const sh = pr === 'line' ? { w: 600, h: 10, radius: 5 } : pr === 'rounded' ? { w: 360, h: 260, radius: 40 } : { w: 300, h: 300, radius: 0 };
      return addLayer(Object.assign({ id: uid(), type: 'shape', shape: 'rect', x: 90, y: 90, color: brand.colors.primary || '#5b55e6' }, sh));
    }
    const tp = t.closest('[data-tile-pick]');
    if (tp) { activeTile = tp.dataset.tilePick === 'all' ? null : Number(tp.dataset.tilePick); setSelected(null); return shell(); }
    if (t.closest('[data-ed-visual-lib]')) {
      return openVisualLibraryModal(brand, (asset, kind) => {
        if (kind === 'bg') {
          slide().bgImage = { src: asset.url, fit: 'cover', zoom: 100, ox: 0, oy: 0, dim: 18 };
          markDirty(); drawPanelBody(); redraw();
          toast(format().cols ? 'Arka plan tüm 3/6/9 kareye kesintisiz yayıldı.' : 'Arka plan uygulandı.', 'success');
        } else {
          addAssetLayer(asset);
        }
      });
    }
    const aa = t.closest('[data-add-asset]');
    if (aa) { const a = (await assets()).find(x => x.id === aa.dataset.addAsset); if (a) addAssetLayer(a); return; }
    const sp = t.closest('[data-sticker-pack]');
    if (sp) { view.querySelectorAll('[data-sticker-pack]').forEach(x => x.classList.toggle('active', x === sp)); const list = (await assets()).filter(a => a.category === 'sticker' && (!sp.dataset.stickerPack || a.pack === sp.dataset.stickerPack)); $('#ed-stickers').innerHTML = assetGrid(list, 'Bu pakette sticker yok.'); return; }
    const uc = t.closest('[data-up-cat]');
    if (uc) { view.querySelectorAll('[data-up-cat]').forEach(x => x.classList.toggle('active', x === uc)); const list = (await assets()).filter(a => !uc.dataset.upCat || a.category === uc.dataset.upCat); $('#ed-uploads').innerHTML = assetGrid(list, 'Bu kategoride dosya yok.'); return; }
    const bc = t.closest('[data-brand-color]');
    if (bc) { const l = layer(); if (l && l.type !== 'image') l.color = bc.dataset.brandColor; else slide().bg = bc.dataset.brandColor; markDirty(); return redraw(); }
    const bgc = t.closest('[data-bg-color]');
    if (bgc) { slide().bg = bgc.dataset.bgColor; delete slide().bgGradient; markDirty(); drawPanelBody(); return redraw(); }
    const tpl = t.closest('[data-apply-tpl]');
    if (tpl) {
      const tt = ($('#ed-panel-body')._tpls || []).find(x => x.id === tpl.dataset.applyTpl);
      if (!tt || !tt.data.slides || !confirm('Şablonun ilk slaydı bu slaydın yerine konsun mu?')) return;
      const copy = JSON.parse(JSON.stringify(tt.data.slides[0])); copy.layers.forEach(l => { l.id = uid(); });
      data.slides[current] = copy; setSelected(null); markDirty(); return redraw();
    }
    const ss = t.closest('[data-sel-style]');
    if (ss) return styleSel(ss.dataset.selStyle, ss.dataset.color);
    const sw = t.closest('[data-swatch]');
    if (sw && layer()) { layer()[sw.dataset.swatch] = sw.dataset.color; if (sw.dataset.swatch === 'color') delete layer().gradient; markDirty(); return redraw(); }
    // Renk seçici (özellik paneli): canlı önizleme, art arda değişiklik tek geri alma adımı
    const cbb = t.closest('[data-cb]');
    if (cbb) return ctxBarAction(cbb.dataset.cb, cbb);
    const cp = t.closest('[data-cp]');
    if (cp && layer()) {
      const l = layer(); const key = cp.dataset.cp;
      const label = () => { const g = key === 'color' && l.gradient; cp.querySelector('.cp-trigger-sw').style.background = g ? gradCss(g) : l[key]; cp.lastElementChild.textContent = g ? 'Gradyan' : String(l[key]).toUpperCase(); };
      return openColorPicker(cp, { value: l[key] || '#000000', gradient: key === 'color' ? l.gradient : null, allowGradient: key === 'color' && l.type === 'shape', brandColors: palette, designColors: data.slides.flatMap(sl => [sl.bg, ...sl.layers.map(x => x.color)]), brandHref: `#/m/${encodeURIComponent(brand.id)}/kimlik/gorsel`, title: { color: 'Renk', highlight: 'Vurgu rengi', shadowColor: 'Gölge rengi', strokeColor: 'Çizgi rengi', bgColor: 'Kutu rengi' }[key] || 'Renk',
        onChange: h => { if (!lockAllows(key, h)) { document.querySelectorAll('.cp-pop').forEach(pp => pp._close && pp._close()); return; } l[key] = h; if (key === 'color') delete l.gradient; markDirty(false, `${l.id}:${key}`); quick(); label(); },
        onGradient: g => { if (g) l.gradient = g; else delete l.gradient; markDirty(false, `${l.id}:grad`); quick(); label(); } });
    }
    const pose = t.closest('[data-pose]');
    if (pose && layer()) { const a = (await assets()).find(x => x.id === pose.dataset.pose); if (a) { const l = clearCrop(layer()); l.src = a.url; l.assetId = a.id; markDirty(); fillPoses(); return redraw(); } }
    if (t.closest('[data-mascot-all]') && layer()) {
      // Maskot olmayan sayfalara aynı konum ve boyutta eklenir, olanlarda yeri eşitlenir (poz korunur)
      const m = layer(); let n = 0;
      data.slides.forEach(s => { if (s === slide()) return; const ex = s.layers.find(x => x.type === 'image' && x.role === 'mascot'); if (ex) Object.assign(ex, { x: m.x, y: m.y, w: m.w, h: m.h }); else { s.layers.push(Object.assign(JSON.parse(JSON.stringify(m)), { id: uid() })); } n++; });
      data.mascotSpot = { x: m.x, y: m.y, w: m.w, h: m.h };
      markDirty(); drawList(); return toast(`Maskot ${n} sayfada aynı konuma yerleşti.`, 'success', 2200);
    }
    const cpb = t.closest('[data-cp-bg]');
    if (cpb) {
      const s = slide();
      return openColorPicker(cpb, { value: s.bg, gradient: s.bgGradient, allowGradient: true, brandColors: palette, designColors: data.slides.flatMap(sl => [sl.bg, ...sl.layers.map(x => x.color)]), brandHref: `#/m/${encodeURIComponent(brand.id)}/kimlik/gorsel`, title: 'Zemin',
        onChange: h => { s.bg = h; delete s.bgGradient; markDirty(false, 'bg'); quick(); cpb.querySelector('.cp-trigger-sw').style.background = h; cpb.lastElementChild.textContent = h.toUpperCase(); },
        onGradient: g => { if (g) s.bgGradient = g; else delete s.bgGradient; markDirty(false, 'bggrad'); quick(); cpb.querySelector('.cp-trigger-sw').style.background = g ? gradCss(g) : s.bg; cpb.lastElementChild.textContent = g ? 'Gradyan' : s.bg.toUpperCase(); } });
    }
    const bgp = t.closest('[data-bg-preset]');
    if (bgp) { const pr = BG_PRESETS[Number(bgp.dataset.bgPreset)]; const s = slide(); if (pr.g) { s.bgGradient = JSON.parse(JSON.stringify(pr.g)); s.bg = pr.g.stops[0].c; } else { s.bg = pr.c; delete s.bgGradient; } markDirty(); drawPanelBody(); return redraw(); }
    if (t.closest('[data-bg-all]')) {
      const s = slide();
      data.slides.forEach(o => { if (o === s) return; o.bg = s.bg; if (s.bgGradient) o.bgGradient = JSON.parse(JSON.stringify(s.bgGradient)); else delete o.bgGradient; if (s.bgImage) o.bgImage = JSON.parse(JSON.stringify(s.bgImage)); else delete o.bgImage; });
      markDirty(); drawList(); return toast('Zemin bütün sayfalara uygulandı.', 'success', 2000);
    }
    const al = t.closest('[data-align]');
    if (al && layer()) { layer().align = al.dataset.align; markDirty(); return redraw(); }
    const ord = t.closest('[data-order]');
    if (ord && layer()) { const arr = slide().layers; const i = arr.findIndex(x => x.id === selected); const j = i + Number(ord.dataset.order); if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; markDirty(); return redraw(); }
    if (t.closest('[data-layer-dup]') && layer()) { const c = Object.assign(JSON.parse(JSON.stringify(layer())), { id: uid() }); c.x += 30; c.y += 30; return addLayer(c, true); }
    if (t.closest('[data-layer-del]')) { slide().layers = slide().layers.filter(x => x.id !== selected); setSelected(null); markDirty(); return redraw(); }
    if (t.closest('[data-deselect]')) { setSelected(null); return redraw(); }
    const rt = t.closest('[data-rot]');
    if (rt) { for (const l of slide().layers.filter(x => selIds().includes(x.id))) { const v = Number(rt.dataset.rot); let r = v === 0 ? 0 : ((l.rot || 0) + v); r = ((r + 180) % 360 + 360) % 360 - 180; if (r) l.rot = r; else delete l.rot; } markDirty(); drawProps(); return redraw(); }
    if (t.closest('[data-fx-reset]') && layer()) { const lr = layer(); ['fit', 'radius', 'circle', 'flipX', 'brightness', 'contrast', 'saturate', 'grayscale', 'blur', 'shadow', 'shadowColor'].forEach(k => delete lr[k]); markDirty(); return redraw(); }
    if (t.closest('[data-remove-bg]') && layer()) return removeBg(t.closest('[data-remove-bg]'));
    if (t.closest('[data-replace-image]') && layer()) return pickAsset(a => { const l = clearCrop(layer()); Object.assign(l, { prevSrc: l.prevSrc || l.src, prevAssetId: l.prevAssetId || l.assetId, src: a.url, assetId: a.id }); markDirty(); redraw(); });
    if (t.closest('[data-apply-all]') && layer()) return applyAll();
    const own = t.closest('[data-bg-own]');
    if (own) {
      const a = (ownBgs || []).find(x => x.id === own.dataset.bgOwn); if (!a) return;
      slide().bgImage = Object.assign({ fit: 'cover', dim: 0 }, slide().bgImage || {}, { src: a.url });
      markDirty(); drawPanelBody(); return redraw();
    }
    if (t.closest('[data-bg-image]')) return pickAsset(a => { slide().bgImage = Object.assign({ fit: 'cover', dim: 0 }, slide().bgImage || {}, { src: a.url }); markDirty(); drawPanelBody(); redraw(); });
    const ready = t.closest('[data-bg-ready]');
    if (ready) { slide().bgImage = { src: ready.dataset.bgReady, fit: 'cover', dim: 0 }; markDirty(); drawPanelBody(); return redraw(); }
    if (t.closest('[data-bg-remove]')) { delete slide().bgImage; markDirty(); drawPanelBody(); return redraw(); }
    const fit2 = t.closest('[data-bg-fit]');
    if (fit2 && slide().bgImage) { slide().bgImage.fit = fit2.dataset.bgFit; markDirty(); drawPanelBody(); return redraw(); }
    const act = t.closest('[data-act]');
    if (act) {
      closeMenus();
      const a = act.dataset.act;
      try {
        if (a === 'save') return await save(act);
        if (a === 'undo') return undo();
        if (a === 'autosave') { const on = !autoSaveOn(); try { localStorage.setItem('ium.autosave', on ? '1' : '0'); } catch { /* gizli pencere */ } const st = $('#ed-autosave-state'); if (st) st.textContent = on ? 'Açık' : 'Kapalı'; if (on && dirty) scheduleAutoSave(); return toast(on ? 'Otomatik kayıt açık: değişiklikler birkaç saniye sonra kaydedilir.' : 'Otomatik kayıt kapalı; "Kaydet" ile kaydet.', 'info', 2500); }
        if (a === 'redo') return redo();
        if (a === 'rename') {
          const name = prompt('Tasarımın adı', post.title);
          if (!name || !name.trim()) return;
          post = (await api.savePost(brand.id, post.id, { title: name.trim() })).post; return shell();
        }
        if (a === 'yt-preview') {
          const blob = await slideBlob(slide(), format());
          const logo = (await api.assets(brand.id, 'logo')).assets[0];
          return youtubePreview(brand, URL.createObjectURL(blob), { title: post.title, logoUrl: logo ? logo.url : null });
        }
        if (a === 'ig-series-preview') {
          const F = format();
          const cols = F.cols || 3; const rows = F.rows || 1;
          const tw = Math.round(F.w / cols); const th = Math.round(F.h / rows);
          const total = cols * rows;
          const m = openModal({
            title: "Instagram'da Nasıl Görünecek? (Kareye tıklayarak tek tek düzenle)",
            body: `<p class="small muted mb-2">Instagram profilinde yan yana ${cols} sütun halinde böyle bütün görünür. Düzenlemek istediğin kareye tıkla.</p>
              <div class="ig-grid" style="grid-template-columns:repeat(${cols},minmax(0,1fr));gap:4px;max-width:520px;margin:0 auto;">
                ${Array.from({ length: total }, (_, i) => `<button type="button" class="ig-cell ${activeTile === i ? 'is-active' : ''}" data-ig-pick="${i}" style="border:none;padding:0;cursor:pointer;position:relative;"><canvas data-ig-tile="${i}" style="width:100%;display:block;border-radius:4px;"></canvas><span class="ig-date">${i + 1}/${total}</span></button>`).join('')}
              </div>`,
            submitLabel: 'Kapat',
            onSubmit: () => true
          });
          resolveImages(slide()).then(() => {
            for (let i = 0; i < total; i++) {
              const cv = m.form.querySelector(`[data-ig-tile="${i}"]`);
              if (cv) drawSlide(cv, slide(), F, { tile: { col: i % cols, row: Math.floor(i / cols), w: tw, h: th }, maxSide: 360 });
            }
          });
          m.form.addEventListener('click', ev => {
            const pk = ev.target.closest('[data-ig-pick]');
            if (pk) { activeTile = Number(pk.dataset.igPick); m.close(); shell(); }
          });
          return;
        }
        if (a === 'template') {
          return saveAsTemplateModal(brand, post, { currentTplId: data.template ? data.template.id : null,
            beforeSave: async () => { if (dirty) { post = (await api.savePost(brand.id, post.id, { data })).post; data = JSON.parse(JSON.stringify(post.data)); dirty = false; } },
            done: () => { if (panel === 'sablonlar') drawPanelBody(); } });
        }
        if (a === 'template-update' && data.template) {
          if (!confirm(`"${data.template.name}" şablonu bu tasarımla güncellensin mi? Yeni versiyon oluşur; daha önce üretilen tasarımlar değişmez.`)) return;
          if (dirty) { post = (await api.savePost(brand.id, post.id, { data })).post; data = JSON.parse(JSON.stringify(post.data)); dirty = false; }
          const { template } = await api.updateTemplateFrom(brand.id, data.template.id, post.id);
          return toast(`"${template.name}" şablonu V${template.version} oldu.`, 'success', 3500);
        }
        if (a === 'share-template') {
          const name = prompt('Ortak şablonun adı (bütün markalarda görünür)', post.title);
          if (name === null) return;
          if (dirty) { post = (await api.savePost(brand.id, post.id, { data })).post; dirty = false; }
          await api.shareTemplate(brand.id, post.id, name.trim() || post.title);
          toast('Ortak şablon kütüphanesine kaydedildi; diğer markalarda kendi renk, font, logo ve maskotlarıyla kullanılabilir.', 'success', 6000);
          if (panel === 'sablonlar') drawPanelBody();
          return;
        }
        if (a === 'split') { closeMenus(); return splitDialog(); }
        if (a === 'schedule') {
          return await scheduleDialog(brand, post, async () => { post.content = (await api.post(brand.id, post.id)).post.content; shell(); });
        }
        if (a === 'delete') {
          if (!confirm(`"${post.title}" tasarımı silinsin mi?`)) return;
          await api.deletePost(brand.id, post.id); toast('Tasarım silindi.', 'success'); return go(base(brand));
        }
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const qk = t.closest('[data-quick]'); if (qk) { quickCmd(qk.dataset.quick); return; }
    const asc = t.closest('[data-ai-scope]'); if (asc) { aiScope = asc.dataset.aiScope; view.querySelectorAll('[data-ai-scope]').forEach(b => b.classList.toggle('active', b === asc)); return; }
    const ofl = t.closest('[data-own-fill]');
    if (ofl) {
      const own = (($('#bf-own') || {}).value || '').trim(); view._ownText = own;
      if (own.length < 10) return toast('Önce yerleştirilecek metni kutuya yapıştır.', 'info');
      const texts = aiTexts('all', 'serbest');
      if (!texts.length) return toast('Bu tasarımda doldurulacak metin kutusu yok.', 'info');
      try {
        const r = await busyTimer(ofl, () => api.postBrandFill(brand.id, { texts, given: own, modelRef: ($('#pw-model') || {}).value || null }));
        if (r.changes.length) { applyAi(r.changes, { reflow: true }); drawList(); toast(`Metnin ${r.changes.length} kutuya yerleştirildi (geri almak için Ctrl+Z).${r.failedParts ? ' Bazı sayfalar doldurulamadı; yeniden dene.' : ''}`, 'success', 6000); }
        else toast('Metin yerleştirilemedi; yeniden dene.', 'info');
      } catch (err) { toast(err.message, 'error', 6000); }
      return;
    }
    const bfl = t.closest('[data-brand-fill]'); if (bfl) { view._fillTopic = (($('#bf-topic') || {}).value || '').trim(); await brandFill(bfl); return; }
    const acm = t.closest('[data-ai-cmd]'); if (acm) { await runAi(acm.dataset.aiCmd, acm); return; }
    const ash = t.closest('[data-ai-short]'); if (ash) { const iss = (($('#ed-panel-body') || {})._issues || [])[Number(ash.dataset.aiShort)]; if (iss) await runAi('kisalt', ash, iss.layer); return; }
    if (t.closest('[data-ai-apply]')) { const picks = [...view.querySelectorAll('[data-ai-pick]')].filter(x => x.checked).map(x => aiPending[Number(x.dataset.aiPick)]); applyAi(picks); aiPending = null; $('#ai-result').innerHTML = ''; toast(`${picks.length} metin güncellendi. Geri almak için Ctrl+Z.`, 'success'); return; }
    if (t.closest('[data-ai-cancel]')) { aiPending = null; $('#ai-result').innerHTML = ''; return; }
    const rw = t.closest('[data-rewrite], [data-enrich]');
    if (rw) {
      const enrich = rw.hasAttribute('data-enrich');
      if (dirty && !confirm('Kaydedilmemiş değişiklikler var; devam edince yerleşim de güncellenir. Devam edilsin mi?')) return;
      try { const res = await busyTimer(rw, () => api.rewritePost(brand.id, post.id, { model: ($('#pw-model') || {}).value || null, enrich })); post = res.post; data = JSON.parse(JSON.stringify(post.data)); current = 0; selected = null; dirty = false; toast(aiNote(res.post.ai), 'success', 5000); shell(); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const pdfBtn = t.closest('[data-pdf]');
    if (pdfBtn) {
      closeMenus();
      if (!exportGate()) return;
      return busy(pdfBtn, async () => {
        const ex = await beginExport();
        const canvases = [];
        for (const s of ex.data.slides) { await resolveImages(s); canvases.push(drawSlide(document.createElement('canvas'), s, format())); }
        downloadBlob(await canvasesToPdf(canvases, { title: post.title }), `${safeName(post.title)}.pdf`);
        await ex.done('pdf');
        offerIdeaDelete();
      }).catch(err => toast(err.message, 'error'));
    }
    const zipBtn = t.closest('[data-zip]');
    if (zipBtn) {
      closeMenus();
      if (!exportGate()) return;
      return busy(zipBtn, async () => {
        const ex = await beginExport();
        const files = [];
        for (let i = 0; i < ex.data.slides.length; i++) {
          const blob = await slideBlob(ex.data.slides[i], format());
          files.push({ name: `${String(i + 1).padStart(2, '0')}-${safeName(post.title)}.png`, bytes: new Uint8Array(await blob.arrayBuffer()) });
        }
        downloadBlob(filesToZip(files), `${safeName(post.title)}.zip`);
        await ex.done('zip');
        toast(`${files.length} slayt ZIP olarak indirildi.`, 'success');
        offerIdeaDelete();
      }).catch(err => toast(err.message, 'error'));
    }
    const png = t.closest('[data-png]');
    if (png) { closeMenus(); if (!exportGate()) return; return busy(png, () => exportSlides(png.dataset.png, 'download')).catch(err => toast(err.message, 'error')); }
    const dr = t.closest('[data-drive]');
    if (dr && !driveReady) { closeMenus(); return toast(state.settings && state.settings.drive && state.settings.drive.configured ? 'Bu markanın Drive klasörü yok: Marka kimliği → Profil\'de klasör linkini ekle.' : 'Drive bağlı değil: Ayarlar → Google Drive bölümünden bağla, sonra markanın klasör linkini ekle.', 'info', 6000); }
    if (dr) { closeMenus(); try { await busy(dr, () => exportSlides(dr.dataset.drive, 'drive')); toast('Google Drive klasörüne gönderildi.', 'success'); } catch (err) { toast(err.message, 'error'); } }
  };
  // Kaydedilmemiş değişiklik varken sayfadan ayrılma uyarısı
  window.onbeforeunload = () => (dirty ? true : undefined);
  shell();
}
