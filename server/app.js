// Uygulama kurulumu: veritabanı, servisler, güvenlik katmanı ve API rotaları.
// createApp testlerde geçici veritabanı ve sahte AI sağlayıcısıyla da kurulabilir.
import { createCipher, isSecretKey } from './lib/secrets.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { openDb } from './db.js';
import { errorHandler, newId, now, badRequest, text, oneOf, route, HttpError } from './lib/http.js';
import { createAiService, GEMINI_TEXT_MODELS } from './services/ai/index.js';
import { createBrandService, identityCompleteness, PROFILE_FIELDS, FONT_OPTIONS } from './services/brands.js';
import { createAssetService, ASSET_CATEGORIES, MAX_ASSET_BYTES, MAX_PACK_BYTES } from './services/assets.js';
import { readZip, ZipError } from './lib/zip.js';
import { createIdeaService, IDEA_CATEGORIES, IDEA_FORMATS, USE_PLACES } from './services/ideas.js';
import { createAssistantService } from './services/assistant.js';
import { createWorkspaceService, doneSql, CONTENT_TYPES, CONTENT_STATUSES, DONE_STATUSES, TASK_PRIORITIES, TASK_STATUSES, METRIC_FIELDS } from './services/workspace.js';
import { transaction } from './db.js';
import { createBackupService } from './services/backup.js';
import { createDriveService } from './services/drive.js';
import { createCompareService } from './services/compare.js';
import { createReelsService } from './services/reels/index.js';
import { createPostService } from './services/posts.js';
import { createPromptService } from './services/prompts.js';
import { createPresetService } from './services/promptPresets.js';
import { createGenQueue } from './services/genQueue.js';
import { createElementService, MAX_ELEMENT_BYTES } from './services/elements.js';
import { createStockService, stockSuggest } from './services/stock.js';
import { createPerfService } from './services/perf.js';
import { createImageService } from './services/images.js';
import { createFeedbackService } from './services/feedback.js';
import { createBrandGuideService, MAX_GUIDE_VIDEO_BYTES } from './services/brandGuides.js';
import { createWorkListService } from './services/workLists.js';
import { createBulletinService, BULLETIN_CATS } from './services/bulletins.js';
import { createStoryNewsService, STORY_NEWS_TEMPLATES } from './services/storyNews.js';
import { createOcrService, canOcr } from './services/ocr.js';
import { MAX_SHOT_BYTES, isImageMime } from './lib/shots.js';
import { parseWorkText } from './lib/workParse.js';
import { createDataExportService } from './services/dataExport.js';
import { createIgImportService } from './services/igImport.js';
import { createVoiceoverService } from './services/voiceover.js';
import { createVideoGenService } from './services/videoGen.js';
import { createCaptionSetService } from './services/captionSets.js';
import { createPlanWizardService } from './services/planWizard.js';
import { createErrorLogService } from './services/errorLog.js';
import { setErrorSink, errorSinkCtx } from './lib/http.js';
import { createDesignRefService } from './services/designRef.js';
import { derivePalette } from './services/colorHarmony.js';
import { searchIcons } from './services/iconLibrary.js';
import { buildRemotionSpec } from './services/videoStudio.js';
import { createAssetTagService } from './services/assetTags.js';
import { createThumbnailService } from './services/thumbnails.js';
import { createPromptIdentityService } from './services/promptIdentity.js';
import { createCharacterBookService } from './services/characterBook.js';
import { createImageTemplateService } from './services/imageTemplates.js';
import { createTrashService, TRASH_DAYS } from './services/trash.js';
import { createPlanLinks } from './services/planLinks.js';
import { createDesignExports } from './services/designExports.js';
import { createSearchService } from './services/search.js';
import { createCampaignService, CAMPAIGN_KINDS } from './services/campaigns.js';
import { createRecipeService } from './services/recipes.js';
import { createCaptionService } from './services/captions.js';
import { specialDays, DAY_CATEGORIES } from './services/specialDays.js';
import { createIdentityService } from './services/identity.js';
import { createSiteReader } from './services/siteReader.js';
import { createSourceService } from './services/sources.js';
import { createLinkService } from './services/links.js';
import { createIdeaScreen } from './services/ideaScreen.js';
import { createLinkedinService } from './services/linkedin.js';
import { createLinkedinStudioService } from './services/linkedinStudio.js';
import { createLinkedinIntelService } from './services/linkedinIntel.js';
import { createInsightService } from './services/insights.js';
import { createCenterService } from './services/center.js';
import { createOfficeService } from './services/office.js';
import { createCoordinatorService } from './services/coordinator/index.js';
import { usageCtx, scopeFromPath, costCtx } from './lib/usageCtx.js';
import { createStrategyService, GOAL_KINDS, PURPOSES, PLATFORMS } from './services/strategy.js';
import { createRemoteAccess, loginPage } from './services/remote.js';
import { createMemoryService } from './services/memory.js';
import { createBrandSetupService } from './services/brandSetup.js';
import { createBrandOnboardService } from './services/brandOnboard.js';
import { CHOICES } from './services/choices.js';
import { createSharedTemplateService } from './services/sharedTemplates.js';
import { createPatternService } from './services/patterns.js';
import { createCompetitorService } from './services/competitors.js';
import { createReviewService } from './services/review.js';
import { checkForUpdate, readVersion, readConfig, previousVersion, UpdateError, RESTART_CODES } from '../scripts/updater.js';
import { DEMO_BRAND, DEMO_ASSETS, DEMO_IDEAS, DEMO_CONTENTS, DEMO_TASKS, DEMO_NOTES, DEMO_POSTS, DEMO_GUIDE, DEMO_WORKLIST, demoAssetBuffer } from './demo/index.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function createSettingsStore(db, cipher) {
  const raw = key => (db.prepare('SELECT value FROM settings WHERE key = ?').get(key) || {}).value;
  const put = (key, value) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  // 8.6: gizli ayarlar şifreli yazılır, okunurken çözülür; eski düz metinler açılışta şifrelenir
  for (const r of db.prepare('SELECT key, value FROM settings').all()) {
    if (isSecretKey(r.key) && r.value && !cipher.isEncrypted(r.value)) put(r.key, cipher.encrypt(r.value));
  }
  return {
    get: key => (isSecretKey(key) ? cipher.decrypt(raw(key)) : raw(key)),
    set: (key, value) => put(key, isSecretKey(key) ? cipher.encrypt(value) : value),
    remove: key => db.prepare('DELETE FROM settings WHERE key = ?').run(key)
  };
}

// Bu kurulumun sahibi: yerel kullanımda tek kullanıcı. Markalar ona bağlıdır;
// çok kullanıcılı kullanıma geçildiğinde buradaki kullanıcı oturumdan gelir.
function ensureOwner(db) {
  const row = db.prepare('SELECT id FROM users ORDER BY created_at LIMIT 1').get();
  if (row) return row.id;
  const id = newId();
  db.prepare('INSERT INTO users (id, name, created_at) VALUES (?, ?, ?)').run(id, 'Sahip', now());
  return id;
}

// Yerel sunucu güvenliği (localhost adı, CSRF) ve isteğe bağlı uzaktan erişim: services/remote.js

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "script-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'"
  ].join('; '));
  next();
}

const TOKEN_SETTING = 'update.githubToken';

