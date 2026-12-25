// Yapay zekâ izin penceresi: sunucu "bu işlem yapay zekâ kullanacak" dediğinde sorulur; izin yalnızca o işlem içindir.
// Sonuç: 'izin' (yapay zekâyla), 'atla' (yapay zekâsız devam) ya da null (vazgeç).
import { esc } from './ui.js';

const usd = v => (v < 0.001 ? '0,001 $ altı' : v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 3 }) + ' $');
let last = Promise.resolve();

// Aynı anda iki istek izin isterse pencereler sırayla açılır
export function askAi(error, signal) {
  const p = last.then(() => (signal && signal.aborted ? null : show(error, signal)));
  last = p.catch(() => {});
  return p;
}

function show({ code, message, details }, signal) {
  const d = details || {};
  const limit = code === 'COST_CONFIRM';
  const prev = document.activeElement;
  const box = document.createElement('dialog');
  box.className = 'ai-permit'; // odak "Vazgeç"te başlar: kazara Enter ücret doğurmaz
  box.setAttribute('aria-labelledby', 'ai-permit-title');
  box.innerHTML = `<form method="dialog">
    <h3 id="ai-permit-title">${limit ? 'Bu işlem ücret sınırını aşıyor' : 'Yapay zekâ kullanılsın mı?'}</h3>
    ${limit ? `<p>${esc(message)}</p>` : `<dl class="kv"><dt>İşlem</dt><dd>${esc(d.what || 'Yapay zekâ işlemi')}</dd>${d.model ? `<dt>Model</dt><dd>${esc(d.model)}</dd><dt>Tahmini tutar</dt><dd>${d.estimate == null ? 'Bilinmiyor' : esc(usd(d.estimate))}</dd>` : ''}</dl>
    <p class="small muted">İzin yalnızca bu işlem için geçerli. Model yanıt vermezse yedek model kullanılabilir, tutar değişebilir.</p>`}
    <div class="ai-permit-foot">
      <button class="btn" value="" autofocus>Vazgeç</button>
      ${d.optional ? '<button class="btn" value="atla">Yapay zekâsız devam et</button>' : ''}
      <button class="btn btn-primary" value="izin">${limit ? 'Devam et' : 'İzin ver'}</button>
    </div></form>`;
  document.body.appendChild(box);
  return new Promise(resolve => {
    const stop = () => box.close('');
    if (signal) signal.addEventListener('abort', stop, { once: true });
    box.addEventListener('cancel', () => { box.returnValue = ''; });
    // Pencerenin altındaki ekran Esc ile kapanmasın
    box.addEventListener('keydown', e => { if (e.key === 'Escape') e.stopPropagation(); });
    box.addEventListener('close', () => {
      if (signal) signal.removeEventListener('abort', stop);
      box.remove();
      if (prev && prev.isConnected && prev.focus) prev.focus();
      resolve(box.returnValue || null);
    }, { once: true });
    box.showModal();
  });
}
