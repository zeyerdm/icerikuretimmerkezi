// Madde ekleri: haftalık kılavuz ve iş listesi maddelerine ekran görüntüsü ve dosya (PDF, Word, Excel, PowerPoint, ZIP, TXT, CSV).
// Bir maddede 📎 düğmesine basınca madde "hedef" olur: Ctrl+V ile yapıştırılan ekran görüntüsü ya da seçilen dosyalar ona eklenir.
// Dosya maddenin üstüne sürüklenip bırakılarak da eklenebilir. Küçük resme tıklayınca büyük açılır, belgeler indirilir.
import { esc, icon, toast, openModal } from './ui.js';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'pdf', 'docx', 'xlsx', 'pptx', 'zip', 'doc', 'xls', 'ppt', 'txt', 'csv'];
const ACCEPT = [...IMAGE_TYPES, ...EXTS.map(e => '.' + e)].join(',');
const MAX_MB = 20;
const extOf = n => (/\.([A-Za-z0-9]{1,5})$/.exec(String(n || '')) || [])[1]?.toLowerCase() || '';
const okFile = f => f && (IMAGE_TYPES.includes(f.type) || EXTS.includes(extOf(f.name)));
const kb = n => n >= 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const FILE_LABEL = { pdf: 'PDF', docx: 'Word', doc: 'Word', xlsx: 'Excel', xls: 'Excel', pptx: 'PowerPoint', ppt: 'PowerPoint', zip: 'ZIP', txt: 'Metin', csv: 'CSV' };
let current = null; // { view, upload(key, file), remove(key, shotId) }
let target = null; // hedef maddenin anahtarı

export function shotThumbs(shots, { canEdit = true } = {}) {
  if (!Array.isArray(shots) || !shots.length) return '';
  const del = s => canEdit ? `<button type="button" class="ekg-del no-print" data-shot-del="${esc(s.id)}" title="Kaldır" aria-label="Kaldır">✕</button>` : '';
  const isImg = s => s.image !== false && /^image\//.test(s.mime || 'image/png');
  return `<div class="ekg-row">${shots.map(s => isImg(s) ? `
    <span class="ekg">
      <button type="button" class="ekg-open" data-shot-open="${esc(s.url)}" title="Büyüt" aria-label="Ekran görüntüsünü büyüt"><img src="${esc(s.url)}" alt="${esc(s.name || 'Ekran görüntüsü')}" loading="lazy"></button>
      ${/^image\/(png|jpeg|webp)$/.test(s.mime || '') ? `<button type="button" class="ekg-ocr no-print${s.ocr ? ' done' : ''}" data-shot-ocr="${esc(s.id)}" ${s.ocr ? `data-shot-text="${esc(s.text || '')}"` : ''} title="${s.ocr ? 'Görseldeki yazıyı göster' : 'Görseldeki yazıyı oku'}" aria-label="Görseldeki yazıyı oku">Aa</button>` : ''}
      ${del(s)}
    </span>` : `
    <span class="ekg ekg-file">
      <a class="ekg-doc" href="${esc(s.url)}" download="${esc(s.name || '')}" title="İndir: ${esc(s.name || 'dosya')}">${icon('download')}<span class="ekg-doc-name">${esc(s.name || 'Dosya')}</span><span class="ekg-doc-meta">${esc(FILE_LABEL[extOf(s.name)] || 'Dosya')}${s.size ? ' · ' + kb(s.size) : ''}</span></a>
      ${del(s)}
    </span>`).join('')}</div>`;
}

export const shotAddButton = (cls = '') => `<button type="button" class="ekg-add no-print ${cls}" data-shot-add title="Görsel ya da dosya ekle (Ctrl+V ile ekran görüntüsü yapıştır, dosya seç ya da sürükle)" aria-label="Görsel ya da dosya ekle">${icon('clip')}</button>`;

