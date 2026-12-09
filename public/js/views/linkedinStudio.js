// LinkedIn İçerik Stüdyosu arayüzü: Kaynaklarım → İçerik fikirleri (3 açı) → Üzerinde çalışılanlar (adım adım metin,
// asistan sohbeti, format seçimi, strateji) → Paylaşıma hazır → Tamamlanan paylaşımlar.
import { api } from '../api.js';
import { esc, icon, toast, busy } from '../ui.js';
import { modelSelect, busyTimer } from '../aiPicker.js';

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(new Error('Dosya okunamadı.'));
    r.readAsDataURL(file);
  });
}

export async function mountLinkedinStudio(host, brand, models, { posts = [], prompts = [], contents = [], ideas = [] } = {}) {
  if (!host) return;
  let activeItemId = null;

  const load = () => api.linkedinStudio(brand.id);

  async function draw() {
    host.innerHTML = '<p class="muted small">Stüdyo yükleniyor…</p>';
    let data;
    try { data = await load(); } catch (err) { host.innerHTML = `<p class="danger-text small">${esc(err.message)}</p>`; return; }
    const { sources, items, formats } = data;
    const ideaItems = items.filter(i => i.status === 'fikir_olusturuldu');
    const workingItems = items.filter(i => ['yazim_asamasinda', 'duzenleme_bekliyor', 'format_secildi'].includes(i.status));
    const readyItems = items.filter(i => i.status === 'paylasima_hazir');
    const doneItems = items.filter(i => i.status === 'tamamlandi');

    if (activeItemId && !items.some(i => i.id === activeItemId)) activeItemId = null;
    if (!activeItemId && workingItems[0]) activeItemId = workingItems[0].id;
    const active = items.find(i => i.id === activeItemId) || null;
    const srcMap = new Map(sources.map(s => [s.id, s]));

    host.innerHTML = `
      <div class="stack">
        <section class="card">
          <div class="card-head">
            <h3>1. Kaynak ekle <span class="count">${sources.length}</span></h3>
            ${models ? modelSelect(models, 'yazim', { id: 'ls-model' }) : ''}
          </div>
          <p class="small muted mb-3">Blog/makale bağlantısı, kendi notun, PDF/TXT dokümanı veya mevcut bir içeriği ekle; sistem senin cümlelerini ve verilerini koruyarak 3 farklı LinkedIn açısı çıkarır.</p>
          <form id="ls-add-src" class="stack-sm">
            <div class="row wrap gap-2">
              <select class="select w-auto" name="type" id="ls-src-type" aria-label="Kaynak türü">
                <option value="url">Blog / Web / Makale Linki</option>
                <option value="text">Doğrudan Yazılan Metin</option>
                <option value="pdf">PDF / Metin Dosyası</option>
                <option value="post">Mevcut Post Tasarımı</option>
                <option value="prompt">Mevcut Reels Senaryosu</option>
                <option value="idea">Fikir Havuzundan</option>
                <option value="content">Takvim İçeriğinden</option>
              </select>
              <input class="input grow" name="title" placeholder="Kaynak başlığı (isteğe bağlı, otomatik alınır)" maxlength="160">
            </div>
            <div id="ls-src-url-box" class="stack-sm">
              <input class="input" name="url" type="url" placeholder="https://ornek.com veya https://ornek.com/blog-yazisi">
              <label class="check small muted"><input type="checkbox" name="scanSite" id="ls-scan-site"> Tüm web sitesini tara (şirket sitesi için ana sayfa + alt sayfalardan LinkedIn fikirleri öner)</label>
            </div>
            <div id="ls-src-text-box" hidden><textarea class="textarea" name="text" rows="4" maxlength="45000" placeholder="Kendi düşüncelerini, notlarını veya makale metnini buraya yapıştır…"></textarea></div>
            <div id="ls-src-pdf-box" hidden><input class="input" name="file" id="ls-src-file" type="file" accept=".pdf,.txt,.md,application/pdf,text/plain"></div>
            <div id="ls-src-ref-box" hidden><select class="select" name="refId" id="ls-src-ref"></select></div>
            <div class="row"><button type="submit" class="btn btn-primary btn-sm">${icon('plus')}Kaynağı ekle</button></div>
          </form>

          ${sources.length ? `<ul class="stack-sm mt-3" style="list-style:none;padding:0;margin-bottom:0">${sources.map(s => `
            <li class="card" style="padding:10px 12px">
              <div class="row-between wrap gap-2">
                <div class="grow" style="min-width:0">
                  <b>${esc(s.title)}</b> <span class="tag">${esc(s.typeLabel)}</span>
                  <span class="pill ${s.status === 'tamamlandi' ? 'pill-ok' : 'pill-warn'}">${s.status === 'analiz_bekliyor' ? 'Analiz bekliyor' : s.status === 'fikirler_olusturuldu' ? 'Fikirler oluşturuldu' : 'Tamamlandı'}</span>
                  ${s.url ? `<div class="xsmall muted truncate">${esc(s.url)}</div>` : ''}
                  ${s.analysis && s.analysis.summary ? `<div class="small muted mt-1">${esc(s.analysis.summary)}</div>` : ''}
                </div>
                <div class="row gap-2">
                  <button type="button" class="btn btn-sm ${s.status === 'analiz_bekliyor' ? 'btn-primary' : ''}" data-ls-analyze="${esc(s.id)}">${icon('sparkle')}${s.status === 'analiz_bekliyor' ? 'Analiz et (fikirler çıkar)' : 'Yeni açılar üret'}</button>
                  <button type="button" class="btn btn-sm btn-ghost" data-ls-del-src="${esc(s.id)}" aria-label="Kaynağı sil">${icon('trash')}</button>
                </div>
              </div>
            </li>`).join('')}</ul>` : ''}
        </section>

        <section class="card">
          <div class="card-head">
            <h3>2. İçerik Fikirleri <span class="count">${ideaItems.length}</span></h3>
            <div class="row gap-2">
              <span class="xsmall muted">Hangisiyle başlayalım?</span>
              ${ideaItems.length > 1 ? `<button type="button" class="btn btn-sm btn-ghost" data-ls-all-pool>${icon('idea')}Hepsini havuza kaydet</button>` : ''}
            </div>
          </div>
          ${ideaItems.length ? `<div class="stack-sm">${ideaItems.map((it, idx) => {
            const src = srcMap.get(it.sourceId);
            return `<div class="card" style="padding:12px">
              <div class="row-between wrap gap-2">
                <div class="grow">
                  <div class="xsmall muted">${src ? esc(src.title) : 'Kaynak'} ${it.angleType ? `· ${esc(it.angleType)}` : ''}</div>
                  <b>${idx + 1}. ${esc(it.angleTitle)}</b>
                  ${it.angleSummary ? `<div class="small muted mt-1">${esc(it.angleSummary)}</div>` : ''}
                </div>
                <div class="row gap-2">
                  <button type="button" class="btn btn-sm btn-ghost" data-ls-to-pool="${esc(it.id)}" title="İçerik Fikirleri havuzuna kaydet">${icon('idea')}Havuza kaydet</button>
                  <button type="button" class="btn btn-sm btn-primary" data-ls-start="${esc(it.id)}">${icon('sparkle')}Bu fikirle başla</button>
                </div>
              </div>
            </div>`;
          }).join('')}</div>` : '<p class="small muted">Henüz bekleyen fikir yok. Yukarıdan bir kaynak ekleyip <b>Analiz et</b> butonuna bas.</p>'}
        </section>

        ${!workingItems.length && !readyItems.length && !doneItems.length ? `<p class="ls-flow small muted">Sonraki adımlar: <b>3. Üzerinde çalışılanlar</b> → <b>4. Paylaşıma hazır</b> → <b>5. Tamamlanan</b>. Bir fikri seçince burada görünür.</p>` : `
        <section class="card">
          <div class="card-head"><h3>3. Üzerinde Çalışılanlar <span class="count">${workingItems.length}</span></h3></div>
          ${workingItems.length ? `<div class="chips mb-3">${workingItems.map(it => `<button type="button" class="chip ${active && active.id === it.id ? 'active' : ''}" data-ls-open="${esc(it.id)}">${esc(it.draftTitle || it.angleTitle)} <em class="xsmall">(${esc(it.statusLabel)})</em></button>`).join('')}</div>` : '<p class="small muted">Üzerinde çalışılan içerik yok. Bir fikri seçerek başla.</p>'}

          ${active ? (() => {
            const src = srcMap.get(active.sourceId);
            const st = active.strategy || {};
            return `<div class="li-grid mt-2" data-ls-active="${esc(active.id)}">
              <div class="stack-sm">
                <div class="xsmall muted">Kaynak: <b>${esc(src ? src.title : '—')}</b> · Durum: <b>${esc(active.statusLabel)}</b></div>
                <div class="field"><label for="ls-ed-title">Başlık</label><input class="input" id="ls-ed-title" value="${esc(active.draftTitle || active.angleTitle)}"></div>
                <div class="field"><label for="ls-ed-text">LinkedIn Metni</label><textarea class="textarea li-text" id="ls-ed-text" rows="13">${esc(active.draftText)}</textarea></div>
                <div class="field"><label for="ls-ed-tags">Hashtag'ler</label><input class="input" id="ls-ed-tags" value="${esc((active.hashtags || []).join(' '))}"></div>
                ${active.issues.length ? `<ul class="li-issues">${active.issues.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}
                <div class="row wrap gap-2">
                  <button type="button" class="btn btn-sm" id="ls-save-manual">${icon('check')}Düzenlemeleri kaydet</button>
                  <button type="button" class="btn btn-sm" id="ls-simplify" title="Teknik veya mesleki terimleri sade, herkesin anlayacağı günlük dile çevir">${icon('sparkle')}Herkesin anlayacağı dile çevir</button>
                  <button type="button" class="btn btn-sm btn-ghost" id="ls-copy-draft">${icon('copy')}Kopyala</button>
                </div>

                <div class="card" style="padding:10px 12px;background:var(--surface-2)">
                  <div class="small strong mb-2">Asistanla Adım Adım İyileştir</div>
                  <div class="stack-sm mb-2" style="max-height:150px;overflow:auto">${(active.chat || []).map(c => `<div class="small"><b>${c.role === 'user' ? 'Sen:' : 'Asistan:'}</b> ${esc(c.text)}</div>`).join('')}</div>
                  <form id="ls-chat-form" class="row gap-2">
                    <input class="input input-sm grow" id="ls-chat-inp" placeholder="Ör. Girişi daha kişisel yap, teknik terimi sadeleştir…">
                    <button type="submit" class="btn btn-sm btn-primary">Uygula</button>
                  </form>
                </div>
              </div>

              <div class="stack-sm">
                <div class="card" style="padding:12px">
                  <div class="small strong mb-1">Paylaşım Formatı Önerisi</div>
                  ${active.formatReason ? `<p class="small muted mb-2">${esc(active.formatReason)}</p>` : ''}
                  <div class="stack-sm">${Object.entries(formats).map(([fk, fv]) => `
                    <label class="ai-opt" style="padding:8px 10px">
                      <input type="radio" name="ls-fmt" value="${fk}" ${(active.selectedFormat || active.recommendedFormat) === fk ? 'checked' : ''}>
                      <span><b>${esc(fv.label)}</b> ${active.recommendedFormat === fk ? '<span class="tag">Önerilen</span>' : ''}<span class="xsmall muted">${esc(fv.desc)}</span></span>
                    </label>`).join('')}</div>
                  <div class="row wrap gap-2 mt-2">
                    <button type="button" class="btn btn-sm" id="ls-save-fmt">Formatı onayla</button>
                    ${['gorselli', 'carousel', 'infografik'].includes(active.selectedFormat || active.recommendedFormat) ? `<a class="btn btn-sm btn-ghost" href="#/m/${esc(brand.id)}/post">${icon('palette')}Post Stüdyosunda tasarla</a>` : ''}
                  </div>
                </div>

                <div class="card" style="padding:12px">
                  <div class="small strong mb-2">Paylaşım Zamanı ve Strateji</div>
                  <dl class="dossier-dl small">
                    <dt>Önerilen gün</dt><dd>${esc(st.day || 'Salı – Perşembe')}</dd>
                    <dt>Saat aralığı</dt><dd>${esc(st.timeRange || '08:30 – 10:30')}</dd>
                    <dt>Hedef kitle</dt><dd>${esc(st.audience || '—')}</dd>
                    <dt>Giriş önerisi</dt><dd>${esc(st.hookTip || '—')}</dd>
                    <dt>Kapanış önerisi</dt><dd>${esc(st.closingTip || '—')}</dd>
                  </dl>
                  ${st.perfNote ? `<p class="xsmall muted mt-2">${esc(st.perfNote)}</p>` : ''}
                </div>

                <div class="row wrap gap-2">
                  <button type="button" class="btn btn-sm" id="ls-mark-ready">${icon('check')}Paylaşıma hazır</button>
                  <button type="button" class="btn btn-sm btn-primary" id="ls-mark-done">${icon('calendar')}Onayla ve tamamla</button>
                </div>
              </div>
            </div>`;
          })() : ''}
        </section>

        <div class="grid-2">
          <section class="card">
            <div class="card-head"><h3>4. Paylaşıma Hazır <span class="count">${readyItems.length}</span></h3></div>
            ${readyItems.length ? `<ul class="stack-sm" style="list-style:none;padding:0;margin:0">${readyItems.map(it => `<li class="card" style="padding:10px 12px">
              <div class="row-between wrap gap-2">
                <div class="grow"><b>${esc(it.draftTitle || it.angleTitle)}</b><div class="xsmall muted">${esc(formats[it.selectedFormat || it.recommendedFormat]?.label || '')}</div></div>
                <div class="row gap-2">
                  <button type="button" class="btn btn-sm btn-ghost" data-ls-open="${esc(it.id)}">Düzenle</button>
                  <button type="button" class="btn btn-sm btn-primary" data-ls-done="${esc(it.id)}">Tamamlandı</button>
                </div>
              </div>
            </li>`).join('')}</ul>` : '<p class="small muted">Henüz paylaşıma hazır içerik yok.</p>'}
          </section>

          <section class="card">
            <div class="card-head"><h3>5. Tamamlanan Paylaşımlar <span class="count">${doneItems.length}</span></h3></div>
            ${doneItems.length ? `<ul class="stack-sm" style="list-style:none;padding:0;margin:0">${doneItems.slice(0, 10).map(it => `<li class="card" style="padding:10px 12px">
              <div class="row-between wrap gap-2">
                <div class="grow"><b>${esc(it.draftTitle || it.angleTitle)}</b><div class="xsmall muted">${esc(formats[it.selectedFormat || it.recommendedFormat]?.label || '')} · Tamamlandı</div></div>
                <button type="button" class="btn btn-sm btn-ghost" data-ls-open="${esc(it.id)}">Aç</button>
              </div>
            </li>`).join('')}</ul>` : '<p class="small muted">Henüz tamamlanan paylaşım yok.</p>'}
          </section>
        </div>`}
      </div>`;

    // Kaynak türü seçimi form alanları
    const typeSel = host.querySelector('#ls-src-type');
    const syncSrcFields = () => {
      const v = typeSel.value;
      host.querySelector('#ls-src-url-box').hidden = v !== 'url';
      host.querySelector('#ls-src-text-box').hidden = v !== 'text';
      host.querySelector('#ls-src-pdf-box').hidden = v !== 'pdf';
      const refBox = host.querySelector('#ls-src-ref-box');
      refBox.hidden = !['post', 'prompt', 'idea', 'content'].includes(v);
      if (!refBox.hidden) {
        const refSel = host.querySelector('#ls-src-ref');
        const srcMapList = {
          post: posts.map(p => [p.id, `${p.title} (${p.kindLabel})`]),
          prompt: prompts.map(p => [p.id, p.title]),
          idea: ideas.map(i => [i.id, i.title]),
          content: contents.map(c => [c.id, `${c.title} (${c.typeLabel})`])
        }[v] || [];
        refSel.innerHTML = srcMapList.length
          ? srcMapList.map(([id, lbl]) => `<option value="${esc(id)}">${esc(lbl)}</option>`).join('')
          : '<option value="">Kayıt bulunamadı</option>';
      }
    };
    typeSel.addEventListener('change', syncSrcFields);
    syncSrcFields();

    // Kaynak ekleme
    host.querySelector('#ls-add-src').addEventListener('submit', async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const type = fd.get('type');
      const payload = { type, title: String(fd.get('title') || '').trim() };
      try {
        if (type === 'url') { payload.url = String(fd.get('url') || '').trim(); payload.scanSite = Boolean(host.querySelector('#ls-scan-site')?.checked); }
        else if (type === 'text') payload.text = String(fd.get('text') || '').trim();
        else if (type === 'pdf') {
          const f = host.querySelector('#ls-src-file').files[0];
          if (!f) throw new Error('Lütfen bir PDF veya metin dosyası seç.');
          payload.fileName = f.name;
          payload.fileBase64 = await fileToBase64(f);
        } else {
          payload.refId = String(fd.get('refId') || '');
        }
        await busy(e.submitter, () => api.linkedinAddSource(brand.id, payload));
        toast('Kaynak eklendi. Şimdi "Analiz et" ile 3 paylaşım fikri çıkarabilirsin.', 'success');
        draw();
      } catch (err) { toast(err.message, 'error'); }
    });

    // Aktif çalışma alanı olayları
    const chatForm = host.querySelector('#ls-chat-form');
    if (chatForm && active) {
      chatForm.addEventListener('submit', async e => {
        e.preventDefault();
        const inp = host.querySelector('#ls-chat-inp');
        const inst = inp.value.trim();
        if (!inst) return;
        try {
          await busyTimer(e.submitter, () => api.linkedinReviseItem(brand.id, active.id, { instruction: inst, model: (host.querySelector('#ls-model') || {}).value || null }), 'Düzenliyor');
          draw();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
    const saveManual = host.querySelector('#ls-save-manual');
    if (saveManual && active) {
      saveManual.addEventListener('click', async () => {
        try {
          await busy(saveManual, () => api.linkedinReviseItem(brand.id, active.id, {
            draftTitle: host.querySelector('#ls-ed-title').value,
            draftText: host.querySelector('#ls-ed-text').value,
            hashtags: host.querySelector('#ls-ed-tags').value
          }));
          toast('Düzenlemeler kaydedildi.', 'success');
          draw();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
    const simplifyBtn = host.querySelector('#ls-simplify');
    if (simplifyBtn && active) {
      simplifyBtn.addEventListener('click', async () => {
        try {
          await busyTimer(simplifyBtn, () => api.linkedinReviseItem(brand.id, active.id, {
            instruction: 'Bu metindeki teknik, hukuki veya sektörel ağır terimleri herkesin (alan dışından okuyanların da) ilk okuyuşta kolayca anlayacağı sade, akıcı günlük Türkçeye dönüştür. Somut sayıları, tarihleri ve gerçek bilgileri koru; gereksiz klişe ekleme.',
            model: (host.querySelector('#ls-model') || {}).value || null
          }), 'Sadeleştiriyor');
          toast('Metin herkesin anlayacağı sade dile dönüştürüldü.', 'success');
          draw();
        } catch (err) { toast(err.message, 'error'); }
      });
    }
    const copyDraft = host.querySelector('#ls-copy-draft');
    if (copyDraft && active) {
      copyDraft.addEventListener('click', async () => {
        const txt = host.querySelector('#ls-ed-text').value.trim();
        const tags = host.querySelector('#ls-ed-tags').value.trim();
        try { await navigator.clipboard.writeText(tags ? `${txt}\n\n${tags}` : txt); toast('LinkedIn metni kopyalandı.', 'success'); } catch { toast('Kopyalanamadı.', 'error'); }
      });
    }
    const saveFmt = host.querySelector('#ls-save-fmt');
    if (saveFmt && active) {
      saveFmt.addEventListener('click', async () => {
        const sel = host.querySelector('input[name="ls-fmt"]:checked');
        if (!sel) return;
        try { await busy(saveFmt, () => api.linkedinSelectFormat(brand.id, active.id, sel.value)); toast('Format seçildi.', 'success'); draw(); } catch (err) { toast(err.message, 'error'); }
      });
    }
    const markReady = host.querySelector('#ls-mark-ready');
    if (markReady && active) {
      markReady.addEventListener('click', async () => {
        try { await busy(markReady, () => api.linkedinCompleteItem(brand.id, active.id, { status: 'paylasima_hazir' })); toast('Paylaşıma hazır olarak işaretlendi.', 'success'); activeItemId = null; draw(); } catch (err) { toast(err.message, 'error'); }
      });
    }
    const markDone = host.querySelector('#ls-mark-done');
    if (markDone && active) {
      markDone.addEventListener('click', async () => {
        try { await busy(markDone, () => api.linkedinCompleteItem(brand.id, active.id, { status: 'tamamlandi' })); toast('Paylaşım tamamlandı ve takvime eklendi.', 'success'); activeItemId = null; draw(); } catch (err) { toast(err.message, 'error'); }
      });
    }
  }

  host.onclick = async e => {
    const an = e.target.closest('[data-ls-analyze]');
    if (an) {
      try {
        const r = await busyTimer(an, () => api.linkedinAnalyzeSource(brand.id, an.dataset.lsAnalyze, { model: (host.querySelector('#ls-model') || {}).value || null }), 'Analiz ediyor');
        toast(r.assistantPrompt || '3 paylaşım fikri çıkarıldı.', 'success', 5000);
        draw();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const del = e.target.closest('[data-ls-del-src]');
    if (del) {
      if (!confirm('Bu kaynak ve bağlı bekleyen fikirler silinsin mi?')) return;
      try { await api.linkedinRemoveSource(brand.id, del.dataset.lsDelSrc); draw(); } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const tp = e.target.closest('[data-ls-to-pool]');
    if (tp) {
      try {
        const r = await busy(tp, () => api.linkedinSaveToPool(brand.id, tp.dataset.lsToPool));
        toast(r.alreadySaved ? 'Bu fikir zaten havuzda kayıtlı.' : 'Fikir havuzuna (LinkedIn) kaydedildi.', 'success');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const ap = e.target.closest('[data-ls-all-pool]');
    if (ap) {
      const btns = [...host.querySelectorAll('[data-ls-to-pool]')];
      let added = 0;
      try {
        await busy(ap, async () => {
          for (const b of btns) {
            const r = await api.linkedinSaveToPool(brand.id, b.dataset.lsToPool);
            if (!r.alreadySaved) added++;
          }
        });
        toast(added ? `${added} yeni fikir havuza kaydedildi.` : 'Bu fikirlerin tümü zaten havuzda kayıtlı.', 'success');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const st = e.target.closest('[data-ls-start]');
    if (st) {
      try {
        const r = await busyTimer(st, () => api.linkedinDraftItem(brand.id, st.dataset.lsStart, { model: (host.querySelector('#ls-model') || {}).value || null }), 'Hazırlıyor');
        activeItemId = r.item.id;
        toast('Taslak ve format önerisi hazırlandı.', 'success');
        draw();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const op = e.target.closest('[data-ls-open]');
    if (op) { activeItemId = op.dataset.lsOpen; draw(); return; }
    const dn = e.target.closest('[data-ls-done]');
    if (dn) {
      try { await busy(dn, () => api.linkedinCompleteItem(brand.id, dn.dataset.lsDone, { status: 'tamamlandi' })); toast('Tamamlandı.', 'success'); draw(); } catch (err) { toast(err.message, 'error'); }
    }
  };

  await draw();
}
