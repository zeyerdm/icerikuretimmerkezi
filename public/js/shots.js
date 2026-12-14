// Ekran görüntüleri: haftalık kılavuz ve iş listesi maddelerine görsel ekleme.
// Bir maddede 🖼 düğmesine basınca madde "hedef" olur: Ctrl+V ile yapıştırılan ekran görüntüsü ya da seçilen dosya ona eklenir.
// Görsel dosyası maddenin üstüne sürüklenip bırakılarak da eklenebilir. Küçük resme tıklayınca büyük açılır.
import { esc, icon, toast } from './ui.js';

const TYPES = ['image/png', 'image/jpeg', 'image/webp'];
let current = null; // { view, upload(key, file), remove(key, shotId) }
let target = null; // hedef maddenin anahtarı

export function shotThumbs(shots, { canEdit = true } = {}) {
  if (!Array.isArray(shots) || !shots.length) return '';
  return `<div class="ekg-row">${shots.map(s => `
    <span class="ekg">
      <button type="button" class="ekg-open" data-shot-open="${esc(s.url)}" title="Büyüt" aria-label="Ekran görüntüsünü büyüt"><img src="${esc(s.url)}" alt="Ekran görüntüsü" loading="lazy"></button>
      ${canEdit ? `<button type="button" class="ekg-del no-print" data-shot-del="${esc(s.id)}" title="Görseli kaldır" aria-label="Görseli kaldır">✕</button>` : ''}
    </span>`).join('')}</div>`;
}

export const shotAddButton = (cls = '') => `<button type="button" class="ekg-add no-print ${cls}" data-shot-add title="Ekran görüntüsü ekle (Ctrl+V ile yapıştır ya da dosya seç)" aria-label="Ekran görüntüsü ekle">${icon('image')}</button>`;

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
  li.insertAdjacentHTML('beforeend', `<div class="ekg-hint no-print" role="status">Ekran görüntüsünü şimdi <kbd>Ctrl</kbd>+<kbd>V</kbd> ile yapıştır, <button type="button" class="link" data-shot-pick>dosya seç</button> ya da görseli buraya sürükle. <button type="button" class="link" data-shot-cancel>Vazgeç</button></div>`);
}

const isImg = f => f && (TYPES.includes(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name || ''));
const imagesOf = list => [...(list || [])].filter(isImg);
const clipboardImages = cd => {
  if (!cd) return [];
  const direct = imagesOf(cd.files);
  if (direct.length) return direct;
  const fromItems = [...(cd.items || [])].filter(it => it && it.kind === 'file').map(it => it.getAsFile()).filter(isImg);
  return fromItems;
};

async function send(key, files) {
  if (!current || !files.length) return;
  const h = current;
  for (const f of files.slice(0, 8)) {
    if (f.size > 10 * 1024 * 1024) { toast('Ekran görüntüsü en fazla 10 MB olabilir.', 'error'); continue; }
    try { await h.upload(key, f); } catch (err) { toast(err.message, 'error'); return; }
  }
  toast(files.length > 1 ? `${files.length} görsel eklendi.` : 'Ekran görüntüsü eklendi.', 'ok', 1600);
  target = key;
  markShotTarget();
}

function pick(key) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = TYPES.join(',') + ',.png,.jpg,.jpeg,.webp';
  input.multiple = true;
  input.hidden = true;
  document.body.appendChild(input);
  const cleanup = () => { try { input.remove(); } catch { /* yok */ } };
  input.addEventListener('change', () => {
    const raw = [...(input.files || [])];
    const imgs = imagesOf(raw);
    cleanup();
    if (raw.length && !imgs.length) return toast('Yalnız PNG, JPG veya WebP görsel eklenebilir.', 'error');
    send(key, imgs);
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
    const del = t.closest('[data-shot-del]');
    if (del && key) {
      e.preventDefault();
      if (!confirm('Bu ekran görüntüsü kaldırılsın mı?')) return;
      try { await current.remove(key, del.dataset.shotDel); } catch (err) { toast(err.message, 'error'); }
    }
  }, true);

  document.addEventListener('paste', e => {
    if (!current || !target || !keyEl(target)) { target = null; return; } // sayfa değiştiyse eski hedefe yüklenmez
    const files = clipboardImages(e.clipboardData);
    if (!files.length) return; // metin yapıştırma olduğu gibi çalışır
    e.preventDefault();
    send(target, files.map((f, i) => (f.name && f.name !== 'image.png' ? f : new File([f], `ekran-${Date.now()}-${i}.png`, { type: f.type || 'image/png' }))));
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
    const raw = [...((e.dataTransfer && e.dataTransfer.files) || [])];
    const files = imagesOf(raw);
    li.classList.remove('ekg-drop');
    if (!raw.length) return;
    e.preventDefault();
    if (!files.length) return toast('Yalnız PNG, JPG veya WebP görsel eklenebilir.', 'error');
    send(li.dataset.shotKey, files);
  });
}
