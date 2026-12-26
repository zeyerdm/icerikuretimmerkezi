// Sunucu API istemcisi: tüm istekler buradan geçer, hatalar tek biçimde fırlatılır.
import { askAi } from './aiPermit.js';
import { STAGES, localDay } from './rules.js';
import { startOfDay, startOfWeek } from './ui.js';
const here = () => ({ day: localDay(), tz: -new Date().getTimezoneOffset() });
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// "Durdur" için: busyTimer çalışırken başlatılan isteklere iptal sinyali bağlanır
let pendingSignal = null;
// Toplu silme: içindeki bütün silmeler tek "Geri al" (Ctrl+Z) adımı olur
let trashGroup = null;
export async function trashBatch(fn) { trashGroup = Math.random().toString(36).slice(2); try { return await fn(); } finally { trashGroup = null; } }
export function withSignal(signal, fn) { const prev = pendingSignal; pendingSignal = signal; try { return fn(); } finally { pendingSignal = prev; } }

async function request(method, url, body, headers = {}) {
  const init = { method, headers: Object.assign({}, headers) };
  if (pendingSignal) init.signal = pendingSignal;
  if (body instanceof Blob) init.body = body;
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['Content-Type'] = 'application/json'; }
  let res;
  try {
    res = await fetch(url, init);
  } catch (err) {
    if (init.signal && init.signal.aborted) throw new ApiError(0, 'AI_CANCELLED', 'Durduruldu.');
    throw new ApiError(0, 'NETWORK', 'Sunucuya ulaşılamadı. Uygulama çalışıyor mu? (npm start)');
  }
  if (res.status === 204) {
    // Çöpe atılan kayıt: arayüz "Geri al" bildirimi gösterir (views/trash.js)
    const tid = res.headers.get('X-Trash-Id');
    if (tid) document.dispatchEvent(new CustomEvent('ium:trashed', { detail: { id: tid, group: trashGroup } }));
    return null;
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = (data && data.error) || {};
    // Telefondan erişimde oturum düştüyse giriş sayfasına
    if (res.status === 401 && e.code === 'LOGIN_REQUIRED') location.href = e.login || '/giris';
    if (res.status === 403 && e.code === 'TERMS_REQUIRED') location.href = e.login || '/hesap/onay';
    // Yapay zekâ izni ya da ücret onayı: kullanıcı izin verirse aynı istek izinle, isterse yapay zekâsız tekrar gönderilir
    if (needsAnswer(e)) return permitted(e, init.signal, flag => withSignal(init.signal, () => (body instanceof Blob
      ? request(method, `${url}${url.includes('?') ? '&' : '?'}${flag}=1`, body, headers)
      : request(method, url, Object.assign({}, body || {}, { [flag]: true }), headers))));
    // Sunucunun önündeki vekil (ör. nginx / Cloudflare) JSON olmayan hata döndürdüyse durum kodu gösterilir
    const fallback = res.status === 413 ? 'Dosya sunucunun kabul ettiği boyuttan büyük (413). Sunucudaki yükleme sınırının yükseltilmesi gerekiyor.' : `İstek başarısız oldu (${res.status}).`;
    throw new ApiError(res.status, e.code || 'ERROR', e.message || fallback);
  }
  return data;
}

const needsAnswer = e => Boolean(e) && (e.code === 'AI_CONFIRM' || e.code === 'COST_CONFIRM');
async function permitted(e, signal, again) {
  const answer = await askAi(e, signal);
  if (answer === 'izin') return again('confirmCost');
  if (answer === 'atla') return again('aiSkip');
  throw new ApiError(409, 'AI_CANCELLED', 'Vazgeçildi; yapay zekâ kullanılmadı.');
}

// 8.4 Akışlı istek: sunucu metni parça parça (SSE) gönderir; signal ile iptal edilir. Sonuç normal istekle aynıdır.
export async function streamRequest(method, url, body, { onDelta = () => {}, onReset = () => {}, signal } = {}) {
  const cancelled = () => new ApiError(499, 'AI_CANCELLED', 'Üretim iptal edildi.');
  let res;
  try {
    res = await fetch(url + (url.includes('?') ? '&' : '?') + 'stream=1', { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal });
  } catch {
    if (signal && signal.aborted) throw cancelled();
    throw new ApiError(0, 'NETWORK', 'Sunucuya ulaşılamadı. Uygulama çalışıyor mu? (npm start)');
  }
  if (!(res.headers.get('content-type') || '').includes('text/event-stream')) {
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const e = (data && data.error) || {};
      if (needsAnswer(e)) return permitted(e, signal, flag => streamRequest(method, url, Object.assign({}, body || {}, { [flag]: true }), { onDelta, onReset, signal }));
      // Sunucunun önündeki vekil (ör. nginx / Cloudflare) JSON olmayan hata döndürdüyse durum kodu gösterilir
    const fallback = res.status === 413 ? 'Dosya sunucunun kabul ettiği boyuttan büyük (413). Sunucudaki yükleme sınırının yükseltilmesi gerekiyor.' : `İstek başarısız oldu (${res.status}).`;
    throw new ApiError(res.status, e.code || 'ERROR', e.message || fallback);
    }
    return data;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        const ev = (/^event: (.+)$/m.exec(block) || [])[1];
        const raw = (/^data: (.*)$/m.exec(block) || [])[1];
        const data = raw ? JSON.parse(raw) : {};
        if (ev === 'delta') onDelta(data.t || '');
        else if (ev === 'reset') onReset();
        else if (ev === 'done') { if (data.status >= 400) throw new ApiError(data.status, 'ERROR', 'İstek başarısız oldu.'); return data.body; }
        else if (ev === 'error' && needsAnswer(data.error)) { reader.cancel().catch(() => {}); return await permitted(data.error, signal, flag => streamRequest(method, url, Object.assign({}, body || {}, { [flag]: true }), { onDelta, onReset, signal })); }
        else if (ev === 'error') { const e = data.error || {}; throw new ApiError(data.status || 500, e.code || 'ERROR', e.message || 'İstek başarısız oldu.'); }
      }
    }
  } catch (err) {
    if (signal && signal.aborted) throw cancelled();
    throw err;
  }
  throw new ApiError(0, 'NETWORK', 'Bağlantı yarıda kesildi; tekrar dene.');
}

