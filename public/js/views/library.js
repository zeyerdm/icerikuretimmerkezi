// 10.2 Kütüphane: markanın belirlenmiş varlıklarının sergilendiği yer (logolar, maskot pozları, yapılan tasarımlar,
// dışarıdan alınan referanslar). Burada marka bilgisi girilmez; bilgiler Marka kimliğinde. Görünüm sade bir galeri:
// bölüm seç, yükle, ara; ad, etiket ve referans rolü gibi ayrıntılar isteğe bağlı olarak "Ayrıntı" penceresinde.
// Görsel üretimi ve hazır şablonlar üretim ekranlarında (Prompt stüdyosu), burada değil.
import { api } from '../api.js';
import { esc, icon, toast, pageHead, emptyState, errorNotice, openModal, busy } from '../ui.js';
import { state, refreshBrands } from '../app.js';
import { INSPIRATION_NOTE, takeLibraryCategory } from '../inspiration.js';
import { ensureThumbs } from '../thumbs.js';

// Sunucudaki kategoriler değişmedi; kütüphane onları beş bölümde gösterir
export const LIB_GROUPS = [
  { id: 'logolar', label: 'Logolar', cats: ['logo'], hint: 'Markanın logoları ve logo varyasyonları.' },
  { id: 'maskot', label: 'Maskot', cats: ['mascot'], hint: 'Maskotun pozları. Maskotlu üretimlerde referans olur.' },
  { id: 'tasarimlar', label: 'Tasarımlarım', cats: ['ai_image'], hint: 'Üretilen görseller. Post stüdyosu tasarımları kendi sayfasında.' },
  { id: 'gorseller', label: 'Marka görselleri', cats: ['brand_image', 'product', 'illustration', 'sticker', 'background', 'other'], hint: 'Ürün fotoğrafları, mekân, sticker, arka planlar.' },
  { id: 'referanslar', label: 'Referanslar', cats: ['reference', 'inspiration'], hint: 'Dışarıdan alınan, beğenilen tasarımlar ve ilham görselleri (Ctrl+V ile yapıştırılanlar da burada).' }
];
const groupOfCat = cat => (LIB_GROUPS.find(g => g.cats.includes(cat)) || LIB_GROUPS[0]).id;