export function createApp({ dataDir = process.env.DATA_DIR || path.join(ROOT, 'data'), root = ROOT, aiProvider, aiProviders, fetchImpl, updateFetch, driveFetch, stockFetch, aiRetryDelays, videoPollMs, onboardReadMs, siteFetch, siteAllowPrivate = false, remoteSpawn, remoteBins, remoteAccess = process.env.REMOTE_ACCESS === '1', queueAutostart = true, aiPolicy = null, restart = code => process.exit(code), hosted = false, onError = null } = {}) {
  // hosted: çok hesaplı sunucuda bir hesabın uygulaması (server/hosted). Sunucuyu ilgilendiren
  // işlemler (güncelleme, yeniden başlatma, telefon tüneli, sunucu klasörüne yedek kopyası) kapalıdır.
  if (hosted) remoteAccess = false;
  fs.mkdirSync(dataDir, { recursive: true });
  const db = openDb(path.join(dataDir, 'app.db'));
  const ownerId = ensureOwner(db);
  const settings = createSettingsStore(db, createCipher(dataDir));
  const ai = createAiService(settings, { db, provider: aiProvider, fetchImpl, providers: aiProviders, retryDelays: aiRetryDelays, allowEnvKeys: !hosted, defaultPolicy: aiPolicy });
  const brands = createBrandService(db, ownerId);
  const assets = createAssetService(db, path.join(dataDir, 'uploads'));
  const ideas = createIdeaService(db, { ai, brands });
  const workspace = createWorkspaceService(db, ownerId, brands);
  const trash = createTrashService(db, ownerId, { asset: assets.trashHooks });
  const searcher = createSearchService(db, ownerId);
  const campaigns = createCampaignService({ db, brands });
  // Çöpe atarak sil: kaydın görüntüsü alınır, kimliği X-Trash-Id başlığıyla döner (arayüz "Geri al" gösterir)
  const trashed = (res, kind, id, remove) => { const tid = trash.capture(kind, id, remove); if (tid) res.set('X-Trash-Id', tid); res.status(204).end(); };
  const memory = createMemoryService({ db, brands });
  const backups = createBackupService({ db, dataDir, settings });
  const drive = createDriveService(settings, { fetchImpl: driveFetch });
  const patterns = createPatternService({ db, ai, brands });
  const competitors = createCompetitorService({ db, ai, brands });
  const reels = createReelsService({ db, ai, brands, workspace, patterns });
  const siteReader = createSiteReader(Object.assign({ allowPrivate: Boolean(siteAllowPrivate) }, siteFetch ? { fetchImpl: siteFetch } : {}));
  const ideaScreen = createIdeaScreen({ db, brands });
  const sources = createSourceService({ db, brands, siteReader, screen: ideaScreen });
  if (queueAutostart) sources.startWeeklySync();
  const links = createLinkService({ db, brands, siteReader });
  const posts = createPostService({ db, ai, brands, assets, workspace, sources, settings });
  const planLinks = createPlanLinks({ db, brands, workspace, trash });
  const designExports = createDesignExports({ db, brands, workspace });
  let promptsRef = null; // Prompt stüdyosu aşağıda kurulur; toplu Reels işleri ona buradan ulaşır
  const queue = createGenQueue({ db, ai, brands, posts, ideas, getPrompts: () => promptsRef, autostart: queueAutostart });
  const elements = createElementService(db, path.join(dataDir, 'uploads', 'elements'));
  const perf = createPerfService({ db, ai, brands, assets });
  const shared = createSharedTemplateService({ db, ownerId, brands, assets });
  const review = createReviewService({ ai, brands, memory });
  const promptIdentity = createPromptIdentityService({ db, brands });
  const characterBook = createCharacterBookService({ db, ai, brands, assets });
  const brandSetup = createBrandSetupService({ db, brands, memory, identity: promptIdentity, characterBook, assets, reels });
  const dataExport = createDataExportService({ db, brands });
  const igImport = createIgImportService({ db, brands, workspace });
  const captionSets = createCaptionSetService({ db, brands });
  const errorLog = createErrorLogService({ db, settings, ai });
  // onError: çevrimiçi sürümde işletmecinin merkezi hata kaydına da iletilir (server/hosted/incidents.js)
  const tellOperator = e => { if (onError) try { onError(e); } catch { /* merkezi kayıt yazılamazsa uygulama durmaz */ } };
  const errorSinkFn = (err, source) => {
    errorLog.server(err, source);
    tellOperator({ kind: 'sunucu', source, message: err && err.message ? err.message : String(err), detail: err && err.stack ? String(err.stack).split('\n').slice(0, 4).join('\n') : '' });
  };
  if (!hosted) setErrorSink(errorSinkFn);
  const planWizard = createPlanWizardService({ db, brands, workspace });
  const videoGen = createVideoGenService({ db, ai, brands, reels, uploadDir: path.join(dataDir, 'uploads'), pollMs: videoPollMs });
  const voiceover = createVoiceoverService({ db, ai, brands, uploadDir: path.join(dataDir, 'uploads') });
  const feedback = createFeedbackService({ db, brands, identity: promptIdentity });
  const prompts = createPromptService({ db, ai, brands, reels, workspace, identity: promptIdentity });
  promptsRef = prompts;
  const presets = createPresetService({ db });
  const compare = createCompareService({ db, ai, brands, prompts });
  const recipes = createRecipeService({ db, ownerId, brands, prompts });
  const images = createImageService({ db, ai, brands, assets });
  const imageTemplates = createImageTemplateService({ prompts, images });
  const ocr = createOcrService({ dataDir });
  const designRef = createDesignRefService({ db, ai, brands, assets, ocr });
  const assetTags = createAssetTagService({ ai, brands, assets });
  const thumbnails = createThumbnailService({ ai, brands, identity: promptIdentity });
  const captions = createCaptionService({ db, ai, brands, workspace, reels });
  const identity = createIdentityService({ ai });
  const onboard = createBrandOnboardService({ db, ai, brands, assets, memory, identity: promptIdentity, characterBook, ideas, setup: brandSetup, identityDraft: o => identity.draft(o), designRef, siteReader, readMs: onboardReadMs || 90000 });
  const assistant = createAssistantService({ db, ai, brands, ideas, reels, posts, prompts, workspace, images, memory, sources, getInsights: () => insights });

  const strategy = createStrategyService({ db });
  const center = createCenterService({ db, ownerId, brands, workspace });
  const insights = createInsightService({ db, brands, settings, strategy, setup: brandSetup });
  const office = createOfficeService({ db, ownerId, ai, settings, ideaScreen, sources });
  const coordinator = createCoordinatorService({ db, ownerId, brands, workspace, ideas, insights, trash });
  const linkedin = createLinkedinService({ db, ai, brands, posts, prompts, workspace, ideas });
  const linkedinStudio = createLinkedinStudioService({ db, ai, brands, posts, prompts, workspace, siteReader, ideas });
  const linkedinIntel = createLinkedinIntelService({ db, brands, siteReader, ai });
  const brandGuides = createBrandGuideService({ db, uploadsDir: path.join(dataDir, 'uploads') });
  const workLists = createWorkListService({ db, uploadsDir: path.join(dataDir, 'uploads') });
  const bulletins = createBulletinService({ db, brands, shared });
  const storyNews = createStoryNewsService({ db, brands, assets, shared, siteReader });
  const remote = createRemoteAccess(Object.assign({ settings, available: remoteAccess }, remoteSpawn ? { spawnImpl: remoteSpawn } : {}, remoteBins ? { binPaths: remoteBins } : {}));
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);
  app.use((req, res, next) => errorSinkCtx.run(errorSinkFn, next));
  // Barındırılan modda ana bilgisayar/köken denetimini ağ geçidi yapar (alan adıyla gelen istekler meşru)
  app.use(hosted ? (req, res, next) => { req.remote = false; next(); } : (req, res, next) => remote.middleware(req, res, next), securityHeaders);

  // --- Telefondan / her yerden erişim: giriş (yalnız uzak adreste anlamlı) ---
  app.get('/giris', (req, res) => {
    if (!req.remote) return res.redirect(302, '/');
    if (remote.authed(req)) return res.redirect(302, '/');
    const e = String(req.query.hata || '');
    res.type('html').send(loginPage({ error: e === 'kilit' ? `Çok fazla yanlış deneme. ${Number(req.query.dk) || 15} dakika sonra tekrar dene.` : e ? 'Şifre yanlış.' : '' }));
  });
  app.post('/api/remote/login', express.urlencoded({ extended: false, limit: '4kb' }), (req, res) => {
    if (!req.remote) return res.redirect(303, '/');
    const r = remote.login((req.body || {}).password, String(req.headers['cf-connecting-ip'] || 'genel'));
    if (!r.ok) return res.redirect(303, r.locked ? `/giris?hata=kilit&dk=${r.locked}` : '/giris?hata=1');
    res.setHeader('Set-Cookie', `${remote.COOKIE}=${r.token}; Path=/; Max-Age=${r.maxAge}; HttpOnly; Secure; SameSite=Lax`);
    res.redirect(303, '/');
  });
  app.post('/api/remote/logout', (req, res) => {
    remote.logout(req);
    res.setHeader('Set-Cookie', `${remote.COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
    res.json({ ok: true });
  });
  app.use(express.json({ limit: '200kb' }));

  const api = express.Router();

  // Tasarımı değişen onaylı içeriklerin tamamlanma durumu okunmadan önce yenilenir (değişen yoksa tek küçük sorgu)
  api.use((req, res, next) => { workspace.settle(); next(); });

  // Ücretli işlem onayı: istemci onay verdiyse (confirmCost) bu istekteki işlemler sorulmadan çalışır
  api.use((req, res, next) => {
    if (req.method === 'GET') return next();
    const on = k => Boolean((req.body && req.body[k] === true) || req.query[k] === '1');
    costCtx.run({ confirmed: on('confirmCost'), skip: on('aiSkip') }, next);
  });

  // O2: yapay zekâ harcaması istek bağlamıyla içeriğe ya da bağlı kayda (post, prompt, senaryo) yazılır
  api.use((req, res, next) => {
    if (req.method === 'GET') return next();
    const sc = scopeFromPath(req.path, req.body);
    if (!sc) return next();
    const store = Object.assign({ ids: [] }, sc);
    if (sc.create) {
      store.onBody = body => {
        const rec = body && body[sc.create];
        if (!rec || !rec.id || !store.ids.length || store.tagged) return;
        store.tagged = true;
        const ids = store.ids.slice(0, 500);
        db.prepare(`UPDATE ai_usage SET ref = ? WHERE ref IS NULL AND id IN (${ids.map(() => '?').join(',')})`).run(`${sc.create}:${rec.id}`, ...ids);
      };
      const json = res.json.bind(res);
      res.json = body => { store.onBody(body); return json(body); };
    }
    usageCtx.run(store, next);
  });

  api.get('/health', (req, res) => res.json({ ok: true }));

  // Barındırılan sürüm: sunucunun kendisine dokunan uç noktalar hesaplara kapalı
  if (hosted) {
    const SERVER_ONLY = [
      ['POST', /^\/system\//], ['PUT', /^\/settings\/update-token$/], ['DELETE', /^\/settings\/update-token$/],
      ['PUT', /^\/remote$/], ['POST', /^\/remote\//], ['PUT', /^\/settings\/backup$/]
    ];
    api.use((req, res, next) => {
      if (SERVER_ONLY.some(([m, re]) => req.method === m && re.test(req.path))) {
        return res.status(403).json({ error: { code: 'HOSTED_DISABLED', message: 'Bu işlem çevrimiçi sürümde kullanılmıyor.' } });
      }
      next();
    });
    api.get('/system', (req, res) => {
      const v = readVersion(root);
      res.json({ hosted: true, version: readConfig(root).version, sha: v.sha, updatedAt: v.updatedAt, account: req.zvAccount ? { email: req.zvAccount.email, code: Boolean(req.zvAccount.code) } : null });
    });
  }

  // Uzaktan erişim ayarları (değiştirmek yalnız bilgisayardan; telefondan yalnız durum ve çıkış)
  api.get('/remote', (req, res) => res.json(Object.assign(remote.status(), { remoteClient: Boolean(req.remote) })));
  api.put('/remote', (req, res) => { const b = req.body || {}; res.json(remote.configure({ enabled: 'enabled' in b ? Boolean(b.enabled) : null, password: b.password, autoTunnel: 'autoTunnel' in b ? Boolean(b.autoTunnel) : null })); });
  api.post('/remote/tunnel', (req, res) => res.json((req.body || {}).action === 'stop' ? remote.stopTunnel() : remote.startTunnel(req.socket.localPort)));
  api.post('/remote/sessions/revoke', (req, res) => res.json(remote.revokeAll()));

  // Arayüzün ihtiyaç duyduğu sabit listeler (kategoriler, fontlar, alan adları)
  api.get('/meta', (req, res) => res.json({
    profileFields: Object.fromEntries(Object.entries(PROFILE_FIELDS).map(([k, v]) => [k, { label: v.label, max: v.max, required: Boolean(v.required) }])),
    fonts: FONT_OPTIONS,
    assetCategories: ASSET_CATEGORIES,
    ideaCategories: IDEA_CATEGORIES,
    ideaFormats: IDEA_FORMATS,
    choices: CHOICES,
    ideaPlaces: USE_PLACES,
    contentTypes: CONTENT_TYPES,
    goalKinds: GOAL_KINDS, purposes: PURPOSES, platforms: PLATFORMS,
    contentStatuses: CONTENT_STATUSES,
    metricFields: METRIC_FIELDS,
    doneStatuses: DONE_STATUSES,
    taskPriorities: TASK_PRIORITIES,
    taskStatuses: TASK_STATUSES,
    maxAssetBytes: MAX_ASSET_BYTES,
    reels: reels.meta,
    posts: { kinds: posts.kinds, formats: posts.formats, kindDefaults: posts.kindDefaults },
    reviewKinds: review.kinds,
    prompts: { kinds: prompts.kinds, actions: prompts.actions, aspects: prompts.aspects, statuses: prompts.statuses, roles: prompts.roles, templates: prompts.templates },
    feedbackReasons: feedback.reasons,
    linkedin: { voices: linkedin.voices, limits: linkedin.limits },
    linkedinIntel: {
      sourceTypes: linkedinIntel.sourceTypes,
      scanFrequencies: linkedinIntel.scanFrequencies,
      articleStatuses: linkedinIntel.articleStatuses,
      angleTypes: linkedinIntel.angleTypes,
      accountTypes: linkedinIntel.accountTypes,
      opportunityStatuses: linkedinIntel.opportunityStatuses,
      formatOptions: linkedinIntel.formatOptions,
      publishStages: linkedinIntel.publishStages
    }
  }));

  // --- Ayarlar (AI anahtarı yalnızca yazılır, hiçbir zaman geri okunmaz) ---
  api.get('/settings', (req, res) => res.json({ ai: ai.status(), drive: drive.status(), activeBrandId: settings.get('ui.activeBrandId') || null, profile: profileOf() }));
  // Profil: Zanvas'yi kullanan sosyal medya yöneticisi (marka kılavuzunun kapağında görünür)
  const profileOf = () => ({ managerName: settings.get('profile.managerName') || '', managerTitle: settings.get('profile.managerTitle') || '' });
  api.put('/settings/profile', (req, res) => {
    const b = req.body || {};
    settings.set('profile.managerName', text(b.managerName, { field: 'Ad soyad', max: 80 }));
    settings.set('profile.managerTitle', text(b.managerTitle, { field: 'Unvan', max: 80 }));
    res.json({ profile: profileOf() });
  });

  // --- Google Drive bağlantısı (Apps Script). Adres ve gizli anahtar istemciye ham hâliyle dönmez;
  // yalnızca kullanıcının Apps Script'e yapıştıracağı kod gösterilir. ---
  api.get('/settings/drive', (req, res) => res.json(Object.assign({ script: drive.script() }, drive.status())));
  api.put('/settings/drive', route(async (req, res) => {
    const r = await drive.setScriptUrl(req.body && req.body.scriptUrl);
    brands.logActivity(null, 'drive.connected', 'Google Drive bağlantısı kuruldu');
    res.json(Object.assign({ rootFolder: r.klasorAdi || null }, drive.status()));
  }));
  api.delete('/settings/drive', (req, res) => { drive.clear(); res.json(drive.status()); });

  // Eski uç noktalar (yalnızca Gemini): geriye dönük uyumluluk için duruyor
  const readKey = (body, field = 'API anahtarı') => {
    const key = text(body && body.apiKey, { field, max: 300, required: true }).replace(/\s+/g, '');
    if (key.length < 20) throw badRequest('Bu bir API anahtarına benzemiyor.');
    return key;
  };
  api.put('/settings/ai', (req, res) => {
    const body = req.body || {};
    if ('apiKey' in body) ai.setApiKey('gemini', readKey(body));
    if ('model' in body) ai.setTasks({ fikir: { primary: 'gemini:' + oneOf(body.model, GEMINI_TEXT_MODELS, 'Model') } });
    res.json({ ai: ai.status() });
  });
  api.delete('/settings/ai/key', (req, res) => { ai.clearApiKey('gemini'); res.json({ ai: ai.status() }); });
  api.post('/settings/ai/test', route(async (req, res) => {
    const models = await ai.listModels('gemini');
    res.json({ result: { ok: true, modelCount: models.length, modelAvailable: true }, ai: ai.status() });
  }));

  // --- Yapay zekâ: sağlayıcılar, işe göre model, harcama, karşılaştırma ---
  const aiOverview = () => Object.assign(ai.overview(), { kinds: compare.kinds, scoreboard: compare.scoreboard() });
  api.get('/ai', (req, res) => res.json(aiOverview()));
  api.put('/ai/keys/:provider', route(async (req, res) => {
    const id = String(req.params.provider);
    ai.setApiKey(id, readKey(req.body));
    // Anahtar hemen denenir: çalışmıyorsa kaydedilmez
    try {
      const models = await ai.listModels(id);
      brands.logActivity(null, 'ai.connected', `${ai.overview().providers.find(p => p.id === id).label} bağlandı`);
      ai.checkModels().catch(() => {}); // 8.2: kapatılmış önerilen modelleri işaretle (arka planda)
      res.json(Object.assign(aiOverview(), { modelCount: models.length }));
    } catch (err) {
      ai.clearApiKey(id);
      throw err;
    }
  }));
  api.delete('/ai/keys/:provider', (req, res) => { ai.clearApiKey(String(req.params.provider)); res.json(aiOverview()); });
  api.get('/ai/openrouter/credits', route(async (req, res) => res.json({ credits: await ai.openrouterCredits() })));
  api.get('/ai/models/:provider', route(async (req, res) => res.json({ models: await ai.listModels(String(req.params.provider)) })));
  api.put('/ai/tasks', (req, res) => { ai.setTasks(req.body && req.body.tasks); res.json(aiOverview()); });
  api.put('/ai/policy', (req, res) => {
    const before = ai.policy().mode;
    ai.setPolicy(req.body || {});
    const after = ai.policy().mode;
    if (before !== after) brands.logActivity(null, 'ai.policy', `Yapay zekâ kullanımı: ${ai.policyView().modes[after].label}`);
    res.json(aiOverview());
  });
  api.put('/ai/budget', (req, res) => { ai.setBudget(req.body || {}); res.json(aiOverview()); });
  api.put('/ai/prices', (req, res) => {
    const body = req.body || {};
    ai.setPrice(String(body.ref || ''), body.price || null);
    res.json(aiOverview());
  });
  api.get('/ai/usage', (req, res) => res.json(ai.usage(req.query.month ? String(req.query.month) : null)));
  api.get('/ai/recent', (req, res) => res.json({ items: ai.recentUsage({ brandId: req.query.brandId ? String(req.query.brandId) : null, limit: req.query.limit }) }));
  // 8.2 model listesi sağlığı, 8.3 bağlantı denemesi (her atanmış işe çok kısa gerçek istek)
  api.post('/ai/check-models', route(async (req, res) => res.json(await ai.checkModels())));
  api.post('/ai/smoke', route(async (req, res) => res.json(await ai.smokeTest())));
  api.post('/ai/compare', route(async (req, res) => {
    const body = req.body || {};
    res.status(201).json({ comparison: await compare.run({ brief: body.brief, kind: body.kind || 'serbest', brandId: body.brandId || null, models: body.models, promptKind: body.promptKind }) });
  }));
  api.get('/ai/comparisons', (req, res) => res.json({ comparisons: compare.list(20), scoreboard: compare.scoreboard() }));
  api.put('/ai/comparisons/:id/winner', (req, res) => res.json({ comparison: compare.setWinner(req.params.id, req.body && req.body.ref ? String(req.body.ref) : '') }));

  api.put('/settings/active-brand', (req, res) => {
    const brand = brands.get(req.body && req.body.brandId);
    settings.set('ui.activeBrandId', brand.id);
    res.json({ activeBrandId: brand.id });
  });

  // --- Sürüm ve güncelleme ---
  // Güncellemenin kendisi başlatıcıda (scripts/start.js) yapılır: sunucu yeniden başlatılınca
  // son sürüm indirilir. Burada yalnızca durum, kontrol ve yeniden başlatma vardır.
  const updateToken = () => process.env.GITHUB_TOKEN || settings.get(TOKEN_SETTING) || '';
  const systemInfo = () => {
    const v = readVersion(root);
    const prev = previousVersion(root);
    return {
      version: readConfig(root).version, sha: v.sha, updatedAt: v.updatedAt, instance: root,
      supervised: process.env.SUPERVISED === '1', tokenConfigured: Boolean(updateToken()),
      skippedSha: v.skipSha || null, rolledBackAt: v.rolledBackAt || null,
      previous: prev ? { sha: prev.sha, updatedAt: prev.updatedAt } : null
    };
  };

  api.get('/system', (req, res) => res.json(systemInfo()));

  api.post('/system/check', route(async (req, res) => {
    try {
      res.json(Object.assign(await checkForUpdate({ root, token: updateToken(), fetchImpl: updateFetch }), { system: systemInfo() }));
    } catch (err) {
      if (err instanceof UpdateError) throw new HttpError(502, 'UPDATE_' + err.code, err.message);
      throw err;
    }
  }));

  const requireSupervisor = () => {
    if (process.env.SUPERVISED !== '1') {
      throw new HttpError(409, 'NOT_SUPERVISED', 'Uygulama Baslat dosyasıyla açılmadı. Pencereyi kapatıp Baslat dosyasına çift tıkla; güncelleme açılışta kendiliğinden yapılır.');
    }
  };

  // Yeniden başlat ve güncelle. force: daha önce geri alınmış (atlanan) sürüm olsa da güncelle.
  api.post('/system/restart', (req, res) => {
    requireSupervisor();
    res.status(202).json({ restarting: true });
    setTimeout(() => restart(req.body && req.body.force ? RESTART_CODES.forceUpdate : RESTART_CODES.restart), 400);
  });

  // Önceki sürüme dön: başlatıcı eski dosyaları geri koyar ve bu sürümü atlar
  api.post('/system/rollback', (req, res) => {
    requireSupervisor();
    if (!previousVersion(root)) throw new HttpError(409, 'NO_PREVIOUS', 'Dönülebilecek önceki bir sürüm yok (henüz bu bilgisayarda hiç güncelleme yapılmadı).');
    res.status(202).json({ restarting: true });
    setTimeout(() => restart(RESTART_CODES.rollback), 400);
  });

  api.put('/settings/update-token', (req, res) => {
    const token = text(req.body && req.body.token, { field: 'Erişim anahtarı', max: 300, required: true }).replace(/\s+/g, '');
    if (token.length < 20) throw badRequest('Bu bir GitHub erişim anahtarına benzemiyor.');
    settings.set(TOKEN_SETTING, token);
    res.json({ system: systemInfo() });
  });

  api.delete('/settings/update-token', (req, res) => { settings.remove(TOKEN_SETTING); res.json({ system: systemInfo() }); });

  // --- Yedekler ---
  const backupInfo = () => Object.assign({ backups: backups.list() }, backups.status());
  api.get('/backups', (req, res) => res.json(backupInfo()));
  api.post('/backups', (req, res) => {
    const backup = backups.create('elle');
    res.status(201).json(Object.assign({ backup }, backupInfo()));
  });
  api.put('/settings/backup', (req, res) => {
    backups.setCopyDir(req.body && req.body.copyDir);
    const r = backupInfo();
    // Klasör yeni seçildiyse son yedek hemen oraya da kopyalanır
    if (r.copyDir && r.backups[0]) { backups.copyOut(r.backups[0].name); Object.assign(r, backups.status()); }
    res.json(r);
  });
  // Yedek dosyasından geri yükleme (başka bilgisayardan ya da Drive'dan indirilen .zip)
  api.post('/backups/restore-upload', express.raw({ type: () => true, limit: '2gb' }), (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw badRequest('Yedek dosyası seçilmedi.');
    const result = backups.restoreBuffer(req.body);
    brands.logActivity(null, 'backup.restored', 'Yedek dosyasından geri yüklendi');
    res.json(Object.assign({ result }, backupInfo()));
  });
  api.get('/backups/:name', (req, res) => {
    const file = backups.file(req.params.name);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.name}"`);
    res.sendFile(file);
  });
  api.post('/backups/:name/restore', (req, res) => {
    const result = backups.restore(req.params.name);
    brands.logActivity(null, 'backup.restored', `Yedekten geri yüklendi: ${req.params.name}`);
    res.json(Object.assign({ result }, backupInfo()));
  });
  api.delete('/backups/:name', (req, res) => { backups.remove(req.params.name); res.json(backupInfo()); });

  // --- Yönetim merkezi ---
  // Yönetim Merkezi yalnız ekranda gerekeni alır (sayılar, sıradaki işler); hafta ve gün sınırlarını tarayıcı kendi saatine göre bildirir
  api.get('/center', (req, res) => res.json(center.overview({ week: String(req.query.week || ''), day: String(req.query.day || ''), tz: req.query.tz })));
  api.get('/center/jobs', (req, res) => res.json({ jobs: center.jobs({ brandId: String(req.query.brandId || ''), kind: String(req.query.kind || '') }) }));

  // Koordinatör: komut → soru → önizleme → onay → geri al. Kurallarla çalışır, yapay zekâ çağırmaz.
  // Yönetim Merkezi'nde bu bulgular marka tablosunda, görev sayılarında ya da Tasarımcı'da zaten görünür; orada ikinci kez listelenmez
  const SHOWN_IN_CENTER = ['onay_bekliyor', 'geciken_icerik', 'plan_bos', 'geciken_gorev', 'tasarimsiz'];
  // Marka ana sayfası geciken ve onay bekleyen kayıtları tek tek, kimlik eksiğini de kendi kartında gösterir
  const SHOWN_IN_BRAND = ['onay_bekliyor', 'geciken_icerik', 'geciken_gorev', 'kimlik_eksik'];
  api.get('/coordinator', (req, res) => res.json(coordinator.overview({ brandId: String(req.query.brandId || ''), day: String(req.query.day || ''), tz: req.query.tz, audit: ['1', 'ofis', 'marka'].includes(req.query.audit), skip: { ofis: SHOWN_IN_CENTER, marka: SHOWN_IN_BRAND }[req.query.audit] || [], log: req.query.log === '1' })));
  api.get('/coordinator/day', (req, res) => res.json(coordinator.daySummary({ day: String(req.query.day || ''), tz: req.query.tz })));
  api.post('/coordinator/day', (req, res) => res.json(coordinator.closeDay(req.body || {})));
  api.post('/coordinator/commands', (req, res) => res.json(coordinator.command(req.body || {})));
  api.post('/coordinator/commands/:id/answer', (req, res) => res.json(coordinator.answer(req.params.id, req.body || {})));
  api.patch('/coordinator/commands/:id', (req, res) => res.json(coordinator.edit(req.params.id, req.body || {})));
  api.post('/coordinator/commands/:id/apply', (req, res) => res.json(coordinator.apply(req.params.id, req.body || {})));
  api.post('/coordinator/commands/:id/undo', (req, res) => res.json(coordinator.undo(req.params.id)));
  api.delete('/coordinator/commands/:id', (req, res) => { coordinator.cancel(req.params.id); res.status(204).end(); });

  // Analizler ve rapor ham kayıtlarla çalışır; günlere/haftalara bölme kullanıcının saat dilimine göre arayüzde yapılır.
  // brandId verilirse yalnızca o markanın verisi döner (marka analizleri).
  // Sayılar marka marka değil, bütün markalar için tek seferde sayılır
  const brandSummaries = list => {
    const of = (sql, ...args) => new Map(db.prepare(sql).all(...args).map(r => [r.id, r]));
    const own = 'JOIN brands b ON b.id = x.brand_id WHERE b.owner_id = ?';
    const totals = of(`SELECT x.brand_id AS id, COUNT(*) AS total, SUM(${doneSql('x.')}) AS done FROM contents x ${own} GROUP BY x.brand_id`, ownerId);
    const ideaCounts = of(`SELECT x.brand_id AS id, COUNT(*) AS n FROM ideas x ${own} GROUP BY x.brand_id`, ownerId);
    return list.map(b => brandSummary(b, totals.get(b.id) || {}, (ideaCounts.get(b.id) || { n: 0 }).n));
  };
  const brandSummary = (b, c, ideaCount) => {
    const logo = assets.list(b.id, 'logo')[0];
    const counts = brands.assetCounts(b.id);
    return {
      id: b.id, name: b.name, sector: b.sector, description: b.description, isDemo: b.isDemo, colors: b.colors, monthlyGoal: b.monthlyGoal || 0,
      logoUrl: logo ? logo.url : null, completeness: identityCompleteness(b, counts),
      lastWorkedAt: brands.lastWorkedAt(b.id) || b.updatedAt,
      contentTotal: c.total || 0, contentDone: c.done || 0, contentPending: (c.total || 0) - (c.done || 0),
      ideaCount
    };
  };
  api.get('/brand-summaries', (req, res) => { workspace.settle(); res.json({ brands: brandSummaries(brands.list()) }); });

  // Kimliği AI ile doldurma (yeni markada da çalışır; brandId varsa harcama o markaya yazılır)
  api.post('/identity-draft', route(async (req, res) => {
    const b = req.body || {};
    const brandId = b.brandId ? brands.get(String(b.brandId)).id : null;
    // Web sitesi adresi verilirse sayfalar okunur, metin yapıştırılanla birleşir
    let text = String(b.text || '');
    let site = null;
    if (String(b.url || '').trim()) { site = await siteReader.read(b.url); text = [site.text, text].filter(x => x.trim()).join('\n\n').slice(0, 20000); }
    const r = await identity.draft({ text, modelRef: mr(b), brandId });
    res.json(Object.assign(r, site ? { site: { url: site.url, pages: site.pages, contacts: site.contacts } } : {}));
  }));

  // Renk paleti önerisi: en az 1 renk sabit, AI 4 ana rengi tamamlar (yeni markada da çalışır)
  api.post('/palette-suggest', route(async (req, res) => {
    const b = req.body || {};
    const brandId = b.brandId ? brands.get(String(b.brandId)).id : null;
    res.json(await identity.palette({ colors: b.colors, brand: b.brand && typeof b.brand === 'object' ? b.brand : {}, modelRef: mr(b), brandId }));
  }));

  // Proaktif uyarılar (kural tabanlı, yapay zekâsız): bütün markalar ya da tek marka; "Gizle" seçilen süre boyunca
  // Çalışma modu: proaktif (uyarılar kendiliğinden öne çıkar) ya da komut (yalnız istenince: Günün özeti, asistana "öneriler")
  const insightMode = () => (settings.get('insights.mode') === 'komut' ? 'komut' : 'proaktif');
  api.get('/insights', (req, res) => res.json({ insights: insights.list({ brandId: req.query.brandId ? String(req.query.brandId) : null }), kinds: insights.kinds, mode: insightMode() }));
  api.put('/insights/mode', (req, res) => {
    const m = (req.body || {}).mode;
    if (!['proaktif', 'komut'].includes(m)) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Mod proaktif ya da komut olmalı.' } });
    settings.set('insights.mode', m); res.json({ mode: m });
  });
  api.post('/insights/dismiss', (req, res) => res.json(insights.dismiss((req.body || {}).key, (req.body || {}).days)));

  // Özel günler: from/to (YYYY-MM-DD) aralığı, en fazla 2 yıl
  api.get('/special-days', (req, res) => {
    const re = /^\d{4}-\d{2}-\d{2}$/;
    const from = re.test(String(req.query.from)) ? String(req.query.from) : new Date().toISOString().slice(0, 10);
    const to = re.test(String(req.query.to)) ? String(req.query.to) : from;
    if (to < from || Number(to.slice(0, 4)) - Number(from.slice(0, 4)) > 2) throw badRequest('Tarih aralığı geçersiz.');
    // Markanın sektörüne özel günler: marka verilmişse yalnızca o marka, verilmemişse bütün markalar
    const list = req.query.brandId ? [brands.get(String(req.query.brandId))] : brands.list();
    res.json({ days: specialDays(from, to, { brands: list }), categories: DAY_CATEGORIES });
  });

  api.get('/performance', (req, res) => res.json(workspace.performance({ brandId: req.query.brandId ? String(req.query.brandId) : null })));

  api.get('/dashboard', (req, res) => {
    const brandId = req.query.brandId ? brands.get(String(req.query.brandId)).id : null;
    const all = brands.list();
    const scope = brandId ? all.filter(b => b.id === brandId) : all;
    const ideaRows = brandId
      ? db.prepare('SELECT brand_id, category, created_at FROM ideas WHERE brand_id = ? ORDER BY created_at').all(brandId)
      : db.prepare('SELECT i.brand_id, i.category, i.created_at FROM ideas i JOIN brands b ON b.id = i.brand_id WHERE b.owner_id = ? ORDER BY i.created_at').all(ownerId);
    // 8.9: içerik başına tekrarlanan marka adı/rengi ve etiketler bir kez "lookup" içinde gönderilir; istemci (api.dashboard) doldurur
    const lookup = { brands: {}, types: CONTENT_TYPES, statuses: CONTENT_STATUSES };
    res.json({
      brands: brandSummaries(scope),
      lookup,
      contents: workspace.listContents({ brandId, limit: null }).map(c => {
        if (!lookup.brands[c.brandId]) lookup.brands[c.brandId] = { name: c.brandName, color: c.brandColor };
        const row = { id: c.id, title: c.title, brandId: c.brandId, type: c.type, status: c.status, done: c.done, scheduledAt: c.scheduledAt, createdAt: c.createdAt, completedAt: c.completedAt };
        if (c.postId && !c.done) row.postId = c.postId; // Onay masasındaki küçük resim için
        if (c.stage) row.stage = c.stage; // onaylı ama üretimi bitmemiş: indir | guncelle | uretim
        return row;
      }),
      ideas: ideaRows.map(r => ({ brandId: r.brand_id, category: r.category, createdAt: r.created_at })),
      tasks: workspace.listTasks({ brandId }),
      pinnedNotes: workspace.listNotes({ brandId }).filter(n => n.pinned).slice(0, 6),
      activity: brandId ? brands.recentActivity(brandId, 12) : brands.recentActivityAll(12)
    });
  });

  // İçerik planı: takvim, arşiv
  api.get('/contents', (req, res) => {
    const q = req.query;
    // 8.9: limit 1..10.000 (varsayılan 2.000); sınıra ulaşıldıysa "truncated" ile söylenir
    const limit = Math.min(10000, Math.max(1, Number(q.limit) || 2000));
    const contents = workspace.listContents({
      brandId: q.brandId ? String(q.brandId) : null, from: q.from ? String(q.from) : null, to: q.to ? String(q.to) : null,
      status: q.status ? String(q.status) : null, type: q.type ? String(q.type) : null, unscheduled: q.unscheduled === '1', open: q.open === '1',
      purpose: q.purpose ? String(q.purpose) : null, pillarId: q.pillarId ? String(q.pillarId) : null, audience: q.audience ? String(q.audience) : null, platform: q.platform ? String(q.platform) : null, limit
    });
    res.json({ contents, truncated: contents.length === limit });
  });
  api.get('/contents/:id', (req, res) => res.json({ content: workspace.getContent(req.params.id) }));
  // 8.11 Onay akışı
  api.get('/operations', (req, res) => res.json(workspace.operations({ month: req.query.month ? String(req.query.month) : null, brandId: req.query.brandId ? String(req.query.brandId) : null })));
  api.get('/contents/:id/design-links', (req, res) => res.json(planLinks.forContent(req.params.id)));
  api.get('/contents/:id/design-state', (req, res) => res.json(designExports.forContent(req.params.id)));
  api.get('/contents/:id/timeline', (req, res) => res.json(workspace.timeline(req.params.id)));
  api.get('/contents/:id/reviews', (req, res) => res.json({ reviews: workspace.reviews(req.params.id) }));
  api.post('/contents/:id/review', (req, res) => res.status(201).json(workspace.review(req.params.id, req.body || {})));
  api.post('/contents', (req, res) => res.status(201).json({ content: workspace.createContent(req.body || {}) }));
  api.post('/contents/:id/write', route(async (req, res) => res.json(await captions.write(req.params.id, { modelRef: mr(req.body) }))));
  api.patch('/contents/:id', (req, res) => res.json({ content: workspace.updateContent(req.params.id, req.body || {}) }));
  api.delete('/contents/:id', (req, res) => trashed(res, 'content', req.params.id, () => workspace.deleteContent(req.params.id)));

  api.get('/tasks', (req, res) => res.json({ tasks: workspace.listTasks({ brandId: req.query.brandId ? String(req.query.brandId) : null, status: req.query.status ? String(req.query.status) : null }) }));
  api.post('/tasks', (req, res) => res.status(201).json({ task: workspace.createTask(req.body || {}) }));
  api.patch('/tasks/:id', (req, res) => {
    const task = workspace.updateTask(req.params.id, req.body || {});
    res.json({ task, ready: task.done && (req.body || {}).status ? workspace.readyAfter(task.id) : [] });
  });
  api.post('/tasks/:id/move', (req, res) => res.json({ task: workspace.moveTask(req.params.id, req.body || {}) }));
  api.delete('/tasks/:id', (req, res) => trashed(res, 'task', req.params.id, () => workspace.deleteTask(req.params.id)));

  api.get('/notes', (req, res) => res.json({
    notes: workspace.listNotes({ brandId: req.query.brandId ? String(req.query.brandId) : null, category: req.query.category ? String(req.query.category) : null, q: req.query.q ? String(req.query.q) : null }),
    categories: workspace.noteCategories()
  }));
  api.post('/notes', (req, res) => res.status(201).json({ note: workspace.createNote(req.body || {}) }));
  api.patch('/notes/:id', (req, res) => res.json({ note: workspace.updateNote(req.params.id, req.body || {}) }));
  api.delete('/notes/:id', (req, res) => trashed(res, 'note', req.params.id, () => workspace.deleteNote(req.params.id)));

  // --- Markalar ---
  api.get('/brands', (req, res) => {
    res.json({
      brands: brands.list().map(b => {
        const counts = brands.assetCounts(b.id);
        const logo = assets.list(b.id, 'logo')[0];
        const mascot = assets.list(b.id, 'mascot')[0];
        return Object.assign(b, { completeness: identityCompleteness(b, counts), logoUrl: logo ? logo.url : null, mascotUrl: mascot ? mascot.url : null });
      })
    });
  });

  api.post('/brands', (req, res) => {
    const brand = brands.create(req.body || {});
    settings.set('ui.activeBrandId', brand.id);
    res.status(201).json({ brand });
  });

  // Örnek marka: kullanım şeklini göstermek için hazır doldurulmuş kurgusal bir marka.
  // Zaten varsa yenisi oluşturulmaz, mevcut olan açılır.
  api.post('/brands/demo', (req, res) => {
    const existing = brands.findDemo();
    if (existing) {
      settings.set('ui.activeBrandId', existing.id);
      return res.json({ brand: existing, created: false });
    }
    const brand = transaction(db, () => {
      const b = brands.markDemo(brands.create({ ...DEMO_BRAND, modules: ['fikirler', 'kutuphane'] }).id);
      DEMO_IDEAS.forEach(i => {
        const idea = ideas.create(b.id, i, 'demo');
        if (i.favorite) ideas.update(b.id, idea.id, { favorite: true });
      });
      const at = (day, hour) => { const d = new Date(); d.setDate(d.getDate() + day); d.setHours(hour, 0, 0, 0); return d; };
      DEMO_CONTENTS.forEach(c => {
        const when = at(c.day, c.hour);
        const created = workspace.createContent({ brandId: b.id, title: c.title, type: c.type, status: c.status, scheduledAt: when.toISOString() });
        // Örnek içerikler planlanan tarihten birkaç gün önce hazırlanmış, yayın günü tamamlanmış görünür (grafikler gerçekçi olsun)
        const madeAt = new Date(Math.min(Date.now(), when.getTime() - 3 * 86400000)).toISOString();
        db.prepare('UPDATE contents SET created_at = ?, completed_at = CASE WHEN completed_at IS NULL THEN NULL ELSE ? END WHERE id = ?')
          .run(madeAt, when.toISOString(), created.id);
      });
      DEMO_TASKS.forEach(t => workspace.createTask({ brandId: b.id, title: t.title, description: t.description, priority: t.priority, status: t.status,
        dueDate: at(t.day, 12).toISOString().slice(0, 10) }));
      DEMO_NOTES.forEach(n => workspace.createNote(Object.assign({ brandId: b.id }, n)));
      return b;
    });
    // Dosyalar veritabanı işleminden sonra yazılır; biri yazılamazsa marka yine kullanılabilir
    DEMO_ASSETS.forEach(a => assets.create(brand.id, { buffer: demoAssetBuffer(a.file), category: a.category, label: a.label }));
    // Logo/maskot yüklendikten sonra: stüdyo postları, haftalık kılavuz ve iş listesi (her biri ayrı; biri olmazsa marka yine kullanılır)
    try {
      const made = DEMO_POSTS.map(p => posts.createFromBrief(brand.id, p));
      const monday = new Date(); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6);
      const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const g = brandGuides.create(brand.id, { title: DEMO_GUIDE.title, weekStart: ymd(monday), weekEnd: ymd(sunday), weekLabel: `${monday.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} – ${sunday.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })}`,
        agenda: DEMO_GUIDE.agenda, todos: DEMO_GUIDE.todos, notes: DEMO_GUIDE.notes, doneSummary: DEMO_GUIDE.doneSummary });
      brandGuides.update(brand.id, g.id, { posts: made.map((p, i) => Object.assign({ postId: p.id, title: p.title }, DEMO_GUIDE.postReviews[i] || {})) });
      workLists.create(brand.id, DEMO_WORKLIST);
    } catch (err) { console.error('[demo] örnek içerik eklenemedi:', err.message); }
    brands.logActivity(brand.id, 'demo.created', 'Örnek marka hazırlandı: kimlik, logo, maskot, postlar, haftalık kılavuz, iş listesi, fikirler, takvim, görevler ve notlar');
    settings.set('ui.activeBrandId', brand.id);
    res.status(201).json({ brand, created: true });
  });

  // Marka parametresi: her alt rotada önce yetki kontrolü (marka bu kullanıcıya ait mi?)
  api.param('brandId', (req, res, next, id) => {
    try { req.brand = brands.get(id); next(); } catch (err) { next(err); }
  });

  api.get('/brands/:brandId', (req, res) => {
    const counts = brands.assetCounts(req.brand.id);
    res.json({ brand: req.brand, completeness: identityCompleteness(req.brand, counts), assetCounts: counts });
  });

  // 8.8 Veri dışa aktarma (JSON, CSV, .ics); indirme olarak verilir
  const download = (res, name, type, body) => {
    const ascii = name.replace(/ı/g, 'i').replace(/İ/g, 'I').normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\w.-]+/g, '-');
    res.setHeader('Content-Type', type);
    res.setHeader('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(body);
  };
  const stamp = () => new Date().toISOString().slice(0, 10);
  // 8.12 Instagram sonuçlarını içe aktarma (CSV metni gövde olarak; en çok 5 MB)
  api.post('/brands/:brandId/import/instagram/preview', express.text({ type: () => true, limit: '5mb' }), (req, res) => res.json(igImport.preview(req.brand.id, typeof req.body === 'string' ? req.body : '')));
  api.post('/brands/:brandId/import/instagram/apply', (req, res) => res.json(igImport.apply(req.brand.id, (req.body || {}).items)));
  api.get('/brands/:brandId/calendar.ics', (req, res) => download(res, `${req.brand.name}-takvim.ics`, 'text/calendar; charset=utf-8', dataExport.ics(req.brand.id)));
  api.get('/export/calendar.ics', (req, res) => download(res, `icerik-takvimi-${stamp()}.ics`, 'text/calendar; charset=utf-8', dataExport.ics()));
  api.patch('/brands/:brandId', (req, res) => res.json({ brand: brands.update(req.brand.id, req.body || {}) }));

  api.delete('/brands/:brandId', (req, res) => {
    brands.remove(req.brand.id);
    assets.removeBrandFiles(req.brand.id);
    brandGuides.removeBrandFiles(req.brand.id);
    if (settings.get('ui.activeBrandId') === req.brand.id) settings.remove('ui.activeBrandId');
    res.status(204).end();
  });

  // Ana ekran özeti: kimlik durumu, son fikirler, son çalışmalar
  api.get('/brands/:brandId/overview', (req, res) => {
    const counts = brands.assetCounts(req.brand.id);
    const logo = assets.list(req.brand.id, 'logo')[0];
    const mascot = assets.list(req.brand.id, 'mascot')[0];
    res.json({
      brand: req.brand,
      logoUrl: logo ? logo.url : null,
      mascotUrl: mascot ? mascot.url : null,
      assetTotal: Object.values(counts).reduce((a, b) => a + b, 0),
      ideaTimes: ideas.recentTimes(req.brand.id, 14),
      completeness: identityCompleteness(req.brand, counts),
      assetCounts: counts,
      recentIdeas: ideas.list(req.brand.id, { limit: 6 }),
      favoriteCount: ideas.list(req.brand.id, { favorite: true }).length,
      ideaCount: ideas.list(req.brand.id).length,
      activity: brands.recentActivity(req.brand.id),
      chatCount: assistant.history(req.brand.id, 1000).length
    });
  });

  // --- Markanın Drive klasörü ---
  api.post('/brands/:brandId/drive/test', route(async (req, res) => {
    if (!req.brand.driveFolderId) throw badRequest('Bu markaya henüz Google Drive klasörü eklenmedi.');
    const r = await drive.ping(req.brand.driveFolderId);
    res.json({ folderName: r.klasorAdi || null, folderUrl: req.brand.driveFolderUrl });
  }));

  // Kütüphanedeki bir dosyayı markanın Drive klasörüne gönderir
  api.post('/brands/:brandId/assets/:assetId/drive', route(async (req, res) => {
    const f = assets.file(req.brand.id, req.params.assetId);
    const day = new Date().toISOString().slice(0, 10);
    const base = [req.brand.name, f.label || ASSET_CATEGORIES[f.category] || 'Dosya', day].join(' - ').replace(/[\\/:*?"<>|]+/g, ' ').trim();
    const sent = await drive.upload(req.brand.driveFolderId, { name: base + f.ext, mime: f.mime, buffer: fs.readFileSync(f.path) });
    const asset = assets.setDriveUrl(req.brand.id, req.params.assetId, sent.url);
    brands.logActivity(req.brand.id, 'drive.uploaded', `Google Drive'a gönderildi: ${f.label || ASSET_CATEGORIES[f.category]}`);
    res.json({ asset, drive: sent });
  }));

  // Üretilen dosyayı (başlık PNG'si, post görseli, altyazı, senaryo metni) markanın Drive klasörüne gönderir
  const DRIVE_UPLOAD_TYPES = { 'image/png': '.png', 'image/jpeg': '.jpg', 'text/plain': '.txt', 'application/x-subrip': '.srt' };
  api.post('/brands/:brandId/drive/upload', express.raw({ type: () => true, limit: MAX_ASSET_BYTES }), route(async (req, res) => {
    const mime = String(req.query.mime || '');
    if (!DRIVE_UPLOAD_TYPES[mime]) throw badRequest('Bu dosya türü Drive\'a gönderilemez.');
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw badRequest('Gönderilecek dosya boş.');
    const base = text(String(req.query.name || ''), { field: 'Dosya adı', max: 120, required: true }).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\.[a-z0-9]{2,4}$/i, '').trim();
    const sent = await drive.upload(req.brand.driveFolderId, { name: `${req.brand.name} - ${base}${DRIVE_UPLOAD_TYPES[mime]}`, mime, buffer: req.body });
    brands.logActivity(req.brand.id, 'drive.uploaded', `Google Drive'a gönderildi: ${base}`);
    res.json({ drive: sent });
  }));

  // --- İş listeleri (kalıcı yapılacaklar: öncelik grubu, sorun, yapılacak, rol + kişi, durum) ---
  // Bülten dökümü: haftalık (pazartesi anahtarlı) ve aylık; maddeler düzenlenir, elle eklenir, bülten şablonuna aktarılır
  api.get('/brands/:brandId/bulletins/week/:weekStart', (req, res) => res.json({ digest: bulletins.week(req.brand.id, req.params.weekStart), cats: BULLETIN_CATS }));
  api.put('/brands/:brandId/bulletins/week/:weekStart', (req, res) => res.json({ digest: bulletins.saveWeek(req.brand.id, req.params.weekStart, req.body || {}) }));
  api.get('/brands/:brandId/bulletins/month/:month', (req, res) => res.json({ month: bulletins.month(req.brand.id, req.params.month), cats: BULLETIN_CATS }));
  api.get('/brands/:brandId/story-news/templates', (req, res) => res.json({ templates: STORY_NEWS_TEMPLATES }));
  api.post('/brands/:brandId/story-news/read', route(async (req, res) => res.json(await storyNews.read(req.brand.id, (req.body || {}).url))));
  api.get('/brands/:brandId/story-news/image', route(async (req, res) => {
    const f = await storyNews.preview(req.brand.id);
    if (!f) return res.status(404).end();
    res.set('Content-Type', f.mime); res.set('Cache-Control', 'private, max-age=600'); res.set('X-Content-Type-Options', 'nosniff'); res.send(f.buffer);
  }));
  api.post('/brands/:brandId/story-news/create', route(async (req, res) => res.status(201).json(await storyNews.create(req.brand.id, req.body || {}))));
  api.post('/brands/:brandId/bulletins/to-post', (req, res) => res.status(201).json(bulletins.toPost(req.brand.id, req.body || {})));
  api.get('/brands/:brandId/work-lists', (req, res) => res.json({ lists: workLists.list(req.brand.id) }));
  api.post('/brands/:brandId/work-lists', (req, res) => {
    const list = workLists.create(req.brand.id, req.body || {});
    brands.logActivity(req.brand.id, 'worklist.created', `İş listesi oluşturuldu: ${list.title}`);
    res.status(201).json({ list });
  });
  // Yapıştırılan metni maddelere ayırır (kaydetmez; önizleme için)
  api.post('/brands/:brandId/work-parse', (req, res) => res.json(parseWorkText(text((req.body || {}).text, { field: 'Metin', max: 100000 }))));
  api.get('/brands/:brandId/work-lists/:id', (req, res) => res.json({ list: workLists.get(req.brand.id, req.params.id) }));
  api.patch('/brands/:brandId/work-lists/:id', (req, res) => res.json({ list: workLists.update(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/work-lists/:id', (req, res) => { workLists.remove(req.brand.id, req.params.id); res.status(204).end(); });
  api.post('/brands/:brandId/work-lists/:id/items', (req, res) => {
    const ids = workLists.addItems(req.brand.id, req.params.id, (req.body || {}).items);
    res.status(201).json({ ids, list: workLists.get(req.brand.id, req.params.id) });
  });
  api.patch('/brands/:brandId/work-items/:id', (req, res) => res.json({ item: workLists.updateItem(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/work-items/:id', (req, res) => { workLists.removeItem(req.brand.id, req.params.id); res.status(204).end(); });
  // Ekran görüntüleri (iş listesi maddesi ve haftalık kılavuz maddesi)
  const shotBody = express.raw({ type: () => true, limit: MAX_SHOT_BYTES + 64 * 1024 });
  // Görseller sayfada açılır; belgeler her zaman indirilir (tarayıcıda çalıştırılmaz), indirme adı kullanıcının verdiği addır
  const sendShot = (res, f) => {
    const image = isImageMime(f.mime);
    res.setHeader('Content-Type', f.mime.startsWith('text/') ? `${f.mime}; charset=utf-8` : f.mime);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!image) {
      res.setHeader('Content-Disposition', `attachment; filename="${String(f.name).replace(/[^\x20-\x7e]|"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    }
    res.sendFile(f.path);
  };
  const fileName = req => { try { return decodeURIComponent(String(req.get('X-File-Name') || '')); } catch { return ''; } };
  api.post('/brands/:brandId/work-items/:id/shots', shotBody, (req, res) => res.status(201).json({ item: workLists.addShot(req.brand.id, req.params.id, req.body, fileName(req)) }));
  api.delete('/brands/:brandId/work-items/:id/shots/:sid', (req, res) => res.json({ item: workLists.removeShot(req.brand.id, req.params.id, req.params.sid) }));
  api.get('/brands/:brandId/work-items/:id/shots/:sid', (req, res) => sendShot(res, workLists.getShotFile(req.brand.id, req.params.id, req.params.sid)));
  api.post('/brands/:brandId/guides/:id/items/:itemId/shots', shotBody, (req, res) => res.status(201).json({ guide: brandGuides.addItemShot(req.brand.id, req.params.id, req.params.itemId, req.body, fileName(req)) }));
  api.delete('/brands/:brandId/guides/:id/items/:itemId/shots/:sid', (req, res) => res.json({ guide: brandGuides.removeItemShot(req.brand.id, req.params.id, req.params.itemId, req.params.sid) }));
  api.get('/brands/:brandId/guides/:id/items/:itemId/shots/:sid', (req, res) => sendShot(res, brandGuides.getItemShotFile(req.brand.id, req.params.id, req.params.itemId, req.params.sid)));
  // Ekteki görselin yazısını okur (Tesseract, çevrimdışı); sonuç ekin üstüne kaydedilir, bir daha okunmaz
  const ocrShot = async f => {
    if (!canOcr(f.mime)) throw badRequest('Yalnız PNG, JPG ve WebP görsellerin yazısı okunabilir.');
    try { return await ocr.read(fs.readFileSync(f.path)); } catch { throw badRequest('Görseldeki yazı okunamadı.'); }
  };
  api.post('/brands/:brandId/guides/:id/items/:itemId/shots/:sid/ocr', route(async (req, res) => {
    const r = await ocrShot(brandGuides.getItemShotFile(req.brand.id, req.params.id, req.params.itemId, req.params.sid));
    res.json({ text: r.text, confidence: r.confidence, guide: brandGuides.setItemShotText(req.brand.id, req.params.id, req.params.itemId, req.params.sid, r.text) });
  }));
  api.post('/brands/:brandId/work-items/:id/shots/:sid/ocr', route(async (req, res) => {
    const r = await ocrShot(workLists.getShotFile(req.brand.id, req.params.id, req.params.sid));
    res.json({ text: r.text, confidence: r.confidence, item: workLists.setShotText(req.brand.id, req.params.id, req.params.sid, r.text) });
  }));
  api.post('/brands/:brandId/guides/:id/linkedin', (req, res) => res.status(201).json({ guide: brandGuides.addLinkedinPost(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/guides/:id/linkedin/:lid', (req, res) => res.json({ guide: brandGuides.removeLinkedinPost(req.brand.id, req.params.id, req.params.lid) }));

  // --- Haftalık Marka Kılavuzu & Toplantı Çalışma Alanı ---
  api.get('/brands/:brandId/guides', (req, res) => res.json({ guides: brandGuides.list(req.brand.id) }));
  api.get('/brands/:brandId/guides/:id', (req, res) => res.json({ guide: brandGuides.get(req.brand.id, req.params.id) }));
  api.post('/brands/:brandId/guides', (req, res) => {
    const guide = brandGuides.create(req.brand.id, req.body || {});
    brands.logActivity(req.brand.id, 'guide.created', `Marka kılavuzu oluşturuldu: ${guide.title}`);
    res.status(201).json({ guide });
  });
  api.patch('/brands/:brandId/guides/:id', (req, res) => res.json({ guide: brandGuides.update(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/guides/:id', (req, res) => { brandGuides.remove(req.brand.id, req.params.id); res.status(204).end(); });
  api.post('/brands/:brandId/guides/:id/videos', express.raw({ type: () => true, limit: MAX_GUIDE_VIDEO_BYTES + 1024 * 1024 }), (req, res) => {
    const title = req.query.title ? String(req.query.title) : '';
    const note = req.query.note ? String(req.query.note) : '';
    const guide = brandGuides.uploadVideo(req.brand.id, req.params.id, { buffer: req.body, title, note, kind: req.query.kind === 'post' ? 'post' : 'video' });
    res.status(201).json({ guide });
  });
  api.delete('/brands/:brandId/guides/:id/videos/:vid', (req, res) => res.json({ guide: brandGuides.removeVideo(req.brand.id, req.params.id, req.params.vid) }));
  api.get('/brands/:brandId/guides/:id/videos/:vid/file', (req, res) => {
    const f = brandGuides.getVideoFile(req.brand.id, req.params.id, req.params.vid);
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Accept-Ranges', 'bytes');
    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (m) {
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), f.size - 1) : f.size - 1;
        if (start <= end && start < f.size) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${f.size}`);
          res.setHeader('Content-Length', end - start + 1);
          return fs.createReadStream(f.path, { start, end }).pipe(res);
        }
      }
    }
    res.setHeader('Content-Length', f.size);
    fs.createReadStream(f.path).pipe(res);
  });

  // --- Reels: fikir havuzu ve senaryolar ---
  const mr = body => (body && body.model ? String(body.model) : null);
  api.get('/brands/:brandId/reels/settings', (req, res) => res.json({ settings: reels.settings(req.brand.id) }));
  api.put('/brands/:brandId/reels/settings', (req, res) => res.json({ settings: reels.setSettings(req.brand.id, req.body || {}) }));
  api.get('/brands/:brandId/reels/pool', (req, res) => res.json({ pool: reels.listPool(req.brand.id) }));
  api.post('/brands/:brandId/reels/pool', (req, res) => res.status(201).json({ item: reels.addPool(req.brand.id, req.body || {}) }));
  api.post('/brands/:brandId/reels/pool/expand', route(async (req, res) => {
    const b = req.body || {};
    res.status(201).json(await reels.expandPool(req.brand.id, { category: b.category || null, similarTo: b.similarTo || null, modelRef: mr(b) }));
  }));
  api.patch('/brands/:brandId/reels/pool/:id', (req, res) => res.json({ item: reels.updatePool(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/reels/pool/:id', (req, res) => { reels.removePool(req.brand.id, req.params.id); res.status(204).end(); });
  api.get('/brands/:brandId/reels', (req, res) => res.json({ reels: reels.list(req.brand.id) }));
  api.post('/brands/:brandId/reels', route(async (req, res) => {
    const b = req.body || {};
    res.status(201).json({ reels: await reels.create(req.brand.id, { topic: b.topic, poolId: b.poolId || null, ideaId: b.ideaId || null, format: b.format || null, patternId: b.patternId || null, modelRef: mr(b) }) });
  }));
  // 8.19 Hata günlüğü (Ayarlar)
  api.get('/errors', (req, res) => res.json({ errors: errorLog.list(req.query.limit), system: (({ version, sha }) => ({ version, sha, node: process.version, platform: process.platform }))(systemInfo()) }));
  api.post('/errors/client', (req, res) => {
    const r = errorLog.client(req.body || {});
    if (r.ok) { const b = req.body || {}; tellOperator({ kind: 'arayuz', source: String(b.source || ''), message: String(b.message || ''), detail: String(b.detail || '') }); }
    res.status(201).json(r);
  });
  api.delete('/errors', (req, res) => { errorLog.clear(); res.status(204).end(); });
  // 8.16 Haftalık plan sihirbazı
  api.post('/brands/:brandId/plan/week/draft', (req, res) => res.json(planWizard.draft(req.brand.id, req.body || {})));
  api.post('/brands/:brandId/plan/week/apply', (req, res) => res.status(201).json(planWizard.apply(req.brand.id, (req.body || {}).items)));
  // 8.15 Hashtag grupları ve imza kapanışları
  api.get('/brands/:brandId/caption-sets', (req, res) => res.json({ sets: captionSets.get(req.brand.id) }));
  api.put('/brands/:brandId/caption-sets', (req, res) => res.json({ sets: captionSets.set(req.brand.id, req.body || {}) }));
  // 8.14 Metinden video (Veo)
  api.get('/video-gen', (req, res) => res.json(videoGen.overview()));
  api.get('/brands/:brandId/video-jobs', route(async (req, res) => res.json({ jobs: await videoGen.list(req.brand.id, req.query.reelsId ? String(req.query.reelsId) : null) })));
  api.post('/brands/:brandId/reels/:id/video', route(async (req, res) => {
    const b = req.body || {};
    res.status(201).json({ job: await videoGen.start(req.brand.id, req.params.id, { sceneIndex: b.sceneIndex, model: b.model || null, aspect: b.aspect || '9:16', prompt: b.prompt || '' }) });
  }));
  api.get('/brands/:brandId/video-jobs/:id/file', (req, res) => { res.setHeader('Content-Type', 'video/mp4'); res.setHeader('Cache-Control', 'private, max-age=86400'); res.sendFile(videoGen.file(req.brand.id, req.params.id)); });
  api.delete('/brands/:brandId/video-jobs/:id', (req, res) => { videoGen.remove(req.brand.id, req.params.id); res.status(204).end(); });
  // 8.13 Seslendirme
  api.get('/tts', (req, res) => res.json(voiceover.overview()));
  api.get('/brands/:brandId/reels/:id/voice', (req, res) => res.json({ voiceover: voiceover.get(req.brand.id, req.params.id) }));
  api.post('/brands/:brandId/reels/:id/voice', route(async (req, res) => {
    const b = req.body || {};
    res.status(201).json(await voiceover.generate(req.brand.id, req.params.id, { voice: b.voice, style: b.style, model: b.model || null, sceneIndex: b.sceneIndex == null || b.sceneIndex === '' ? null : b.sceneIndex }));
  }));
  api.get('/brands/:brandId/reels/:id/voice/:name', (req, res) => {
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(voiceover.file(req.brand.id, req.params.id, req.params.name));
  });
  api.get('/brands/:brandId/reels/:id', (req, res) => res.json({ reels: reels.get(req.brand.id, req.params.id) }));
  api.patch('/brands/:brandId/reels/:id', (req, res) => res.json({ reels: reels.update(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/reels/:id', (req, res) => trashed(res, 'reels', req.params.id, () => reels.remove(req.brand.id, req.params.id)));
  api.post('/brands/:brandId/reels/:id/regenerate', route(async (req, res) => {
    const b = req.body || {};
    res.json({ reels: await reels.regenerate(req.brand.id, req.params.id, { sceneIndex: b.sceneIndex, modelRef: mr(b) }) });
  }));
  api.post('/brands/:brandId/reels/:id/translate', route(async (req, res) => {
    const b = req.body || {};
    res.json({ reels: await reels.translate(req.brand.id, req.params.id, { sceneIndex: b.sceneIndex, to: b.to === 'tr' ? 'tr' : 'en', modelRef: mr(b) }) });
  }));
  api.post('/brands/:brandId/reels/:id/restore', (req, res) => res.json({ reels: reels.restore(req.brand.id, req.params.id, req.body && req.body.versionId) }));
  api.post('/brands/:brandId/reels/:id/schedule', (req, res) => res.status(201).json({ content: reels.schedule(req.brand.id, req.params.id, { scheduledAt: (req.body && req.body.scheduledAt) || null }) }));

  // --- Sektör kaynakları (haftalık güncel bilgi çekme) ---
  api.get('/brands/:brandId/sources', (req, res) => res.json(sources.list(req.brand.id)));
  api.post('/brands/:brandId/sources', (req, res) => res.status(201).json({ source: sources.add(req.brand.id, req.body || {}) }));
  api.post('/brands/:brandId/sources/fetch-all', route(async (req, res) => res.json(await sources.fetchBrand(req.brand.id))));
  api.post('/brands/:brandId/sources/:id/fetch', route(async (req, res) => res.json(await sources.fetchSource(req.brand.id, req.params.id))));
  api.delete('/brands/:brandId/sources/:id', (req, res) => { sources.remove(req.brand.id, req.params.id); res.status(204).end(); });
  // Kaynaklar: bağlantı listesi (kontrol, tekrar, başlık, tarih; yapay zekâ yok)
  api.get('/brands/:brandId/links', (req, res) => res.json(links.list(req.brand.id)));
  api.post('/brands/:brandId/links', (req, res) => res.status(201).json(links.add(req.brand.id, req.body || {})));
  api.post('/brands/:brandId/links/check', route(async (req, res) => res.json(await links.check(req.brand.id, req.body || {}))));
  api.patch('/brands/:brandId/links/:id', (req, res) => res.json(links.update(req.brand.id, req.params.id, req.body || {})));
  api.delete('/brands/:brandId/links/:id', (req, res) => trashed(res, 'link', req.params.id, () => links.remove(req.brand.id, req.params.id)));

  // --- Post stüdyosu ---
  api.get('/brands/:brandId/posts', (req, res) => res.json({ posts: posts.list(req.brand.id) }));
  // Post Stüdyosu Görsel Kütüphanesi (arka planlar, cisimler ve varsayılan seçimler)
  api.get('/brands/:brandId/posts/visual-library', (req, res) => {
    const all = assets.list(req.brand.id);
    const backgrounds = all.filter(a => a.category === 'background');
    const objects = all.filter(a => ['sticker', 'illustration', 'product', 'brand_image'].includes(a.category));
    const defaults = parseJson(settings.get(`post.defaults.${req.brand.id}`) || '{}', {});
    res.json({ backgrounds, objects, defaults: { bgAssetId: defaults.bgAssetId || '', objectAssetId: defaults.objectAssetId || '' } });
  });
  api.put('/brands/:brandId/posts/visual-library/defaults', (req, res) => {
    const b = req.body || {};
    const cur = parseJson(settings.get(`post.defaults.${req.brand.id}`) || '{}', {});
    const next = {
      bgAssetId: b.bgAssetId !== undefined ? String(b.bgAssetId || '') : (cur.bgAssetId || ''),
      objectAssetId: b.objectAssetId !== undefined ? String(b.objectAssetId || '') : (cur.objectAssetId || '')
    };
    settings.set(`post.defaults.${req.brand.id}`, JSON.stringify(next));
    res.json({ defaults: next });
  });
  api.put('/brands/:brandId/posts/:id/archive', (req, res) => res.json({ post: posts.setArchived(req.brand.id, req.params.id, (req.body || {}).archived !== false) }));
  api.post('/brands/:brandId/posts', route(async (req, res) => {
    const b = req.body || {};
    const post = b.blank ? posts.createBlank(req.brand.id, b) : await posts.create(req.brand.id, { topic: b.topic, kind: b.kind, format: b.format || null, slides: b.slides, modelRef: mr(b), templateId: b.templateId || null, templateVersion: b.templateVersion || null, mascot: b.mascot || 'auto', notes: b.notes || '' });
    res.status(201).json({ post });
  }));
  // Adım adım tasarım: bilgilerden tasarım (yapay zekâ yok); şablon markanın ya da ortak / hazır şablon olabilir
  api.post('/brands/:brandId/posts/from-brief', (req, res) => {
    const b = req.body || {};
    const sh = b.sharedId ? shared.themed(req.brand.id, String(b.sharedId)) : null;
    res.status(201).json({ post: posts.createFromBrief(req.brand.id, { kind: b.kind, brief: b.brief || {}, templateId: b.templateId || null, templateData: sh ? sh.data : null, templateName: sh ? sh.name : '' }) });
  });
  api.get('/brands/:brandId/posts/:id', (req, res) => res.json({ post: posts.get(req.brand.id, req.params.id) }));
  api.put('/brands/:brandId/posts/:id', (req, res) => res.json({ post: posts.update(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/posts/:id', (req, res) => trashed(res, 'post', req.params.id, () => posts.remove(req.brand.id, req.params.id)));
  // Ortak (markalar arası) şablonlar: liste hedef markanın kimliğiyle önizlenir
  api.get('/brands/:brandId/shared-templates', (req, res) => res.json({ templates: shared.list(req.brand.id) }));
  api.post('/brands/:brandId/posts/:id/share-template', (req, res) => res.status(201).json({ template: shared.saveFromPost(req.brand.id, req.params.id, req.body || {}) }));
  api.post('/brands/:brandId/shared-templates/:tid/use', (req, res) => res.status(201).json({ post: shared.use(req.brand.id, req.params.tid, req.body || {}) }));
  api.post('/brands/:brandId/shared-templates/:tid/to-brand', (req, res) => res.status(201).json({ template: shared.toBrandTemplate(req.brand.id, req.params.tid, req.body || {}) }));
  api.delete('/shared-templates/:tid', (req, res) => { shared.remove(req.params.tid); res.status(204).end(); });
  api.get('/brands/:brandId/post-templates', (req, res) => res.json({ templates: posts.listTemplates(req.brand.id) }));
  api.post('/brands/:brandId/posts/:id/finish-template-edit', (req, res) => res.json(posts.finishTemplateEdit(req.brand.id, req.params.id, req.body || {})));
  api.post('/brands/:brandId/posts/:id/template', (req, res) => res.status(201).json({ template: posts.saveTemplate(req.brand.id, req.params.id, req.body || {}) }));
  // Şablon versiyonları, paket ve kullanım
  api.post('/brands/:brandId/post-templates/:tid/update-from/:pid', (req, res) => res.json({ template: posts.updateTemplateFromPost(req.brand.id, req.params.tid, req.params.pid, req.body || {}) }));
  api.get('/brands/:brandId/post-templates/:tid/versions', (req, res) => res.json({ versions: posts.templateVersions(req.brand.id, req.params.tid) }));
  api.post('/brands/:brandId/post-templates/:tid/restore', (req, res) => res.json({ template: posts.restoreTemplateVersion(req.brand.id, req.params.tid, (req.body || {}).version) }));
  api.put('/brands/:brandId/post-templates/:tid/pack', (req, res) => res.json({ template: posts.setTemplatePack(req.brand.id, req.params.tid, req.body || {}) }));
  api.get('/brands/:brandId/post-templates/:tid/usage', (req, res) => res.json({ posts: posts.templateUsage(req.brand.id, req.params.tid) }));
  api.put('/brands/:brandId/post-templates/:tid', (req, res) => res.json({ template: posts.renameTemplate(req.brand.id, req.params.tid, req.body || {}) }));
  api.put('/brands/:brandId/post-templates/:tid/default', (req, res) => res.json({ template: posts.setTemplateDefault(req.brand.id, req.params.tid, (req.body || {}).on !== false) }));
  api.put('/brands/:brandId/post-templates/:tid/match', (req, res) => res.json({ template: posts.setTemplateMatch(req.brand.id, req.params.tid, req.body || {}) }));
  // Toplu üretim kuyruğu
  api.get('/brands/:brandId/gen-jobs', (req, res) => res.json({ jobs: queue.list(req.brand.id, { batchId: req.query.batch || null, type: req.query.type }), batches: queue.batches(req.brand.id, { type: req.query.type }), statuses: queue.statuses }));
  api.post('/brands/:brandId/gen-batches', (req, res) => { const b = req.body || {}; res.status(201).json(queue.createBatch(req.brand.id, { ideaIds: b.ideaIds, category: b.category || null, format: b.format || null, templateId: b.templateId || null, templateVersion: b.templateVersion || null, slides: b.slides, mascot: b.mascot, modelRef: b.model || null, force: Boolean(b.force), type: b.type === 'reels' ? 'reels' : 'post', scenes: b.scenes })); });
  api.post('/brands/:brandId/gen-batches/:bid/:action', (req, res) => {
    const a = req.params.action;
    if (!['pause', 'resume', 'cancel'].includes(a)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Geçersiz işlem.' } });
    res.json(queue[a](req.brand.id, req.params.bid));
  });
  api.post('/brands/:brandId/gen-jobs/:jid/retry', (req, res) => res.json({ job: queue.retry(req.brand.id, req.params.jid) }));
  api.post('/brands/:brandId/posts/from-idea', route(async (req, res) => { const b = req.body || {}; res.status(201).json(await posts.fromIdea(req.brand.id, { ideaId: b.ideaId, templateId: b.templateId || null, templateVersion: b.templateVersion || null, designId: b.designId || null, slides: b.slides || null, modelRef: mr(b), mascot: b.mascot || 'auto', notes: b.notes || '' })); }));
  api.delete('/brands/:brandId/post-templates/:tid', (req, res) => { posts.removeTemplate(req.brand.id, req.params.tid); res.status(204).end(); });
  api.post('/brands/:brandId/posts/brand-fill', route(async (req, res) => { const b = req.body || {}; res.json(await posts.brandFill(req.brand.id, { texts: b.texts, topic: b.topic, given: b.given, modelRef: b.modelRef || null })); }));
  api.post('/brands/:brandId/posts/ai-edit', route(async (req, res) => { const b = req.body || {}; res.json(await posts.aiEdit(req.brand.id, { command: b.command, instruction: b.instruction, texts: b.texts, topic: b.topic, kind: b.kind, modelRef: mr(b) })); }));
  api.post('/brands/:brandId/posts/:id/rewrite', route(async (req, res) => res.json({ post: await posts.rewrite(req.brand.id, req.params.id, { modelRef: mr(req.body), enrich: Boolean(req.body && req.body.enrich) }) })));
  api.post('/brands/:brandId/posts/:id/split', (req, res) => res.status(201).json(posts.split(req.brand.id, req.params.id)));
  api.post('/brands/:brandId/posts/caption', route(async (req, res) => { const b = req.body || {}; res.json(await posts.captionFor(req.brand.id, { texts: b.texts, images: b.images, topic: b.topic, kind: b.kind, modelRef: b.modelRef || null })); }));
  api.post('/brands/:brandId/posts/:id/split-captions', route(async (req, res) => { const b = req.body || {}; res.json(await posts.captionSeries(req.brand.id, req.params.id, { modelRef: b.modelRef || null, force: Boolean(b.force) })); }));
  // Dışa aktarma kaydı: dosya tarayıcıda hazırlanır, hangi sayfanın hangi hâliyle çıktığı buraya yazılır
  api.get('/brands/:brandId/posts/:id/exports', (req, res) => res.json({ state: designExports.state(req.brand.id, req.params.id) }));
  api.post('/brands/:brandId/posts/:id/exports', (req, res) => res.status(201).json({ state: designExports.record(req.brand.id, req.params.id, req.body || {}) }));
  // Planlanan içerikle tasarımı aynı kayıtta buluşturur
  api.get('/brands/:brandId/posts/:id/plans', (req, res) => res.json({ plans: planLinks.plansFor(req.brand.id, req.params.id) }));
  api.put('/brands/:brandId/posts/:id/plan', (req, res) => { const r = planLinks.link(req.brand.id, req.params.id, (req.body || {}).contentId, { merge: Boolean((req.body || {}).merge) }); if (r.trashId) res.set('X-Trash-Id', r.trashId); res.json({ content: r.content }); });
  api.delete('/brands/:brandId/posts/:id/plan/:contentId', (req, res) => res.json(planLinks.unlink(req.brand.id, req.params.id, req.params.contentId)));
  api.post('/brands/:brandId/posts/:id/schedule', (req, res) => res.status(201).json({ content: posts.schedule(req.brand.id, req.params.id, { scheduledAt: (req.body && req.body.scheduledAt) || null }) }));

  // --- AI içerik denetçisi ---
  api.post('/brands/:brandId/review', route(async (req, res) => {
    const b = req.body || {};
    res.json({ review: await review.review(req.brand.id, { text: b.text, kind: b.kind || 'serbest', modelRef: mr(b) }) });
  }));

  // --- Rakip profilleri ---
  api.get('/brands/:brandId/competitors', (req, res) => res.json({ competitors: competitors.list(req.brand.id) }));
  api.post('/brands/:brandId/competitors', (req, res) => res.status(201).json({ competitor: competitors.create(req.brand.id, req.body || {}) }));
  api.put('/brands/:brandId/competitors/:id', (req, res) => res.json({ competitor: competitors.update(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/competitors/:id', (req, res) => trashed(res, 'competitor', req.params.id, () => competitors.remove(req.brand.id, req.params.id)));
  api.post('/brands/:brandId/competitors/:id/analyze', route(async (req, res) => res.json({ competitor: await competitors.analyze(req.brand.id, req.params.id, { modelRef: mr(req.body) }) })));

  // --- Kalıp arşivi ---
  api.get('/brands/:brandId/patterns', (req, res) => res.json({ patterns: patterns.list(req.brand.id), sources: patterns.sources, hookTypes: patterns.hookTypes }));
  api.post('/brands/:brandId/patterns', route(async (req, res) => {
    const b = req.body || {};
    res.status(201).json({ pattern: await patterns.analyze(req.brand.id, { text: b.text, sourceType: b.sourceType, sourceNote: b.sourceNote, modelRef: mr(b) }) });
  }));
  api.put('/brands/:brandId/patterns/:id', (req, res) => res.json({ pattern: patterns.update(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/patterns/:id', (req, res) => trashed(res, 'pattern', req.params.id, () => patterns.remove(req.brand.id, req.params.id)));

  // --- Akıllı marka hafızası ---
  api.put('/brands/:brandId/text-pools', (req, res) => res.json({ textPools: brands.setTextPools(req.brand.id, req.body || {}) }));
  api.put('/brands/:brandId/design-lock', (req, res) => res.json({ designLock: brands.setDesignLock(req.brand.id, req.body || {}) }));
  api.get('/brands/:brandId/memory', (req, res) => res.json({ memory: memory.get(req.brand.id), categories: memory.categories, layers: memory.layers, statuses: memory.statuses }));
  api.put('/brands/:brandId/memory', (req, res) => res.json({ memory: memory.setLists(req.brand.id, req.body || {}) }));
  api.post('/brands/:brandId/memory/facts', (req, res) => res.status(201).json({ fact: memory.addFact(req.brand.id, req.body || {}) }));
  api.put('/brands/:brandId/memory/facts/:id', (req, res) => res.json({ fact: memory.updateFact(req.brand.id, req.params.id, req.body || {}) }));
  // O3: ölçülebilir hedefler ve içerik sütunları
  api.get('/brands/:brandId/strategy', (req, res) => res.json(strategy.get(req.brand.id, String(req.query.month || new Date().toISOString().slice(0, 7)))));
  api.post('/brands/:brandId/goals', (req, res) => res.status(201).json({ goal: strategy.saveGoal(req.brand.id, req.body || {}) }));
  api.post('/brands/:brandId/goals/copy', (req, res) => res.json(strategy.copyGoals(req.brand.id, (req.body || {}).from, (req.body || {}).to)));
  api.patch('/brands/:brandId/goals/:id', (req, res) => res.json({ goal: strategy.updateGoal(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/goals/:id', (req, res) => res.json(strategy.deleteGoal(req.brand.id, req.params.id)));
  api.post('/brands/:brandId/pillars', (req, res) => res.status(201).json({ pillar: strategy.addPillar(req.brand.id, req.body || {}) }));
  api.patch('/brands/:brandId/pillars/:id', (req, res) => res.json({ pillar: strategy.updatePillar(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/pillars/:id', (req, res) => res.json(strategy.deletePillar(req.brand.id, req.params.id)));
  api.post('/brands/:brandId/memory/facts/:id/approve', (req, res) => res.json({ fact: memory.approve(req.brand.id, req.params.id) }));
  api.get('/brands/:brandId/memory/facts/:id/history', (req, res) => res.json({ history: memory.history(req.brand.id, req.params.id) }));
  api.delete('/brands/:brandId/memory/facts/:id', (req, res) => { memory.removeFact(req.brand.id, req.params.id); res.status(204).end(); });

  // --- Görsel üretimi ---
  api.get('/ai/images', (req, res) => res.json(images.overview()));
  api.put('/ai/images', (req, res) => res.json(ai.setImageDefault((req.body || {}).model || '')));
  api.get('/brands/:brandId/images', (req, res) => res.json({ images: images.history(req.brand.id, { promptId: req.query.promptId || null }) }));
  api.post('/brands/:brandId/images', route(async (req, res) => res.status(201).json(await images.generate(req.brand.id, req.body || {}))));
  // 7.4 hazır görsel şablonları
  api.get('/image-templates', (req, res) => res.json({ templates: imageTemplates.list() }));
  api.put('/brands/:brandId/images/:genId/example', (req, res) => res.json(images.setExample(req.brand.id, req.params.genId, Boolean((req.body || {}).example))));
  api.post('/brands/:brandId/images/template', route(async (req, res) => res.status(201).json(await imageTemplates.run(req.brand.id, req.body || {}))));
  // Alan düzenleme: gövde işaretli görselin kendisi (PNG/JPEG), diğerleri adres parametresi
  api.post('/brands/:brandId/images/edit', express.raw({ type: () => true, limit: MAX_ASSET_BYTES }), route(async (req, res) => res.status(201).json(await images.editRegion(req.brand.id, { assetId: String(req.query.assetId || ''), marked: req.body, instruction: String(req.query.instruction || ''), modelRef: req.query.model ? String(req.query.model) : null }))));

  // --- 9.3–9.9 Tek akışta marka kurulumu ve Marka dosyası ---
  api.get('/brands/:brandId/setup', (req, res) => res.json(brandSetup.dossier(req.brand.id)));
  // 11.1–11.4 karşılama sohbeti
  api.get('/brands/:brandId/onboard', (req, res) => res.json(onboard.state(req.brand.id)));
  // LinkedIn: yazı üretimi / uyarlama (kaydetmez) ve takvime kaydetme
  api.post('/brands/:brandId/linkedin/write', route(async (req, res) => { const b = req.body || {}; res.json(await linkedin.write(req.brand.id, { brief: b.brief, voice: b.voice || 'sirket', person: b.person, source: b.source && typeof b.source === 'object' ? b.source : null, modelRef: mr(b) })); }));
  api.post('/brands/:brandId/linkedin/save', (req, res) => res.status(201).json(linkedin.save(req.brand.id, req.body || {})));
  // LinkedIn İçerik Stüdyosu (kaynak → 3 açı → adım adım metin, format ve strateji)
  api.get('/brands/:brandId/linkedin/studio', (req, res) => res.json(linkedinStudio.list(req.brand.id)));
  api.post('/brands/:brandId/linkedin/sources', route(async (req, res) => res.status(201).json(await linkedinStudio.addSource(req.brand.id, req.body || {}))));
  api.delete('/brands/:brandId/linkedin/sources/:sid', (req, res) => { linkedinStudio.removeSource(req.brand.id, req.params.sid); res.status(204).end(); });
  api.post('/brands/:brandId/linkedin/sources/:sid/analyze', route(async (req, res) => res.json(await linkedinStudio.analyzeSource(req.brand.id, req.params.sid, { modelRef: mr(req.body || {}) }))));
  api.post('/brands/:brandId/linkedin/items/:iid/draft', route(async (req, res) => { const b = req.body || {}; res.json(await linkedinStudio.generateDraft(req.brand.id, req.params.iid, { voice: b.voice || 'sirket', person: b.person || '', instruction: b.instruction || '', modelRef: mr(b) })); }));
  api.put('/brands/:brandId/linkedin/items/:iid', route(async (req, res) => { const b = req.body || {}; res.json(await linkedinStudio.reviseDraft(req.brand.id, req.params.iid, { instruction: b.instruction || '', draftTitle: b.draftTitle, draftText: b.draftText, hashtags: b.hashtags, modelRef: mr(b) })); }));
  api.post('/brands/:brandId/linkedin/items/:iid/format', (req, res) => res.json(linkedinStudio.selectFormat(req.brand.id, req.params.iid, req.body || {})));
  api.post('/brands/:brandId/linkedin/items/:iid/complete', (req, res) => res.json(linkedinStudio.complete(req.brand.id, req.params.iid, req.body || {})));
  api.post('/brands/:brandId/linkedin/items/:iid/to-pool', (req, res) => res.status(201).json(linkedinStudio.saveToPool(req.brand.id, req.params.iid)));
  // LinkedIn İçerik İstihbaratı (Faz 1: kaynak yönetimi, güvenli tarama, makale keşfi)
  api.get('/brands/:brandId/linkedin-intel/sources', (req, res) => res.json({ sources: linkedinIntel.listSources(req.brand.id) }));
  api.post('/brands/:brandId/linkedin-intel/sources', (req, res) => res.status(201).json({ source: linkedinIntel.addSource(req.brand.id, req.body || {}) }));
  api.patch('/brands/:brandId/linkedin-intel/sources/:sid', (req, res) => res.json({ source: linkedinIntel.updateSource(req.brand.id, req.params.sid, req.body || {}) }));
  api.delete('/brands/:brandId/linkedin-intel/sources/:sid', (req, res) => { linkedinIntel.removeSource(req.brand.id, req.params.sid); res.status(204).end(); });
  api.post('/brands/:brandId/linkedin-intel/sources/:sid/scan', route(async (req, res) => res.json(await linkedinIntel.scanSource(req.brand.id, req.params.sid))));
  api.post('/brands/:brandId/linkedin-intel/scan-all', route(async (req, res) => res.json(await linkedinIntel.scanAll(req.brand.id))));
  api.get('/brands/:brandId/linkedin-intel/scans', (req, res) => res.json({ scans: linkedinIntel.listScans(req.brand.id, req.query.sourceId || null) }));
  api.get('/brands/:brandId/linkedin-intel/articles', (req, res) => res.json({ articles: linkedinIntel.listArticles(req.brand.id, req.query || {}) }));
  api.get('/brands/:brandId/linkedin-intel/articles/:aid', (req, res) => res.json({ article: linkedinIntel.getArticle(req.brand.id, req.params.aid) }));
  api.post('/brands/:brandId/linkedin-intel/articles/manual', route(async (req, res) => res.status(201).json({ article: await linkedinIntel.addManualArticle(req.brand.id, req.body || {}) })));
  api.patch('/brands/:brandId/linkedin-intel/articles/:aid', (req, res) => res.json({ article: linkedinIntel.updateArticleStatus(req.brand.id, req.params.aid, (req.body || {}).status) }));
  // LinkedIn İçerik İstihbaratı (Faz 2: Gemini makale analizi ve çoklu içerik fırsatları)
  api.post('/brands/:brandId/linkedin-intel/articles/:aid/analyze', route(async (req, res) => res.json(await linkedinIntel.analyzeArticle(req.brand.id, req.params.aid, { modelRef: mr(req.body || {}) }))));
  api.get('/brands/:brandId/linkedin-intel/articles/:aid/analysis', (req, res) => res.json(linkedinIntel.getArticleAnalysis(req.brand.id, req.params.aid)));
  api.get('/brands/:brandId/linkedin-intel/opportunities', (req, res) => res.json({ opportunities: linkedinIntel.listOpportunities(req.brand.id, req.query || {}) }));
  api.patch('/brands/:brandId/linkedin-intel/opportunities/:oid', (req, res) => res.json({ opportunity: linkedinIntel.updateOpportunityStatus(req.brand.id, req.params.oid, (req.body || {}).status) }));
  api.post('/brands/:brandId/linkedin-intel/launch-plan', route(async (req, res) => res.json(await linkedinIntel.generateLaunchPlan(req.brand.id, { modelRef: mr(req.body || {}) }))));
  // LinkedIn İçerik İstihbaratı (Faz 3: OpenAI post yazımı, revizyon ve kalite kontrolü)
  api.get('/brands/:brandId/linkedin-intel/opportunities/:oid/draft', (req, res) => res.json(linkedinIntel.getOpportunityDraft(req.brand.id, req.params.oid)));
  api.post('/brands/:brandId/linkedin-intel/opportunities/:oid/draft', route(async (req, res) => {
    const b = req.body || {};
    res.json(await linkedinIntel.draftFromOpportunity(req.brand.id, req.params.oid, { voice: b.voice, person: b.person, styleExamples: b.styleExamples, instruction: b.instruction, modelRef: mr(b) }));
  }));
  api.put('/brands/:brandId/linkedin-intel/opportunities/:oid/draft', route(async (req, res) => {
    const b = req.body || {};
    res.json(await linkedinIntel.reviseOpportunityDraft(req.brand.id, req.params.oid, { instruction: b.instruction, mode: b.mode || 'revise', draftTitle: b.draftTitle, draftText: b.draftText, hashtags: b.hashtags, modelRef: mr(b) }));
  }));
  // LinkedIn İçerik İstihbaratı (Faz 4: Fikir Havuzu, Prompt stüdyosu, Post stüdyosu entegrasyonu)
  api.post('/brands/:brandId/linkedin-intel/opportunities/:oid/to-pool', (req, res) => res.status(201).json(linkedinIntel.transferToIdeaPool(req.brand.id, req.params.oid)));
  api.post('/brands/:brandId/linkedin-intel/opportunities/:oid/to-studio', (req, res) => res.json(linkedinIntel.sendToStudio(req.brand.id, req.params.oid, (req.body || {}).target || 'post')));
  // LinkedIn İçerik İstihbaratı (Faz 5: Yayın Planı, Performans Takibi ve Onaylı Öğrenme)
  api.get('/brands/:brandId/linkedin-intel/plan', (req, res) => res.json(linkedinIntel.listPublishPlan(req.brand.id)));
  api.post('/brands/:brandId/linkedin-intel/opportunities/:oid/plan', (req, res) => res.status(201).json(linkedinIntel.addToPublishPlan(req.brand.id, req.params.oid, req.body || {})));
  api.patch('/brands/:brandId/linkedin-intel/opportunities/:oid/stage', (req, res) => res.json(linkedinIntel.updatePublishStage(req.brand.id, req.params.oid, req.body || {})));
  api.post('/brands/:brandId/linkedin-intel/opportunities/:oid/performance', (req, res) => res.status(201).json(linkedinIntel.recordPerformance(req.brand.id, req.params.oid, req.body || {})));
  api.post('/brands/:brandId/linkedin-intel/learn', (req, res) => res.status(201).json(linkedinIntel.suggestMemoryLearning(req.brand.id)));
  api.post('/brands/:brandId/onboard/site', route(async (req, res) => res.json(await onboard.fromSite(req.brand.id, { url: (req.body || {}).url, modelRef: mr(req.body || {}) }))));
  api.post('/brands/:brandId/onboard/absorb', route(async (req, res) => res.json(await onboard.absorb(req.brand.id, Object.assign({}, req.body || {}, { modelRef: mr(req.body || {}) })))));
  api.put('/brands/:brandId/onboard/answer/:key', (req, res) => res.json(onboard.answer(req.brand.id, req.params.key, req.body || {})));
  api.post('/brands/:brandId/onboard/finish', (req, res) => res.json(onboard.finish(req.brand.id, { modelRef: mr(req.body || {}), useAi: (req.body || {}).useAi !== false })));
  api.post('/brands/:brandId/onboard/enrich', (req, res) => res.json(onboard.enrichNow(req.brand.id, { modelRef: mr(req.body || {}) })));
  api.put('/brands/:brandId/setup/:step', (req, res) => res.json(brandSetup.save(req.brand.id, req.params.step, req.body || {})));

  // --- 7.2 Marka prompt kimliği ---
  api.get('/brands/:brandId/prompt-identity', (req, res) => res.json({ identity: promptIdentity.get(req.brand.id), questions: promptIdentity.questions }));
  api.put('/brands/:brandId/prompt-identity', (req, res) => res.json({ identity: promptIdentity.set(req.brand.id, req.body || {}) }));
  // 7.3 Maskot karakter kitabı
  // 7.11 Beğen/beğenme ve kimlik önerileri
  api.put('/brands/:brandId/feedback', (req, res) => res.json(feedback.set(req.brand.id, req.body || {})));
  api.get('/brands/:brandId/feedback/suggestions', (req, res) => res.json({ suggestions: feedback.suggestions(req.brand.id) }));
  api.post('/brands/:brandId/feedback/suggestions/:reason/apply', (req, res) => res.json(feedback.apply(req.brand.id, req.params.reason)));
  api.post('/brands/:brandId/feedback/suggestions/:reason/dismiss', (req, res) => res.json(feedback.dismiss(req.brand.id, req.params.reason)));
  api.get('/brands/:brandId/character-book', (req, res) => res.json({ book: characterBook.get(req.brand.id) }));
  api.put('/brands/:brandId/character-book', (req, res) => res.json({ book: characterBook.set(req.brand.id, req.body || {}) }));
  api.post('/brands/:brandId/character-book/draft', route(async (req, res) => res.json(await characterBook.draft(req.brand.id, { modelRef: mr(req.body || {}) }))));

  // --- YouTube kapak stüdyosu: kapak fikirleri (kaydedilmez) ---
  api.post('/brands/:brandId/youtube/cover', route(async (req, res) => { const b = req.body || {}; res.status(201).json(await images.youtubeCover(req.brand.id, { shotIds: b.shotIds, refIds: b.refIds, text: b.text, composition: b.composition, emotion: b.emotion, modelRef: mr(b) })); }));
  api.post('/brands/:brandId/youtube/ideas', route(async (req, res) => {
    const b = req.body || {};
    res.json(await thumbnails.ideas(req.brand.id, { topic: b.topic, title: b.title, url: b.url, count: b.count, modelRef: mr(b) }));
  }));

  // --- Tasarım referansı analizi ---
  api.post('/brands/:brandId/design-ref', route(async (req, res) => {
    const b = req.body || {};
    res.status(201).json(await designRef.analyze(req.brand.id, { assetId: b.assetId, assetIds: b.assetIds, modelRef: mr(b), name: b.name, type: b.type || null, combine: b.combine !== false }));
  }));

  // --- Tasarım araçları: Lucide ikonları, OKLCH renk uyumu, Remotion video şeması ---
  api.get('/icons', (req, res) => res.json({ icons: searchIcons(req.query.q || '', req.query.limit || 24) }));
  api.post('/tools/color-harmony', (req, res) => res.json({ palette: derivePalette((req.body || {}).color) }));
  api.post('/brands/:brandId/posts/:postId/remotion-spec', (req, res) => {
    const p = posts.get(req.brand.id, req.params.postId);
    const b = req.body || {};
    res.json({ spec: buildRemotionSpec(p.data, { title: p.title, fps: Number(b.fps) || 30, secPerSlide: Number(b.secPerSlide) || 3 }) });
  });

  // --- Prompt stüdyosu ---
  api.get('/brands/:brandId/prompts', (req, res) => res.json({ prompts: prompts.list(req.brand.id, { kind: req.query.kind || null, role: req.query.role || null, q: req.query.q || '' }) }));
  api.post('/brands/:brandId/prompts', route(async (req, res) => {
    const b = req.body || {};
    const prompt = b.manual ? prompts.createManual(req.brand.id, b) : await prompts.create(req.brand.id, { kind: b.kind, brief: b.brief, modelRef: mr(b), lang: b.lang === 'en' ? 'en' : 'tr', scenes: b.scenes, tool: b.tool, ruleId: b.ruleId || '', plan: b.plan && typeof b.plan === 'object' ? b.plan : null });
    res.status(201).json({ prompt });
  }));
  // Şablon oluşturucu seçenekleri (mecra, başlık/altyazı stili, palet...) ve kullanıcının kendi stilleri (markadan bağımsız)
  api.get('/prompt-presets', (req, res) => res.json(presets.all()));
  api.post('/prompt-presets', (req, res) => res.status(201).json({ preset: presets.save(null, req.body || {}) }));
  api.put('/prompt-presets/:id', (req, res) => res.json({ preset: presets.save(req.params.id, req.body || {}) }));
  api.delete('/prompt-presets/:id', (req, res) => { presets.remove(req.params.id); res.status(204).end(); });
  api.post('/brands/:brandId/prompt-rules/compose', (req, res) => res.json(presets.compose((req.body || {}).spec, brands.get(req.brand.id))));
  // Kural şablonları (kullanıcının kendi prompt yapısı)
  api.get('/brands/:brandId/prompt-rules', (req, res) => res.json({ rules: prompts.listRules(req.brand.id, req.query.kind || null) }));
  api.post('/brands/:brandId/prompt-rules', (req, res) => res.status(201).json({ rule: prompts.saveRule(req.brand.id, null, req.body || {}) }));
  api.put('/brands/:brandId/prompt-rules/:rid', (req, res) => res.json({ rule: prompts.saveRule(req.brand.id, req.params.rid, req.body || {}) }));
  api.delete('/brands/:brandId/prompt-rules/:rid', (req, res) => { prompts.removeRule(req.brand.id, req.params.rid); res.status(204).end(); });
  // Reels senaryo planı: önce plan (kaydedilmez), düzenlenince yeniden ölçülür; onaylanınca /prompts'a plan ile gönderilir
  api.post('/brands/:brandId/prompts/reels-plan', route(async (req, res) => { const b = req.body || {}; res.json(await prompts.plan(req.brand.id, { brief: b.brief, scenes: b.scenes, modelRef: mr(b) })); }));
  api.post('/brands/:brandId/prompts/reels-plan/check', (req, res) => res.json(prompts.checkPlan(req.brand.id, req.body || {})));
  // Şablondan görsel prompt (yapay zekâ kullanılmaz): önizleme kaydetmez
  api.post('/brands/:brandId/prompts/template/preview', (req, res) => res.json({ preview: prompts.templatePreview(req.brand.id, req.body || {}) }));
  api.post('/brands/:brandId/prompts/template', (req, res) => res.status(201).json({ prompt: prompts.createFromTemplate(req.brand.id, req.body || {}) }));
  api.delete('/brands/:brandId/contents/:id/prompt', (req, res) => res.json({ content: prompts.unlinkContent(req.brand.id, req.params.id) }));
  api.post('/brands/:brandId/prompts/brainstorm', route(async (req, res) => { const b = req.body || {}; res.json(await prompts.brainstorm(req.brand.id, { kind: b.kind, brief: b.brief, concepts: b.concepts, variations: b.variations, modelRef: mr(b) })); }));
  api.post('/brands/:brandId/prompts/enhance', route(async (req, res) => { const b = req.body || {}; res.json(await prompts.enhance(req.brand.id, { kind: b.kind, text: b.text, modelRef: mr(b) })); }));
  api.get('/brands/:brandId/prompts/:id', (req, res) => res.json({ prompt: prompts.get(req.brand.id, req.params.id) }));
  api.put('/brands/:brandId/prompts/:id', (req, res) => res.json({ prompt: prompts.update(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/prompts/:id', (req, res) => trashed(res, 'prompt', req.params.id, () => prompts.remove(req.brand.id, req.params.id)));
  api.post('/brands/:brandId/prompts/:id/scenes', route(async (req, res) => { const b = req.body || {}; res.json({ prompt: await prompts.sceneAction(req.brand.id, req.params.id, { action: b.action, index: b.index, instruction: b.instruction, modelRef: mr(b) }) }); }));
  api.post('/brands/:brandId/prompts/:id/caption', route(async (req, res) => res.json({ prompt: await prompts.writeCaption(req.brand.id, req.params.id, { modelRef: mr(req.body || {}) }) })));
  api.post('/brands/:brandId/prompts/:id/first-frames', route(async (req, res) => res.json({ prompt: await prompts.firstFrames(req.brand.id, req.params.id, { modelRef: mr(req.body || {}) }) })));
  api.post('/brands/:brandId/prompts/:id/schedule', (req, res) => res.status(201).json({ content: prompts.schedule(req.brand.id, req.params.id, { scheduledAt: (req.body && req.body.scheduledAt) || null }) }));
  api.post('/brands/:brandId/prompts/:id/translate', route(async (req, res) => res.json({ prompt: await prompts.translate(req.brand.id, req.params.id, { modelRef: mr(req.body || {}) }) })));
  api.post('/brands/:brandId/prompts/:id/improve', route(async (req, res) => {
    const b = req.body || {};
    res.json({ prompt: await prompts.improve(req.brand.id, req.params.id, { action: b.action, brief: b.brief, selection: b.selection, instruction: b.instruction, modelRef: mr(b) }) });
  }));
  api.get('/brands/:brandId/prompts/:id/versions/:vid', (req, res) => res.json({ version: prompts.version(req.brand.id, req.params.id, req.params.vid) }));
  api.post('/brands/:brandId/prompts/:id/restore', (req, res) => res.json({ prompt: prompts.restore(req.brand.id, req.params.id, (req.body || {}).versionId) }));

  // --- Aylık performans ve AI önerileri ---
  api.get('/brands/:brandId/perf/:month', (req, res) => res.json({ ...perf.get(req.brand.id, req.params.month), kinds: perf.kinds, metrics: perf.metrics }));
  api.post('/brands/:brandId/perf/:month/entries', (req, res) => res.status(201).json({ entry: perf.addEntry(req.brand.id, req.params.month, req.body || {}) }));
  api.put('/brands/:brandId/perf-entries/:id', (req, res) => res.json({ entry: perf.updateEntry(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/perf-entries/:id', (req, res) => res.json(perf.removeEntry(req.brand.id, req.params.id)));
  api.post('/brands/:brandId/perf/:month/analyze', route(async (req, res) => res.json({ report: await perf.analyze(req.brand.id, req.params.month, { modelRef: mr(req.body || {}) }) })));
  api.post('/brands/:brandId/perf/:month/apply', (req, res) => res.json(perf.apply(req.brand.id, req.params.month, req.body || {}, ideas)));
  api.put('/brands/:brandId/perf/:month/active', (req, res) => res.json({ report: perf.setActive(req.brand.id, req.params.month, Boolean((req.body || {}).active)) }));

  // --- Global öğe kütüphanesi (yönetim paneli) ---
  // --- Stok fotoğraf (Pexels, Pixabay) ve ikon (Iconify) araması: tarayıcı dışarı bağlanmaz, her şey buradan geçer ---
  const stock = createStockService(Object.assign({ settings, assets, elements }, stockFetch ? { fetchImpl: stockFetch } : {}));
  api.get('/stock', (req, res) => res.json(stock.status()));
  api.put('/stock/keys/:provider', route(async (req, res) => res.json(await stock.setKey(String(req.params.provider), readKey(req.body)))));
  api.delete('/stock/keys/:provider', (req, res) => res.json(stock.clearKey(String(req.params.provider))));
  api.get('/stock/photos', route(async (req, res) => res.json(await stock.searchPhotos(req.query.q, { page: req.query.page, provider: String(req.query.provider || '') }))));
  api.get('/stock/icons', route(async (req, res) => res.json(await stock.searchIcons(req.query.q))));
  api.get('/stock/thumb/:provider/:id', route(async (req, res) => {
    const f = await stock.thumb(String(req.params.provider), String(req.params.id));
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (f.svg) res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.send(f.buffer);
  }));
  api.post('/stock/icons', route(async (req, res) => res.status(201).json({ element: await stock.importIcon(String((req.body || {}).id || '')) })));
  // Web sitesinden görsel çekme: sitedeki görseller listelenir (küçük resimler sunucu üzerinden), seçilenler kütüphaneye iner.
  // Yalnız son taramada bulunan adresler indirilir (sunucu açık vekil olmaz).
  const siteScans = new Map(); // markaId → görsel adresleri
  api.get('/brands/:brandId/site-images', route(async (req, res) => {
    const r = await siteReader.images(String(req.query.url || req.brand.website || ''));
    siteScans.set(req.brand.id, r.items.map(x => x.url)); if (siteScans.size > 50) siteScans.delete(siteScans.keys().next().value);
    res.json({ url: r.url, pages: r.pages, items: r.items.map((x, i) => ({ key: i, alt: x.alt, thumb: `/api/brands/${req.brand.id}/site-images/${i}` })) });
  }));
  api.get('/brands/:brandId/site-images/:key', route(async (req, res) => {
    const u = (siteScans.get(req.brand.id) || [])[Number(req.params.key)];
    if (!u) return res.status(404).end();
    const f = await siteReader.fetchImage(u);
    res.set('Content-Type', f.mime); res.set('Cache-Control', 'private, max-age=600'); res.set('X-Content-Type-Options', 'nosniff'); res.send(f.buffer);
  }));
  api.post('/brands/:brandId/site-images', route(async (req, res) => {
    const list = siteScans.get(req.brand.id) || [];
    const keys = (Array.isArray((req.body || {}).keys) ? req.body.keys : []).map(Number).filter(k => list[k]).slice(0, 30);
    if (!keys.length) throw badRequest('Önce eklenecek görselleri seç (liste eskidiyse siteyi yeniden tara).');
    const out = []; const errors = [];
    for (const k of keys) {
      try { const f = await siteReader.fetchImage(list[k], MAX_ASSET_BYTES); out.push(assets.create(req.brand.id, { buffer: f.buffer, category: 'brand_image', label: `Site: ${decodeURIComponent(new URL(list[k]).pathname.split('/').pop() || 'görsel').replace(/\.[a-z0-9]+$/i, '')}`.slice(0, 80), tags: 'site' })); } catch (err) { errors.push(err.message); }
    }
    if (!out.length) throw badRequest(errors[0] || 'Görseller indirilemedi.');
    brands.logActivity(req.brand.id, 'asset.uploaded', `Web sitesinden ${out.length} görsel eklendi`);
    res.status(201).json({ assets: out, failed: errors.length });
  }));
  // Markaya göre stok arama önerileri: hazır sözlükten hemen; ?ai=1 ile marka kimliğine bakan yapay zekâ önerileri
  api.get('/brands/:brandId/stock/suggest', route(async (req, res) => {
    const base = stockSuggest(req.brand);
    if (req.query.ai !== '1') return res.json({ items: base, ai: false });
    try {
      const mem = String(brands.memory(req.brand.id, { light: true }) || '').slice(0, 2500);
      const r = await ai.run({ task: 'yazim', brandId: req.brand.id, json: true, effort: 'low', temperature: 0.7, prompt: [
        `"${req.brand.name}" markasının sosyal medya paylaşımlarında kullanılacak stok fotoğrafları için arama ifadeleri öner.`,
        `Sektör: ${req.brand.sector || '-'}\nAçıklama: ${String(req.brand.description || '-').slice(0, 600)}\nHedef kitle: ${String(req.brand.audience || '-').slice(0, 300)}`,
        mem ? `Marka notları:\n${mem}` : '',
        'Kurallar: 10 ifade. Her biri 1-3 kelime, Türkçe, küçük harf. Somut ve fotoğraflanabilir olsun (nesne, mekân, insan, sahne): ör. "laptop başında ekip", "adalet terazisi". Marka adı, soyut kavram (kalite, güven, analitik) ve aynı şeyin tekrarı olmasın. Markanın ürününü, müşterisini, çalışma ortamını ve kullanım anlarını düşün.',
        'Yanıt yalnızca JSON: {"queries":["..."]}'
      ].filter(Boolean).join('\n\n') });
      const list = (Array.isArray((r.output || {}).queries) ? r.output.queries : []).map(x => String(x || '').toLocaleLowerCase('tr-TR').replace(/["'.]/g, '').replace(/\s+/g, ' ').trim()).filter(x => x.length >= 2 && x.length <= 40);
      const items = [...new Set(list)].slice(0, 10);
      res.json({ items: items.length ? items : base, ai: Boolean(items.length) });
    } catch { res.json({ items: base, ai: false }); }
  }));
  api.post('/brands/:brandId/stock/photos', route(async (req, res) => {
    const asset = await stock.importPhoto(req.brand.id, String((req.body || {}).provider || ''), String((req.body || {}).id || ''));
    brands.logActivity(req.brand.id, 'asset.uploaded', `Stok fotoğraf eklendi: ${asset.label}`);
    res.status(201).json({ asset });
  }));

  const elMeta = q => ({ name: q.name, category: q.category, tags: q.tags, pack: q.pack, published: q.published, license: q.license, author: q.author, attribution: q.attribution, sourceUrl: q.sourceUrl });
  api.get('/elements', (req, res) => res.json({ elements: elements.list({ all: req.query.all === '1' }), categories: elements.categories, licenses: elements.licenses }));
  api.get('/elements/licenses', (req, res) => res.json({ custom: elements.licenseSummary() }));
  api.post('/elements', express.raw({ type: () => true, limit: MAX_ELEMENT_BYTES }), (req, res) => res.status(201).json({ element: elements.create(req.body, elMeta(req.query)) }));
  api.post('/elements/import', express.raw({ type: () => true, limit: '30mb' }), (req, res) => res.status(201).json(elements.importZip(req.body, elMeta(req.query))));
  api.patch('/elements/:id', (req, res) => res.json({ element: elements.update(req.params.id, req.body || {}) }));
  api.delete('/elements/:id', (req, res) => res.json(elements.remove(req.params.id)));
  api.post('/elements/packs/:action', (req, res) => res.json(elements.packAction((req.body || {}).pack, req.params.action)));
  api.get('/elements/:id/file', (req, res) => {
    const f = elements.file(req.params.id);
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (f.svg) { res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox"); return res.send(f.svg); }
    res.sendFile(f.path);
  });

  // --- Varlık kütüphanesi ---
  api.get('/brands/:brandId/assets', (req, res) => {
    const category = req.query.category ? oneOf(String(req.query.category), Object.keys(ASSET_CATEGORIES), 'Kategori') : null;
    res.json({ assets: assets.list(req.brand.id, category) });
  });

  // Dosya ham gövde olarak gönderilir (multipart ayrıştırıcıya gerek yok); tür içerikten doğrulanır
  api.post('/brands/:brandId/assets', express.raw({ type: () => true, limit: MAX_ASSET_BYTES }), (req, res) => {
    const asset = assets.create(req.brand.id, { buffer: req.body, category: String(req.query.category || ''), label: String(req.query.label || ''), pack: String(req.query.pack || ''), tags: String(req.query.tags || '') });
    brands.logActivity(req.brand.id, 'asset.uploaded', `${asset.categoryLabel} yüklendi${asset.label ? ': ' + asset.label : ''}`);
    res.status(201).json({ asset });
  });

  // Paket yükleme: ZIP arşivi (gövde) ya da tek tek dosyalar ?pack= ile; paket listesi ve paket silme
  api.post('/brands/:brandId/asset-packs', express.raw({ type: () => true, limit: MAX_PACK_BYTES }), (req, res) => {
    let entries;
    try { entries = readZip(req.body, { maxEntries: 1000, maxTotal: 300 * 1024 * 1024 }); } catch (err) {
      if (err instanceof ZipError) throw badRequest(err.message);
      throw err;
    }
    const r = assets.importPack(req.brand.id, { entries, category: String(req.query.category || 'sticker'), pack: String(req.query.pack || '') });
    brands.logActivity(req.brand.id, 'asset.pack', `Paket yüklendi: ${String(req.query.pack || '')} (${r.added.length} görsel)`);
    res.status(201).json(r);
  });
  api.get('/brands/:brandId/asset-packs', (req, res) => res.json({ packs: assets.packs(req.brand.id) }));
  // 8.7: paketteki her görsel ayrı ayrı çöp kutusuna gider (tek tek geri alınabilir)
  api.delete('/brands/:brandId/asset-packs', (req, res) => {
    const ids = assets.packIds(req.brand.id, String(req.query.pack || ''));
    ids.forEach(id => trash.capture('asset', id, () => assets.remove(req.brand.id, id, { stash: true })));
    res.json({ removed: ids.length, trashed: true });
  });

  api.post('/brands/:brandId/assets/:assetId/analyze', route(async (req, res) => res.json(await assetTags.analyze(req.brand.id, req.params.assetId, { modelRef: mr(req.body || {}) }))));
  api.patch('/brands/:brandId/assets/:assetId', (req, res) => res.json({ asset: assets.update(req.brand.id, req.params.assetId, req.body || {}) }));

  api.delete('/brands/:brandId/assets/:assetId', (req, res) => trashed(res, 'asset', req.params.assetId, () => assets.remove(req.brand.id, req.params.assetId, { stash: true })));

  // 8.10 küçük resim: yoksa asıl dosya verilir (X-Thumb: missing), böylece ızgara her durumda görüntülenir
  api.get('/brands/:brandId/assets/:assetId/thumb', (req, res) => {
    const t = assets.thumb(req.brand.id, req.params.assetId);
    res.setHeader('Content-Type', t.mime);
    res.setHeader('Cache-Control', t.fallback ? 'no-store' : 'private, max-age=86400');
    if (t.fallback) res.setHeader('X-Thumb', 'missing');
    res.sendFile(t.path, { dotfiles: 'allow' }); // küçük resimler .thumbs klasöründe
  });
  api.put('/brands/:brandId/assets/:assetId/thumb', express.raw({ type: () => true, limit: '256kb' }), (req, res) => res.json({ asset: assets.saveThumb(req.brand.id, req.params.assetId, req.body) }));
  api.get('/brands/:brandId/assets/:assetId/file', (req, res) => {
    const f = assets.file(req.brand.id, req.params.assetId);
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(f.path);
  });

  // --- İçerik fikirleri ---
  api.get('/brands/:brandId/ideas', (req, res) => {
    const category = req.query.category ? oneOf(String(req.query.category), Object.keys(IDEA_CATEGORIES), 'Kategori') : null;
    const format = req.query.format ? oneOf(String(req.query.format), Object.keys(IDEA_FORMATS), 'Fikir türü') : null;
    const status = ['aktif', 'yeni', 'kullanilmamis', 'kullanildi', 'arsiv', 'hepsi'].includes(String(req.query.status)) ? String(req.query.status) : 'aktif';
    res.json({ ideas: ideas.list(req.brand.id, { category, format, status, favorite: req.query.favorite === '1' }) });
  });
  // Kaynaktan gelen başlıkları ayıklama (yapay zekâ kullanmaz) ve Fikirci'nin günlük dökümü
  api.get('/scout', (req, res) => res.json(ideaScreen.report(req.query.since, sources.scanning)));
  api.get('/office', (req, res) => res.json(office.report(req.query.since)));
  api.get('/brands/:brandId/idea-screen', (req, res) => res.json(ideaScreen.get(req.brand.id)));
  api.put('/brands/:brandId/idea-screen', (req, res) => res.json(ideaScreen.save(req.brand.id, req.body || {})));
  api.post('/brands/:brandId/idea-screen/:id/restore', (req, res) => res.status(201).json(ideaScreen.restore(req.brand.id, req.params.id)));
  // 10.5–10.8 içerik havuzu işlemleri
  api.post('/brands/:brandId/ideas/random', (req, res) => {
    const b = req.body || {};
    const format = b.format ? oneOf(String(b.format), Object.keys(IDEA_FORMATS), 'Fikir türü') : '';
    res.json({ idea: ideas.random(req.brand.id, { format, exclude: b.exclude }) });
  });
  api.post('/brands/:brandId/ideas/bulk', route(async (req, res) => { const b = req.body || {}; res.status(201).json(await ideas.bulkCreate(req.brand.id, { text: b.text, format: b.format || 'otomatik', category: b.category || 'otomatik', modelRef: mr(b) })); }));
  api.post('/brands/:brandId/ideas/bulk-used', (req, res) => res.json(ideas.bulkUsed(req.brand.id, String((req.body || {}).action || ''))));
  api.post('/brands/:brandId/ideas/:ideaId/use', (req, res) => res.json(ideas.use(req.brand.id, req.params.ideaId, String((req.body || {}).place || 'elle'))));
  api.post('/brands/:brandId/ideas/:ideaId/similar', route(async (req, res) => res.status(201).json(await ideas.similar(req.brand.id, req.params.ideaId, { count: (req.body || {}).count, modelRef: mr(req.body || {}) }))));

  api.post('/brands/:brandId/ideas', (req, res) => res.status(201).json({ idea: ideas.create(req.brand.id, req.body || {}) }));

  api.patch('/brands/:brandId/ideas/:ideaId', (req, res) => res.json({ idea: ideas.update(req.brand.id, req.params.ideaId, req.body || {}) }));

  api.delete('/brands/:brandId/ideas/:ideaId', (req, res) => trashed(res, 'idea', req.params.ideaId, () => ideas.remove(req.brand.id, req.params.ideaId)));

  // Kampanya kanvası
  api.get('/brands/:brandId/campaigns', (req, res) => res.json({ campaigns: campaigns.list(req.brand.id), kinds: CAMPAIGN_KINDS }));
  api.post('/brands/:brandId/campaigns', (req, res) => res.status(201).json({ campaign: campaigns.create(req.brand.id, req.body || {}) }));
  api.get('/brands/:brandId/campaigns/:id', (req, res) => res.json({ campaign: campaigns.get(req.brand.id, req.params.id) }));
  api.patch('/brands/:brandId/campaigns/:id', (req, res) => res.json({ campaign: campaigns.update(req.brand.id, req.params.id, req.body || {}) }));
  api.delete('/brands/:brandId/campaigns/:id', (req, res) => { campaigns.remove(req.brand.id, req.params.id); res.status(204).end(); });
  api.post('/brands/:brandId/campaigns/:id/items', (req, res) => res.status(201).json({ item: campaigns.addItem(req.brand.id, req.params.id, req.body || {}) }));
  api.patch('/brands/:brandId/campaigns/:id/items/:itemId', (req, res) => res.json({ item: campaigns.updateItem(req.brand.id, req.params.id, req.params.itemId, req.body || {}) }));
  api.delete('/brands/:brandId/campaigns/:id/items/:itemId', (req, res) => { campaigns.removeItem(req.brand.id, req.params.id, req.params.itemId); res.status(204).end(); });

  // Ortak tarifler (prompt ve Reels kalıpları markalar arasında)
  api.get('/recipes', (req, res) => res.json({ recipes: recipes.list(req.query.kind ? String(req.query.kind) : null) }));
  api.post('/brands/:brandId/prompts/:id/recipe', (req, res) => res.status(201).json({ recipe: recipes.fromPrompt(req.brand.id, req.params.id) }));
  api.post('/brands/:brandId/prompt-identity/recipe', (req, res) => res.status(201).json({ recipe: recipes.fromIdentity(req.brand.id, { withMascot: Boolean((req.body || {}).withMascot) }) }));
  api.post('/brands/:brandId/patterns/:id/recipe', (req, res) => res.status(201).json({ recipe: recipes.fromPattern(req.brand.id, req.params.id) }));
  api.post('/recipes/:id/apply', (req, res) => res.status(201).json(recipes.apply(req.params.id, String((req.body || {}).brandId || ''))));
  api.delete('/recipes/:id', (req, res) => { recipes.remove(req.params.id); res.status(204).end(); });

  // Genel arama (komut paleti)
  api.get('/search', (req, res) => res.json({ results: searcher.search(String(req.query.q || '').slice(0, 100)) }));

  // Çöp kutusu
  api.get('/trash', (req, res) => res.json({ items: trash.list({ brandId: req.query.brandId ? String(req.query.brandId) : null }), days: TRASH_DAYS }));
  api.post('/trash/:id/restore', (req, res) => res.json({ restored: trash.restore(req.params.id) }));
  api.delete('/trash/:id', (req, res) => { trash.remove(req.params.id); res.status(204).end(); });
  api.delete('/trash', (req, res) => res.json({ removed: trash.empty() }));

  // --- AI asistanı ---
  api.get('/brands/:brandId/chat', (req, res) => res.json({ messages: assistant.history(req.brand.id) }));

  api.post('/brands/:brandId/chat', route(async (req, res) => {
    res.json(await assistant.send(req.brand.id, req.body && req.body.message));
  }));

  api.delete('/brands/:brandId/chat', (req, res) => { assistant.clear(req.brand.id); res.status(204).end(); });

  api.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Böyle bir API uç noktası yok.' } }));

  app.use('/api', api);
  // Arayüz dosyaları her açılışta yeniden doğrulanır; tarayıcı eski arayüzü önbellekten göstermez
  app.use(express.static(path.join(ROOT, 'public'), { index: 'index.html', setHeaders: res => res.setHeader('Cache-Control', 'no-cache') }));
  app.use(errorHandler);

  return { app, db, backups, remote, ai, close: () => { remote.stopTunnel(); ocr.close().catch(() => {}); db.close(); } };
}