const b = id => `/api/brands/${encodeURIComponent(id)}`;
// Madde eki yüklemesi: ham dosya gövdesi + özgün ad (indirme adı ve uzantıdan tür tanıma için)
const fileHeaders = file => ({ 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name || '') });

export const api = {
  meta: () => request('GET', '/api/meta'),
  settings: () => request('GET', '/api/settings'),
  saveProfile: body => request('PUT', '/api/settings/profile', body),
  insights: (brandId = null) => request('GET', '/api/insights' + (brandId ? `?brandId=${encodeURIComponent(brandId)}` : '')),
  setInsightMode: mode => request('PUT', '/api/insights/mode', { mode }),
  dismissInsight: (key, days = 7) => request('POST', '/api/insights/dismiss', { key, days }),
  remote: () => request('GET', '/api/remote'),
  saveRemote: body => request('PUT', '/api/remote', body),
  remoteTunnel: action => request('POST', '/api/remote/tunnel', { action }),
  remoteRevoke: () => request('POST', '/api/remote/sessions/revoke'),
  remoteLogout: () => request('POST', '/api/remote/logout'),
  saveAi: body => request('PUT', '/api/settings/ai', body),
  removeAiKey: () => request('DELETE', '/api/settings/ai/key'),
  testAi: () => request('POST', '/api/settings/ai/test'),
  system: () => request('GET', '/api/system'),
  checkUpdate: () => request('POST', '/api/system/check'),
  restart: (force = false) => request('POST', '/api/system/restart', { force }),
  rollback: () => request('POST', '/api/system/rollback'),
  backups: () => request('GET', '/api/backups'),
  createBackup: () => request('POST', '/api/backups'),
  deleteBackup: name => request('DELETE', '/api/backups/' + encodeURIComponent(name)),
  restoreBackup: name => request('POST', '/api/backups/' + encodeURIComponent(name) + '/restore'),
  restoreBackupFile: file => request('POST', '/api/backups/restore-upload', file, { 'Content-Type': 'application/zip' }),
  aiOverview: () => request('GET', '/api/ai'),
  aiSaveKey: (provider, apiKey) => request('PUT', '/api/ai/keys/' + encodeURIComponent(provider), { apiKey }),
  aiRemoveKey: provider => request('DELETE', '/api/ai/keys/' + encodeURIComponent(provider)),
  aiModels: provider => request('GET', '/api/ai/models/' + encodeURIComponent(provider)),
  aiSaveTasks: tasks => request('PUT', '/api/ai/tasks', { tasks }),
  aiSmoke: () => request('POST', '/api/ai/smoke'),
  aiCheckModels: () => request('POST', '/api/ai/check-models'),
  aiSavePolicy: body => request('PUT', '/api/ai/policy', body),
  aiSaveBudget: body => request('PUT', '/api/ai/budget', body),
  aiSavePrice: (ref, price) => request('PUT', '/api/ai/prices', { ref, price }),
  aiUsage: month => request('GET', '/api/ai/usage' + (month ? '?month=' + encodeURIComponent(month) : '')),
  aiRecent: ({ brandId, limit } = {}) => {
    const p = new URLSearchParams();
    if (brandId) p.set('brandId', brandId);
    if (limit) p.set('limit', String(limit));
    const q = p.toString();
    return request('GET', '/api/ai/recent' + (q ? '?' + q : ''));
  },
  aiCompare: body => request('POST', '/api/ai/compare', body),
  aiComparisons: () => request('GET', '/api/ai/comparisons'),
  aiSetWinner: (id, ref) => request('PUT', '/api/ai/comparisons/' + encodeURIComponent(id) + '/winner', { ref }),
  driveSettings: () => request('GET', '/api/settings/drive'),
  saveDrive: scriptUrl => request('PUT', '/api/settings/drive', { scriptUrl }),
  removeDrive: () => request('DELETE', '/api/settings/drive'),
  testBrandDrive: id => request('POST', b(id) + '/drive/test'),
  sendAssetToDrive: (id, assetId) => request('POST', `${b(id)}/assets/${assetId}/drive`),
  saveBackupSettings: body => request('PUT', '/api/settings/backup', body),
  saveUpdateToken: token => request('PUT', '/api/settings/update-token', { token }),
  removeUpdateToken: () => request('DELETE', '/api/settings/update-token'),
  health: () => request('GET', '/api/health'),
  setActiveBrand: brandId => request('PUT', '/api/settings/active-brand', { brandId }),

  brands: () => request('GET', '/api/brands'),
  brand: id => request('GET', b(id)),
  // Arayüzden açılan marka sade menüyle başlar; ek bölümler kurulumda seçilir
  createBrand: body => request('POST', '/api/brands', { modules: [], ...body }),
  createDemoBrand: () => request('POST', '/api/brands/demo'),
  updateBrand: (id, body) => request('PATCH', b(id), body),
  deleteBrand: id => request('DELETE', b(id)),
  overview: id => request('GET', b(id) + '/overview'),

  brandGuides: id => request('GET', `${b(id)}/guides`),
  brandGuide: (id, gid) => request('GET', `${b(id)}/guides/${encodeURIComponent(gid)}`),
  createBrandGuide: (id, body) => request('POST', `${b(id)}/guides`, body),
  updateBrandGuide: (id, gid, body) => request('PATCH', `${b(id)}/guides/${encodeURIComponent(gid)}`, body),
  deleteBrandGuide: (id, gid) => request('DELETE', `${b(id)}/guides/${encodeURIComponent(gid)}`),
  uploadBrandGuideVideo: (id, gid, file, title = '', note = '', kind = 'video') =>
    request('POST', `${b(id)}/guides/${encodeURIComponent(gid)}/videos?title=${encodeURIComponent(title)}&note=${encodeURIComponent(note)}&kind=${kind}`, file, { 'Content-Type': file.type || 'application/octet-stream' }),
  workLists: id => request('GET', `${b(id)}/work-lists`),
  bulletinWeek: (id, ws) => request('GET', `${b(id)}/bulletins/week/${ws}`),
  saveBulletinWeek: (id, ws, body) => request('PUT', `${b(id)}/bulletins/week/${ws}`, body),
  bulletinMonth: (id, m) => request('GET', `${b(id)}/bulletins/month/${m}`),
  bulletinToPost: (id, body) => request('POST', `${b(id)}/bulletins/to-post`, body),
  storyNewsTemplates: id => request('GET', `${b(id)}/story-news/templates`),
  storyNewsRead: (id, url) => request('POST', `${b(id)}/story-news/read`, { url }),
  storyNewsCreate: (id, body) => request('POST', `${b(id)}/story-news/create`, body),
  workList: (id, lid) => request('GET', `${b(id)}/work-lists/${encodeURIComponent(lid)}`),
  createWorkList: (id, body) => request('POST', `${b(id)}/work-lists`, body),
  updateWorkList: (id, lid, body) => request('PATCH', `${b(id)}/work-lists/${encodeURIComponent(lid)}`, body),
  deleteWorkList: (id, lid) => request('DELETE', `${b(id)}/work-lists/${encodeURIComponent(lid)}`),
  addWorkItems: (id, lid, items) => request('POST', `${b(id)}/work-lists/${encodeURIComponent(lid)}/items`, { items }),
  updateWorkItem: (id, iid, body) => request('PATCH', `${b(id)}/work-items/${encodeURIComponent(iid)}`, body),
  deleteWorkItem: (id, iid) => request('DELETE', `${b(id)}/work-items/${encodeURIComponent(iid)}`),
  addWorkItemShot: (id, iid, file) => request('POST', `${b(id)}/work-items/${encodeURIComponent(iid)}/shots`, file, fileHeaders(file)),
  deleteWorkItemShot: (id, iid, sid) => request('DELETE', `${b(id)}/work-items/${encodeURIComponent(iid)}/shots/${encodeURIComponent(sid)}`),
  addGuideItemShot: (id, gid, itemId, file) => request('POST', `${b(id)}/guides/${encodeURIComponent(gid)}/items/${encodeURIComponent(itemId)}/shots`, file, fileHeaders(file)),
  deleteGuideItemShot: (id, gid, itemId, sid) => request('DELETE', `${b(id)}/guides/${encodeURIComponent(gid)}/items/${encodeURIComponent(itemId)}/shots/${encodeURIComponent(sid)}`),
  guideItemShotOcr: (id, gid, itemId, sid) => request('POST', `${b(id)}/guides/${encodeURIComponent(gid)}/items/${encodeURIComponent(itemId)}/shots/${encodeURIComponent(sid)}/ocr`),
  workItemShotOcr: (id, iid, sid) => request('POST', `${b(id)}/work-items/${encodeURIComponent(iid)}/shots/${encodeURIComponent(sid)}/ocr`),
  addGuideLinkedinPost: (id, gid, body) => request('POST', `${b(id)}/guides/${encodeURIComponent(gid)}/linkedin`, body),
  deleteGuideLinkedinPost: (id, gid, lid) => request('DELETE', `${b(id)}/guides/${encodeURIComponent(gid)}/linkedin/${encodeURIComponent(lid)}`),
  parseWork: (id, text) => request('POST', `${b(id)}/work-parse`, { text }),
  deleteBrandGuideVideo: (id, gid, vid) => request('DELETE', `${b(id)}/guides/${encodeURIComponent(gid)}/videos/${encodeURIComponent(vid)}`),

  assets: (id, category) => request('GET', b(id) + '/assets' + (category ? '?category=' + encodeURIComponent(category) : '')),
  uploadAsset: (id, file, category, label, pack = '') =>
    request('POST', `${b(id)}/assets?category=${encodeURIComponent(category)}&label=${encodeURIComponent(label || '')}&pack=${encodeURIComponent(pack || '')}`, file, { 'Content-Type': file.type || 'application/octet-stream' }),
  uploadAssetPack: (id, file, category, pack) =>
    request('POST', `${b(id)}/asset-packs?category=${encodeURIComponent(category)}&pack=${encodeURIComponent(pack)}`, file, { 'Content-Type': 'application/zip' }),
  assetPacks: id => request('GET', b(id) + '/asset-packs'),
  perf: (id, month) => request('GET', `${b(id)}/perf/${month}`),
  addPerfEntry: (id, month, body) => request('POST', `${b(id)}/perf/${month}/entries`, body),
  deletePerfEntry: (id, eid) => request('DELETE', `${b(id)}/perf-entries/${eid}`),
  analyzePerf: (id, month, body) => request('POST', `${b(id)}/perf/${month}/analyze`, body),
  applyPerf: (id, month, body) => request('POST', `${b(id)}/perf/${month}/apply`, body),
  setPerfActive: (id, month, active) => request('PUT', `${b(id)}/perf/${month}/active`, { active }),
  openrouterCredits: () => request('GET', '/api/ai/openrouter/credits'),
  setTemplateDefault: (id, tid, on) => request('PUT', `${b(id)}/post-templates/${tid}/default`, { on }),
  sources: id => request('GET', `${b(id)}/sources`),
  addSource: (id, body) => request('POST', `${b(id)}/sources`, body),
  fetchSource: (id, sid) => request('POST', `${b(id)}/sources/${sid}/fetch`),
  fetchAllSources: id => request('POST', `${b(id)}/sources/fetch-all`),
  links: id => request('GET', `${b(id)}/links`),
  addLinks: (id, text) => request('POST', `${b(id)}/links`, { text }),
  checkLinks: (id, ids) => request('POST', `${b(id)}/links/check`, { ids }),
  saveLink: (id, lid, body) => request('PATCH', `${b(id)}/links/${lid}`, body),
  deleteLink: (id, lid) => request('DELETE', `${b(id)}/links/${lid}`),
  deleteSource: (id, sid) => request('DELETE', `${b(id)}/sources/${sid}`),
  archivePost: (id, pid, archived) => request('PUT', `${b(id)}/posts/${pid}/archive`, { archived }),
  setTextPools: (id, body) => request('PUT', `${b(id)}/text-pools`, body),
  postBrandFill: (id, body) => request('POST', `${b(id)}/posts/brand-fill`, body),
  postAiEdit: (id, body) => request('POST', `${b(id)}/posts/ai-edit`, body),
  // Global öğe kütüphanesi (yönetim paneli)
  stockStatus: () => request('GET', '/api/stock'),
  stockSetKey: (provider, apiKey) => request('PUT', `/api/stock/keys/${provider}`, { apiKey }),
  stockClearKey: provider => request('DELETE', `/api/stock/keys/${provider}`),
  stockPhotos: (q, page = 1) => request('GET', `/api/stock/photos?q=${encodeURIComponent(q)}&page=${page}`),
  stockIcons: q => request('GET', `/api/stock/icons?q=${encodeURIComponent(q)}`),
  siteImages: (id, url) => request('GET', `${b(id)}/site-images${url ? '?url=' + encodeURIComponent(url) : ''}`),
  importSiteImages: (id, keys) => request('POST', `${b(id)}/site-images`, { keys }),
  stockSuggest: (id, ai = false) => request('GET', `${b(id)}/stock/suggest${ai ? '?ai=1' : ''}`),
  stockImportPhoto: (id, provider, pid) => request('POST', `${b(id)}/stock/photos`, { provider, id: pid }),
  stockImportIcon: iid => request('POST', '/api/stock/icons', { id: iid }),
  elements: (all = false) => request('GET', `/api/elements${all ? '?all=1' : ''}`),
  elementLicenses: () => request('GET', '/api/elements/licenses'),
  uploadElement: (file, meta) => request('POST', `/api/elements?${new URLSearchParams(meta)}`, file, { 'Content-Type': file.type || 'application/octet-stream' }),
  importElements: (file, meta) => request('POST', `/api/elements/import?${new URLSearchParams(meta)}`, file, { 'Content-Type': 'application/zip' }),
  updateElement: (id, body) => request('PATCH', `/api/elements/${encodeURIComponent(id)}`, body),
  deleteElement: id => request('DELETE', `/api/elements/${encodeURIComponent(id)}`),
  elementPack: (pack, action) => request('POST', `/api/elements/packs/${action}`, { pack }),
  deleteAssetPack: (id, pack) => request('DELETE', `${b(id)}/asset-packs?pack=${encodeURIComponent(pack)}`),
  analyzeAsset: (id, assetId, body = {}) => request('POST', `${b(id)}/assets/${assetId}/analyze`, body),
  search: q => request('GET', '/api/search?q=' + encodeURIComponent(q)),
  trash: (brandId = '') => request('GET', '/api/trash' + (brandId ? '?brandId=' + encodeURIComponent(brandId) : '')),
  restoreTrash: id => request('POST', `/api/trash/${encodeURIComponent(id)}/restore`),
  deleteTrash: id => request('DELETE', `/api/trash/${encodeURIComponent(id)}`),
  emptyTrash: () => request('DELETE', '/api/trash'),
  updateAsset: (id, assetId, body) => request('PATCH', `${b(id)}/assets/${assetId}`, body),
  saveThumb: (id, assetId, blob) => request('PUT', `${b(id)}/assets/${assetId}/thumb`, blob, { 'Content-Type': blob.type || 'image/webp' }),
  igImportPreview: (id, file) => request('POST', `${b(id)}/import/instagram/preview`, file, { 'Content-Type': 'text/csv' }),
  igImportApply: (id, items) => request('POST', `${b(id)}/import/instagram/apply`, { items }),
  errors: () => request('GET', '/api/errors'),
  clearErrors: () => request('DELETE', '/api/errors'),
  deleteAsset: (id, assetId) => request('DELETE', `${b(id)}/assets/${assetId}`),

  ideas: (id, query = '') => request('GET', b(id) + '/ideas' + query),
  createIdea: (id, body) => request('POST', b(id) + '/ideas', body),
  deleteIdea: (id, ideaId) => request('DELETE', `${b(id)}/ideas/${ideaId}`),
  office: since => request('GET', '/api/office?since=' + encodeURIComponent(since)),
  scout: since => request('GET', '/api/scout?since=' + encodeURIComponent(since)),
  ideaScreen: id => request('GET', b(id) + '/idea-screen'),
  saveIdeaScreen: (id, body) => request('PUT', b(id) + '/idea-screen', body),
  restoreScreened: (id, tid) => request('POST', `${b(id)}/idea-screen/${tid}/restore`, {}),
  randomIdea: (id, body = {}) => request('POST', b(id) + '/ideas/random', body),
  useIdea: (id, ideaId, place) => request('POST', `${b(id)}/ideas/${ideaId}/use`, { place }),
  similarIdeas: (id, ideaId, body) => request('POST', `${b(id)}/ideas/${ideaId}/similar`, body),
  bulkUsedIdeas: (id, action) => request('POST', b(id) + '/ideas/bulk-used', { action }),
  bulkIdeas: (id, body) => request('POST', b(id) + '/ideas/bulk', body),

  writeContentText: (id, model) => request('POST', `/api/contents/${encodeURIComponent(id)}/write`, { model }),
  competitors: id => request('GET', b(id) + '/competitors'),
  createCompetitor: (id, body) => request('POST', b(id) + '/competitors', body),
  saveCompetitor: (id, cid, body) => request('PUT', `${b(id)}/competitors/${cid}`, body),
  deleteCompetitor: (id, cid) => request('DELETE', `${b(id)}/competitors/${cid}`),
  analyzeCompetitor: (id, cid, model) => request('POST', `${b(id)}/competitors/${cid}/analyze`, { model }),
  patterns: id => request('GET', b(id) + '/patterns'),
  analyzePattern: (id, body) => request('POST', b(id) + '/patterns', body),
  savePattern: (id, pid, body) => request('PUT', `${b(id)}/patterns/${pid}`, body),
  deletePattern: (id, pid) => request('DELETE', `${b(id)}/patterns/${pid}`),
  memory: id => request('GET', b(id) + '/memory'),
  strategy: (id, month) => request('GET', `${b(id)}/strategy?month=${encodeURIComponent(month)}`),
  saveGoal: (id, body) => request('POST', b(id) + '/goals', body),
  updateGoal: (id, gid, body) => request('PATCH', `${b(id)}/goals/${gid}`, body),
  deleteGoal: (id, gid) => request('DELETE', `${b(id)}/goals/${gid}`),
  copyGoals: (id, from, to) => request('POST', b(id) + '/goals/copy', { from, to }),
  addPillar: (id, body) => request('POST', b(id) + '/pillars', body),
  updatePillar: (id, pid, body) => request('PATCH', `${b(id)}/pillars/${pid}`, body),
  deletePillar: (id, pid) => request('DELETE', `${b(id)}/pillars/${pid}`),
  saveMemoryLists: (id, body) => request('PUT', b(id) + '/memory', body),
  addFact: (id, body) => request('POST', b(id) + '/memory/facts', body),
  saveFact: (id, fid, body) => request('PUT', `${b(id)}/memory/facts/${fid}`, body),
  deleteFact: (id, fid) => request('DELETE', `${b(id)}/memory/facts/${fid}`),
  approveFact: (id, fid) => request('POST', `${b(id)}/memory/facts/${fid}/approve`),
  factHistory: (id, fid) => request('GET', `${b(id)}/memory/facts/${fid}/history`),
  identityDraft: body => request('POST', '/api/identity-draft', body),
  paletteSuggest: body => request('POST', '/api/palette-suggest', body),
  specialDays: (from, to, brandId = '') => request('GET', `/api/special-days?from=${from}&to=${to}${brandId ? `&brandId=${encodeURIComponent(brandId)}` : ''}`),
  performance: brandId => request('GET', '/api/performance' + (brandId ? '?brandId=' + encodeURIComponent(brandId) : '')),
  // Yönetim Merkezi: yalnız ekranda gereken sayılar ve satırlar; hafta ve gün kullanıcının yerel saatiyle başlar
  center: () => { const day = startOfDay(new Date()); return request('GET', `/api/center?week=${startOfWeek(day).toISOString()}&day=${day.toISOString()}&tz=${-day.getTimezoneOffset()}`); },
  centerJobs: (brandId, kind = '') => request('GET', `/api/center/jobs?brandId=${encodeURIComponent(brandId)}&kind=${kind}`),
  // Koordinatör: gün ve saat dilimi kullanıcınındır
  coordinator: (params = {}) => request('GET', '/api/coordinator?' + new URLSearchParams(Object.entries({ ...here(), ...params }).filter(([, v]) => v !== '')).toString()),
  daySummary: () => request('GET', '/api/coordinator/day?' + new URLSearchParams(here()).toString()),
  closeDay: body => request('POST', '/api/coordinator/day', { ...here(), ...body }),
  coordinatorCommand: body => request('POST', '/api/coordinator/commands', { ...here(), ...body }),
  coordinatorAnswer: (id, body) => request('POST', `/api/coordinator/commands/${id}/answer`, { ...here(), ...body }),
  coordinatorEdit: (id, body) => request('PATCH', `/api/coordinator/commands/${id}`, { ...here(), ...body }),
  coordinatorApply: (id, body) => request('POST', `/api/coordinator/commands/${id}/apply`, { ...here(), ...body }),
  coordinatorUndo: id => request('POST', `/api/coordinator/commands/${id}/undo`),
  coordinatorCancel: id => request('DELETE', `/api/coordinator/commands/${id}`),
  brandSummaries: () => request('GET', '/api/brand-summaries'),
  // 8.9: sunucu tekrarlanan alanları "lookup" ile bir kez gönderir; burada her içeriğe geri eklenir
  dashboard: brandId => request('GET', '/api/dashboard' + (brandId ? '?brandId=' + encodeURIComponent(brandId) : '')).then(d => {
    const l = d && d.lookup;
    if (l) d.contents.forEach(c => { const b = l.brands[c.brandId] || {}; c.brandName = b.name || ''; c.brandColor = b.color || null; c.typeLabel = l.types[c.type] || c.type; c.statusLabel = STAGES[c.stage] || l.statuses[c.status] || c.status; });
    return d;
  }),
  contents: (params = {}) => request('GET', '/api/contents?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString()),
  content: id => request('GET', '/api/contents/' + encodeURIComponent(id)),
  contentReviews: id => request('GET', `/api/contents/${encodeURIComponent(id)}/reviews`),
  operations: (month, brandId = null) => request('GET', `/api/operations?month=${encodeURIComponent(month)}${brandId ? '&brandId=' + encodeURIComponent(brandId) : ''}`),
  designLinks: id => request('GET', `/api/contents/${id}/design-links`),
  designState: id => request('GET', `/api/contents/${id}/design-state`),
  contentTimeline: id => request('GET', `/api/contents/${id}/timeline`),
  reviewContent: (id, body) => request('POST', `/api/contents/${encodeURIComponent(id)}/review`, body),
  createContent: body => request('POST', '/api/contents', body),
  updateContent: (id, body) => request('PATCH', '/api/contents/' + encodeURIComponent(id), body),
  deleteContent: id => request('DELETE', '/api/contents/' + encodeURIComponent(id)),
  tasks: (params = {}) => request('GET', '/api/tasks?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString()),
  createTask: body => request('POST', '/api/tasks', body),
  updateTask: (id, body) => request('PATCH', '/api/tasks/' + encodeURIComponent(id), body),
  moveTask: (id, body) => request('POST', `/api/tasks/${encodeURIComponent(id)}/move`, body),
  deleteTask: id => request('DELETE', '/api/tasks/' + encodeURIComponent(id)),
  notes: (params = {}) => request('GET', '/api/notes?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString()),
  createNote: body => request('POST', '/api/notes', body),
  updateNote: (id, body) => request('PATCH', '/api/notes/' + encodeURIComponent(id), body),
  deleteNote: id => request('DELETE', '/api/notes/' + encodeURIComponent(id)),
  updateIdea: (id, ideaId, body) => request('PATCH', `${b(id)}/ideas/${ideaId}`, body),

  weekDraft: (id, body) => request('POST', `${b(id)}/plan/week/draft`, body),
  weekApply: (id, items) => request('POST', `${b(id)}/plan/week/apply`, { items }),
  captionSets: id => request('GET', `${b(id)}/caption-sets`),
  saveCaptionSets: (id, body) => request('PUT', `${b(id)}/caption-sets`, body),
  tts: () => request('GET', '/api/tts'),
  videoGen: () => request('GET', '/api/video-gen'),
  videoJobs: (id, reelsId) => request('GET', `${b(id)}/video-jobs${reelsId ? '?reelsId=' + encodeURIComponent(reelsId) : ''}`),
  startVideo: (id, rid, body) => request('POST', `${b(id)}/reels/${rid}/video`, body),
  deleteVideoJob: (id, jid) => request('DELETE', `${b(id)}/video-jobs/${jid}`),
  reelsVoice: (id, rid) => request('GET', `${b(id)}/reels/${rid}/voice`),
  makeReelsVoice: (id, rid, body) => request('POST', `${b(id)}/reels/${rid}/voice`, body),
  reelsSettings: id => request('GET', b(id) + '/reels/settings'),
  saveReelsSettings: (id, body) => request('PUT', b(id) + '/reels/settings', body),
  reelsPool: id => request('GET', b(id) + '/reels/pool'),
  addReelsPool: (id, body) => request('POST', b(id) + '/reels/pool', body),
  expandReelsPool: (id, body) => request('POST', b(id) + '/reels/pool/expand', body),
  updateReelsPool: (id, pid, body) => request('PATCH', `${b(id)}/reels/pool/${pid}`, body),
  deleteReelsPool: (id, pid) => request('DELETE', `${b(id)}/reels/pool/${pid}`),
  reelsList: id => request('GET', b(id) + '/reels'),
  createReels: (id, body, stream) => (stream ? streamRequest('POST', b(id) + '/reels', body, stream) : request('POST', b(id) + '/reels', body)),
  reels: (id, rid) => request('GET', `${b(id)}/reels/${rid}`),
  updateReels: (id, rid, body) => request('PATCH', `${b(id)}/reels/${rid}`, body),
  deleteReels: (id, rid) => request('DELETE', `${b(id)}/reels/${rid}`),
  regenerateReels: (id, rid, body) => request('POST', `${b(id)}/reels/${rid}/regenerate`, body),
  translateReels: (id, rid, body) => request('POST', `${b(id)}/reels/${rid}/translate`, body),
  restoreReels: (id, rid, versionId) => request('POST', `${b(id)}/reels/${rid}/restore`, { versionId }),
  scheduleReels: (id, rid, scheduledAt) => request('POST', `${b(id)}/reels/${rid}/schedule`, { scheduledAt }),
  posts: id => request('GET', b(id) + '/posts'),
  recipes: kind => request('GET', '/api/recipes' + (kind ? '?kind=' + kind : '')),
  promptToRecipe: (id, pid) => request('POST', `${b(id)}/prompts/${pid}/recipe`),
  identityToRecipe: (id, withMascot) => request('POST', `${b(id)}/prompt-identity/recipe`, { withMascot }),
  patternToRecipe: (id, pid) => request('POST', `${b(id)}/patterns/${pid}/recipe`),
  applyRecipe: (rid, brandId) => request('POST', `/api/recipes/${rid}/apply`, { brandId }),
  deleteRecipe: rid => request('DELETE', `/api/recipes/${rid}`),
  campaigns: id => request('GET', b(id) + '/campaigns'),
  campaign: (id, cid) => request('GET', `${b(id)}/campaigns/${cid}`),
  createCampaign: (id, body) => request('POST', b(id) + '/campaigns', body),
  updateCampaign: (id, cid, body) => request('PATCH', `${b(id)}/campaigns/${cid}`, body),
  deleteCampaign: (id, cid) => request('DELETE', `${b(id)}/campaigns/${cid}`),
  addCampaignItem: (id, cid, body) => request('POST', `${b(id)}/campaigns/${cid}/items`, body),
  updateCampaignItem: (id, cid, iid, body) => request('PATCH', `${b(id)}/campaigns/${cid}/items/${iid}`, body),
  deleteCampaignItem: (id, cid, iid) => request('DELETE', `${b(id)}/campaigns/${cid}/items/${iid}`),
  createFromBrief: (id, body) => request('POST', b(id) + '/posts/from-brief', body),
  createPost: (id, body, stream) => (stream ? streamRequest('POST', b(id) + '/posts', body, stream) : request('POST', b(id) + '/posts', body)),
  post: (id, pid) => request('GET', `${b(id)}/posts/${pid}`),
  savePost: (id, pid, body) => request('PUT', `${b(id)}/posts/${pid}`, body),
  youtubeIdeas: (id, body) => request('POST', b(id) + '/youtube/ideas', body),
  youtubeCover: (id, body) => request('POST', b(id) + '/youtube/cover', body),
  promptIdentity: id => request('GET', b(id) + '/prompt-identity'),
  savePromptIdentity: (id, body) => request('PUT', b(id) + '/prompt-identity', body),
  saveFeedback: (id, body) => request('PUT', b(id) + '/feedback', body),
  feedbackSuggestions: id => request('GET', b(id) + '/feedback/suggestions'),
  applyFeedbackSuggestion: (id, reason) => request('POST', `${b(id)}/feedback/suggestions/${encodeURIComponent(reason)}/apply`),
  dismissFeedbackSuggestion: (id, reason) => request('POST', `${b(id)}/feedback/suggestions/${encodeURIComponent(reason)}/dismiss`),
  characterBook: id => request('GET', b(id) + '/character-book'),
  saveCharacterBook: (id, body) => request('PUT', b(id) + '/character-book', body),
  brandSetup: id => request('GET', b(id) + '/setup'),
  onboard: id => request('GET', b(id) + '/onboard'),
  onboardAbsorb: (id, body) => request('POST', b(id) + '/onboard/absorb', body),
  onboardSite: (id, body) => request('POST', b(id) + '/onboard/site', body),
  linkedinWrite: (id, body) => request('POST', b(id) + '/linkedin/write', body),
  linkedinSave: (id, body) => request('POST', b(id) + '/linkedin/save', body),
  linkedinStudio: id => request('GET', b(id) + '/linkedin/studio'),
  linkedinAddSource: (id, body) => request('POST', b(id) + '/linkedin/sources', body),
  linkedinRemoveSource: (id, sid) => request('DELETE', `${b(id)}/linkedin/sources/${sid}`),
  linkedinAnalyzeSource: (id, sid, body = {}) => request('POST', `${b(id)}/linkedin/sources/${sid}/analyze`, body),
  linkedinDraftItem: (id, iid, body = {}) => request('POST', `${b(id)}/linkedin/items/${iid}/draft`, body),
  linkedinReviseItem: (id, iid, body = {}) => request('PUT', `${b(id)}/linkedin/items/${iid}`, body),
  linkedinSelectFormat: (id, iid, format) => request('POST', `${b(id)}/linkedin/items/${iid}/format`, { format }),
  linkedinCompleteItem: (id, iid, body = {}) => request('POST', `${b(id)}/linkedin/items/${iid}/complete`, body),
  linkedinSaveToPool: (id, iid) => request('POST', `${b(id)}/linkedin/items/${iid}/to-pool`, {}),
  // LinkedIn İçerik İstihbaratı (Faz 1)
  liIntelSources: id => request('GET', `${b(id)}/linkedin-intel/sources`),
  liIntelAddSource: (id, body) => request('POST', `${b(id)}/linkedin-intel/sources`, body),
  liIntelUpdateSource: (id, sid, body) => request('PATCH', `${b(id)}/linkedin-intel/sources/${sid}`, body),
  liIntelRemoveSource: (id, sid) => request('DELETE', `${b(id)}/linkedin-intel/sources/${sid}`),
  liIntelScanSource: (id, sid) => request('POST', `${b(id)}/linkedin-intel/sources/${sid}/scan`, {}),
  liIntelScanAll: id => request('POST', `${b(id)}/linkedin-intel/scan-all`, {}),
  liIntelScans: (id, sid = '') => request('GET', `${b(id)}/linkedin-intel/scans${sid ? `?sourceId=${encodeURIComponent(sid)}` : ''}`),
  liIntelArticles: (id, q = {}) => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null));
    const qs = p.toString();
    return request('GET', `${b(id)}/linkedin-intel/articles${qs ? `?${qs}` : ''}`);
  },
  liIntelArticle: (id, aid) => request('GET', `${b(id)}/linkedin-intel/articles/${aid}`),
  liIntelAddManualArticle: (id, body) => request('POST', `${b(id)}/linkedin-intel/articles/manual`, body),
  liIntelUpdateArticleStatus: (id, aid, status) => request('PATCH', `${b(id)}/linkedin-intel/articles/${aid}`, { status }),
  liIntelAnalyzeArticle: (id, aid, body = {}) => request('POST', `${b(id)}/linkedin-intel/articles/${aid}/analyze`, body),
  liIntelArticleAnalysis: (id, aid) => request('GET', `${b(id)}/linkedin-intel/articles/${aid}/analysis`),
  liIntelOpportunities: (id, q = {}) => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null));
    const qs = p.toString();
    return request('GET', `${b(id)}/linkedin-intel/opportunities${qs ? `?${qs}` : ''}`);
  },
  liIntelUpdateOpportunityStatus: (id, oid, status) => request('PATCH', `${b(id)}/linkedin-intel/opportunities/${oid}`, { status }),
  liIntelLaunchPlan: (id, body = {}) => request('POST', `${b(id)}/linkedin-intel/launch-plan`, body),
  liIntelGetDraft: (id, oid) => request('GET', `${b(id)}/linkedin-intel/opportunities/${oid}/draft`),
  liIntelDraftOpportunity: (id, oid, body = {}) => request('POST', `${b(id)}/linkedin-intel/opportunities/${oid}/draft`, body),
  liIntelReviseDraft: (id, oid, body = {}) => request('PUT', `${b(id)}/linkedin-intel/opportunities/${oid}/draft`, body),
  liIntelToPool: (id, oid) => request('POST', `${b(id)}/linkedin-intel/opportunities/${oid}/to-pool`, {}),
  liIntelToStudio: (id, oid, target = 'post') => request('POST', `${b(id)}/linkedin-intel/opportunities/${oid}/to-studio`, { target }),
  liIntelPlan: id => request('GET', `${b(id)}/linkedin-intel/plan`),
  liIntelAddToPlan: (id, oid, body = {}) => request('POST', `${b(id)}/linkedin-intel/opportunities/${oid}/plan`, body),
  liIntelUpdateStage: (id, oid, body = {}) => request('PATCH', `${b(id)}/linkedin-intel/opportunities/${oid}/stage`, body),
  liIntelRecordPerf: (id, oid, body = {}) => request('POST', `${b(id)}/linkedin-intel/opportunities/${oid}/performance`, body),
  liIntelLearn: id => request('POST', `${b(id)}/linkedin-intel/learn`, {}),
  onboardAnswer: (id, key, body) => request('PUT', `${b(id)}/onboard/answer/${encodeURIComponent(key)}`, body),
  onboardFinish: (id, body = {}) => request('POST', b(id) + '/onboard/finish', body),
  onboardEnrich: id => request('POST', b(id) + '/onboard/enrich', {}),
  saveSetupStep: (id, step, body) => request('PUT', `${b(id)}/setup/${step}`, body),
  draftCharacterBook: id => request('POST', b(id) + '/character-book/draft', {}),
  deletePost: (id, pid) => request('DELETE', `${b(id)}/posts/${pid}`),
  postVisualLibrary: id => request('GET', `${b(id)}/posts/visual-library`),
  savePostVisualDefaults: (id, body) => request('PUT', `${b(id)}/posts/visual-library/defaults`, body),
  rewritePost: (id, pid, body) => request('POST', `${b(id)}/posts/${pid}/rewrite`, body),
  splitSeries: (id, pid) => request('POST', `${b(id)}/posts/${pid}/split`, {}),
  postCaption: (id, body) => request('POST', `${b(id)}/posts/caption`, body),
  splitCaptions: (id, pid, body) => request('POST', `${b(id)}/posts/${pid}/split-captions`, body || {}),
  postExports: (id, pid) => request('GET', `${b(id)}/posts/${pid}/exports`),
  recordExport: (id, pid, body) => request('POST', `${b(id)}/posts/${pid}/exports`, body),
  postPlans: (id, pid) => request('GET', `${b(id)}/posts/${pid}/plans`),
  linkPlan: (id, pid, contentId, merge = false) => request('PUT', `${b(id)}/posts/${pid}/plan`, { contentId, merge }),
  unlinkPlan: (id, pid, contentId) => request('DELETE', `${b(id)}/posts/${pid}/plan/${contentId}`),
  schedulePost: (id, pid, scheduledAt) => request('POST', `${b(id)}/posts/${pid}/schedule`, { scheduledAt }),
  sharedTemplates: id => request('GET', b(id) + '/shared-templates'),
  shareTemplate: (id, pid, name) => request('POST', `${b(id)}/posts/${pid}/share-template`, { name }),
  sharedToBrand: (id, tid, name) => request('POST', `${b(id)}/shared-templates/${tid}/to-brand`, { name }),
  useSharedTemplate: (id, tid, title) => request('POST', `${b(id)}/shared-templates/${tid}/use`, { title }),
  deleteSharedTemplate: tid => request('DELETE', `/api/shared-templates/${tid}`),
  postTemplates: id => request('GET', b(id) + '/post-templates'),
  genJobs: (id, batch = '', type = '') => request('GET', `${b(id)}/gen-jobs?` + new URLSearchParams(Object.entries({ batch, type }).filter(([, v]) => v))),
  genBatch: (id, body) => request('POST', `${b(id)}/gen-batches`, body),
  genBatchAction: (id, bid, action) => request('POST', `${b(id)}/gen-batches/${bid}/${action}`, {}),
  genRetry: (id, jid) => request('POST', `${b(id)}/gen-jobs/${jid}/retry`, {}),
  setDesignLock: (id, body) => request('PUT', `${b(id)}/design-lock`, body),
  finishTemplateEdit: (id, pid, body) => request('POST', `${b(id)}/posts/${pid}/finish-template-edit`, body),
  saveTemplate: (id, pid, name, pack = '') => request('POST', `${b(id)}/posts/${pid}/template`, { name, pack }),
  updateTemplateFrom: (id, tid, pid) => request('POST', `${b(id)}/post-templates/${tid}/update-from/${pid}`, {}),
  templateVersions: (id, tid) => request('GET', `${b(id)}/post-templates/${tid}/versions`),
  restoreTemplate: (id, tid, version) => request('POST', `${b(id)}/post-templates/${tid}/restore`, { version }),
  setTemplatePack: (id, tid, pack) => request('PUT', `${b(id)}/post-templates/${tid}/pack`, { pack }),
  templateUsage: (id, tid) => request('GET', `${b(id)}/post-templates/${tid}/usage`),
  renameTemplate: (id, tid, name) => request('PUT', `${b(id)}/post-templates/${tid}`, { name }),
  deleteTemplate: (id, tid) => request('DELETE', `${b(id)}/post-templates/${tid}`),
  setTemplateMatch: (id, tid, body) => request('PUT', `${b(id)}/post-templates/${tid}/match`, body),
  postFromIdea: (id, body, stream) => (stream ? streamRequest('POST', b(id) + '/posts/from-idea', body, stream) : request('POST', b(id) + '/posts/from-idea', body)),
  review: (id, body) => request('POST', b(id) + '/review', body),
  analyzeDesign: (id, body) => request('POST', b(id) + '/design-ref', body),
  imageOverview: () => request('GET', '/api/ai/images'),
  setImageDefault: model => request('PUT', '/api/ai/images', { model }),
  images: (id, promptId) => request('GET', b(id) + '/images' + (promptId ? '?promptId=' + encodeURIComponent(promptId) : '')),
  editImageRegion: (id, assetId, blob, instruction, model) => request('POST', `${b(id)}/images/edit?assetId=${encodeURIComponent(assetId)}&instruction=${encodeURIComponent(instruction)}${model ? '&model=' + encodeURIComponent(model) : ''}`, blob, { 'Content-Type': blob.type || 'image/png' }),
  setImageExample: (id, genId, example) => request('PUT', `${b(id)}/images/${genId}/example`, { example }),
  generateImage: (id, body) => request('POST', b(id) + '/images', body),
  imageTemplates: () => request('GET', '/api/image-templates'),
  imageFromTemplate: (id, body) => request('POST', b(id) + '/images/template', body),
  prompts: (id, params = {}) => request('GET', b(id) + '/prompts?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v))),
  brainstormPrompts: (id, body) => request('POST', b(id) + '/prompts/brainstorm', body),
  promptTemplatePreview: (id, body) => request('POST', b(id) + '/prompts/template/preview', body),
  promptFromTemplate: (id, body) => request('POST', b(id) + '/prompts/template', body),
  unlinkPrompt: (id, cid) => request('DELETE', `${b(id)}/contents/${cid}/prompt`),
  reelsPlan: (id, body) => request('POST', b(id) + '/prompts/reels-plan', body),
  checkReelsPlan: (id, plan) => request('POST', b(id) + '/prompts/reels-plan/check', { plan }),
  promptCaption: (id, pid) => request('POST', `${b(id)}/prompts/${pid}/caption`, {}),
  promptFirstFrames: (id, pid) => request('POST', `${b(id)}/prompts/${pid}/first-frames`, {}),
  schedulePrompt: (id, pid, scheduledAt) => request('POST', `${b(id)}/prompts/${pid}/schedule`, { scheduledAt }),
  enhancePrompt: (id, body) => request('POST', b(id) + '/prompts/enhance', body),
  promptPresets: () => request('GET', '/api/prompt-presets'),
  savePromptPreset: (pid, body) => (pid ? request('PUT', `/api/prompt-presets/${pid}`, body) : request('POST', '/api/prompt-presets', body)),
  deletePromptPreset: pid => request('DELETE', `/api/prompt-presets/${pid}`),
  composeRule: (id, spec) => request('POST', b(id) + '/prompt-rules/compose', { spec }),
  promptRules: (id, kind = '') => request('GET', b(id) + '/prompt-rules' + (kind ? '?kind=' + encodeURIComponent(kind) : '')),
  savePromptRule: (id, rid, body) => (rid ? request('PUT', `${b(id)}/prompt-rules/${rid}`, body) : request('POST', b(id) + '/prompt-rules', body)),
  deletePromptRule: (id, rid) => request('DELETE', `${b(id)}/prompt-rules/${rid}`),
  createPrompt: (id, body, stream) => (stream ? streamRequest('POST', b(id) + '/prompts', body, stream) : request('POST', b(id) + '/prompts', body)),
  prompt: (id, pid) => request('GET', `${b(id)}/prompts/${pid}`),
  savePrompt: (id, pid, body) => request('PUT', `${b(id)}/prompts/${pid}`, body),
  deletePrompt: (id, pid) => request('DELETE', `${b(id)}/prompts/${pid}`),
  improvePrompt: (id, pid, body) => request('POST', `${b(id)}/prompts/${pid}/improve`, body),
  translatePrompt: (id, pid, body) => request('POST', `${b(id)}/prompts/${pid}/translate`, body || {}),
  promptScene: (id, pid, body) => request('POST', `${b(id)}/prompts/${pid}/scenes`, body),
  promptVersion: (id, pid, vid) => request('GET', `${b(id)}/prompts/${pid}/versions/${vid}`),
  restorePrompt: (id, pid, versionId) => request('POST', `${b(id)}/prompts/${pid}/restore`, { versionId }),
  driveUpload: (id, blob, name, mime) => request('POST', `${b(id)}/drive/upload?name=${encodeURIComponent(name)}&mime=${encodeURIComponent(mime)}`, blob, { 'Content-Type': 'application/octet-stream' }),
  chat: id => request('GET', b(id) + '/chat'),
  sendChat: (id, message, signal) => (signal ? withSignal(signal, () => request('POST', b(id) + '/chat', { message })) : request('POST', b(id) + '/chat', { message })),
  clearChat: id => request('DELETE', b(id) + '/chat')
};
