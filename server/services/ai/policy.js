// Yapay zekâ kullanım politikası: tamamen tokensız, kontrollü (varsayılan: her işlem açık izin ister) ya da limitli.
// Kararı ai/index.js içindeki guard() uygular; bütün metin, görsel, ses ve video çağrıları oradan geçer.
import { HttpError } from '../../lib/http.js';
import { TASKS } from './catalog.js';

export const POLICY_MODES = {
  kapali: { label: 'Tamamen tokensız', hint: 'Hiçbir yapay zekâ çağrısı yapılmaz. Planlama, tasarım, şablonlar ve kurallı işler çalışmaya devam eder.' },
  kontrollu: { label: 'Kontrollü kullanım', hint: 'Her yapay zekâ işleminden önce sana sorulur. İzin yalnızca o işlem için geçerlidir.' },
  limitli: { label: 'Limitli kullanım', hint: 'Seçtiğin işler, belirlediğin tutar sınırları içinde sorulmadan çalışır.' }
};
export const POLICY_TASKS = Object.assign(Object.fromEntries(Object.entries(TASKS).map(([k, t]) => [k, t.label])),
  { karsilastirma: 'Model karşılaştırma', gorsel: 'Görsel üretimi', seslendirme: 'Seslendirme', video: 'Video üretimi' });

export function normalizePolicy(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  return {
    mode: Object.hasOwn(POLICY_MODES, String(p.mode)) ? p.mode : 'kontrollu',
    background: p.background === true,
    tasks: Array.isArray(p.tasks) ? p.tasks.filter(t => Object.hasOwn(POLICY_TASKS, String(t))) : Object.keys(POLICY_TASKS)
  };
}

// optional: işlem yapay zekâ olmadan da tamamlanabilir; istemci "Yapay zekâsız devam et" seçeneğini gösterir
export function permissionError({ what, estimate, known, model, optional }) {
  const cost = known ? `tahmini tutar ${estimate < 0.001 ? '0,001 $ altı' : '$' + estimate.toFixed(3)}` : 'tutarı bilinmiyor';
  return new HttpError(409, 'AI_CONFIRM', `${what} yapay zekâ kullanacak${model ? ` (${model}, ${cost})` : ''}. İzin veriyor musun?`,
    { what, model: model || '', estimate: known ? estimate : null, optional: Boolean(optional) });
}
// Kurallı yola geçebilen işlemler: izin sorusu yutulmaz, kullanıcıya ulaşır
export const needsAnswer = err => Boolean(err) && (err.code === 'AI_CONFIRM' || err.code === 'COST_CONFIRM');
