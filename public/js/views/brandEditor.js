// Marka kimliğinin tek düzenleme sayfası (O4.5): profil, web sitesi ve Drive, logo, renk, font ve canlı önizleme aynı sayfada.
// Marka dosyasındaki kartların Düzenle düğmeleri buraya gelir (#/m/<id>/kimlik/profil, görsel bölüm için /kimlik/gorsel).
// Yeni marka oluştururken yalnız profil bölümü gösterilir. Kütüphane: views/library.js
import { api } from '../api.js';
import { aiModels, modelSelect, busyTimer, aiNote } from '../aiPicker.js';
import { esc, icon, toast, loadFonts, pageHead, skeletonPage, openModal, suggest, fontPickerHtml } from '../ui.js';
import { state, refreshBrands, go } from '../app.js';
import { identityHead, bindIdentityActions } from './identity.js';
import { dominantColors } from '../colors.js';

const LONG_FIELDS = new Set(['description', 'audience', 'character', 'tone', 'goals', 'competitors']);
const PLACEHOLDERS = {
  name: 'Ör. Ders Arası Kahve',
  sector: 'Ör. Kafe / kahve zinciri',
  description: 'Marka ne yapar, neyi farklı yapar?',
  audience: 'Kimlere sesleniyoruz? Yaş, ilgi alanı, ihtiyaçlar…',
  character: 'Marka bir insan olsaydı nasıl biri olurdu?',
  tone: 'Samimi mi, kurumsal mı? Esprili mi, ciddi mi? Hitap: sen/siz?',
  goals: 'Bilinirlik, satış, topluluk… İçeriklerden ne bekliyoruz?',
  competitors: 'Rakipler ve ilham alınan markalar',
  slogan: 'Ör. Her yudum bir mola'
};
const EMPTY_BRAND = { name: '', sector: '', description: '', audience: '', character: '', tone: '', goals: '', competitors: '', slogan: '', driveFolder: '', colors: { primary: '#5b55e6', secondary: [], backgrounds: ['#ffffff'], heading: '#1b1f3b', body: '#3a3f63' }, fonts: { heading: 'Plus Jakarta Sans', body: 'Inter' } };
const MAX_COLORS = 6;

