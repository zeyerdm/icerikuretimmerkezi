// AI servis katmanı: birden çok sağlayıcı, işe göre model ataması, yedek modele geçiş, harcama kaydı ve aylık sınır.
// Anahtarlar yalnızca sunucuda (ayarlar tablosunda ya da ortam değişkeninde) durur; istemciye hiçbir zaman gönderilmez.
import { newId, now, badRequest, parseJson, HttpError } from '../../lib/http.js';
import { PROVIDERS, MODELS, TASKS, DEFAULT_ORDER, RECOMMENDED, IMAGE_MODELS, IMAGE_DEFAULTS, STABLE_FALLBACKS, IMAGE_ASPECTS, TTS_MODELS, TTS_VOICES, VIDEO_MODELS, VIDEO_ASPECTS, modelRef, parseRef, catalogModel } from './catalog.js';
const modelRef_ = modelRef; // run() içinde modelRef parametresi bu adı gölgeler
import { createGeminiProvider } from './providers/gemini.js';
import { createAnthropicProvider } from './providers/anthropic.js';
import { createOpenAiCompatibleProvider } from './providers/openai.js';
import { cancelled } from './providers/common.js';
import { currentStream } from '../../lib/streamCtx.js';
import { usageScope, costCtx } from '../../lib/usageCtx.js';
import { POLICY_MODES, POLICY_TASKS, normalizePolicy, permissionError } from './policy.js';

const TASKS_SETTING = 'ai.tasks';
const BUDGET_SETTING = 'ai.budget';
const PRICES_SETTING = 'ai.prices';
const IMAGE_SETTING = 'ai.imageModel';
const UNAVAILABLE = 'ai.unavailable'; // erişilemeyen model ref'leri (JSON dizi)
const POLICY_SETTING = 'ai.policy';
const keySetting = id => `ai.${id}.apiKey`;
export const GEMINI_TEXT_MODELS = MODELS.filter(m => m.provider === 'gemini').map(m => m.id);
// İşe göre hız (düşünme derinliği): Hızlı = düşünme kapalı / az, Dengeli = orta, Derin = modelin kendi varsayılanı.
// Varsayılan Hızlı; senaryo planı gibi özen isteyen işler çağrıda en az "medium" ister (ayar daha yüksekse ayar geçerli).
export const SPEEDS = { hizli: { label: 'Hızlı', effort: 'low' }, dengeli: { label: 'Dengeli', effort: 'medium' }, derin: { label: 'Derin', effort: 'high' } };
// Şu an süren çağrılar (dijital ofis yalnız gerçekten süren işi gösterir)
function tracker() {
  const open = new Set();
  return { list: () => [...open].map(x => x.task), track: (taskOf, fn) => async (...args) => { const x = { task: taskOf(...args) }; open.add(x); try { return await fn(...args); } finally { open.delete(x); } } };
}
const EFFORT_RANK = { low: 0, medium: 1, high: 2 };
const maxEffort = (a, b) => (EFFORT_RANK[b] > EFFORT_RANK[a] ? b : a);

function monthStart(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
}

