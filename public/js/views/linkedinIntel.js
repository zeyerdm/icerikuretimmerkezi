// LinkedIn İçerik İstihbaratı (Faz 1: Kaynaklarım & Keşfedilen İçerikler · Faz 2: Gemini Analiz & Fırsatlar)
import { api } from '../api.js';
import { esc, icon, toast } from '../ui.js';
import { busyTimer, modelSelect, aiNote } from '../aiPicker.js';
import { state } from '../app.js';

const fmtDate = iso => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
  return d.toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export function mountLinkedinIntel(root, brand, models = null) {
  if (!root) return;
  const meta = (state.meta && state.meta.linkedinIntel) || {};
  const SOURCE_TYPES = meta.sourceTypes || {
    web: 'Web sitesi',
    blog: 'Blog bağlantısı',
    rss: 'RSS / Atom',
    sitemap: 'Sitemap',
    article: 'Tekil makale',
    manual: 'Manuel kaynak'
  };
  const SCAN_FREQS = meta.scanFrequencies || { manual: 'Elle', daily: 'Günlük', weekly: 'Haftalık' };
  const ARTICLE_STATUSES = meta.articleStatuses || {
    analiz_bekliyor: 'Analiz bekliyor',
    analiz_edildi: 'Analiz edildi',
    firsat_olusturuldu: 'Fırsat oluşturuldu',
    arsivlendi: 'Arşivlendi'
  };
  const ACCOUNT_TYPES = meta.accountTypes || { sirket: 'Şirket hesabı', kisisel: 'Kurucu / kişisel hesap' };
  const OPP_STATUSES = meta.opportunityStatuses || {
    bekliyor: 'Bekliyor',
    secildi: 'Seçildi',
    fikir_havuzuna_aktarildi: 'Fikir havuzuna aktarıldı',
    planlandi: 'Planlandı',
    reddedildi: 'Reddedildi'
  };
  const PUBLISH_STAGES = meta.publishStages || {
    fikir_asamasinda: 'Fikir aşamasında',
    hazirlaniyor: 'Hazırlanıyor',
    onay_bekliyor: 'Onay bekliyor',
    yayina_hazir: 'Yayına hazır',
    yayinlandi: 'Yayınlandı',
    arsivlendi: 'Arşivlendi'
  };

  let subTab = 'sources'; // sources | articles | opportunities | plan
  let sources = [];
  let articles = [];
  let opportunities = [];
  let planData = { items: [], summary: { total: 0, byAccount: { sirket: 0, kisisel: 0 }, byPillar: {}, angleInsights: [] } };
  let selectedArticle = null;
  let selectedAnalysis = null;
  let selectedArticleOpps = [];
  let filters = { sourceId: '', status: '', q: '' };
  let oppFilters = { status: '', accountType: '', pillar: '' };
  let showManualBox = false;
  let lastAiNote = '';
  let selectedOpp = null;
  let oppDraftState = null; // { opportunity, article, verifiableFacts, draft }
  let styleExamplesText = '';

  const loadData = async () => {
    const [sr, ar, or, pr] = await Promise.all([
      api.liIntelSources(brand.id).catch(() => ({ sources: [] })),
      api.liIntelArticles(brand.id, filters).catch(() => ({ articles: [] })),
      api.liIntelOpportunities(brand.id, oppFilters).catch(() => ({ opportunities: [] })),
      api.liIntelPlan(brand.id).catch(() => ({ items: [], summary: { total: 0, byAccount: { sirket: 0, kisisel: 0 }, byPillar: {}, angleInsights: [] } }))
    ]);
    sources = sr.sources || [];
    articles = ar.articles || [];
    opportunities = or.opportunities || [];
    planData = pr || planData;
  };

  const renderSources = () => {
    const typeOpts = Object.entries(SOURCE_TYPES).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('');
    const freqOpts = Object.entries(SCAN_FREQS).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('');
    return `
      <div class="lii-grid">
        <div class="card">
          <div class="card-head">
            <h3>Yeni Kaynak Ekle</h3>
            <span class="xsmall muted">${sources.length}/25 kaynak</span>
          </div>
          <p class="small muted mb-3">${esc(brand.name)} için takip edilecek blog, web sitesi, RSS/Atom, Sitemap veya tekil makale ekle.</p>
          <div class="field">
            <label for="lii-src-type">Kaynak türü</label>
            <select class="select" id="lii-src-type">${typeOpts}</select>
          </div>
          <div class="field mt-2" id="lii-src-url-wrap">
            <label for="lii-src-url">Kaynak adresi (URL)</label>
            <input class="input" id="lii-src-url" placeholder="https://ornek.com/blog veya .../feed.xml">
          </div>
          <div class="field mt-2">
            <label for="lii-src-label">Kaynak adı</label>
            <input class="input" id="lii-src-label" maxlength="100" placeholder="Ör. Sektör Blogu (boşsa alan adı kullanılır)">
          </div>
          <div class="field mt-2">
            <label for="lii-src-freq">Tarama sıklığı</label>
            <select class="select" id="lii-src-freq">${freqOpts}</select>
          </div>
          <div class="row mt-3">
            <button type="button" class="btn btn-primary" id="lii-add-src">${icon('plus')}Kaynak ekle</button>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h3>Takip edilen kaynaklar (${sources.length})</h3>
            ${sources.some(s => s.enabled && s.sourceType !== 'manual') ? `<button type="button" class="btn btn-sm" id="lii-scan-all">${icon('refresh')}Tümünü tara</button>` : ''}
          </div>
          ${sources.length ? `
            <ul class="lii-list">
              ${sources.map(s => `
                <li class="lii-card ${s.enabled ? '' : 'is-paused'}">
                  <div class="lii-card-top">
                    <div>
                      <strong>${esc(s.label)}</strong>
                      <span class="badge ml-1">${esc(s.sourceTypeLabel)}</span>
                      <span class="badge ml-1">${esc(s.scanFrequencyLabel)}</span>
                      ${s.enabled ? '' : '<span class="badge ml-1">Pasif</span>'}
                    </div>
                    <div class="row">
                      ${s.sourceType !== 'manual' ? `<button type="button" class="btn btn-sm" data-scan-src="${esc(s.id)}">${icon('refresh')}${s.lastError ? 'Yeniden dene' : 'Şimdi tara'}</button>` : ''}
                      <button type="button" class="btn btn-sm btn-ghost" data-toggle-src="${esc(s.id)}" data-enabled="${s.enabled ? '1' : '0'}">${s.enabled ? 'Duraklat' : 'Aktifleştir'}</button>
                      <button type="button" class="btn btn-sm btn-ghost" data-del-src="${esc(s.id)}" title="Sil">${icon('trash')}</button>
                    </div>
                  </div>
                  ${s.url ? `<div class="xsmall muted mt-1"><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url)}</a></div>` : ''}
                  <div class="xsmall muted mt-1">
                    Son tarama: ${esc(fmtDate(s.lastFetchedAt))} · Son yeni içerik: ${esc(fmtDate(s.lastItemAt))} · Toplam keşif: <b>${s.articleCount}</b>
                  </div>
                  ${s.lastError ? `<div class="lii-err xsmall mt-1">Son tarama hatası: ${esc(s.lastError)}</div>` : ''}
                </li>
              `).join('')}
            </ul>
          ` : '<p class="small muted">Henüz LinkedIn istihbarat kaynağı eklenmemiş. Soldan bir blog, RSS, Sitemap veya web sitesi ekleyin.</p>'}
        </div>
      </div>
    `;
  };

  const renderArticles = () => {
    const srcOpts = `<option value="">Tüm kaynaklar</option>` + sources.map(s => `<option value="${esc(s.id)}" ${filters.sourceId === s.id ? 'selected' : ''}>${esc(s.label)}</option>`).join('');
    const stOpts = `<option value="">Tüm durumlar</option>` + Object.entries(ARTICLE_STATUSES).map(([k, v]) => `<option value="${esc(k)}" ${filters.status === k ? 'selected' : ''}>${esc(v)}</option>`).join('');
    return `
      <div class="card">
        <div class="card-head">
          <h3>Keşfedilen İçerikler (${articles.length})</h3>
          <button type="button" class="btn btn-sm" id="lii-toggle-manual">${icon('plus')}Manuel makale / URL ekle</button>
        </div>

        ${showManualBox ? `
          <div class="lii-manual-box mb-3">
            <div class="row wrap">
              <div class="field grow"><label for="lii-m-title">Makale başlığı</label><input class="input" id="lii-m-title" placeholder="Ör. Yapay Zekâ Düzenlemeleri 2026 Özeti"></div>
              <div class="field grow"><label for="lii-m-url">Bağlantı (isteğe bağlı — boşsa metin gir)</label><input class="input" id="lii-m-url" placeholder="https://..."></div>
            </div>
            <div class="field mt-2"><label for="lii-m-body">Makale metni / özet (URL verilirse otomatik çekilir)</label><textarea class="textarea" id="lii-m-body" rows="4" placeholder="Doğrudan metin yapıştırabilirsiniz..."></textarea></div>
            <div class="row mt-2">
              <button type="button" class="btn btn-primary btn-sm" id="lii-m-save">İçeriğe ekle</button>
              <button type="button" class="btn btn-ghost btn-sm" id="lii-m-cancel">İptal</button>
            </div>
          </div>
        ` : ''}

        <div class="row wrap mb-3">
          <input class="input grow" id="lii-f-q" value="${esc(filters.q)}" placeholder="Başlık veya özet ara…">
          <select class="select w-auto" id="lii-f-src" aria-label="Kaynak filtresi">${srcOpts}</select>
          <select class="select w-auto" id="lii-f-status" aria-label="Durum filtresi">${stOpts}</select>
        </div>

        ${articles.length ? `
          <div class="lii-articles">
            ${articles.map(a => `
              <article class="lii-art-card ${selectedArticle && selectedArticle.id === a.id ? 'is-active' : ''}">
                <div class="lii-card-top">
                  <div>
                    <span class="badge">${esc(a.sourceLabel)}</span>
                    <span class="badge ml-1">${esc(a.statusLabel)}</span>
                    ${a.topicCategory ? `<span class="badge ml-1">${esc(a.topicCategory)}</span>` : ''}
                  </div>
                  <span class="xsmall muted">${esc(fmtDate(a.publishedAt || a.discoveredAt))}</span>
                </div>
                <h4 class="mt-2">${esc(a.title)}</h4>
                ${a.summary ? `<p class="small muted mt-1">${esc(a.summary.slice(0, 220))}${a.summary.length > 220 ? '…' : ''}</p>` : ''}
                <div class="row wrap mt-2">
                  <button type="button" class="btn btn-sm btn-primary" data-analyze-art="${esc(a.id)}">${icon('sparkle')}${a.status === 'analiz_bekliyor' ? 'Analiz Et' : 'Yeniden Analiz Et'}</button>
                  <button type="button" class="btn btn-sm" data-open-art="${esc(a.id)}">İncele</button>
                  ${a.url ? `<a class="btn btn-sm btn-ghost" href="${esc(a.url)}" target="_blank" rel="noopener">Kaynağa git</a>` : ''}
                  ${a.status !== 'arsivlendi'
                    ? `<button type="button" class="btn btn-sm btn-ghost" data-art-status="${esc(a.id)}" data-next="arsivlendi">Arşivle</button>`
                    : `<button type="button" class="btn btn-sm btn-ghost" data-art-status="${esc(a.id)}" data-next="analiz_bekliyor">Arşivden çıkar</button>`}
                </div>
              </article>
            `).join('')}
          </div>
        ` : '<p class="small muted">Bu filtreye uygun keşfedilmiş içerik yok. Takip edilen kaynaklar sekmesinden tarama başlatabilir veya manuel makale ekleyebilirsiniz.</p>'}
      </div>

      ${selectedArticle ? `
        <div class="card mt-3">
          <div class="card-head">
            <h3>${esc(selectedArticle.title)}</h3>
            <div class="row">
              ${models ? modelSelect(models, 'kesif_analiz', { id: 'lii-ana-model' }) : ''}
              <button type="button" class="btn btn-sm btn-primary" data-analyze-art="${esc(selectedArticle.id)}">${icon('sparkle')}Gemini ile Analiz Et</button>
              <button type="button" class="btn btn-sm btn-ghost" id="lii-close-art">Kapat</button>
            </div>
          </div>
          <div class="xsmall muted mb-2">
            Kaynak: <b>${esc(selectedArticle.sourceLabel)}</b> · Keşfedilme: ${esc(fmtDate(selectedArticle.discoveredAt))} · Durum: <b>${esc(selectedArticle.statusLabel)}</b>
            ${selectedArticle.relevanceScore ? ` · Marka uyumu: <b>${selectedArticle.relevanceScore}/100</b>` : ''}
            ${selectedArticle.url ? ` · <a href="${esc(selectedArticle.url)}" target="_blank" rel="noopener">${esc(selectedArticle.url)}</a>` : ''}
          </div>
          ${selectedAnalysis ? `
            <div class="lii-analysis-box mb-3">
              <div class="row wrap mb-1">
                <strong>Analiz Özeti</strong>
                <span class="badge">${esc(selectedAnalysis.topicCategory || 'Genel')}</span>
                <span class="badge">Uyum: ${selectedAnalysis.brandRelevanceScore}/100</span>
                ${lastAiNote ? `<span class="xsmall muted">${esc(lastAiNote)}</span>` : ''}
              </div>
              <p class="small mb-2">${esc(selectedAnalysis.summary)}</p>
              <p class="xsmall muted mb-2"><b>Marka ilgisi:</b> ${esc(selectedAnalysis.brandRelevanceReason)}</p>
              ${selectedAnalysis.verifiableFacts && selectedAnalysis.verifiableFacts.length ? `
                <div class="lii-facts">
                  <strong class="xsmall">Kaynaktaki Doğrulanabilir Bilgiler (yorumdan ayrıştırılmış):</strong>
                  <ul>${selectedAnalysis.verifiableFacts.map(f => `<li class="xsmall">${esc(f)}</li>`).join('')}</ul>
                </div>
              ` : ''}
              ${selectedArticleOpps.length ? `
                <div class="mt-2 row wrap">
                  <span class="xsmall"><b>${selectedArticleOpps.length}</b> içerik fırsatı çıkarıldı.</span>
                  <button type="button" class="btn btn-sm" id="lii-goto-opps">Fırsatları Gör</button>
                </div>
              ` : ''}
            </div>
          ` : ''}
          <div class="lii-body-box">
            ${selectedArticle.body ? esc(selectedArticle.body) : esc(selectedArticle.summary || 'Makale metni önbelleğe alınmamış.')}
          </div>
        </div>
      ` : ''}
    `;
  };

  const renderOpportunities = () => {
    const pillars = [...new Set(opportunities.map(o => o.pillarName).filter(Boolean))];
    const stOpts = `<option value="">Tüm durumlar</option>` + Object.entries(OPP_STATUSES).map(([k, v]) => `<option value="${esc(k)}" ${oppFilters.status === k ? 'selected' : ''}>${esc(v)}</option>`).join('');
    const accOpts = `<option value="">Tüm hesaplar</option>` + Object.entries(ACCOUNT_TYPES).map(([k, v]) => `<option value="${esc(k)}" ${oppFilters.accountType === k ? 'selected' : ''}>${esc(v)}</option>`).join('');
    const pilOpts = `<option value="">Tüm sütunlar</option>` + pillars.map(p => `<option value="${esc(p)}" ${oppFilters.pillar === p ? 'selected' : ''}>${esc(p)}</option>`).join('');
    return `
      <div class="card">
        <div class="card-head">
          <div>
            <h3>İçerik Fırsatları (${opportunities.length})</h3>
            <p class="xsmall muted">Keşfedilen makalelerden markanın sütunlarına ve Şirket / Kurucu hesaplarına göre çıkarılan LinkedIn açıları.</p>
          </div>
          <div class="row wrap">
            <button type="button" class="btn btn-sm" id="lii-launch-plan">${icon('sparkle')}İlk 9 Paylaşım Planı Oluştur</button>
          </div>
        </div>

        <div class="row wrap mb-3">
          <select class="select w-auto" id="lii-opp-status" aria-label="Durum">${stOpts}</select>
          <select class="select w-auto" id="lii-opp-acc" aria-label="Hesap">${accOpts}</select>
          <select class="select w-auto" id="lii-opp-pillar" aria-label="Sütun">${pilOpts}</select>
        </div>

        ${opportunities.length ? `
          <div class="lii-articles">
            ${opportunities.map(o => `
              <article class="lii-opp-card ${o.isRecommended ? 'is-rec' : ''}">
                <div class="lii-card-top">
                  <div class="row wrap">
                    ${o.isRecommended ? '<span class="badge lii-badge-rec">Önerilen başlangıç</span>' : ''}
                    <span class="badge">${esc(o.accountTypeLabel)}</span>
                    ${o.pillarName ? `<span class="badge">${esc(o.pillarName)}</span>` : ''}
                  </div>
                  <span class="xsmall muted">Öncelik: <b>${o.priorityScore}</b>/100</span>
                </div>
                <h4 class="mt-2">${esc(o.title)}</h4>
                <div class="xsmall muted mt-1">${esc(o.angleTypeLabel)} · Format: <b>${esc(o.recommendedFormatLabel)}</b></div>
                ${o.summary ? `<p class="small mt-2">${esc(o.summary)}</p>` : ''}
                ${o.rationale ? `<p class="xsmall muted mt-1"><b>Gerekçe:</b> ${esc(o.rationale)}</p>` : ''}
                ${o.targetAudience ? `<p class="xsmall muted"><b>Hedef kitle:</b> ${esc(o.targetAudience)}</p>` : ''}
                ${o.articleTitle ? `<div class="xsmall muted mt-1">Kaynak: ${o.articleUrl ? `<a href="${esc(o.articleUrl)}" target="_blank" rel="noopener">${esc(o.articleTitle)}</a>` : esc(o.articleTitle)}</div>` : ''}
                <div class="row wrap mt-3">
                  <span class="badge">${esc(o.statusLabel)}</span>
                  <span class="spacer"></span>
                  <button type="button" class="btn btn-sm btn-primary" data-write-opp="${esc(o.id)}">${icon('sparkle')}${o.linkedinItemId ? 'Taslağı Aç' : 'Post Yaz'}</button>
                  ${o.ideaId
                    ? '<span class="badge">Havuzda ✓</span>'
                    : `<button type="button" class="btn btn-sm" data-opp-pool="${esc(o.id)}">Fikir Havuzuna Aktar</button>`}
                  <button type="button" class="btn btn-sm" data-opp-studio="${esc(o.id)}" data-target="post">Post stüdyosu</button>
                  <button type="button" class="btn btn-sm" data-opp-studio="${esc(o.id)}" data-target="prompt">Prompt stüdyosu</button>
                  ${o.contentId
                    ? '<span class="badge">Planda ✓</span>'
                    : `<button type="button" class="btn btn-sm" data-opp-plan="${esc(o.id)}">Yayın Planına Ekle</button>`}
                  ${o.status === 'bekliyor' ? `<button type="button" class="btn btn-sm btn-ghost" data-opp-status="${esc(o.id)}" data-next="secildi">Seç</button>` : ''}
                  ${o.status !== 'reddedildi' ? `<button type="button" class="btn btn-sm btn-ghost" data-opp-status="${esc(o.id)}" data-next="reddedildi">Ele</button>` : `<button type="button" class="btn btn-sm btn-ghost" data-opp-status="${esc(o.id)}" data-next="bekliyor">Geri al</button>`}
                </div>
              </article>
            `).join('')}
          </div>
        ` : '<p class="small muted">Henüz içerik fırsatı yok. Keşfedilen İçerikler sekmesinden bir makaleyi analiz edin veya "İlk 9 Paylaşım Planı Oluştur" butonunu kullanın.</p>'}
      </div>
      ${renderOppWriter()}
    `;
  };

  const SAMPLE_STYLE = `Hukuk dünyası değişiyor. Teknoloji, bu değişimin merkezinde yer alıyor.\n\nBilgiye erişim, hukuki araştırma ve çalışma süreçleri her geçen gün dijitalleşirken hukuk profesyonellerinin ihtiyaçları da dönüşüyor.\n\n* Bilginin güvenilirliği\n* Kaynakların doğrulanabilirliği\n* İnsan denetimi\n\nSizce bu dönüşüm çalışma alışkanlıklarını en çok hangi alanda değiştirecek?`;

  const renderOppWriter = () => {
    if (!selectedOpp || !oppDraftState) return '';
    const o = oppDraftState.opportunity || selectedOpp;
    const d = oppDraftState.draft;
    const facts = oppDraftState.verifiableFacts || [];
    const art = oppDraftState.article;
    return `
      <div class="card mt-3" id="lii-writer-card">
        <div class="card-head">
          <div>
            <h3>LinkedIn Post Yazarı: ${esc(o.title)}</h3>
            <span class="xsmall muted">${esc(o.accountTypeLabel)}${o.pillarName ? ` · ${esc(o.pillarName)}` : ''} · Format: ${esc(o.recommendedFormatLabel)}</span>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" id="lii-close-writer">Kapat</button>
        </div>

        ${art || facts.length ? `
          <div class="lii-analysis-box mb-3">
            ${art ? `<div class="xsmall mb-1"><b>Kaynak:</b> ${art.url ? `<a href="${esc(art.url)}" target="_blank" rel="noopener">${esc(art.title)}</a>` : esc(art.title)}</div>` : ''}
            ${facts.length ? `<div class="lii-facts"><strong class="xsmall">Doğrulanabilir Kaynak Bilgileri:</strong><ul>${facts.map(f => `<li class="xsmall">${esc(f)}</li>`).join('')}</ul></div>` : ''}
          </div>
        ` : ''}

        <div class="row wrap mb-2">
          <select class="select w-auto" id="lii-w-voice" aria-label="Hesap sesi">
            <option value="sirket" ${(d ? d.voice : o.accountType) === 'sirket' ? 'selected' : ''}>Şirket hesabı</option>
            <option value="kisisel" ${(d ? d.voice : o.accountType) === 'kisisel' ? 'selected' : ''}>Kurucu / kişisel hesap</option>
          </select>
          <input class="input w-auto" id="lii-w-person" value="${esc((d && d.person) || '')}" placeholder="Kimin adına? (kişisel hesap için)">
          ${models ? modelSelect(models, 'linkedin_yazim', { id: 'lii-w-model' }) : ''}
          <button type="button" class="btn btn-sm btn-ghost" id="lii-style-preset" title="Kısa paragraflı, madde işaretli örnek ritmi doldur">Örnek Ritim Yükle</button>
          <button type="button" class="btn btn-sm btn-primary" id="lii-draft-gen">${icon('sparkle')}${d ? 'Yeniden Üret' : 'Post Üret (OpenAI)'}</button>
        </div>

        <details class="mb-3">
          <summary class="xsmall muted" style="cursor:pointer;">Örnek Dil / Stil Referansı ve Ek Talimat (isteğe bağlı)</summary>
          <textarea class="textarea mt-2" id="lii-w-style" rows="4" placeholder="Beğendiğiniz örnek LinkedIn postunu buraya yapıştırabilirsiniz (üslup ve ritim referansı alınır).">${esc(styleExamplesText)}</textarea>
          <input class="input mt-2" id="lii-w-inst" placeholder="Ek talimat (ör. Sonda web sitesi bağlantısı ver, 4 madde listele)">
        </details>

        ${d ? `
          <div class="field"><label for="lii-w-title">Başlık</label><input class="input" id="lii-w-title" value="${esc(d.title || '')}"></div>
          <div class="field mt-2"><label for="lii-w-text">Paylaşım Metni (${(d.text || '').length} karakter)</label><textarea class="textarea li-text" id="lii-w-text" rows="12">${esc(d.text || '')}</textarea></div>
          <div class="field mt-2"><label for="lii-w-tags">Hashtag'ler</label><input class="input" id="lii-w-tags" value="${esc((d.hashtags || []).join(' '))}"></div>

          ${d.qualityReport ? `
            <div class="lii-analysis-box mt-2">
              <strong class="xsmall">Kalite & Kaynak Kontrolü (${d.qualityReport.score}/100)</strong>
              ${d.qualityReport.factualWarnings && d.qualityReport.factualWarnings.length ? `<p class="xsmall lii-err mt-1">${esc(d.qualityReport.factualWarnings.join(' · '))}</p>` : '<p class="xsmall muted mt-1">Kaynak dışı iddia / uydurma veri tespit edilmedi.</p>'}
              ${d.qualityReport.issues && d.qualityReport.issues.length ? `<ul class="xsmall mt-1">${d.qualityReport.issues.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
            </div>
          ` : ''}

          <div class="row wrap mt-3">
            <input class="input grow" id="lii-w-rev-inst" placeholder="Revizyon isteği (ör. Girişi daha çarpıcı yap, biraz kısalt)">
            <button type="button" class="btn btn-sm" id="lii-draft-rev">Revize Et</button>
            <button type="button" class="btn btn-sm" id="lii-draft-simp">${icon('sparkle')}Herkesin Anlayacağı Dile Çevir</button>
            <button type="button" class="btn btn-sm" id="lii-draft-check">Kalite & Kaynak Kontrolü</button>
            <button type="button" class="btn btn-sm" id="lii-draft-copy">${icon('copy')}Kopyala</button>
            <button type="button" class="btn btn-sm btn-primary" id="lii-draft-save">Kaydet</button>
          </div>

          ${d.alternatives && d.alternatives.length ? `
            <div class="mt-3">
              <strong class="xsmall muted">Alternatif Giriş / Açı Önerileri:</strong>
              <div class="lii-articles mt-1">
                ${d.alternatives.map((alt, idx) => `
                  <div class="lii-card">
                    <div class="xsmall"><b>${esc(alt.label || `Alternatif ${idx + 1}`)}</b></div>
                    <p class="xsmall muted mt-1">${esc(alt.text || '')}</p>
                    <button type="button" class="btn btn-sm btn-ghost mt-1" data-use-alt="${idx}">Bu Metni Kullan</button>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        ` : '<p class="small muted">Taslak oluşturmak için yukarıdan "Post Üret (OpenAI)" butonuna basın.</p>'}
      </div>
    `;
  };

  const renderPlan = () => {
    const items = planData.items || [];
    const sum = planData.summary || { total: 0, byAccount: { sirket: 0, kisisel: 0 }, byPillar: {}, angleInsights: [] };
    const stageOpts = cur => Object.entries(PUBLISH_STAGES).map(([k, v]) => `<option value="${esc(k)}" ${cur === k ? 'selected' : ''}>${esc(v)}</option>`).join('');
    return `
      <div class="card">
        <div class="card-head">
          <div>
            <h3>Yayın Planı & Performans (${items.length})</h3>
            <p class="xsmall muted">Şirket: <b>${sum.byAccount.sirket || 0}</b> · Kurucu: <b>${sum.byAccount.kisisel || 0}</b>${Object.entries(sum.byPillar || {}).map(([k, v]) => ` · ${esc(k)}: <b>${v}</b>`).join('')}</p>
          </div>
          <button type="button" class="btn btn-sm" id="lii-learn-btn">${icon('sparkle')}Öğrenilen Tercih Önerisi Oluştur</button>
        </div>

        ${sum.angleInsights && sum.angleInsights.length ? `
          <div class="lii-analysis-box mb-3">
            <strong class="xsmall">Performans Özeti (Açı Bazlı Ortalama Etkileşim):</strong>
            <div class="row wrap mt-1">
              ${sum.angleInsights.map(a => `<span class="badge">${esc(a.angle)}: %${a.avgEngagementRate} (${a.count})</span>`).join('')}
            </div>
          </div>
        ` : ''}

        ${items.length ? `
          <ul class="lii-list">
            ${items.map(it => `
              <li class="lii-card" data-plan-row="${esc(it.id)}">
                <div class="lii-card-top">
                  <div>
                    <strong>${esc(it.title)}</strong>
                    <span class="badge ml-1">${esc(it.accountTypeLabel)}</span>
                    ${it.pillarName ? `<span class="badge ml-1">${esc(it.pillarName)}</span>` : ''}
                    <span class="badge ml-1">${esc(it.publishStageLabel)}</span>
                  </div>
                  ${it.performance ? `<span class="badge lii-badge-rec">Etkileşim: %${it.performance.engagementRate} (${it.performance.impressions} gösterim)</span>` : ''}
                </div>

                ${it.draftText ? `<p class="small muted mt-2">${esc(it.draftText.slice(0, 220))}${it.draftText.length > 220 ? '…' : ''}</p>` : ''}

                <div class="row wrap mt-2">
                  <select class="select w-auto" data-stage-sel="${esc(it.id)}" aria-label="Yayın aşaması">${stageOpts(it.publishStage)}</select>
                  <input class="input w-auto" type="datetime-local" data-stage-date="${esc(it.id)}" value="${esc((it.scheduledAt || '').slice(0, 16))}" aria-label="Yayın tarihi">
                  <input class="input grow" data-stage-url="${esc(it.id)}" value="${esc(it.publishedUrl || '')}" placeholder="Yayınlanan LinkedIn gönderi bağlantısı (isteğe bağlı)">
                  <button type="button" class="btn btn-sm btn-primary" data-save-stage="${esc(it.id)}">Güncelle</button>
                  <button type="button" class="btn btn-sm" data-write-opp="${esc(it.id)}">Metni Aç</button>
                </div>

                <details class="mt-2">
                  <summary class="xsmall muted" style="cursor:pointer;">Performans Verisi Gir (Gösterim / Beğeni / Yorum / Tıklama)</summary>
                  <div class="row wrap mt-2">
                    <input class="input w-auto" type="number" min="0" placeholder="Gösterim" data-pf-imp="${esc(it.id)}" value="${it.performance ? it.performance.impressions : ''}">
                    <input class="input w-auto" type="number" min="0" placeholder="Erişim" data-pf-rch="${esc(it.id)}" value="${it.performance ? it.performance.reach : ''}">
                    <input class="input w-auto" type="number" min="0" placeholder="Beğeni" data-pf-lk="${esc(it.id)}" value="${it.performance ? it.performance.likes : ''}">
                    <input class="input w-auto" type="number" min="0" placeholder="Yorum" data-pf-cmt="${esc(it.id)}" value="${it.performance ? it.performance.comments : ''}">
                    <input class="input w-auto" type="number" min="0" placeholder="Paylaşım" data-pf-shr="${esc(it.id)}" value="${it.performance ? it.performance.shares : ''}">
                    <input class="input w-auto" type="number" min="0" placeholder="Tıklama" data-pf-clk="${esc(it.id)}" value="${it.performance ? it.performance.clicks : ''}">
                    <button type="button" class="btn btn-sm btn-primary" data-save-perf="${esc(it.id)}">Performansı Kaydet</button>
                  </div>
                </details>
              </li>
            `).join('')}
          </ul>
        ` : '<p class="small muted">Yayın planında henüz içerik yok. İçerik Fırsatları sekmesinden "Yayın Planına Ekle" butonunu kullanın.</p>'}
      </div>
    `;
  };

  const render = () => {
    const pendingCount = articles.filter(a => a.status === 'analiz_bekliyor').length;
    root.innerHTML = `
      <div class="chips mb-3" role="tablist" aria-label="LinkedIn İçerik İstihbaratı">
        <button type="button" role="tab" class="chip ${subTab === 'sources' ? 'active' : ''}" data-lii-tab="sources">Takip edilen kaynaklar (${sources.length})</button>
        <button type="button" role="tab" class="chip ${subTab === 'articles' ? 'active' : ''}" data-lii-tab="articles">Keşfedilen İçerikler (${articles.length}${pendingCount ? ` · ${pendingCount} yeni` : ''})</button>
        <button type="button" role="tab" class="chip ${subTab === 'opportunities' ? 'active' : ''}" data-lii-tab="opportunities">İçerik Fırsatları (${opportunities.length})</button>
        <button type="button" role="tab" class="chip ${subTab === 'plan' ? 'active' : ''}" data-lii-tab="plan">Yayın Planı (${(planData.items || []).length})</button>
      </div>
      ${subTab === 'sources' ? renderSources()
        : subTab === 'articles' ? renderArticles()
        : subTab === 'opportunities' ? renderOpportunities()
        : renderPlan()}
    `;
  };

  root.onclick = async e => {
    const tab = e.target.closest('[data-lii-tab]');
    if (tab) {
      subTab = tab.dataset.liiTab;
      render();
      return;
    }

    if (e.target.closest('#lii-add-src')) {
      const btn = e.target.closest('#lii-add-src');
      const sourceType = root.querySelector('#lii-src-type').value;
      const url = root.querySelector('#lii-src-url').value.trim();
      const label = root.querySelector('#lii-src-label').value.trim();
      const scanFrequency = root.querySelector('#lii-src-freq').value;
      try {
        await busyTimer(btn, () => api.liIntelAddSource(brand.id, { sourceType, url, label, scanFrequency }), 'Ekleniyor');
        await loadData();
        render();
        toast('Kaynak eklendi.', 'success');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    const scanBtn = e.target.closest('[data-scan-src]');
    if (scanBtn) {
      try {
        const r = await busyTimer(scanBtn, () => api.liIntelScanSource(brand.id, scanBtn.dataset.scanSrc), 'Taranıyor');
        await loadData();
        render();
        toast(`Tarama tamamlandı: ${r.foundCount} öğe tarandı, ${r.newCount} yeni içerik eklendi.`, 'success');
      } catch (err) {
        await loadData();
        render();
        toast(err.message, 'error', 6000);
      }
      return;
    }

    if (e.target.closest('#lii-scan-all')) {
      const btn = e.target.closest('#lii-scan-all');
      try {
        const r = await busyTimer(btn, () => api.liIntelScanAll(brand.id), 'Taranıyor');
        await loadData();
        render();
        toast(`${r.scanned} kaynak tarandı, ${r.totalNew} yeni içerik bulundu.${r.errors.length ? ` (${r.errors.length} hata)` : ''}`, r.errors.length ? 'info' : 'success');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    const togBtn = e.target.closest('[data-toggle-src]');
    if (togBtn) {
      const enabled = togBtn.dataset.enabled !== '1';
      try {
        await api.liIntelUpdateSource(brand.id, togBtn.dataset.toggleSrc, { enabled });
        await loadData();
        render();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    const delBtn = e.target.closest('[data-del-src]');
    if (delBtn) {
      try {
        await api.liIntelRemoveSource(brand.id, delBtn.dataset.delSrc);
        await loadData();
        render();
        toast('Kaynak silindi.', 'success');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    if (e.target.closest('#lii-toggle-manual')) { showManualBox = !showManualBox; render(); return; }
    if (e.target.closest('#lii-m-cancel')) { showManualBox = false; render(); return; }
    if (e.target.closest('#lii-m-save')) {
      const btn = e.target.closest('#lii-m-save');
      const title = root.querySelector('#lii-m-title').value.trim();
      const url = root.querySelector('#lii-m-url').value.trim();
      const body = root.querySelector('#lii-m-body').value.trim();
      try {
        await busyTimer(btn, () => api.liIntelAddManualArticle(brand.id, { title, url, body }), 'Ekleniyor');
        showManualBox = false;
        await loadData();
        render();
        toast('Makale keşfedilen içeriklere eklendi.', 'success');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    const openArt = e.target.closest('[data-open-art]');
    if (openArt) {
      try {
        const [r, ar] = await Promise.all([
          api.liIntelArticle(brand.id, openArt.dataset.openArt),
          api.liIntelArticleAnalysis(brand.id, openArt.dataset.openArt).catch(() => ({ analysis: null, opportunities: [] }))
        ]);
        selectedArticle = r.article;
        selectedAnalysis = ar.analysis || null;
        selectedArticleOpps = ar.opportunities || [];
        render();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (e.target.closest('#lii-close-art')) { selectedArticle = null; selectedAnalysis = null; selectedArticleOpps = []; render(); return; }
    if (e.target.closest('#lii-goto-opps')) { subTab = 'opportunities'; render(); return; }

    const anaBtn = e.target.closest('[data-analyze-art]');
    if (anaBtn) {
      const aid = anaBtn.dataset.analyzeArt;
      const modelRef = (root.querySelector('#lii-ana-model') || {}).value || null;
      try {
        const r = await busyTimer(anaBtn, () => api.liIntelAnalyzeArticle(brand.id, aid, { modelRef }), 'Analiz ediliyor');
        selectedArticle = Object.assign({}, selectedArticle || r.article, r.article);
        selectedAnalysis = r.analysis;
        selectedArticleOpps = r.opportunities || [];
        lastAiNote = aiNote(r.ai);
        await loadData();
        render();
        toast(`Analiz tamamlandı: ${selectedArticleOpps.length} içerik fırsatı çıkarıldı.`, 'success');
      } catch (err) { toast(err.message, 'error', 7000); }
      return;
    }

    if (e.target.closest('#lii-launch-plan')) {
      const btn = e.target.closest('#lii-launch-plan');
      try {
        const r = await busyTimer(btn, () => api.liIntelLaunchPlan(brand.id, {}), 'Plan hazırlanıyor');
        await loadData();
        render();
        toast(r.created ? `${r.created} adımlık İlk 9 Paylaşım Planı fırsatlara eklendi.` : 'İlk 9 Paylaşım Planı zaten hazır.', 'success');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    const oppStBtn = e.target.closest('[data-opp-status]');
    if (oppStBtn) {
      try {
        await api.liIntelUpdateOpportunityStatus(brand.id, oppStBtn.dataset.oppStatus, oppStBtn.dataset.next);
        await loadData();
        render();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    const writeOpp = e.target.closest('[data-write-opp]');
    if (writeOpp) {
      try {
        const r = await api.liIntelGetDraft(brand.id, writeOpp.dataset.writeOpp);
        subTab = 'opportunities';
        selectedOpp = r.opportunity;
        oppDraftState = r;
        render();
        const el = root.querySelector('#lii-writer-card');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    const poolBtn = e.target.closest('[data-opp-pool]');
    if (poolBtn) {
      try {
        await api.liIntelToPool(brand.id, poolBtn.dataset.oppPool);
        await loadData();
        render();
        toast('Fırsat kaynak bağı korunarak Fikir Havuzuna aktarıldı.', 'success');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    const studioBtn = e.target.closest('[data-opp-studio]');
    if (studioBtn) {
      const target = studioBtn.dataset.target || 'post';
      try {
        const r = await api.liIntelToStudio(brand.id, studioBtn.dataset.oppStudio, target);
        await loadData();
        render();
        toast(`İçerik ${target === 'prompt' ? 'Prompt stüdyosu' : 'Post stüdyosu'} akışına hazırlandı.`, 'success');
        if (r.route) location.hash = r.route;
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    const planBtn = e.target.closest('[data-opp-plan]');
    if (planBtn) {
      try {
        await api.liIntelAddToPlan(brand.id, planBtn.dataset.oppPlan, { publishStage: 'hazirlaniyor' });
        await loadData();
        subTab = 'plan';
        render();
        toast('İçerik Yayın Planına eklendi.', 'success');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    const saveStageBtn = e.target.closest('[data-save-stage]');
    if (saveStageBtn) {
      const oid = saveStageBtn.dataset.saveStage;
      const publishStage = (root.querySelector(`[data-stage-sel="${oid}"]`) || {}).value;
      const scheduledAt = (root.querySelector(`[data-stage-date="${oid}"]`) || {}).value || '';
      const publishedUrl = (root.querySelector(`[data-stage-url="${oid}"]`) || {}).value || '';
      try {
        await api.liIntelUpdateStage(brand.id, oid, { publishStage, scheduledAt, publishedUrl });
        await loadData();
        render();
        toast('Yayın durumu güncellendi.', 'success');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    const savePerfBtn = e.target.closest('[data-save-perf]');
    if (savePerfBtn) {
      const oid = savePerfBtn.dataset.savePerf;
      const val = sel => Number((root.querySelector(sel) || {}).value || 0);
      try {
        await api.liIntelRecordPerf(brand.id, oid, {
          impressions: val(`[data-pf-imp="${oid}"]`),
          reach: val(`[data-pf-rch="${oid}"]`),
          likes: val(`[data-pf-lk="${oid}"]`),
          comments: val(`[data-pf-cmt="${oid}"]`),
          shares: val(`[data-pf-shr="${oid}"]`),
          clicks: val(`[data-pf-clk="${oid}"]`)
        });
        await loadData();
        render();
        toast('Performans verileri kaydedildi.', 'success');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    if (e.target.closest('#lii-learn-btn')) {
      try {
        const r = await api.liIntelLearn(brand.id);
        toast(`Marka Hafızasına onay bekleyen öğrenilmiş tercih eklendi: "${r.title}"`, 'success', 6000);
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    if (e.target.closest('#lii-close-writer')) { selectedOpp = null; oppDraftState = null; render(); return; }
    if (e.target.closest('#lii-style-preset')) {
      styleExamplesText = SAMPLE_STYLE;
      const box = root.querySelector('#lii-w-style');
      if (box) box.value = SAMPLE_STYLE;
      toast('Örnek ritim yüklendi.', 'info');
      return;
    }

    if (e.target.closest('#lii-draft-gen') && selectedOpp) {
      const btn = e.target.closest('#lii-draft-gen');
      const voice = (root.querySelector('#lii-w-voice') || {}).value || selectedOpp.accountType;
      const person = (root.querySelector('#lii-w-person') || {}).value || '';
      const styleEl = root.querySelector('#lii-w-style');
      if (styleEl) styleExamplesText = styleEl.value;
      const instruction = (root.querySelector('#lii-w-inst') || {}).value || '';
      const modelRef = (root.querySelector('#lii-w-model') || {}).value || null;
      try {
        const r = await busyTimer(btn, () => api.liIntelDraftOpportunity(brand.id, selectedOpp.id, { voice, person, styleExamples: styleExamplesText, instruction, modelRef }), 'Yazılıyor');
        oppDraftState = r;
        await loadData();
        render();
        toast('LinkedIn taslağı üretildi.', 'success');
      } catch (err) { toast(err.message, 'error', 7000); }
      return;
    }

    if (e.target.closest('#lii-draft-save') && selectedOpp) {
      const btn = e.target.closest('#lii-draft-save');
      const draftTitle = (root.querySelector('#lii-w-title') || {}).value || '';
      const draftText = (root.querySelector('#lii-w-text') || {}).value || '';
      const hashtags = String((root.querySelector('#lii-w-tags') || {}).value || '').split(/[\s,]+/).filter(Boolean);
      try {
        oppDraftState = await busyTimer(btn, () => api.liIntelReviseDraft(brand.id, selectedOpp.id, { mode: 'manual', draftTitle, draftText, hashtags }), 'Kaydediliyor');
        render();
        toast('Taslak kaydedildi.', 'success');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }

    if ((e.target.closest('#lii-draft-rev') || e.target.closest('#lii-draft-simp') || e.target.closest('#lii-draft-check')) && selectedOpp) {
      const btn = e.target.closest('button');
      const mode = btn.id === 'lii-draft-simp' ? 'simplify' : btn.id === 'lii-draft-check' ? 'quality_check' : 'revise';
      const instruction = (root.querySelector('#lii-w-rev-inst') || {}).value || '';
      if (mode === 'revise' && !instruction.trim()) return toast('Revizyon için ne değişsin yazın.', 'error');
      const draftTitle = (root.querySelector('#lii-w-title') || {}).value || '';
      const draftText = (root.querySelector('#lii-w-text') || {}).value || '';
      const hashtags = String((root.querySelector('#lii-w-tags') || {}).value || '').split(/[\s,]+/).filter(Boolean);
      const modelRef = (root.querySelector('#lii-w-model') || {}).value || null;
      try {
        oppDraftState = await busyTimer(btn, () => api.liIntelReviseDraft(brand.id, selectedOpp.id, { mode, instruction, draftTitle, draftText, hashtags, modelRef }), 'İşleniyor');
        render();
        toast(mode === 'quality_check' ? 'Kalite ve kaynak kontrolü tamamlandı.' : 'Taslak güncellendi.', 'success');
      } catch (err) { toast(err.message, 'error', 7000); }
      return;
    }

    if (e.target.closest('#lii-draft-copy')) {
      const t = (root.querySelector('#lii-w-text') || {}).value || '';
      const tags = (root.querySelector('#lii-w-tags') || {}).value || '';
      try { await navigator.clipboard.writeText(tags.trim() ? `${t}\n\n${tags.trim()}` : t); toast('Panoya kopyalandı.', 'success'); } catch { toast('Kopyalanamadı; metni seçip Ctrl+C yapın.', 'error'); }
      return;
    }

    const altBtn = e.target.closest('[data-use-alt]');
    if (altBtn && oppDraftState && oppDraftState.draft && oppDraftState.draft.alternatives) {
      const alt = oppDraftState.draft.alternatives[Number(altBtn.dataset.useAlt)];
      if (alt && alt.text) {
        oppDraftState.draft.text = alt.text;
        render();
        toast('Alternatif metin editöre alındı (Kaydet’e basarak saklayabilirsiniz).', 'info');
      }
      return;
    }

    const stBtn = e.target.closest('[data-art-status]');
    if (stBtn) {
      try {
        await api.liIntelUpdateArticleStatus(brand.id, stBtn.dataset.artStatus, stBtn.dataset.next);
        await loadData();
        if (selectedArticle && selectedArticle.id === stBtn.dataset.artStatus) selectedArticle.status = stBtn.dataset.next;
        render();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
  };

  root.onchange = async e => {
    if (e.target.id === 'lii-src-type') {
      const wrap = root.querySelector('#lii-src-url-wrap');
      if (wrap) wrap.hidden = e.target.value === 'manual';
      return;
    }
    if (['lii-f-src', 'lii-f-status'].includes(e.target.id)) {
      filters.sourceId = root.querySelector('#lii-f-src').value;
      filters.status = root.querySelector('#lii-f-status').value;
      await loadData();
      render();
      return;
    }
    if (['lii-opp-status', 'lii-opp-acc', 'lii-opp-pillar'].includes(e.target.id)) {
      oppFilters.status = root.querySelector('#lii-opp-status').value;
      oppFilters.accountType = root.querySelector('#lii-opp-acc').value;
      oppFilters.pillar = root.querySelector('#lii-opp-pillar').value;
      await loadData();
      render();
    }
  };

  let searchTimer = null;
  root.oninput = e => {
    if (e.target.id === 'lii-f-q') {
      filters.q = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(async () => {
        await loadData();
        render();
      }, 280);
    }
  };

  loadData().then(render);
}