// Her sayfa çiziminde değil, sayfa açılırken bir kez çağrılır; son bağlanan sayfa geçerlidir.
export function bindShots(view, handlers) {
  current = { view, ...handlers };
  target = null;
  installOnce();
}

// Sayfa yeniden çizildiğinde hedef işaretini geri koyar
export function markShotTarget() {
  if (!current || !target) return;
  const li = keyEl(target);
  if (!li) { target = null; return; }
  setTarget(target);
}

const keyEl = key => current && [...current.view.querySelectorAll('[data-shot-key]')].find(el => el.dataset.shotKey === key);

function clearTarget() {
  target = null;
  if (!current) return;
  current.view.querySelectorAll('.ekg-target').forEach(el => el.classList.remove('ekg-target'));
  current.view.querySelectorAll('.ekg-hint').forEach(el => el.remove());
}

function setTarget(key) {
  clearTarget();
  const li = keyEl(key);
  if (!li) return;
  target = key;
  li.classList.add('ekg-target');
  li.insertAdjacentHTML('beforeend', `<div class="ekg-hint no-print" role="status">Ekran görüntüsünü şimdi <kbd>Ctrl</kbd>+<kbd>V</kbd> ile yapıştır, <button type="button" class="link" data-shot-pick>dosya seç</button> ya da dosyayı buraya sürükle <span class="muted">(görsel, PDF, Word, Excel, PowerPoint, ZIP; en çok ${MAX_MB} MB)</span>. <button type="button" class="link" data-shot-cancel>Vazgeç</button></div>`);
}

const filesOf = list => [...(list || [])].filter(okFile);
// Yapıştırma: bazı tarayıcılar/araçlar ekran görüntüsünü clipboardData.files yerine yalnız items içinde verir
function pastedFiles(cd) {
  if (!cd) return [];
  const direct = filesOf(cd.files);
  if (direct.length) return direct;
  return [...(cd.items || [])].filter(it => it.kind === 'file').map(it => it.getAsFile()).filter(okFile);
}

async function send(key, files) {
  if (!current || !files.length) return;
  const h = current;
  for (const f of files.slice(0, 8)) {
    if (f.size > MAX_MB * 1024 * 1024) { toast(`“${f.name}” ${MAX_MB} MB'tan büyük, eklenmedi.`, 'error'); continue; }
    try { await h.upload(key, f); } catch (err) { toast(err.message, 'error'); return; }
  }
  toast(files.length > 1 ? `${files.length} dosya eklendi.` : (IMAGE_TYPES.includes(files[0].type) ? 'Ekran görüntüsü eklendi.' : 'Dosya eklendi.'), 'ok', 1600);
  target = key;
  markShotTarget();
}

function pick(key) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = ACCEPT;
  input.multiple = true;
  // Bazı tarayıcılar sayfaya eklenmemiş dosya kutusunu açmaz
  input.hidden = true;
  document.body.appendChild(input);
  const cleanup = () => { try { input.remove(); } catch { /* yok */ } };
  input.addEventListener('change', () => {
    const all = [...(input.files || [])];
    const ok = filesOf(all);
    cleanup();
    if (ok.length < all.length) toast('Bazı dosyalar desteklenmeyen türde olduğu için eklenmedi.', 'error');
    send(key, ok);
  });
  input.addEventListener('cancel', cleanup);
  input.click();
}

let lightbox = null;
function openLarge(url) {
  if (!lightbox) {
    lightbox = document.createElement('dialog');
    lightbox.className = 'ekg-lightbox';
    lightbox.innerHTML = '<img alt="Ekran görüntüsü"><button type="button" class="ekg-lb-x" aria-label="Kapat">✕</button>';
    lightbox.addEventListener('click', () => lightbox.close());
    document.body.appendChild(lightbox);
  }
  lightbox.querySelector('img').src = url;
  lightbox.showModal();
}