export async function renderLibrary(view, brand) {
  view.onclick = view.onkeydown = view.oninput = view.onchange = null;
  const cats = state.meta.assetCategories;
  const driveOk = Boolean(state.settings && state.settings.drive && state.settings.drive.configured);
  const canSend = driveOk && Boolean(brand.driveFolderId);
  const aiOn = Boolean(state.settings && state.settings.ai && state.settings.ai.configured);
  const start = takeLibraryCategory();
  let group = start ? groupOfCat(start) : 'logolar';
  let query = '';
  let all = [];

  view.innerHTML = `${pageHead({ title: 'Kütüphane', desc: `${esc(brand.name)} markasının logoları, maskotu, tasarımları ve referansları tek yerde. Marka bilgileri <a href="#/m/${esc(brand.id)}/kimlik">Marka kimliğinde</a>.` })}
    <nav class="tabs lib-tabs" aria-label="Kütüphane bölümleri"></nav>
    <div class="card"><div id="lib-body"></div></div>`;
  const tabs = view.querySelector('.lib-tabs');
  const body = view.querySelector('#lib-body');

  const count = g => all.filter(a => g.cats.includes(a.category)).length;
  function drawTabs() {
    tabs.innerHTML = LIB_GROUPS.map(g => `<button type="button" data-group="${g.id}" class="${g.id === group ? 'active' : ''}" aria-pressed="${g.id === group}">${esc(g.label)} <span class="muted">${count(g)}</span></button>`).join('');
  }

  function draw() {
    const g = LIB_GROUPS.find(x => x.id === group);
    const q = query.toLocaleLowerCase('tr-TR');
    const list = all.filter(a => g.cats.includes(a.category) && (!q || [a.label, a.pack, a.ocrText, a.categoryLabel, ...a.tags].join(' ').toLocaleLowerCase('tr-TR').includes(q)));
    drawTabs();
    body.innerHTML = `
      <div class="lib-head"><p class="small muted">${esc(g.hint)}${g.id === 'tasarimlar' ? ` <a href="#/m/${esc(brand.id)}/post">Post stüdyosu tasarımları →</a>` : ''}</p>
        <input class="input w-auto" type="search" id="lib-q" placeholder="Ara" aria-label="Kütüphanede ara" value="${esc(query)}"></div>
      <label class="dropzone dropzone-sm" id="dropzone">
        <input type="file" id="asset-file" accept="image/png,image/jpeg,image/webp,image/gif" multiple class="sr-only">
        <span>${icon('upload')}</span><span class="strong">${esc(g.label)} yükle</span><span class="small muted">Sürükle bırak ya da tıkla · en fazla ${Math.round(state.meta.maxAssetBytes / 1048576)} MB</span>
      </label>
      <div class="row mt-2 lib-upload-opts">${g.cats.length > 1 ? `<label class="small" for="lib-cat">Tür</label><select class="select w-auto input-sm" id="lib-cat">${g.cats.map(c => `<option value="${c}">${esc(cats[c])}</option>`).join('')}</select>` : ''}
        <span class="spacer"></span>${g.id === 'gorseller' || g.id === 'tasarimlar' ? `<button type="button" class="btn btn-sm btn-primary" data-brand-gen title="Markanın renkleri ve tarzıyla arka plan, desen ya da illüstrasyon üretir (yapay zekâ)">${icon('sparkle')}Marka için görsel üret</button>` : ''}${g.id === 'gorseller' ? `<button type="button" class="btn btn-sm" data-site-img title="Markanın web sitesindeki görselleri listeler; seçtiklerin kütüphaneye iner">${icon('download')}Siteden görsel çek</button><button type="button" class="btn btn-sm" data-shot title="Sitede kodla çizilmiş arayüzleri (görsel dosyası olmayan bölümleri) ekran görüntüsüyle alır">${icon('image')}Ekran görüntüsü al</button><button type="button" class="btn btn-sm" data-stock-find title="Markanın alanına uygun ücretsiz stok fotoğrafları arar; seçtiklerin kütüphaneye iner">${icon('search')}Stok görsel bul</button>` : ''}<button type="button" class="btn btn-sm btn-ghost" data-pack-upload>${icon('upload')}ZIP ya da paket yükle</button></div>
      ${list.length
        ? `<div class="lib-grid">${list.map(a => `
          <figure class="lib-item asset" data-asset-id="${esc(a.id)}">
            <div class="thumb"><img src="${esc(a.thumbUrl || a.url)}" alt="${esc(a.label || a.categoryLabel)}" loading="lazy"></div>
            <figcaption><span class="strong truncate" title="${esc(a.label)}">${esc(a.label || a.categoryLabel)}</span>${g.cats.length > 1 ? `<span class="xsmall muted">${esc(a.categoryLabel)}</span>` : ''}${a.driveUrl ? '<a class="xsmall drive-link" href="' + esc(a.driveUrl) + '" target="_blank" rel="noopener">✓ Drive\'da</a>' : ''}</figcaption>
            <div class="lib-actions">
              <a class="btn btn-sm btn-ghost icon-btn" href="${esc(a.url)}" download="${esc((a.label || 'gorsel').replace(/[\\/:*?"<>|]+/g, '-'))}" aria-label="İndir" title="İndir">${icon('download')}</a>
              ${canSend ? `<button type="button" class="btn btn-sm btn-ghost" data-drive="${esc(a.id)}" title="Markanın Drive klasörüne gönder">Drive'a gönder</button>` : ''}
              <button type="button" class="btn btn-sm btn-ghost" data-detail="${esc(a.id)}">Ayrıntı</button>
              <button type="button" class="btn btn-sm btn-ghost icon-btn" data-del="${esc(a.id)}" aria-label="Sil" title="Çöp kutusuna taşı">${icon('trash')}</button>
            </div>
          </figure>`).join('')}</div>`
        : emptyState({ icon: 'image', title: q ? 'Eşleşen dosya yok' : `${g.label} bölümü boş`, text: q ? 'Aramayı değiştir.' : 'Yukarıdan yükleyebilirsin.', compact: true })}
      ${g.id === 'referanslar' ? '<div class="card-section mt-5" id="insp-notes"></div>' : ''}`;
    ensureThumbs(brand.id, list, a => { const img = body.querySelector(`[data-asset-id="${CSS.escape(a.id)}"] img`); if (img) img.src = a.thumbUrl; });
    if (g.id === 'referanslar') drawInspirationNotes(body.querySelector('#insp-notes'), brand);
    wire();
  }

  async function load() {
    try { all = (await api.assets(brand.id)).assets; draw(); } catch (err) { body.innerHTML = errorNotice(err); }
  }

  async function upload(files) {
    const list = Array.from(files || []);
    if (!list.length) return;
    const g = LIB_GROUPS.find(x => x.id === group);
    const cat = (body.querySelector('#lib-cat') || {}).value || g.cats[0];
    let ok = 0;
    for (const file of list) {
      if (file.size > state.meta.maxAssetBytes) { toast(`${file.name}: ${Math.round(state.meta.maxAssetBytes / 1048576)} MB'tan büyük.`, 'error'); continue; }
      try { await api.uploadAsset(brand.id, file, cat, file.name.replace(/\.[^.]+$/, '').slice(0, 80)); ok++; } catch (err) { toast(`${file.name}: ${err.message}`, 'error'); }
    }
    if (ok) { toast(`${ok} dosya yüklendi.`, 'success'); await refreshBrands(); }
    load();
  }

  function packModal() {
    const g = LIB_GROUPS.find(x => x.id === group);
    openModal({
      title: `${g.label}: paket yükle`, submitLabel: 'Yükle',
      body: `<div class="form-grid">
        ${g.cats.length > 1 ? `<div class="field"><label for="pk-cat">Tür</label><select class="select" id="pk-cat" name="cat">${g.cats.map(c => `<option value="${c}">${esc(cats[c])}</option>`).join('')}</select></div>` : ''}
        <div class="field"><label for="pk-name">Paket adı *</label><input class="input" id="pk-name" name="pack" required maxlength="60" placeholder="Ör. Kış sticker'ları"></div>
        <div class="field full"><label for="pk-files">Dosyalar *</label><input class="input" id="pk-files" name="files" type="file" multiple accept=".zip,application/zip,image/png,image/jpeg,image/webp,image/gif" required>
          <span class="hint">Bir ZIP arşivi (en fazla 200 görsel, 60 MB) ya da birden çok görsel. ZIP içindeki alt klasör adları etiket olur.</span></div></div>`,
      onSubmit: async (fd, form) => {
        const pack = String(fd.get('pack') || '').trim();
        const cat = fd.get('cat') || g.cats[0];
        const files = Array.from(form.querySelector('#pk-files').files);
        if (!pack || !files.length) throw new Error('Paket adı ve dosya gerekli.');
        let added = 0; let skipped = 0;
        for (const f of files) {
          if (/\.zip$/i.test(f.name) || f.type === 'application/zip') { const r = await api.uploadAssetPack(brand.id, f, cat, pack); added += r.added.length; skipped += r.skipped; }
          else { try { await api.uploadAsset(brand.id, f, cat, f.name.replace(/\.[^.]+$/, '').slice(0, 80), pack); added++; } catch { skipped++; } }
        }
        toast(`${added} görsel "${pack}" paketine eklendi${skipped ? `, ${skipped} dosya atlandı` : ''}.`, added ? 'success' : 'error', 5000);
        await refreshBrands();
        load();
      }
    });
  }

  // İsteğe bağlı ayrıntılar: ad, etiketler, @ ile anılınca referans rolü, görseldeki yazıyı okuma, paketi silme
  function detailModal(a) {
    const m = openModal({
      title: a.label || a.categoryLabel, submitLabel: 'Kaydet',
      body: `<div class="lib-detail"><img src="${esc(a.url)}" alt=""><div class="form-grid">
        <div class="field full"><label for="ld-label">Ad</label><input class="input" id="ld-label" name="label" maxlength="80" value="${esc(a.label)}"></div>
        <div class="field"><label for="ld-cat">Tür</label><select class="select" id="ld-cat" name="category">${Object.entries(cats).map(([k, v]) => `<option value="${k}" ${a.category === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
        <div class="field"><label for="ld-role">Görsel üretiminde @${esc(a.mention)} anılınca</label><select class="select" id="ld-role" name="refRole"><option value="">Varsayılan</option>${[['kimlik', 'Kimlik (kişi/maskot aynı kalsın)'], ['nesne', 'Nesne (ürün aynı kalsın)'], ['stil', 'Stil (yalnız tarz alınsın)']].map(([k, v]) => `<option value="${k}" ${a.refRole === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="field full"><label for="ld-tags">Etiketler (aramada kullanılır)</label><input class="input" id="ld-tags" name="tags" maxlength="300" value="${esc(a.tags.join(', '))}"></div>
        ${a.ocrText ? `<p class="xsmall muted full">Görselde okunan yazı: “${esc(a.ocrText.slice(0, 200))}”</p>` : ''}
        <div class="row full">${aiOn ? `<button type="button" class="btn btn-sm" data-ld-ocr>${icon('sparkle')}${a.analyzedAt ? 'Yeniden oku' : 'Yazıyı oku ve etiketle'}</button>` : ''}
          ${a.pack ? `<button type="button" class="btn btn-sm btn-ghost" data-ld-pack>${icon('trash')}"${esc(a.pack)}" paketini sil</button>` : ''}</div>
      </div></div>`,
      onSubmit: async fd => {
        await api.updateAsset(brand.id, a.id, { label: fd.get('label'), tags: fd.get('tags'), refRole: fd.get('refRole'), category: fd.get('category') });
        toast('Kaydedildi.', 'success');
        load();
      }
    });
    m.form.addEventListener('click', async e => {
      const ocr = e.target.closest('[data-ld-ocr]');
      if (ocr) {
        try { const r = await busy(ocr, () => api.analyzeAsset(brand.id, a.id)); m.form.querySelector('#ld-tags').value = r.asset.tags.join(', '); if (!m.form.querySelector('#ld-label').value && r.asset.label) m.form.querySelector('#ld-label').value = r.asset.label; toast(`${r.asset.tags.length} etiket önerildi · ${r.ai.modelLabel}`, 'success'); } catch (err) { toast(err.message, 'error'); }
        return;
      }
      if (e.target.closest('[data-ld-pack]')) {
        if (!confirm(`"${a.pack}" paketindeki bütün dosyalar çöp kutusuna taşınsın mı? 30 gün içinde geri alabilirsin.`)) return;
        try { const r = await api.deleteAssetPack(brand.id, a.pack); toast(`${r.removed} dosya çöp kutusuna taşındı.`, 'success'); m.form.querySelector('[data-close]').click(); await refreshBrands(); load(); } catch (err) { toast(err.message, 'error'); }
      }
    });
  }

  // Marka için görsel üret: hazır kurumsal türlerden biri seçilir; istem markanın alanıyla kurulur, renkler ve marka
  // görsel kimliği sunucuda eklenir (images.generate). Sonuç kütüphaneye "Tasarımlarım" altına kaydedilir.
  async function brandGenModal() {
    let ov;
    try { ov = await api.imageOverview(); } catch (err) { return toast(err.message, 'error'); }
    const models = ov.models.filter(x => x.available);
    if (!models.length) return openModal({ title: 'Marka için görsel üret', submitLabel: 'Sağlayıcılara git', body: '<p>Görsel üretmek için bir görsel modeli bağlı olmalı (Gemini, OpenAI ya da OpenRouter anahtarı). Yapay zekâ → Sağlayıcılar bölümünden ekleyebilirsin.</p>', onSubmit: async () => { location.hash = '#/ai/modeller'; } });
    const about = String(brand.sector || '').trim();
    const subj = t => (t ? `about "${t}"` : about ? `for a brand in the field of "${about}"` : 'for a modern brand');
    const KINDS = [
      ['arkaplan', 'Arka plan', t => `Clean, professional social media background ${subj(t)}. Soft abstract composition with smooth gradients and a few subtle organic shapes in the brand colors, calm and uncluttered, large empty area for text overlay, modern corporate look, high quality.`],
      ['desen', 'Desen / doku', t => `Elegant repeating pattern ${subj(t)}: simple line icons and geometric motifs in the brand colors, flat vector style, even spacing, corporate stationery quality, no focal object.`],
      ['illustrasyon', 'İllüstrasyon', t => `Modern flat vector illustration ${subj(t)}. Simple rounded shapes, limited palette based on the brand colors, friendly but corporate editorial style, clean plain background, generous empty space on one side for text.`],
      ['soyut', 'Soyut şekiller', t => `Abstract geometric composition ${subj(t)}: overlapping circles, arcs and rounded blocks in the brand colors, minimal and premium brand-kit style, balanced layout with a large empty area for text.`],
      ['sahne', 'Fotoğraf sahnesi', t => `Professional editorial photograph ${subj(t)}: natural light, shallow depth of field, tidy composition with empty space for text, realistic, color grading that harmonizes with the brand colors.`]
    ];
    const ASP = [['4:5', 'Post (4:5)'], ['1:1', 'Kare (1:1)'], ['9:16', 'Story (9:16)'], ['16:9', 'Yatay (16:9)']].filter(([k]) => ov.aspects[k]);
    let made = 0;
    const m = openModal({ title: 'Marka için görsel üret', submitLabel: 'Tamam',
      body: `<div class="field"><span class="label">Ne üretelim?</span><div class="chips chips-wrap" role="group">${KINDS.map(([k, v], i) => `<label class="chip-check"><input type="radio" name="kind" value="${k}" ${i === 0 ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div></div>
        <div class="field mt-3"><label for="bg-topic">Konu <span class="muted small">· isteğe bağlı</span></label><input class="input" id="bg-topic" name="topic" maxlength="120" value="${esc(about)}" placeholder="Ör. zeytin hasadı, yeni sezon, ekip"></div>
        <div class="row mt-3"><div class="field" style="flex:1"><label for="bg-asp">Boyut</label><select class="select" id="bg-asp" name="aspect">${ASP.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
          <div class="field" style="flex:1"><label for="bg-model">Model</label><select class="select" id="bg-model" name="model">${models.map(x => `<option value="${esc(x.ref)}" ${x.ref === ov.default ? 'selected' : ''}>${esc(x.label || x.ref)}</option>`).join('')}</select></div></div>
        <p class="xsmall muted mt-2">Markanın renkleri ve görsel kimliği kendiliğinden eklenir; görsele yazı ve logo konmaz.</p>
        <button type="button" class="btn btn-primary w-full mt-3" id="bg-go">${icon('sparkle')}Üret</button><div id="bg-out" class="mt-3"></div>`,
      onSubmit: async () => {} });
    m.form.querySelector('#bg-go').addEventListener('click', e => busy(e.currentTarget, async () => {
        const fd = new FormData(m.form);
        const kind = KINDS.find(x => x[0] === fd.get('kind')) || KINDS[0];
        const out = m.form.querySelector('#bg-out');
        out.innerHTML = '<p class="small muted">Üretiliyor… (yarım dakika kadar sürebilir)</p>';
        try {
          const r = await api.generateImage(brand.id, { prompt: kind[2](String(fd.get('topic') || '').trim()), aspect: String(fd.get('aspect') || '1:1'), model: String(fd.get('model') || '') || undefined, useColors: true, useMascot: false });
          made++;
          out.innerHTML = `<img src="${esc(r.asset.url)}" alt="Üretilen görsel" style="max-width:100%;max-height:42vh;border-radius:12px;display:block;margin:0 auto"><p class="xsmall muted mt-2">Kütüphaneye kaydedildi (Tasarımlarım)${r.ai && r.ai.modelLabel ? ' · ' + esc(r.ai.modelLabel) : ''}. Beğenmediysen yeniden "Üret"e bas ya da türü değiştir.</p>`;
          all = (await api.assets(brand.id)).assets; group = 'tasarimlar'; draw();
        } catch (err) { out.innerHTML = ''; throw err; }
      }).catch(err => toast(err.message, 'error', 6000)));
    void made;
  }

  // Ekran görüntüsü al: sitede kodla çizilmiş (görsel dosyası olmayan) uygulama arayüzleri gibi bölümler için.
  // Kullanıcı sekmeyi/pencereyi seçer, canlı önizlemeden kareyi yakalar, isterse sürükleyerek kırpar; kütüphaneye iner.
  function shotModal() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return toast('Bu tarayıcı ekran yakalamayı desteklemiyor. Win+Shift+S ile görüntü alıp bu sayfaya Ctrl+V ile yapıştırabilirsin.', 'info', 7000);
    let stream = null; let shot = false; let sel = null; let added = 0; let watch = null;
    const stop = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; clearInterval(watch); };
    const m = openModal({ title: 'Ekran görüntüsü al', submitLabel: 'Bitti',
      body: `<p class="small muted mb-2">Sitende kodla çizilmiş arayüz, tablo ya da bölümleri görsel olarak almak için: önce o sayfayı tarayıcıda aç, sonra aşağıdan o sekmeyi seç. Sekmede istediğin yere kaydırıp buraya dön ve kareyi yakala.</p>
        <div class="row mb-2"><button type="button" class="btn btn-primary" id="ss-pick">${icon('image')}Sekme / pencere seç</button><button type="button" class="btn btn-primary" id="ss-quick" hidden>Yakala ve ekle</button><button type="button" class="btn" id="ss-snap" hidden>Kırparak yakala</button><button type="button" class="btn" id="ss-back" hidden>Yeniden yakala</button><span class="spacer"></span><button type="button" class="btn btn-primary" id="ss-add" hidden>Kütüphaneye ekle</button></div>
        <div class="ss-wrap" id="ss-wrap" hidden><video id="ss-video" muted playsinline></video><canvas id="ss-canvas" hidden></canvas><div class="ss-sel" id="ss-sel" hidden></div></div>
        <p class="xsmall muted mt-2" id="ss-hint"></p>`,
      onSubmit: async () => {
        // Canlı önizleme video kaydı değildir: hiçbir kare eklenmeden kapatılmasın
        if (stream && !added) throw new Error('Henüz görüntü eklenmedi. "Yakala ve ekle"ye bas; eklemeden çıkmak için Vazgeç.');
        stop(); if (added) { added = 0; group = 'gorseller'; await load(); }
      } });
    const $ = id => m.form.querySelector(id);
    const video = $('#ss-video'); const canvas = $('#ss-canvas'); const wrap = $('#ss-wrap'); const box = $('#ss-sel'); const hint = $('#ss-hint');
    // Pencere başka yoldan kapanırsa (Vazgeç, Esc) paylaşım da biter
    watch = setInterval(() => { if (!m.form.isConnected) { stop(); if (added) { added = 0; group = 'gorseller'; load(); } } }, 500);
    const mode = live => {
      video.hidden = !live; canvas.hidden = live; box.hidden = true; sel = null;
      $('#ss-snap').hidden = !live; $('#ss-quick').hidden = !live; $('#ss-back').hidden = live || !stream; $('#ss-add').hidden = live;
      hint.textContent = live ? 'Bu canlı önizlemedir; video kaydedilmez. Seçtiğin sekmede istediğin bölümü ekrana getir, buraya dön ve "Yakala ve ekle"ye bas: o anki görüntü kütüphaneye resim olarak eklenir. Her bölüm için yeniden basabilirsin.' : 'İstersen görüntünün üzerinde sürükleyerek yalnız bir bölümü seç; seçmezsen tamamı eklenir.';
    };
    $('#ss-pick').addEventListener('click', async () => {
      try {
        const st = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        if (stream) stream.getTracks().forEach(t => t.stop());
        stream = st; video.srcObject = st; await video.play(); wrap.hidden = false; mode(true);
        st.getVideoTracks()[0].addEventListener('ended', () => { if (stream !== st) return; stream = null; if (!video.hidden) { wrap.hidden = true; $('#ss-snap').hidden = true; $('#ss-quick').hidden = true; hint.textContent = 'Paylaşım bitti. Yeniden seçebilirsin.'; } else $('#ss-back').hidden = true; });
      } catch (err) { if (err && err.name !== 'NotAllowedError' && err.name !== 'AbortError') toast('Ekran yakalanamadı: ' + err.message, 'error'); }
    });
    $('#ss-snap').addEventListener('click', () => {
      if (!video.videoWidth) return toast('Görüntü henüz gelmedi; bir saniye sonra yeniden dene.', 'info');
      canvas.width = video.videoWidth; canvas.height = video.videoHeight; canvas.getContext('2d').drawImage(video, 0, 0);
      shot = true; mode(false);
    });
    $('#ss-back').addEventListener('click', () => mode(true));
    // Tek adım: o anki kareyi kırpmadan kütüphaneye ekler
    $('#ss-quick').addEventListener('click', () => { $('#ss-snap').click(); if (shot && !canvas.hidden) $('#ss-add').click(); });
    // Kırpma: görüntü üzerinde sürükle
    let from = null;
    const at = e => { const r = canvas.getBoundingClientRect(); return { x: Math.min(r.width, Math.max(0, e.clientX - r.left)), y: Math.min(r.height, Math.max(0, e.clientY - r.top)) }; };
    const paint = () => { if (!sel) { box.hidden = true; return; } box.hidden = false; Object.assign(box.style, { left: sel.x + 'px', top: sel.y + 'px', width: sel.w + 'px', height: sel.h + 'px' }); };
    wrap.addEventListener('pointerdown', e => { if (canvas.hidden) return; e.preventDefault(); from = at(e); sel = null; paint(); try { wrap.setPointerCapture(e.pointerId); } catch { /* yakalanamazsa da sürükleme çalışır */ } });
    wrap.addEventListener('pointermove', e => { if (!from) return; const p = at(e); sel = { x: Math.min(from.x, p.x), y: Math.min(from.y, p.y), w: Math.abs(p.x - from.x), h: Math.abs(p.y - from.y) }; paint(); });
    wrap.addEventListener('pointerup', () => { from = null; if (sel && (sel.w < 12 || sel.h < 12)) { sel = null; paint(); } });
    $('#ss-add').addEventListener('click', async e => {
      if (!shot) return;
      const r = canvas.getBoundingClientRect(); const k = canvas.width / r.width;
      const c = sel ? { x: Math.round(sel.x * k), y: Math.round(sel.y * k), w: Math.round(sel.w * k), h: Math.round(sel.h * k) } : { x: 0, y: 0, w: canvas.width, h: canvas.height };
      const out = document.createElement('canvas'); out.width = c.w; out.height = c.h; out.getContext('2d').drawImage(canvas, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
      try {
        await busy(e.currentTarget, async () => {
          let blob = await new Promise(res => out.toBlob(res, 'image/png'));
          if (blob && blob.size > 6 * 1024 * 1024) blob = await new Promise(res => out.toBlob(res, 'image/jpeg', 0.92));
          if (!blob) throw new Error('Görüntü hazırlanamadı.');
          const file = new File([blob], 'ekran.' + (blob.type === 'image/jpeg' ? 'jpg' : 'png'), { type: blob.type });
          const up = await api.uploadAsset(brand.id, file, 'brand_image', 'Arayüz · ekran görüntüsü');
          const a = up && (up.asset || up); if (a && a.id) await api.updateAsset(brand.id, a.id, { tags: 'site, arayüz' }).catch(() => {});
        });
        added++; toast(`Görüntü kütüphaneye eklendi (${added}).`, 'success');
        if (stream) mode(true); else { sel = null; paint(); }
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  // Siteden görsel çek: markanın web sitesindeki görseller listelenir; seçilenler "site" etiketiyle kütüphaneye iner
  function siteModal() {
    let items = [];
    const m = openModal({ title: 'Siteden görsel çek', submitLabel: 'Seçilenleri ekle',
      body: `<div class="sf-row mb-2"><input class="input" id="si-url" maxlength="300" aria-label="Web sitesi" placeholder="ornek.com" value="${esc(brand.website || '')}"><button type="button" class="btn" id="si-go">${icon('search')}Tara</button></div>
        <div id="si-res"><p class="small muted">Sitenin ana sayfası ve önemli alt sayfalarındaki görseller listelenir.</p></div>`,
      onSubmit: async () => {
        const keys = [...m.form.querySelectorAll('[name="si-pick"]:checked')].map(x => Number(x.value));
        if (!keys.length) throw new Error('Önce eklemek istediğin görselleri işaretle.');
        const r = await api.importSiteImages(brand.id, keys);
        toast(`${r.assets.length} görsel kütüphaneye eklendi${r.failed ? `; ${r.failed} görsel indirilemedi` : ''}.`, 'success'); group = 'gorseller'; await load();
      } });
    const res = m.form.querySelector('#si-res'); const ui = m.form.querySelector('#si-url');
    const scan = async btn => {
      const url = ui.value.trim(); if (!url) return toast('Web sitesi adresini yaz.', 'info');
      res.innerHTML = '<p class="small muted">Site taranıyor…</p>';
      try {
        const r = await busy(btn, () => api.siteImages(brand.id, url)); items = r.items;
        res.innerHTML = items.length ? `<div class="row mb-2"><span class="small muted">${r.pages} sayfada ${items.length} görsel</span><span class="spacer"></span><button type="button" class="btn btn-sm btn-ghost" id="si-all">Tümünü seç</button></div><div class="stock-find-grid">${items.map(it => `<label title="${esc(it.alt)}"><input type="checkbox" name="si-pick" value="${it.key}"><img src="${esc(it.thumb)}" alt="${esc(it.alt)}" loading="lazy"></label>`).join('')}</div>` : '<p class="small muted">Bu sitede uygun görsel bulunamadı (görseller sonradan yüklenen bir sitede olabilir).</p>';
        // Yüklenemeyen ya da çok küçük (simge) görseller listeden düşer
        res.querySelectorAll('.stock-find-grid img').forEach(img => { const drop = () => img.closest('label').remove(); img.addEventListener('error', drop); img.addEventListener('load', () => { if (img.naturalWidth < 200 || img.naturalHeight < 200) drop(); }); });
      } catch (err) { res.innerHTML = `<div class="notice"><div>${esc(err.message)}</div></div>`; }
    };
    m.form.querySelector('#si-go').addEventListener('click', e => scan(e.currentTarget));
    ui.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); scan(m.form.querySelector('#si-go')); } });
    m.form.addEventListener('click', e => { if (e.target.closest('#si-all')) m.form.querySelectorAll('[name="si-pick"]').forEach(x => { x.checked = true; }); });
    if (String(brand.website || '').trim()) scan(m.form.querySelector('#si-go'));
  }

  // Stok görsel bul: markanın sektörü ve açıklamasından arama önerileri çıkar; sonuçlardan seçilenler kütüphaneye iner
  // ("stok" etiketiyle; ortak şablonlardaki fotoğraf alanları bu görsellerle dolar)
  function stockModal() {
    let sugg = [];
    let items = []; let page = 0; let q = '';
    const m = openModal({ title: 'Stok görsel bul', submitLabel: 'Seçilenleri ekle',
      body: `<div class="sf-row mb-2"><input class="input" id="sf-q" maxlength="100" aria-label="Ne fotoğrafı?" placeholder="Ör. zeytin, kahve, ofis, doğa" value=""><button type="button" class="btn" id="sf-go">${icon('search')}Ara</button></div>
        <div class="xsmall muted mb-1" id="sf-sl">Markana göre öneriler</div><div class="sf-chips mb-3" id="sf-sugg" aria-label="Markaya göre öneriler"></div>
        <div id="sf-res"><p class="small muted">Markana uygun bir kelimeyle ara; beğendiklerini işaretle.</p></div>`,
      onSubmit: async () => {
        const picks = [...m.form.querySelectorAll('[name="sf-pick"]:checked')].map(x => items[Number(x.value)]).filter(Boolean);
        if (!picks.length) throw new Error('Önce eklemek istediğin görselleri işaretle.');
        let n = 0;
        for (const it of picks) { try { await api.stockImportPhoto(brand.id, it.provider, it.id); n++; } catch (err) { if (!n) throw err; } }
        toast(`${n} stok görsel kütüphaneye eklendi.`, 'success'); group = 'gorseller'; await load();
      } });
    const res = m.form.querySelector('#sf-res'); const qi = m.form.querySelector('#sf-q');
    const show = more => {
      res.innerHTML = items.length ? `<div class="stock-find-grid">${items.map((it, i) => `<label title="${esc(it.author ? it.author + ' · ' : '')}${esc(it.provider)}"><input type="checkbox" name="sf-pick" value="${i}"><img src="${esc(it.thumb)}" alt="${esc(it.name || '')}" loading="lazy"></label>`).join('')}</div>${more ? '<button type="button" class="btn btn-sm btn-ghost w-full mt-2" id="sf-more">Daha fazla göster</button>' : ''}<p class="xsmall muted mt-2">Pexels / Pixabay · ücretsiz kullanım lisanslı</p>` : '<p class="small muted">Bu konuda fotoğraf bulunamadı; başka bir kelime dene.</p>';
    };
    const search = async next => {
      const term = qi.value.trim(); if (term.length < 2) return toast('Aramak için en az iki harf yaz.', 'info');
      const keep = next ? new Set([...m.form.querySelectorAll('[name="sf-pick"]:checked')].map(x => Number(x.value))) : new Set();
      if (!next) { items = []; page = 0; q = term; res.innerHTML = '<p class="small muted">Aranıyor…</p>'; }
      try {
        const r = await api.stockPhotos(q, page + 1); page++; items = items.concat(r.items); show(r.more);
        keep.forEach(i => { const c = m.form.querySelector(`[name="sf-pick"][value="${i}"]`); if (c) c.checked = true; });
      } catch (err) { res.innerHTML = `<div class="notice"><div>${esc(err.message)}</div><a class="btn btn-sm" href="#/ayarlar">Ayarlar</a></div>`; }
    };
    m.form.querySelector('#sf-go').addEventListener('click', () => search(false));
    qi.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); search(false); } });
    m.form.addEventListener('click', e => {
      const s = e.target.closest('[data-sf-s]'); if (s) { qi.value = s.dataset.sfS; return search(false); }
      if (e.target.closest('#sf-more')) search(true);
    });
    // Öneriler: önce hazır sözlükten (anında), AI bağlıysa marka kimliğine bakan öneriler gelince onlarla değişir
    const sbox = m.form.querySelector('#sf-sugg'); const slab = m.form.querySelector('#sf-sl');
    const drawSugg = byAi => { sbox.innerHTML = sugg.map(s => `<button type="button" class="chip" data-sf-s="${esc(s)}">${esc(s)}</button>`).join(''); slab.textContent = byAi ? 'Markana göre öneriler · yapay zekâ' : aiOn ? 'Markana göre öneriler · yapay zekâ önerileri hazırlanıyor…' : 'Markana göre öneriler'; };
    api.stockSuggest(brand.id).then(r => { sugg = r.items; drawSugg(false); if (sugg[0] && !items.length && !qi.value.trim()) { qi.value = sugg[0]; search(false); } }).catch(() => {});
    if (aiOn) api.stockSuggest(brand.id, true).then(r => { if (!m.form.isConnected) return; if (r.ai) { sugg = r.items; drawSugg(true); } else slab.textContent = 'Markana göre öneriler'; }).catch(() => { slab.textContent = 'Markana göre öneriler'; });
  }

  function wire() {
    const dz = body.querySelector('#dropzone');
    body.querySelector('#asset-file').addEventListener('change', e => upload(e.target.files));
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('drag'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
    dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('drag'); upload(e.dataTransfer.files); });
    let t = null;
    body.querySelector('#lib-q').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { query = e.target.value.trim(); draw(); const i = body.querySelector('#lib-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
    body.querySelector('[data-pack-upload]').addEventListener('click', packModal);
    const sf = body.querySelector('[data-stock-find]'); if (sf) sf.addEventListener('click', stockModal);
    const si = body.querySelector('[data-site-img]'); if (si) si.addEventListener('click', siteModal);
    const ss = body.querySelector('[data-shot]'); if (ss) ss.addEventListener('click', shotModal);
    const bg = body.querySelector('[data-brand-gen]'); if (bg) bg.addEventListener('click', brandGenModal);
  }

  tabs.addEventListener('click', e => { const b = e.target.closest('[data-group]'); if (b && b.dataset.group !== group) { group = b.dataset.group; query = ''; draw(); } });
  body.addEventListener('click', async e => {
    const find = id => all.find(a => a.id === id);
    const d = e.target.closest('[data-detail]');
    if (d) return detailModal(find(d.dataset.detail));
    const dr = e.target.closest('[data-drive]');
    if (dr) {
      try { await busy(dr, () => api.sendAssetToDrive(brand.id, dr.dataset.drive)); toast('Dosya Google Drive klasörüne gönderildi.', 'success'); load(); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const del = e.target.closest('[data-del]');
    if (del) {
      if (!confirm('Bu dosya çöp kutusuna taşınsın mı? 30 gün içinde geri alabilirsin.')) return;
      try { await api.deleteAsset(brand.id, del.dataset.del); await refreshBrands(); load(); } catch (err) { toast(err.message, 'error'); }
    }
  });
  // Kütüphane açıkken Ctrl+V ile yapıştırılan ilham hemen görünür
  const onInspiration = () => { if (!view.isConnected) return document.removeEventListener('ium:inspiration', onInspiration); load(); };
  document.addEventListener('ium:inspiration', onInspiration);
  body.innerHTML = '<div class="skeleton" style="height:220px"></div>';
  await load();
}

// Referanslar bölümünde: yapıştırılan link ve metinler ("İlham" kategorili marka notları)
async function drawInspirationNotes(el, brand) {
  if (!el) return;
  try {
    const { notes } = await api.notes({ brandId: brand.id, category: INSPIRATION_NOTE });
    el.innerHTML = `<h3 class="mb-2">Link ve metinler <span class="muted small">${notes.length}</span></h3>` + (notes.length
      ? `<div class="insp-list">${notes.map(n => {
          const link = /^https?:\/\/\S+$/i.test(n.body.trim());
          return `<div class="insp-item">${link ? `<a href="${esc(n.body.trim())}" target="_blank" rel="noopener noreferrer" class="strong">${esc(n.title || n.body)}</a><div class="xsmall muted">${esc(n.body.trim())}</div>` : `<div class="grow"><div class="strong">${esc(n.title)}</div><div class="small">${esc(n.body.slice(0, 240))}</div></div>`}
            <button type="button" class="btn btn-sm btn-ghost icon-btn" data-insp-del="${esc(n.id)}" aria-label="Sil">${icon('trash')}</button></div>`;
        }).join('')}</div>`
      : '<div class="small muted">Henüz link ya da metin yok. Bir linki kopyalayıp bu markanın herhangi bir sayfasında (yazı alanı dışında) Ctrl+V yapman yeterli.</div>');
    el.onclick = async e => {
      const d = e.target.closest('[data-insp-del]');
      if (!d) return;
      try { await api.deleteNote(d.dataset.inspDel); drawInspirationNotes(el, brand); } catch (err) { toast(err.message, 'error'); }
    };
  } catch (err) { el.innerHTML = errorNotice(err); }
}