export async function renderBrandEditor(view, brandId, initialTab) {
  const isNew = brandId === 'yeni';
  let brand;
  let logoUrl = null;
  let driveOk = false;
  if (isNew) {
    brand = JSON.parse(JSON.stringify(EMPTY_BRAND));
    driveOk = (await api.settings()).drive.configured;
  } else {
    view.innerHTML = skeletonPage({ cards: 2, height: 420 });
    const [{ brand: b }, { assets }, settings] = await Promise.all([api.brand(brandId), api.assets(brandId, 'logo'), api.settings()]);
    brand = b;
    brand.driveFolder = b.driveFolderUrl || '';
    logoUrl = assets[0] ? assets[0].url : null;
    driveOk = settings.drive.configured;
  }
  const draft = JSON.parse(JSON.stringify(brand));
  let tab = isNew ? 'profil' : initialTab;
  let dirty = false;

  function shell() {
    view.innerHTML = isNew
      ? `${pageHead({ title: 'Yeni marka', desc: 'Kimliği bir kez tanımla; bütün üretimler buna göre yapılsın.' })}<div id="tab-body"></div>`
      : `${identityHead(brand, String(tab).startsWith('gorsel') ? 'gorsel' : 'profil', `${esc(brand.name)} kimliğini tek sayfada düzenle: profil, web sitesi ve Drive, logo, renk ve font. Kaydedince bütün üretimlere girer. <a href="#/m/${esc(brand.id)}/kimlik">Marka dosyasına dön</a>`)}<div id="tab-body"></div>`;
    if (!isNew) bindIdentityActions(view, brand);
    renderTab();
  }

  function renderTab() {
    const body = view.querySelector('#tab-body');
    body.innerHTML = `
      <div class="editor">
        <div>
          <div class="card" id="ed-profil">${isNew ? '' : '<h2 class="card-title mb-3">Profil</h2>'}${profileForm()}</div>
          ${isNew ? '' : `<div class="card mt-4" id="ed-gorsel"><h2 class="card-title mb-3">Logo, renk ve font</h2>${visualForm()}</div>`}
          <div class="card save-bar">
            <span class="small muted" id="dirty-note">${dirty ? 'Kaydedilmemiş değişiklikler var' : (isNew ? 'Marka adı zorunlu; diğer alanları sonra da doldurabilirsin.' : 'Tüm değişiklikler kayıtlı')}</span>
            <button class="btn btn-primary" data-action="save">${isNew ? 'Markayı oluştur' : 'Kaydet'}</button>
          </div>
        </div>
        <aside class="preview">${previewCard()}</aside>
      </div>`;
    loadFonts([draft.fonts.heading, draft.fonts.body]);
    // Görsel bölümünden gelindiyse (ör. Logo, renk ve font kartının Düzenle'si) o bölüme kaydır
    if (tab === 'gorsel' && !isNew) { const g = view.querySelector('#ed-gorsel'); if (g && g.scrollIntoView) g.scrollIntoView({ block: 'start' }); tab = 'gorsel-shown'; }
  }

  function profileForm() {
    const fields = state.meta.profileFields;
    return `<div class="ai-fill mb-4"><div><b>Metinden doldur</b><div class="small muted">Instagram biyografisini ya da bir tanıtım metnini yapıştır; boş alanlar taslak olarak dolsun, sen kontrol edip kaydet. Web sitesi için aşağıdaki Web sitesi alanı yeterli.</div></div>
      <button type="button" class="btn" data-action="ai-fill">${icon('sparkle')}AI ile doldur</button></div>
      <div class="form-grid">${Object.entries(fields).map(([key, f]) => `
      <div class="field ${LONG_FIELDS.has(key) ? 'full' : ''}">
        <label for="f-${key}">${esc(f.label)}${f.required ? ' *' : ''}</label>
        ${LONG_FIELDS.has(key)
          ? `<textarea class="textarea" id="f-${key}" data-field="${key}" maxlength="${f.max}" placeholder="${esc(PLACEHOLDERS[key] || '')}">${esc(draft[key])}</textarea>`
          : `<input class="input" id="f-${key}" data-field="${key}" maxlength="${f.max}" value="${esc(draft[key])}" placeholder="${esc(PLACEHOLDERS[key] || '')}" ${f.required ? 'required' : ''}>`}
        ${suggest('f-' + key, (state.meta.choices || {})[key])}
      </div>`).join('')}
      ${isNew ? '' : `<div class="field full">
        <label for="f-website">Web sitesi</label>
        <div class="drive-row"><input class="input" id="f-website" type="url" inputmode="url" data-website value="${esc(draft.website || '')}" maxlength="300" placeholder="ornek.com" autocomplete="off" spellcheck="false">
          <button type="button" class="btn" data-action="site-read" ${brand.website ? '' : 'disabled'} title="Siteyi yeniden oku: yeni bilgi kartları ve fikirler eklenir, dolu alanlara dokunulmaz">${icon('download')}Siteyi yeniden oku</button></div>
        <span class="hint">Kaydedince site okunur: iletişim, ürün/hizmet ve hikâye bilgi kartlara, boş profil alanlarına ve siteye dayanan içerik fikirleri havuza eklenir. Post, fikir ve açıklama yazılırken bu bilgilere sadık kalınır.</span>
      </div>`}
      <div class="field full">
        <label for="f-drive">Google Drive klasörü</label>
        <div class="drive-row">
          <input class="input" id="f-drive" type="text" data-drive value="${esc(draft.driveFolder)}" placeholder="https://drive.google.com/drive/folders/…" autocomplete="off" spellcheck="false">
          <button type="button" class="btn" data-action="drive-paste" title="Panodaki linki kutuya yapıştırır">Yapıştır</button>
          ${isNew ? '' : `<button type="button" class="btn" data-action="drive-test" ${driveOk && brand.driveFolderId ? '' : 'disabled'}>Bağlantıyı test et</button>`}
        </div>
        <span class="hint">Bu markanın dosyaları bu klasöre gönderilir. Drive'da klasörü aç, adres çubuğundaki linki kopyalayıp buraya yapıştır. İsteğe bağlı.</span>
        ${driveOk ? '' : `<div class="notice notice-warn mt-2"><div><strong>Google Drive henüz bağlı değil.</strong> Klasör linki tek başına yetmez: uygulamanın Drive'a dosya gönderebilmesi için bir kez <b>Ayarlar → Google Drive</b> bölümündeki kısa kodu kendi Google hesabında yayınlayıp çıkan adresi oraya yapıştırman gerekir (yaklaşık 3 dakika). Sonra bu klasör linki çalışır.</div><a class="btn btn-sm" href="#/ayarlar">Drive bağlantısını kur</a></div>`}
      </div></div>`;
  }

  const colorInput = (path, value, label) => `
    <div class="field"><label>${label}</label>
      <div class="color-field"><input type="color" data-color="${path}" value="${esc(value || '#ffffff')}" aria-label="${label}">
      <input class="input" data-hex="${path}" value="${esc(value)}" maxlength="7" placeholder="#RRGGBB"></div></div>`;

  const colorList = (key, label, hint) => `
    <div class="field full"><label>${label}</label>
      <div class="color-list">
        ${draft.colors[key].map((c, i) => `<span class="color-chip"><input type="color" data-list="${key}" data-index="${i}" value="${esc(c)}" aria-label="${label} ${i + 1}"><span class="small">${esc(c)}</span><button type="button" data-remove-color="${key}" data-index="${i}" aria-label="Kaldır">✕</button></span>`).join('')}
        ${draft.colors[key].length < MAX_COLORS ? `<button type="button" class="btn btn-sm" data-add-color="${key}">${icon('plus')}Renk ekle</button>` : ''}
      </div><span class="hint">${hint}</span></div>`;

  const fontSelect = (key, label) => `
    <div class="field"><label for="font-${key}">${label}</label>${fontPickerHtml({ id: `font-${key}`, value: draft.fonts[key], fonts: state.meta.fonts, allowEmpty: true, attr: `data-font="${key}"` })}</div>`;

  async function logoColorSuggest(btn) {
    const box = view.querySelector('[data-logo-cols]');
    try {
      btn.disabled = true;
      const cols = await dominantColors(logoUrl, { n: 6, skipWhite: true });
      if (box) box.innerHTML = cols.length ? cols.map(c => `<button type="button" class="swatch-btn" style="background:${esc(c)}" data-logo-col="${esc(c)}" title="${esc(c)} · marka renklerine ekle" aria-label="${esc(c)} rengini ekle"></button>`).join('') : '<span class="xsmall muted">Logoda belirgin bir renk bulunamadı.</span>';
    } catch { toast('Logonun renkleri okunamadı.', 'error'); } finally { btn.disabled = false; }
  }

  function visualForm() {
    return `
      <div class="form-grid">
        <div class="field full"><span class="field-label">Logo</span><div class="row">${logoUrl ? `<img class="ds-logo" src="${esc(logoUrl)}" alt="Mevcut logo">` : '<span class="small muted">Henüz logo yok.</span>'}
          <label class="btn btn-sm">${icon('upload')}${logoUrl ? 'Yeni logo yükle' : 'Logo yükle'}<input type="file" class="sr-only" data-upload-logo accept="image/png,image/jpeg,image/webp,image/gif"></label></div>
          <span class="hint">Yüklenen logo kütüphaneye gider ve hemen kullanılır.</span></div>
        ${colorInput('primary', draft.colors.primary, 'Ana renk')}
        <div class="field pal-ai"><label>Renk paleti</label>
          <button type="button" class="btn btn-sm" data-action="palette-ai">${icon('sparkle')}AI ile palet öner</button>
          ${logoUrl ? `<button type="button" class="btn btn-sm" data-action="logo-colors">${icon('palette')}Logodan renk öner</button><span class="swatch-row" data-logo-cols></span>` : ''}
          <span class="hint">Elindeki renk(ler) sabit kalır; AI ana, ikincil, vurgu ve zemin olarak 4 ana rengi tamamlar, yazı renklerini okunaklı seçer.</span></div>
        ${colorList('secondary', 'İkincil renkler', `En fazla ${MAX_COLORS} renk.`)}
        ${colorList('backgrounds', 'Arka plan renkleri', 'Tasarımlarda zemin olarak kullanılır; ilki varsayılan zemindir.')}
        ${colorInput('heading', draft.colors.heading, 'Başlık yazı rengi')}
        ${colorInput('body', draft.colors.body, 'Gövde yazı rengi')}
        ${fontSelect('heading', 'Başlık fontu')}
        ${fontSelect('body', 'Gövde fontu')}
      </div>
      <p class="small muted mt-4">Maskot, sticker ve diğer görselleri <b>Kütüphane</b> sayfasından yükleyebilirsin.</p>`;
  }

  function previewCard() {
    const c = draft.colors;
    const bg = c.backgrounds[0] || '#ffffff';
    const bars = [c.primary, ...c.secondary].filter(Boolean).slice(0, 5);
    return `
      <div class="card">
        <div class="card-head"><h3>Canlı önizleme</h3><span class="small muted">Instagram post</span></div>
        <div class="post-preview" style="background:${esc(bg)}">
          <div class="row-between">
            ${logoUrl ? `<img class="pp-logo" src="${esc(logoUrl)}" alt="">` : `<div class="avatar" style="background:${esc(c.primary || '#5b55e6')}">${esc((draft.name || '?').charAt(0).toLocaleUpperCase('tr-TR'))}</div>`}
            <span class="small" style="color:${esc(c.body || '#3a3f63')};font-family:'${esc(draft.fonts.body)}',sans-serif;font-weight:700">${esc(draft.name || 'Marka adı')}</span>
          </div>
          <div class="pp-title" style="color:${esc(c.heading || '#1b1f3b')};font-family:'${esc(draft.fonts.heading)}',sans-serif">${esc(draft.slogan || 'Başlık burada görünür')}</div>
          <div class="pp-body" style="color:${esc(c.body || '#3a3f63')};font-family:'${esc(draft.fonts.body)}',sans-serif">${esc((draft.description || 'Gövde metni marka fontu ve rengiyle böyle görünür.').slice(0, 140))}</div>
          <div class="pp-bar">${bars.map(b => `<span style="background:${esc(b)}"></span>`).join('')}</div>
        </div>
      </div>`;
  }

  function markDirty() {
    dirty = true;
    const note = view.querySelector('#dirty-note');
    if (note) note.textContent = 'Kaydedilmemiş değişiklikler var';
    const pv = view.querySelector('.preview');
    if (pv) { pv.innerHTML = previewCard(); loadFonts([draft.fonts.heading, draft.fonts.body]); }
  }

  async function save(btn) {
    const payload = Object.assign({}, draft);
    delete payload.id; delete payload.createdAt; delete payload.updatedAt; delete payload.driveFolderId; delete payload.driveFolderUrl;
    btn.disabled = true;
    try {
      if (isNew) {
        const { brand: created } = await api.createBrand(payload);
        await refreshBrands();
        toast('Marka oluşturuldu.', 'success');
        go('#/m/' + created.id + '/kur');
        return;
      }
      const siteChanged = String(draft.website || '').trim() && String(draft.website || '').trim() !== String(brand.website || '');
      const { brand: saved } = await api.updateBrand(brand.id, payload);
      Object.assign(brand, saved, { driveFolder: saved.driveFolderUrl || '' });
      Object.assign(draft, { driveFolder: brand.driveFolder });
      dirty = false;
      await refreshBrands();
      toast('Marka kimliği kaydedildi.', 'success');
      shell();
      // Yeni ya da değişen web sitesi: okunur, bilgiler ve fikirler eklenir (yapay zekâ kısmı arka planda)
      if (siteChanged) readSite();
    } catch (err) {
      toast(err.message, 'error');
    } finally { btn.disabled = false; }
  }

  // Yapıştırılan metinden kimlik taslağı: varsayılan olarak yalnızca boş alanlar doldurulur; kaydetmek kullanıcıya kalır
  async function aiFill() {
    let models;
    try { models = await aiModels(); } catch (err) { return toast(err.message, 'error'); }
    if (!models.ov.providers.some(p => p.configured)) return toast('Önce Yapay zekâ → Sağlayıcılar bölümünden bir AI bağla.', 'error');
    openModal({
      title: 'Kimliği AI ile doldur', submitLabel: 'Taslağı çıkar',
      body: `<div class="field"><label for="af-text">Metin *</label><textarea class="textarea" id="af-text" name="text" rows="8" maxlength="20000" required placeholder="Instagram biyografisi, menü açıklaması, tanıtım metni…"></textarea><span class="hint">Web sitesi için aşağıdaki "Web sitesi" alanını kullan: kaydedince site okunur.</span></div>
        <div class="form-grid mt-3"><div class="field"><label for="af-model">Model</label>${modelSelect(models, 'yazim', { id: 'af-model' })}</div>
        <label class="check"><input type="checkbox" name="onlyEmpty" checked> Yalnızca boş alanları doldur</label></div>
        <p class="xsmall muted mt-2">Metinde olmayan bilgi uydurulmaz; o alanlar boş kalır. Renk ve font yalnızca metinde açıkça geçiyorsa alınır.</p>`,
      onSubmit: async (fd, form) => {
        const r = await busyTimer(form.querySelector('[type=submit]'), () => api.identityDraft({ text: fd.get('text'), model: form.querySelector('#af-model').value || null, brandId: isNew ? null : brand.id }), 'Çıkarıyor');
        const onlyEmpty = fd.get('onlyEmpty') === 'on';
        const filled = [];
        for (const [k, v] of Object.entries(r.profile)) if (v && (!onlyEmpty || !String(draft[k] || '').trim())) { draft[k] = v; filled.push(k); }
        if (r.colors.primary && (!onlyEmpty || !draft.colors.primary)) { draft.colors.primary = r.colors.primary; filled.push('renk'); }
        if (r.colors.secondary && (!onlyEmpty || !draft.colors.secondary.length)) { draft.colors.secondary = r.colors.secondary; filled.push('renkler'); }
        for (const k of ['heading', 'body']) if (r.fonts[k] && (!onlyEmpty || !draft.fonts[k])) { draft.fonts[k] = r.fonts[k]; filled.push('font'); }
        if (r.site && !isNew && !String(draft.website || '').trim()) { draft.website = r.site.url; markDirty(); }
        const siteNote = r.site ? ` ${r.site.pages.length} sayfa okundu.` : '';
        if (!filled.length) return toast(`Doldurulacak yeni bilgi bulunamadı.${siteNote}${r.notes ? ' ' + r.notes : ''}`, 'info', 6000);
        markDirty();
        renderTab();
        filled.forEach(k => { const el = view.querySelector(`#f-${k}`); if (el) el.classList.add('ai-filled'); });
        toast(`${filled.length} alan dolduruldu (${aiNote(r.ai)}).${siteNote} Kontrol edip Kaydet'e bas.${r.notes ? ' Not: ' + r.notes : ''}`, 'success', 8000);
      }
    });
  }

  // AI palet önerisi: kişinin renkleri (ana + ikincil, en az 1) sabit; seçilen palet forma uygulanır, Kaydet'e basılınca kalıcı olur
  async function paletteAi(btn) {
    const mine = [draft.colors.primary, ...draft.colors.secondary].filter(c => /^#[0-9a-fA-F]{6}$/.test(c || ''));
    if (!mine.length) return toast('Önce en az 1 renk gir (ör. logodaki ana renk); palet onun etrafında kurulur.', 'error');
    let r;
    try {
      r = await busyTimer(btn, () => api.paletteSuggest({ colors: mine.slice(0, 3), brandId: isNew ? null : brand.id, brand: { name: draft.name, sector: draft.sector, character: draft.character, audience: draft.audience } }), 'Öneriyor');
    } catch (err) { return toast(err.message, 'error', 8000); }
    const sw = (c, role) => `<span class="pal-sw" style="background:${esc(c.hex)}" title="${esc(role)}: ${esc(c.name || '')} ${esc(c.hex)}"><small>${esc(role)}</small></span>`;
    openModal({
      title: 'Palet önerileri', submitLabel: 'Seçili paleti uygula',
      body: `<p class="small muted">Senin rengin${r.fixed.length > 1 ? 'lerin' : ''} (${r.fixed.map(esc).join(', ')}) her palette aynen duruyor. Birini seç; forma uygulanır, beğenirsen Kaydet'e bas.</p>
        <div class="pal-list">${r.palettes.map((p, i) => `<label class="pal-opt"><input type="radio" name="pal" value="${i}" ${i === 0 ? 'checked' : ''}>
          <span class="pal-body"><b>${esc(p.name)}</b>
            <span class="pal-row">${sw(p.primary, 'Ana')}${sw(p.secondary, 'İkincil')}${sw(p.accent, 'Vurgu')}${sw(p.background, 'Zemin')}</span>
            <span class="pal-sample" style="background:${esc(p.background.hex)}"><b style="color:${esc(p.heading)}">Başlık örneği</b> <span style="color:${esc(p.body)}">gövde metni</span> <i style="background:${esc(p.accent.hex)}"></i></span>
            ${p.why ? `<span class="xsmall muted">${esc(p.why)}</span>` : ''}</span></label>`).join('')}</div>
        <p class="xsmall muted mt-2">${esc(aiNote(r.ai))}</p>`,
      onSubmit: async fd => {
        const p = r.palettes[Number(fd.get('pal')) || 0];
        draft.colors.primary = p.primary.hex;
        draft.colors.secondary = [p.secondary.hex, p.accent.hex, ...draft.colors.secondary.filter(c => ![p.primary.hex, p.secondary.hex, p.accent.hex].includes(c))].slice(0, MAX_COLORS);
        draft.colors.backgrounds = [p.background.hex, ...draft.colors.backgrounds.filter(c => c !== p.background.hex)].slice(0, MAX_COLORS);
        draft.colors.heading = p.heading; draft.colors.body = p.body;
        markDirty(); renderTab();
        toast(`"${p.name}" uygulandı. Beğendiysen Kaydet'e bas.`, 'success', 6000);
      }
    });
  }

  async function readSite(btn = null) {
    if (!brand.website) return;
    const b0 = btn || view.querySelector('[data-action="site-read"]');
    try {
      const r = await busyTimer(b0, () => api.onboardSite(brand.id, { url: brand.website }), 'Siteyi okuyor');
      toast(`${r.found.join(' · ')}${r.aiStarted ? ' · Yapay zekâ arka planda bilgi kartları, boş alanlar ve içerik fikirleri çıkarıyor (Marka dosyasında görünür).' : ' · Yapay zekâ bağlı olmadığı için yalnız iletişim bilgileri alındı.'}`, 'success', 9000);
    } catch (err) { toast(`Web sitesi okunamadı: ${err.message}`, 'error', 8000); }
  }

  view.oninput = e => {
    const t = e.target;
    if (t.dataset.field) { draft[t.dataset.field] = t.value; markDirty(); }
    else if (t.dataset.drive !== undefined) { draft.driveFolder = t.value; markDirty(); }
    else if (t.dataset.website !== undefined) { draft.website = t.value; markDirty(); }
    else if (t.dataset.color) {
      draft.colors[t.dataset.color] = t.value;
      const hex = view.querySelector(`[data-hex="${t.dataset.color}"]`);
      if (hex) hex.value = t.value;
      markDirty();
    } else if (t.dataset.hex && /^#[0-9a-fA-F]{6}$/.test(t.value)) {
      draft.colors[t.dataset.hex] = t.value.toLowerCase();
      const picker = view.querySelector(`[data-color="${t.dataset.hex}"]`);
      if (picker) picker.value = t.value;
      markDirty();
    } else if (t.dataset.list) {
      draft.colors[t.dataset.list][Number(t.dataset.index)] = t.value;
      t.nextElementSibling.textContent = t.value;
      markDirty();
    }
  };

  view.onchange = async e => {
    const t = e.target;
    if (t.dataset.uploadLogo !== undefined && t.files && t.files[0]) {
      try {
        const f = t.files[0];
        const r = await api.uploadAsset(brand.id, f, 'logo', f.name.replace(/\.[^.]+$/, '').slice(0, 80));
        logoUrl = (r.asset && r.asset.url) || logoUrl;
        toast('Logo yüklendi.', 'success');
        renderTab();
        await refreshBrands();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (t.dataset.font !== undefined && t.dataset.font) { draft.fonts[t.dataset.font] = t.value; markDirty(); }
    if (t.dataset.hex && t.value === '') { draft.colors[t.dataset.hex] = ''; markDirty(); }
  };

  view.onclick = async e => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.action === 'save') save(t);
    else if (t.dataset.action === 'drive-paste') {
      // Klavye kısayolu bir eklentiye ya da sisteme takılırsa: panodaki link düğmeyle alınır
      try {
        const v = String(await navigator.clipboard.readText() || '').trim();
        if (!v) return toast('Pano boş. Drive\'da klasörün adres çubuğundaki linki kopyala.', 'error');
        const inp = view.querySelector('#f-drive'); inp.value = v; draft.driveFolder = v; markDirty();
        if (!/drive\.google\.com|^[A-Za-z0-9_-]{10,}$/.test(v)) toast('Yapıştırılan metin Drive klasör linkine benzemiyor; kontrol et.', 'info', 5000);
      } catch { toast('Tarayıcı panoya erişime izin vermedi. Kutuya tıklayıp sağ tık → Yapıştır ya da Ctrl+V dene.', 'error', 6000); }
    }
    else if (t.dataset.action === 'drive-test') {
      if (draft.driveFolder.trim() !== brand.driveFolder) return toast('Önce Kaydet\'e bas; sonra bağlantıyı test et.', 'error');
      t.disabled = true;
      try {
        const r = await api.testBrandDrive(brand.id);
        toast(`Drive klasörüne erişildi${r.folderName ? ': ' + r.folderName : ''}.`, 'success');
      } catch (err) { toast(err.message, 'error'); } finally { t.disabled = false; }
    }
    else if (t.dataset.action === 'ai-fill') aiFill();
    else if (t.dataset.action === 'site-read') readSite(t);
    else if (t.dataset.action === 'palette-ai') paletteAi(t);
    else if (t.dataset.action === 'logo-colors') logoColorSuggest(t);
    else if (t.dataset.logoCol) {
      // Önerilen renge tıklayınca: ana renk boşsa ana renk, değilse ikincil renklere eklenir
      const c = t.dataset.logoCol; const sec = draft.colors.secondary;
      if (!draft.colors.primary || draft.colors.primary === EMPTY_BRAND.colors.primary) draft.colors.primary = c;
      else if (!sec.includes(c) && sec.length < MAX_COLORS) sec.push(c);
      markDirty(); renderTab(); toast(`${c} marka renklerine eklendi.`, 'success');
    }
    else if (t.dataset.addColor) {
      const list = draft.colors[t.dataset.addColor];
      if (list.length < MAX_COLORS) { list.push(t.dataset.addColor === 'backgrounds' ? '#ffffff' : '#888888'); markDirty(); renderTab(); }
    } else if (t.dataset.removeColor) {
      draft.colors[t.dataset.removeColor].splice(Number(t.dataset.index), 1);
      markDirty(); renderTab();
    }
  };

  shell();
}