// Görseldeki yazı (Tesseract, sunucuda ve çevrimdışı): okunur, kaydedilir, kopyalanabilir
async function showText(key, btn) {
  let text = btn.dataset.shotText;
  if (text == null) {
    if (!current || !current.ocr) return;
    btn.classList.add('is-loading'); btn.disabled = true;
    try { text = (await current.ocr(key, btn.dataset.shotOcr)).text || ''; } catch (err) { toast(err.message, 'error'); return; } finally { btn.classList.remove('is-loading'); btn.disabled = false; }
  }
  if (!text.trim()) { toast('Bu görselde okunabilir bir yazı bulunamadı.', 'info'); return; }
  openModal({
    title: 'Görseldeki yazı', submitLabel: 'Kopyala',
    body: `<textarea class="textarea" name="text" rows="10" aria-label="Görseldeki yazı">${esc(text)}</textarea><p class="xsmall muted mt-2">Yazı görselden otomatik okundu (Tesseract); harf hatası olabilir, düzeltip kopyalayabilirsin.</p>`,
    onSubmit: async fd => { const v = String(fd.get('text') || ''); try { await navigator.clipboard.writeText(v); toast('Yazı kopyalandı.', 'success', 1600); } catch { toast('Kopyalanamadı; metni seçip Ctrl+C ile kopyala.', 'error'); throw new Error('Kopyalanamadı.'); } }
  });
}

let installed = false;
function installOnce() {
  if (installed) return;
  installed = true;
  const inView = el => current && el && current.view.contains(el);

  document.addEventListener('click', async e => {
    const t = e.target;
    if (!inView(t)) return;
    const open = t.closest('[data-shot-open]');
    if (open) { e.preventDefault(); return openLarge(open.dataset.shotOpen); }
    const key = t.closest('[data-shot-key]')?.dataset.shotKey;
    if (t.closest('[data-shot-add]') && key) { e.preventDefault(); return target === key ? clearTarget() : setTarget(key); }
    if (t.closest('[data-shot-pick]') && key) { e.preventDefault(); return pick(key); }
    if (t.closest('[data-shot-cancel]')) { e.preventDefault(); return clearTarget(); }
    const oc = t.closest('[data-shot-ocr]');
    if (oc && key) { e.preventDefault(); return showText(key, oc); }
    const del = t.closest('[data-shot-del]');
    if (del && key) {
      e.preventDefault();
      if (!confirm('Bu ek kaldırılsın mı?')) return;
      try { await current.remove(key, del.dataset.shotDel); } catch (err) { toast(err.message, 'error'); }
    }
  }, true);

  document.addEventListener('paste', e => {
    if (!current || !target || !keyEl(target)) { target = null; return; } // sayfa değiştiyse eski hedefe yüklenmez
    const files = pastedFiles(e.clipboardData);
    if (!files.length) return; // metin yapıştırma olduğu gibi çalışır
    e.preventDefault();
    send(target, files.map((f, i) => (f.name && f.name !== 'image.png' ? f : new File([f], `ekran-goruntusu-${Date.now()}-${i}.${((f.type || 'image/png').split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type || 'image/png' }))));
  });

  document.addEventListener('keydown', e => { if (e.key === 'Escape' && target) clearTarget(); });

  document.addEventListener('dragover', e => {
    const li = e.target.closest && e.target.closest('[data-shot-key]');
    if (!inView(li) || ![...(e.dataTransfer?.types || [])].includes('Files')) return;
    e.preventDefault();
    li.classList.add('ekg-drop');
  });
  document.addEventListener('dragleave', e => { e.target.closest?.('[data-shot-key]')?.classList.remove('ekg-drop'); });
  document.addEventListener('drop', e => {
    const li = e.target.closest && e.target.closest('[data-shot-key]');
    if (!inView(li)) return;
    const all = [...((e.dataTransfer && e.dataTransfer.files) || [])];
    const files = filesOf(all);
    li.classList.remove('ekg-drop');
    if (!all.length) return;
    e.preventDefault();
    if (!files.length) { toast('Bu dosya türü eklenemiyor.', 'error'); return; }
    send(li.dataset.shotKey, files);
  });
}