// 8.1: geçici hatada (503 yoğunluk, 429, bağlantı) aynı modelle yeniden deneme bekleme süreleri (ms)
const RETRY_DELAYS = [1500, 4000];
const BUSY_MS = 3 * 60 * 1000; // yoğun diyen model bu süre en sona alınır
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function createAiService(settings, { db, provider: legacyProvider, fetchImpl, providers: overrides = {}, retryDelays = RETRY_DELAYS, allowEnvKeys = true, defaultPolicy = null } = {}) {
  // Çevrimiçi (çok hesaplı) sürümde sunucunun ortam değişkenindeki anahtar hiçbir hesaba verilmez:
  // her kullanıcı kendi anahtarını bağlar (allowEnvKeys: false).
  const envKey = id => (allowEnvKeys ? process.env[PROVIDERS[id].env] || '' : '');
  const getKey = id => envKey(id) || settings.get(keySetting(id)) || '';
  const keySource = id => (envKey(id) ? 'env' : (settings.get(keySetting(id)) ? 'settings' : null));
  const unavailable = () => { try { const v = JSON.parse(settings.get(UNAVAILABLE) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

  const providers = {
    anthropic: overrides.anthropic || createAnthropicProvider({ getApiKey: () => getKey('anthropic'), fetchImpl }),
    openai: overrides.openai || createOpenAiCompatibleProvider({ id: 'openai', label: PROVIDERS.openai.label, shortLabel: 'OpenAI', baseURL: 'https://api.openai.com/v1', getApiKey: () => getKey('openai'), fetchImpl }),
    openrouter: overrides.openrouter || createOpenAiCompatibleProvider({
      id: 'openrouter', label: PROVIDERS.openrouter.label, shortLabel: 'OpenRouter', baseURL: 'https://openrouter.ai/api/v1', getApiKey: () => getKey('openrouter'), fetchImpl,
      extraHeaders: { 'X-Title': 'Icerik Uretim Merkezi' }
    }),
    gemini: overrides.gemini || createGeminiProvider({ getApiKey: () => getKey('gemini'), fetchImpl })
  };
  // Testlerde kullanılan sahte sağlayıcı (eski arayüz: generate(prompt, opts) doğrudan sonucu döndürür)
  if (legacyProvider) {
    providers.fake = {
      id: 'fake', label: legacyProvider.label || 'Test',
      async generate({ prompt, json, temperature, images, onDelta, signal }) {
        const r = await legacyProvider.generate(prompt, { json, temperature, images, onDelta, signal });
        return { output: r, usage: { input: 0, output: 0 }, model: 'test' };
      },
      async listModels() { return [{ id: 'test', label: 'Test modeli' }]; }
    };
  }
  const isConfigured = id => id === 'fake' ? Boolean(providers.fake) : Boolean(PROVIDERS[id] && getKey(id));

  // Canlı model listeleri (özellikle OpenRouter fiyatları) bellekte tutulur
  const liveModels = {};

  // --- Fiyat ve harcama ---
  const priceOverrides = () => parseJson(settings.get(PRICES_SETTING) || '{}', {});
  function priceFor(ref) {
    const o = priceOverrides()[ref];
    if (o && Number.isFinite(o.input) && Number.isFinite(o.output)) return { input: o.input, output: o.output, source: 'elle' };
    const c = catalogModel(ref);
    if (c) return c.price;
    const p = parseRef(ref);
    const live = p && (liveModels[p.provider] || []).find(m => m.id === p.id);
    return live && live.price ? live.price : null;
  }
  const costOf = (ref, usage) => {
    const p = priceFor(ref);
    return p ? ((usage.input || 0) * p.input + (usage.output || 0) * p.output) / 1e6 : 0;
  };

  function record({ ref, task, brandId, usage = {}, cost = 0, ok = true, error = '' }) {
    if (!db) return;
    const p = parseRef(ref) || { provider: 'bilinmiyor', id: ref };
    // O2: istek bağlamı varsa satır içeriğe / posta / prompt'a / senaryoya bağlanır
    const sc = usageScope();
    const id = newId();
    db.prepare(`INSERT INTO ai_usage (id, created_at, provider, model, task, brand_id, input_tokens, output_tokens, cost_usd, ok, error, content_id, ref)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, now(), p.provider, p.id, task, brandId || null, usage.input || 0, usage.output || 0, cost, ok ? 1 : 0, String(error).slice(0, 300),
        (sc && sc.contentId) || null, (sc && sc.ref) || null);
    if (sc && sc.ids) sc.ids.push(id);
  }

  const budget = () => Object.assign({ monthlyUsd: 0, warnPercent: 80, confirmUsd: 0.1 }, parseJson(settings.get(BUDGET_SETTING) || '{}', {}));
  // --- Kullanım politikası: bütün yapay zekâ çağrıları bu kilitten geçer ---
  const policy = () => normalizePolicy(parseJson(settings.get(POLICY_SETTING) || 'null', null) || defaultPolicy);
  const isOff = () => policy().mode === 'kapali';
  // Kilit her çağrıda ayarı yeniden okur; politika iş sürerken değişirse sonraki çağrı durur.
  // Kontrollü: istekte açık izin yoksa 409 AI_CONFIRM. Limitli: izinli işler sınırlar içinde sorulmadan çalışır; işlem başına
  // sınırı aşan ya da fiyatı bilinmeyen işlem sorulur. İstek bağlamı olmayan çağrı arka plan işidir ve kullanıcıya sorulamaz.
  function guard({ what, task = null, ref = null, estimate = 0, known = estimate > 0, optional = false }) {
    const p = policy();
    const st = costCtx.getStore();
    const free = Boolean(ref) && (parseRef(ref) || {}).provider === 'fake'; // yalnız testlerdeki sahte sağlayıcı
    if (p.mode === 'kapali') throw new HttpError(403, 'AI_KAPALI', 'Yapay zekâ kapalı (Tamamen tokensız). Açmak için Ayarlar → Yapay zekâ → Kullanım izni.');
    if (st && st.skip) throw new HttpError(409, 'AI_ATLANDI', 'Bu işlem yapay zekâ kullanılmadan yapılıyor.');
    if (p.mode === 'limitli') {
      if (task && !p.tasks.includes(task)) throw new HttpError(403, 'AI_IZIN_YOK', `"${POLICY_TASKS[task] || task}" için yapay zekâ izni kapalı. Ayarlar → Yapay zekâ → Kullanım izni bölümünden açabilirsin.`);
      const b = budgetStatus();
      if (b.monthlyUsd > 0 && b.spent + estimate > b.monthlyUsd) throw new HttpError(402, 'AI_BUDGET', `Bu işlem aylık sınırı aşıyor (harcanan ${b.spent.toFixed(2)} $, tahmini ${estimate.toFixed(3)} $, sınır ${b.monthlyUsd} $).`);
    }
    if (st && st.confirmed) return;
    const lim = Number(budget().confirmUsd) || 0;
    if (!st) {
      if (p.mode === 'limitli' && p.background && (known || free) && !(lim > 0 && estimate > lim)) return;
      throw new HttpError(403, 'AI_ARKA_PLAN', 'Bu yapay zekâ işi kendiliğinden başlatılmadı: arka planda kullanım kapalı ya da sınırın dışında.');
    }
    const ask = () => permissionError({ what, estimate, known, model: ref && !free ? labelOf(ref) : '', optional });
    if (p.mode === 'kontrollu') throw ask();
    if (!known && !free) throw ask();
    guardCost(estimate, what);
  }
  // Ücretli işlem onayı (limitli kullanım): tahmini tutar işlem başına sınırı aşarsa 409 COST_CONFIRM. 0 = sorma.
  function guardCost(estimate, what) {
    if (!(estimate > 0)) return;
    const lim = Number(budget().confirmUsd) || 0;
    if (lim > 0 && estimate > lim) throw new HttpError(409, 'COST_CONFIRM', `${what} yaklaşık $${estimate.toFixed(3)} tutacak (işlem başına onay sınırı $${lim}). Devam edilsin mi?`);
  }
  // Metin işi tahmini: istem uzunluğu (≈3,5 karakter / token) + ortalama çıktı
  const estimateText = (ref, chars, out = 2500) => { const p = ref ? priceFor(ref) : null; return p ? ((chars / 3.5) * p.input + out * p.output) / 1e6 : 0; };
  const monthSpend = () => (db ? db.prepare('SELECT COALESCE(SUM(cost_usd), 0) AS s FROM ai_usage WHERE created_at >= ?').get(monthStart()).s : 0);
  function budgetStatus() {
    const b = budget();
    const spent = monthSpend();
    const percent = b.monthlyUsd > 0 ? Math.round((spent / b.monthlyUsd) * 100) : null;
    return { monthlyUsd: b.monthlyUsd, warnPercent: b.warnPercent, confirmUsd: b.confirmUsd, spent, percent, warning: percent != null && percent >= b.warnPercent, blocked: percent != null && spent >= b.monthlyUsd };
  }
  function checkBudget() {
    const s = budgetStatus();
    if (s.blocked) {
      throw new HttpError(402, 'AI_BUDGET', `Bu ayın AI harcama sınırına ulaşıldı (${s.spent.toFixed(2)} $ / ${s.monthlyUsd} $). Yapay zekâ → Harcama bölümünden sınırı artırabilirsin.`);
    }
  }

  // --- İş atamaları ---
  function storedTasks() { return parseJson(settings.get(TASKS_SETTING) || '{}', {}); }
  function defaultFor(task) {
    if (providers.fake) return 'fake:test';
    const pid = DEFAULT_ORDER.find(isConfigured);
    return pid ? modelRef(pid, RECOMMENDED[pid][task] || RECOMMENDED[pid].fikir) : null;
  }
  function assignment(task) {
    const t = storedTasks()[task] || {};
    const primary = t.primary && parseRef(t.primary) && isConfigured(parseRef(t.primary).provider) ? t.primary : defaultFor(task);
    const fallback = t.fallback && parseRef(t.fallback) && isConfigured(parseRef(t.fallback).provider) && t.fallback !== primary ? t.fallback : null;
    return { primary, fallback, auto: !t.primary || primary !== t.primary, speed: SPEEDS[t.speed] ? t.speed : 'hizli' };
  }

  function labelOf(ref) {
    const c = catalogModel(ref) || IMAGE_MODELS.find(m => modelRef(m.provider, m.id) === ref);
    if (c) return c.label;
    const p = parseRef(ref);
    if (!p) return ref;
    const live = (liveModels[p.provider] || []).find(m => m.id === p.id);
    return (live && live.label) || p.id;
  }

  // Tek modelle çalıştırır; harcamayı kaydeder
  const busyUntil = new Map();
  const isBusy = ref => (busyUntil.get(ref) || 0) > Date.now();

  async function runOne(ref, { task, brandId, prompt, json, temperature, images = [], videoUrl = null, effort = null }) {
    const p = parseRef(ref);
    if (!p || !providers[p.provider]) throw badRequest('Geçersiz model seçimi.');
    // YouTube videosunu okuyabilen tek sağlayıcı Gemini (video bağlantısını doğrudan girdi olarak alır)
    if (videoUrl && p.provider !== 'gemini') throw badRequest('YouTube videosunu okumak için Gemini modeli gerekli.');
    if (!isConfigured(p.provider)) throw new HttpError(409, 'AI_NOT_CONFIGURED', `${PROVIDERS[p.provider] ? PROVIDERS[p.provider].label : p.provider} bağlı değil.`);
    const started = Date.now();
    try {
      // 8.4: akışlı istekte metin parçaları istemciye gider; iptal sinyali sağlayıcı isteğini keser
      const sc = currentStream();
      if (sc.signal && sc.signal.aborted) throw cancelled();
      const r = await providers[p.provider].generate(Object.assign({ model: p.id, prompt, json, temperature, effort: maxEffort(SPEEDS[(TASKS[task] ? assignment(task) : { speed: task === 'karsilastirma' ? 'dengeli' : 'hizli' }).speed].effort, effort || 'low'), images, onDelta: sc.onDelta || null, signal: sc.signal || null }, videoUrl ? { videoUrl } : {}));
      const servedRef = modelRef(p.provider, r.model || p.id);
      const cost = typeof r.cost === 'number' ? r.cost : costOf(servedRef, r.usage || {}) || costOf(ref, r.usage || {});
      record({ ref: servedRef, task, brandId, usage: r.usage, cost });
      return { output: r.output, ref, servedRef, usage: r.usage || { input: 0, output: 0 }, cost, ms: Date.now() - started };
    } catch (err) {
      // İptal edilen istek harcama/hata günlüğüne hata olarak yazılmaz
      if (currentStream().signal && currentStream().signal.aborted) throw cancelled();
      record({ ref, task, brandId, ok: false, error: err.message });
      throw err;
    }
  }

  // İş için atanan modelle (ya da o an seçilen modelle) çalıştırır; geçici bir hata olursa işin yedek modeline geçer
  async function run({ task = 'fikir', brandId = null, prompt, json = false, temperature = 0.8, modelRef = null, images = [], videoUrl = null, effort = null, what = null, optional = false }) {
    if (isOff()) guard({});
    checkBudget();
    const a = assignment(task);
    let primary = a.primary;
    if (modelRef) {
      const p = parseRef(modelRef);
      if (!p || !providers[p.provider]) throw badRequest('Geçersiz model seçimi.');
      if (!isConfigured(p.provider)) throw new HttpError(409, 'AI_NOT_CONFIGURED', `${PROVIDERS[p.provider] ? PROVIDERS[p.provider].label : p.provider} bağlı değil.`);
      primary = modelRef;
    }
    if (!primary) throw new HttpError(409, 'AI_NOT_CONFIGURED', 'AI bağlı değil. Yapay zekâ → Sağlayıcılar bölümünden bir anahtar ekle.');
    guard({ what: what || (TASKS[task] ? TASKS[task].label : 'Yapay zekâ işlemi'), task, ref: primary, estimate: estimateText(primary, String(prompt || '').length), known: Boolean(priceFor(primary)), optional });
    // Yedek: işe atanmış yedek model; yoksa aynı sağlayıcının hafif modeli (ör. Gemini Flash → Flash Lite)
    let fb = a.fallback && a.fallback !== primary ? a.fallback : null;
    if (!fb) {
      const p = parseRef(primary);
      const light = p && RECOMMENDED[p.provider] && RECOMMENDED[p.provider].ceviri;
      if (light && light !== p.id && isConfigured(p.provider)) fb = `${p.provider}:${light}`; // (run'ın modelRef parametresi catalog.modelRef'i gölgeler)
    }
    // Video girdisinde yedek model de Gemini olmalı; değilse yedeğe geçilmez
    const fallback = fb && (!videoUrl || (parseRef(fb) || {}).provider === 'gemini') ? fb : null;
    const args = { task, brandId, prompt, json, temperature, images, videoUrl, effort };
    // Geçici hatada aynı modelle kısa bekleyip en çok iki kez daha dener
    const sc = currentStream();
    const attempt = async ref => {
      for (let i = 0; ; i++) {
        try { return await runOne(ref, args); } catch (err) {
          if (!err.transient || i >= retryDelays.length || (sc.signal && sc.signal.aborted)) throw err;
          await sleep(retryDelays[i]);
          if (sc.onDelta) sc.onDelta(null); // yarım kalan önizleme temizlenir
        }
      }
    };
    // Son çare: sağlayıcının bütün modelleri yoğunken (ör. Gemini 503) bağlı başka bir sağlayıcının o işe önerilen modeli.
    // Model seçimi elle yapıldıysa (modelRef) ya da video girdisi varsa başka sağlayıcıya geçilmez.
    const usedProviders = new Set([primary, fallback].filter(Boolean).map(r => (parseRef(r) || {}).provider));
    const crossPid = !modelRef && !videoUrl ? DEFAULT_ORDER.find(pid => !usedProviders.has(pid) && isConfigured(pid) && RECOMMENDED[pid]) : null;
    const cross = crossPid ? modelRef_(crossPid, RECOMMENDED[crossPid][task] || RECOMMENDED[crossPid].fikir) : null;
    // Aynı sağlayıcının kararlı sürümleri (ör. Gemini 2.5 Flash): kota ya da yoğunluk "-latest" modeline özgüyse bunlar çalışır
    const pp = parseRef(primary) || {};
    const stable = (STABLE_FALLBACKS[pp.provider] || []).map(id => `${pp.provider}:${id}`).filter(r => r !== primary && r !== fallback);
    const chain = [...new Set([fallback, ...stable, cross].filter(Boolean))];
    // Yoğunluk hafızası: az önce yoğun (503/429) ya da hesapta yok (404) diyen model bir süre en sona alınır; istek doğrudan
    // son çalışan modele gider (ücretsiz anahtarlarda her işte dakikalarca beklenmez). Hafızadaki model yine de en sonda denenir.
    // Kontrolde hesapta bulunamayan (kapanmış) yedekler denenmez; ana model her zaman denenir
    const off = new Set(unavailable());
    const order = [primary, ...chain.filter(r => !off.has(r))];
    const seq = [...order.filter(r => !isBusy(r)), ...order.filter(isBusy)];
    let first = null; let last = null;
    for (const ref of seq) {
      if (sc.signal && sc.signal.aborted) break;
      if (first && sc.onDelta) sc.onDelta(null);
      try {
        const r = await (isBusy(ref) ? runOne(ref, args) : attempt(ref));
        busyUntil.delete(ref);
        return Object.assign(r, { fallbackUsed: ref !== primary }, first ? { primaryError: first.message } : {});
      } catch (e) {
        if (e.code === 'AI_CANCELLED') throw e;
        if (e.transient || e.status === 404 || /bulunamadı/.test(e.message)) busyUntil.set(ref, Date.now() + (e.transient ? BUSY_MS : 3600000));
        if (!first) first = e;
        last = e;
        if (!e.retryable) break;
      }
    }
    if (!last) throw cancelled();
    if (last === first) throw first;
    // Hepsi yoğun/kota: sağlayıcının kapasitesi dolu; ne yapılacağı açıkça söylenir (ayrıntı hata günlüğünde)
    const p0 = PROVIDERS[(parseRef(primary) || {}).provider];
    if (first.transient && last.transient) throw Object.assign(last, { message: `${p0 ? p0.label : 'Yapay zekâ'} şu an yanıt veremiyor: denenen ${seq.length} modelin hepsi yoğun ya da dakikalık ücretsiz kota dolu. 1-2 dakika bekleyip tekrar dene.${(String(last.message).match(/\(\d{3} ·[^)]*\)?/) || [''])[0] ? ` ${(String(last.message).match(/\(\d{3} ·[^)]*\)?/) || [''])[0]}` : ''}`.slice(0, 400) });
    throw Object.assign(last, { message: `${first.message} Yedek model de yanıt vermedi.`.slice(0, 300) });
  }

  const live = tracker();
  const tracked = live.track(o => (o && o.task) || 'fikir', run);

  // --- Görsel üretimi (ayrı model listesi; görsel başına ücret) ---
  const imageProviders = ['gemini', 'openai', 'openrouter'];
  const imageCatalog = ref => IMAGE_MODELS.find(m => modelRef(m.provider, m.id) === ref) || null;
  function imageDefault() {
    const saved = settings.get(IMAGE_SETTING);
    const p = saved && parseRef(saved);
    if (p && imageProviders.includes(p.provider) && isConfigured(p.provider)) return saved;
    const pid = imageProviders.find(isConfigured);
    return pid ? modelRef(pid, IMAGE_DEFAULTS[pid]) : null;
  }
  function imageOverview() {
    return {
      configured: imageProviders.some(isConfigured),
      default: imageDefault(),
      aspects: IMAGE_ASPECTS,
      models: IMAGE_MODELS.map(m => { const ref = modelRef(m.provider, m.id); return Object.assign({}, m, { ref, available: isConfigured(m.provider) && !unavailable().includes(ref), unavailable: unavailable().includes(ref), providerLabel: PROVIDERS[m.provider].label }); })
    };
  }
  async function image({ brandId = null, prompt, modelRef: ref = null, aspect = '1:1', refs = [], keepAspect = false }) {
    if (isOff()) guard({});
    checkBudget();
    const chosen = ref || imageDefault();
    if (!chosen) throw new HttpError(409, 'AI_IMAGE_NOT_CONFIGURED', 'Görsel üretimi için Gemini, OpenAI ya da OpenRouter anahtarı gerekli. Yapay zekâ → Sağlayıcılar bölümünden ekle.');
    const p = parseRef(chosen);
    if (!p || !imageProviders.includes(p.provider) || !providers[p.provider] || !providers[p.provider].image) throw badRequest('Bu model görsel üretmiyor; görsel modellerinden birini seç.');
    if (!isConfigured(p.provider)) throw new HttpError(409, 'AI_NOT_CONFIGURED', `${PROVIDERS[p.provider].label} bağlı değil.`);
    if (!IMAGE_ASPECTS[aspect]) throw badRequest('Geçersiz görsel oranı.');
    const cat = imageCatalog(chosen);
    guard({ what: 'Görsel üretimi', task: 'gorsel', ref: chosen, estimate: cat ? cat.perImage : 0 });
    const started = Date.now();
    try {
      const r = await providers[p.provider].image({ model: p.id, prompt, aspect: keepAspect ? null : aspect, refs: cat && cat.refs === false ? [] : refs });
      const cost = typeof r.cost === 'number' ? r.cost : (cat ? cat.perImage : 0);
      record({ ref: chosen, task: 'gorsel', brandId, usage: r.usage || {}, cost });
      return { buffer: r.buffer, mime: r.mime, ref: chosen, label: cat ? cat.label : p.id, cost, ms: Date.now() - started, usedRefs: Boolean(refs.length && (!cat || cat.refs)) };
    } catch (err) {
      record({ ref: chosen, task: 'gorsel', brandId, ok: false, error: err.message });
      throw err;
    }
  }

  // 8.13 Seslendirme: yalnız Gemini (bağlı değilse açık hata; sahte ses üretilmez)
  function speechOverview() {
    return { configured: isConfigured('gemini'), voices: TTS_VOICES, models: TTS_MODELS.map(m => Object.assign({}, m, { ref: modelRef(m.provider, m.id) })), default: modelRef('gemini', TTS_MODELS[0].id) };
  }
  async function speech({ brandId = null, text, voice = 'Kore', modelRef: ref = null }) {
    if (isOff()) guard({});
    checkBudget();
    if (!isConfigured('gemini') || !providers.gemini.speech) throw new HttpError(409, 'AI_TTS_NOT_CONFIGURED', 'Seslendirme için Google Gemini anahtarı gerekli. Yapay zekâ → Sağlayıcılar bölümünden ekle.');
    const chosen = ref || modelRef('gemini', TTS_MODELS[0].id);
    const cat = TTS_MODELS.find(m => modelRef(m.provider, m.id) === chosen);
    if (!cat) throw badRequest('Geçersiz seslendirme modeli.');
    if (!TTS_VOICES[voice]) throw badRequest('Geçersiz ses.');
    // Konuşma ≈ saniyede 25 ses token'ı, 14 karakter
    guard({ what: 'Seslendirme', task: 'seslendirme', ref: chosen, estimate: ((String(text).length / 3.5) * cat.price.input + (String(text).length / 14) * 25 * cat.price.output) / 1e6 });
    const started = Date.now();
    try {
      const r = await providers.gemini.speech({ model: cat.id, text, voice });
      const cost = ((r.usage.input || 0) * cat.price.input + (r.usage.output || 0) * cat.price.output) / 1e6;
      record({ ref: chosen, task: 'seslendirme', brandId, usage: r.usage, cost });
      return Object.assign(r, { ref: chosen, label: cat.label, cost, ms: Date.now() - started });
    } catch (err) {
      record({ ref: chosen, task: 'seslendirme', brandId, ok: false, error: err.message });
      throw err;
    }
  }

  // 8.14 Metinden video (Veo, Gemini anahtarıyla). Bağlı değilse arayüz düğmeyi hiç göstermez.
  const videoCat = ref => VIDEO_MODELS.find(m => modelRef(m.provider, m.id) === ref) || null;
  function videoOverview() {
    return { configured: isConfigured('gemini') && Boolean(providers.gemini.videoStart), aspects: VIDEO_ASPECTS, default: modelRef('gemini', VIDEO_MODELS[0].id),
      models: VIDEO_MODELS.map(m => Object.assign({}, m, { ref: modelRef(m.provider, m.id), cost: m.perSecond * m.seconds })) };
  }
  async function videoStart({ prompt, modelRef: ref = null, aspect = '9:16' }) {
    if (isOff()) guard({});
    checkBudget();
    if (!videoOverview().configured) throw new HttpError(409, 'AI_VIDEO_NOT_CONFIGURED', 'Video üretimi için Google Gemini anahtarı (Veo erişimiyle) gerekli.');
    const chosen = ref || videoOverview().default;
    const cat = videoCat(chosen);
    if (!cat) throw badRequest('Geçersiz video modeli.');
    if (!VIDEO_ASPECTS[aspect]) throw badRequest('Geçersiz video oranı.');
    guard({ what: `${cat.seconds} saniyelik video`, task: 'video', ref: chosen, estimate: cat.perSecond * cat.seconds });
    const r = await providers.gemini.videoStart({ model: cat.id, prompt, aspect });
    return { operation: r.operation, ref: chosen, label: cat.label };
  }
  // Sorgu; bitince video indirilir ve tutar harcamaya yazılır
  async function videoPoll({ operation, ref, brandId = null }) {
    const cat = videoCat(ref);
    const r = await providers.gemini.videoPoll(operation);
    if (!r.done) return { done: false };
    if (r.error) { record({ ref, task: 'video', brandId, ok: false, error: r.error }); return { done: true, error: r.error }; }
    const buffer = await providers.gemini.videoDownload(r.uri);
    const cost = cat ? cat.perSecond * cat.seconds : 0;
    record({ ref, task: 'video', brandId, usage: {}, cost });
    return { done: true, buffer, cost };
  }

  // OpenRouter'ın kendi bakiye bilgisi (yüklenen kredi ve harcanan); anahtar yoksa null
  async function openrouterCredits() {
    const key = getKey('openrouter');
    if (!key) return null;
    try {
      const res = await (fetchImpl || fetch)('https://openrouter.ai/api/v1/credits', { headers: { Authorization: `Bearer ${key}` } });
      if (!res.ok) return { error: `OpenRouter bakiyesi okunamadı (${res.status}).` };
      const d = ((await res.json()) || {}).data || {};
      const total = Number(d.total_credits) || 0; const used = Number(d.total_usage) || 0;
      return { total, used, remaining: Math.max(0, Math.round((total - used) * 10000) / 10000) };
    } catch { return { error: 'OpenRouter\'a ulaşılamadı.' }; }
  }

  const service = {
    // Toplu iş onayı: kuyruğa alırken toplam tahmini tutar (arka plandaki işler ayrıca sorulmaz)
    guardBatch(calls, modelRef = null, task = 'yazim', { what = `${calls} yapay zekâ işlemi (toplu üretim)`, optional = false } = {}) {
      const ref = modelRef || assignment(task).primary;
      guard({ what, task, ref, estimate: calls * estimateText(ref, 8000, 3000), known: Boolean(ref && priceFor(ref)), optional });
    },
    policy,
    isOff,
    policyView: () => Object.assign(policy(), { modes: POLICY_MODES, taskLabels: POLICY_TASKS }),
    // Limitli kullanım aylık sınır olmadan açılamaz; sınır ve politika birlikte kaydedilir
    setPolicy({ mode, background, tasks, monthlyUsd, confirmUsd } = {}) {
      const cur = policy();
      const next = { mode: mode === undefined ? cur.mode : mode, background: background === undefined ? cur.background : background === true, tasks: tasks === undefined ? cur.tasks : tasks };
      if (!Object.hasOwn(POLICY_MODES, String(next.mode))) throw badRequest('Geçersiz yapay zekâ kullanım seçeneği.');
      if (!Array.isArray(next.tasks) || next.tasks.some(t => !Object.hasOwn(POLICY_TASKS, String(t)))) throw badRequest('Geçersiz iş izni.');
      if (next.mode === 'limitli' && !(Number(monthlyUsd === undefined ? budget().monthlyUsd : monthlyUsd) > 0)) throw badRequest('Limitli kullanım için aylık sınır gir (0\'dan büyük olmalı).');
      const old = settings.get(POLICY_SETTING);
      settings.set(POLICY_SETTING, JSON.stringify(next));
      try { if (monthlyUsd !== undefined || confirmUsd !== undefined) service.setBudget({ monthlyUsd, confirmUsd }); } catch (err) { settings.set(POLICY_SETTING, old || ''); throw err; }
      return service.policyView();
    },
    openrouterCredits,
    providers,
    tasks: TASKS,
    speeds: Object.fromEntries(Object.entries(SPEEDS).map(([k, v]) => [k, v.label])),
    // İşin hız ayarı (Hızlı modda kalite için ikinci yazım yapılmaz, eksikler uyarı olarak gösterilir)
    speedOf: task => (TASKS[task] ? assignment(task).speed : 'hizli'),
    videoOverview,
    videoStart,
    videoPoll,
    image: live.track(() => 'gorsel', image),
    imageOverview,
    speech,
    speechOverview,
    setImageDefault(ref) {
      const p = parseRef(ref);
      if (ref && (!p || !imageProviders.includes(p.provider))) throw badRequest('Geçersiz görsel modeli.');
      settings.set(IMAGE_SETTING, ref || '');
      return imageOverview();
    },

    // İstemciye gönderilen özet (eski arayüzle uyumlu alanlar dahil). Anahtarın kendisi asla yok.
    status() {
      const a = assignment('fikir');
      const p = a.primary && parseRef(a.primary);
      const gKey = getKey('gemini');
      return {
        configured: Boolean(a.primary) && !isOff(), // tokensız kullanımda ekranlar yapay zekâ düğmelerini göstermez
        connected: Boolean(a.primary),
        policy: { mode: policy().mode, background: policy().background },
        provider: p ? p.provider : null,
        providerLabel: p ? (PROVIDERS[p.provider] || { label: providers[p.provider].label }).label : null,
        model: p ? labelOf(a.primary) : null,
        keyHint: gKey ? '••••' + gKey.slice(-4) : null,
        source: keySource('gemini'),
        models: GEMINI_TEXT_MODELS,
        budget: budgetStatus()
      };
    },

    // 8.2 / 8.3: erişilemeyen modeller (canlı model listesinde yok ya da denemede "bulunamadı / kapatıldı" yanıtı verdi)
    unavailable,
    async checkModels() {
      const out = { at: now(), providers: {}, missing: [] };
      for (const id of ['anthropic', 'openai', 'gemini']) {
        if (!isConfigured(id) || !providers[id] || !providers[id].listModels) continue;
        try {
          const live = new Set((await providers[id].listModels()).map(m => m.id));
          out.providers[id] = { ok: true, count: live.size };
          // Metin modelleri + generateContent ile çalışan Gemini görsel modelleri (Imagen ve OpenAI görsel modelleri bu listede çıkmaz)
          const check = [...MODELS.filter(m => m.provider === id), ...IMAGE_MODELS.filter(m => m.provider === id && id === 'gemini' && m.refs)];
          check.filter(m => !live.has(m.id)).forEach(m => out.missing.push(modelRef(id, m.id)));
        } catch (err) { out.providers[id] = { ok: false, error: err.message }; }
      }
      const keep = unavailable().filter(r => !Object.keys(out.providers).includes((parseRef(r) || {}).provider));
      settings.set(UNAVAILABLE, JSON.stringify([...new Set([...keep, ...out.missing])]));
      return Object.assign(out, { unavailable: unavailable() });
    },
    // Günde bir kez (açılışta) model listesi kontrolü: ücretsizdir (yalnız liste çekilir, üretim yapılmaz); kapanan
    // modeller "erişilemez" işaretlenir ve yedek zincirinde atlanır
    async dailyModelCheck() {
      if (isOff()) return null;
      const last = Date.parse(settings.get('ai.lastModelCheck') || '') || 0;
      if (Date.now() - last < 24 * 3600 * 1000) return null;
      if (!['anthropic', 'openai', 'gemini'].some(isConfigured)) return null;
      settings.set('ai.lastModelCheck', now());
      return service.checkModels();
    },
    async smokeTest() {
      const refs = Object.keys(TASKS).map(t => assignment(t).primary).filter(Boolean);
      guard({ what: `${refs.length} model denemesi`, ref: refs[0] || null, estimate: refs.reduce((n, r) => n + estimateText(r, 60, 20), 0), known: refs.every(r => priceFor(r)) });
      const rows = [];
      const bad = new Set(unavailable());
      for (const [task, t] of Object.entries(TASKS)) {
        const a = assignment(task);
        if (!a.primary) { rows.push({ task, taskLabel: t.label, ok: false, error: 'Model atanmamış.' }); continue; }
        try {
          const r = await runOne(a.primary, { task, brandId: null, prompt: 'Bağlantı denemesi. Yalnızca "tamam" yaz.', json: false, temperature: 0 });
          bad.delete(a.primary);
          rows.push({ task, taskLabel: t.label, ref: a.primary, label: labelOf(a.primary), ok: true, ms: r.ms, cost: r.cost });
        } catch (err) {
          if (/bulunamadı|no longer available|not found/i.test(err.message)) bad.add(a.primary);
          rows.push({ task, taskLabel: t.label, ref: a.primary, label: labelOf(a.primary), ok: false, error: err.message });
        }
      }
      settings.set(UNAVAILABLE, JSON.stringify([...bad]));
      return { at: now(), rows, unavailable: [...bad] };
    },

    overview() {
      const list = Object.entries(PROVIDERS).map(([id, p]) => {
        const key = getKey(id);
        return { id, label: p.label, note: p.note, keyUrl: p.keyUrl, keyPlaceholder: p.keyPlaceholder, configured: Boolean(key), source: keySource(id), keyHint: key ? '••••' + key.slice(-4) : null };
      });
      // Testlerdeki sahte sağlayıcı "bağlı" görünür (arayüz testleri gerçek anahtar olmadan çalışsın)
      if (providers.fake) list.push({ id: 'fake', label: providers.fake.label, note: '', keyUrl: '', keyPlaceholder: '', configured: true, source: 'test', keyHint: null, test: true });
      return {
        providers: list,
        models: MODELS.map(m => {
          const ref = modelRef(m.provider, m.id);
          return Object.assign({}, m, { ref, price: priceFor(ref) || m.price, available: isConfigured(m.provider), unavailable: unavailable().includes(ref) });
        }),
        speeds: Object.fromEntries(Object.entries(SPEEDS).map(([k, v]) => [k, v.label])),
        tasks: Object.entries(TASKS).map(([id, t]) => Object.assign({ id }, t, assignment(id), { primaryLabel: assignment(id).primary ? labelOf(assignment(id).primary) : null, primaryUnavailable: unavailable().includes(assignment(id).primary), primaryPrice: assignment(id).primary ? priceFor(assignment(id).primary) : null })),
        budget: budgetStatus(),
        policy: service.policyView(),
        priceOverrides: priceOverrides()
      };
    },

    setApiKey(id, key) {
      if (!PROVIDERS[id]) throw badRequest('Geçersiz sağlayıcı.');
      settings.set(keySetting(id), key);
    },
    clearApiKey(id) {
      if (!PROVIDERS[id]) throw badRequest('Geçersiz sağlayıcı.');
      settings.remove(keySetting(id));
    },

    // Anahtarı doğrular ve modelleri listeler (OpenRouter'da fiyatlarla)
    async listModels(id) {
      if (!providers[id]) throw badRequest('Geçersiz sağlayıcı.');
      const list = await providers[id].listModels();
      liveModels[id] = list;
      return list.map(m => Object.assign({}, m, { ref: modelRef(id, m.id), price: priceFor(modelRef(id, m.id)) || m.price || null }));
    },

    setTasks(input) {
      const current = storedTasks();
      for (const [task, v] of Object.entries(input || {})) {
        if (!TASKS[task]) throw badRequest('Geçersiz iş: ' + task);
        const primary = v && v.primary ? String(v.primary) : '';
        const fallback = v && v.fallback ? String(v.fallback) : '';
        if (primary && !parseRef(primary)) throw badRequest('Geçersiz model seçimi.');
        if (fallback && !parseRef(fallback)) throw badRequest('Geçersiz yedek model seçimi.');
        const speed = v && v.speed != null ? String(v.speed) : (current[task] && current[task].speed) || 'hizli';
        if (!SPEEDS[speed]) throw badRequest('Geçersiz hız seçimi.');
        current[task] = { primary, fallback, speed };
      }
      settings.set(TASKS_SETTING, JSON.stringify(current));
    },

    setBudget({ monthlyUsd, warnPercent, confirmUsd }) {
      const b = budget();
      if (confirmUsd !== undefined) {
        const c = Number(confirmUsd);
        if (!Number.isFinite(c) || c < 0 || c > 1000) throw badRequest('İşlem başına onay sınırı 0 ile 1000 $ arasında olmalı (0 = sorma).');
        b.confirmUsd = Math.round(c * 1000) / 1000;
      }
      if (monthlyUsd !== undefined) {
        const v = Number(monthlyUsd);
        if (!Number.isFinite(v) || v < 0 || v > 100000) throw badRequest('Aylık sınır 0 ile 100000 $ arasında olmalı (0 = sınırsız).');
        if (v === 0 && settings.get(POLICY_SETTING) && policy().mode === 'limitli') throw badRequest('Limitli kullanımda aylık sınır 0 olamaz. Önce Kullanım izni bölümünden seçeneği değiştir.');
        b.monthlyUsd = Math.round(v * 100) / 100;
      }
      if (warnPercent !== undefined) {
        const w = Number(warnPercent);
        if (!Number.isInteger(w) || w < 10 || w > 100) throw badRequest('Uyarı eşiği 10 ile 100 arasında olmalı.');
        b.warnPercent = w;
      }
      settings.set(BUDGET_SETTING, JSON.stringify(b));
      return budgetStatus();
    },

    setPrice(ref, price) {
      if (!parseRef(ref)) throw badRequest('Geçersiz model.');
      const all = priceOverrides();
      if (!price) delete all[ref];
      else {
        const input = Number(price.input);
        const output = Number(price.output);
        if (!Number.isFinite(input) || !Number.isFinite(output) || input < 0 || output < 0 || input > 1000 || output > 1000) throw badRequest('Fiyat 0 ile 1000 $ arasında olmalı.');
        all[ref] = { input, output };
      }
      settings.set(PRICES_SETTING, JSON.stringify(all));
    },

    // Bu ayın (veya verilen ayın) harcama dökümü
    usage(month) {
      const start = month ? new Date(`${month}-01T00:00:00`) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
      if (Number.isNaN(start.getTime())) throw badRequest('Geçersiz ay.');
      const from = start.toISOString();
      const to = new Date(start.getFullYear(), start.getMonth() + 1, 1).toISOString();
      const q = (group, label) => db.prepare(`SELECT ${group} AS k, ${label} SUM(cost_usd) AS cost, SUM(input_tokens) AS input, SUM(output_tokens) AS output, COUNT(*) AS calls, SUM(ok = 0) AS failed
        FROM ai_usage u ${group.includes('b.') ? 'LEFT JOIN brands b ON b.id = u.brand_id' : ''} WHERE u.created_at >= ? AND u.created_at < ? GROUP BY k ORDER BY cost DESC`).all(from, to);
      const total = db.prepare('SELECT COALESCE(SUM(cost_usd), 0) AS cost, COUNT(*) AS calls, COALESCE(SUM(ok = 0), 0) AS failed FROM ai_usage WHERE created_at >= ? AND created_at < ?').get(from, to);
      return {
        month: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`,
        total,
        byBrand: q("COALESCE(b.name, 'Markasız')", ''),
        byTask: q('u.task', '').map(r => Object.assign(r, { label: (TASKS[r.k] && TASKS[r.k].label) || (r.k === 'karsilastirma' ? 'Model karşılaştırma' : r.k === 'gorsel' ? 'Görsel üretimi' : r.k === 'seslendirme' ? 'Seslendirme' : r.k === 'video' ? 'Video üretimi' : r.k) })),
        byModel: q("u.provider || ':' || u.model", '').map(r => Object.assign(r, { label: labelOf(r.k) })),
        budget: budgetStatus()
      };
    },

    recentUsage({ brandId = null, limit = 25 } = {}) {
      const n = Math.min(60, Math.max(1, Number(limit) || 25));
      const rows = brandId
        ? db.prepare('SELECT u.id, u.created_at AS createdAt, u.provider, u.model, u.task, u.brand_id AS brandId, b.name AS brandName, u.cost_usd AS costUsd, u.ok, u.error, u.ref FROM ai_usage u LEFT JOIN brands b ON b.id = u.brand_id WHERE u.brand_id = ? ORDER BY u.created_at DESC LIMIT ?').all(String(brandId), n)
        : db.prepare('SELECT u.id, u.created_at AS createdAt, u.provider, u.model, u.task, u.brand_id AS brandId, b.name AS brandName, u.cost_usd AS costUsd, u.ok, u.error, u.ref FROM ai_usage u LEFT JOIN brands b ON b.id = u.brand_id ORDER BY u.created_at DESC LIMIT ?').all(n);
      return rows.map(r => Object.assign(r, {
        ok: Boolean(r.ok),
        modelLabel: labelOf(`${r.provider}:${r.model}`),
        taskLabel: (TASKS[r.task] && TASKS[r.task].label) || (r.task === 'gorsel' ? 'Görsel üretimi' : r.task === 'seslendirme' ? 'Seslendirme' : r.task === 'video' ? 'Video üretimi' : r.task)
      }));
    },

    run: tracked,
    running: live.list,
    runOne: async (ref, opts) => {
      if (isOff()) guard({});
      checkBudget();
      guard({ what: opts.what || 'Yapay zekâ işlemi', task: opts.task, ref, estimate: estimateText(ref, String(opts.prompt || '').length), known: Boolean(priceFor(ref)) });
      return runOne(ref, opts);
    },
    // Aynı isteğin birden çok modele gönderilmesi: izin hepsi için bir kez ve kayıt açılmadan istenir
    guardCompare(refs, prompt) {
      if (isOff()) guard({});
      checkBudget();
      const unknown = refs.find(r => !priceFor(r) && (parseRef(r) || {}).provider !== 'fake');
      guard({ what: `Model karşılaştırma (${refs.map(labelOf).join(', ')})`, task: 'karsilastirma', ref: unknown || refs[0], estimate: refs.reduce((n, r) => n + estimateText(r, String(prompt || '').length), 0), known: refs.every(r => priceFor(r)) });
    },
    labelOf,
    priceFor,

    // Eski arayüz (asistan): generate(prompt, { json, temperature, task, brandId }) → yalnızca çıktı
    async generate(prompt, opts = {}) {
      const r = await tracked(Object.assign({ prompt }, opts));
      return r.output;
    }
  };
  return service;
}
