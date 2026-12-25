// Marka ana sayfası: üstte tek AI girişi, altında son tasarımlar ve bugün ilgilenilecekler; sağda kapanabilen asistan paneli
import { deleteBrandFlow } from './identity.js';
import { api } from '../api.js';
import { esc, icon, toast, timeAgo, errorNotice, ring, emptyState, busy } from '../ui.js';
import { state } from '../app.js';
import { badges } from '../badges.js';
import { askAssistant, openAssistant, dockAssistant } from '../assistantWidget.js';
import { drawThumb } from '../postCanvas.js';

// Hızlı işlemler asistana hazır bir istek gönderir (marka hafızasıyla çalışır)
const QUICK = [
  { icon: 'idea', title: '5 içerik fikri', sub: 'Bu hafta için, karışık kategoriler', prompt: 'Bu hafta paylaşabileceğim 5 içerik fikri üret ve kaydet. Kategorileri karışık olsun.' },
  { icon: 'sparkle', title: 'Eğlenceli fikirler', sub: 'Hedef kitleye göre 3 fikir', prompt: 'Hedef kitlemizin "bu tam ben" diyeceği 3 eğlenceli içerik fikri üret ve kaydet.' },
  { icon: 'calendar', title: 'Haftalık plan', sub: 'Gün gün paylaşım önerisi', prompt: 'Önümüzdeki hafta için gün gün kısa bir paylaşım planı öner. Hangi gün ne tür içerik paylaşmalıyım?' },
  { icon: 'identity', title: 'Marka dili özeti', sub: 'Nasıl konuşmalıyız?', prompt: 'Marka kimliğimize göre içeriklerde nasıl bir dil kullanmalıyım? Yapılacaklar ve kaçınılacaklar listesi ver.' }
];


// S.2 + S.1: Aylık içerik hedefi ilerleme çubuğu ve rozetler
function goalCard(goal, count, done, bdg, now) {
  const month = now.toLocaleDateString('tr-TR', { month: 'long' });
  const pct = goal ? Math.min(100, Math.round(count / goal * 100)) : 0;
  const left = Math.max(0, goal - count);
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
  const chips = bdg.list.length ? `<div class="badge-row">${bdg.list.map(b => `<span class="bdg bdg-${b.tone}">${b.icon} ${esc(b.text)}</span>`).join('')}</div>` : '';
  const form = `<form class="goal-form" id="goal-form"><input class="input input-sm" type="number" name="goal" min="0" max="200" value="${goal || ''}" placeholder="ör. 12" aria-label="Aylık içerik hedefi"><button class="btn btn-sm" type="submit">${goal ? 'Güncelle' : 'Hedef koy'}</button></form>`;
  return `<div class="card-head"><h3>${esc(month)} hedefi</h3>${goal ? `<b class="small">%${pct}</b>` : ''}</div>
    ${goal ? `<div class="goal-bar ${pct >= 100 ? 'full' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${count}"><i style="width:${pct}%"></i></div>
      <div class="goal-meta small"><b>${count} / ${goal}</b> içerik bu aya planlandı · ${done} tamamlandı · ${pct >= 100 ? '🎉 Hedefe ulaşıldı!' : `${left} içerik daha, ${daysLeft} gün kaldı`}</div>
      <details class="goal-edit"><summary class="small link">Hedefi değiştir</summary>${form}</details>`
      : '<p class="small muted">Bu ay kaç içerik yayınlamak istiyorsun? Hedef koyarsan takvime planladıkça ilerlemeyi burada görürsün.</p>' + form}
    ${chips}`;
}

// Marka çalışma alanının ana sayfası: AI asistanı merkezde; yanında marka kimliği, fikir grafiği, son fikirler
export async function renderHome(view, brand) {
  view.innerHTML = '<div class="bhome" aria-busy="true"><div class="stack"><div class="skeleton" style="height:64px"></div><div class="skeleton" style="height:120px"></div><div class="skeleton" style="height:300px"></div></div><div class="stack"><div class="skeleton" style="height:200px"></div><div class="skeleton" style="height:200px"></div></div></div>';
  const [overview, { contents }] = await Promise.all([api.overview(brand.id), api.contents({ brandId: brand.id }).catch(() => ({ contents: [] }))]);
  if (state.workspaceBrandId !== brand.id) return; // yüklenirken başka sayfaya geçildiyse eski çizimi bırak
  const aiReady = state.settings.ai.configured;
  let guideHidden = false;
  try { guideHidden = localStorage.getItem('ium.guide.hidden.' + brand.id) === '1'; } catch { /* yok */ }
  const id = esc(brand.id);
  const now = new Date();
  const todo = attention(contents, now);
  const todoIds = new Set(todo.map(x => x.c.id));
  const upcoming = contents.filter(c => !c.done && !todoIds.has(c.id)).sort((x, y) => (x.scheduledAt ? Date.parse(x.scheduledAt) : Infinity) - (y.scheduledAt ? Date.parse(y.scheduledAt) : Infinity));
  const planned = contents.filter(c => !c.done && c.scheduledAt && new Date(c.scheduledAt) >= now).length;
  // S.2 aylık hedef: bu ay tarihlenen içerikler / hedef
  const monthCount = contents.filter(c => { const d = c.scheduledAt && new Date(c.scheduledAt); return d && d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); }).length;
  const monthDone = contents.filter(c => c.done && c.completedAt && new Date(c.completedAt).getMonth() === now.getMonth() && new Date(c.completedAt).getFullYear() === now.getFullYear()).length;
  const goal = brand.monthlyGoal || 0;
  const bdg = badges({ contents, ideas: [] });

  view.innerHTML = `
    <div class="bhome bgrid">
      ${brand.isDemo && !guideHidden ? `<div class="bg-guide">${demoGuide(brand, aiReady)}</div>` : ''}
      <div class="bg-main">
        <header class="bh-head">
          ${overview.mascotUrl ? `<img class="bh-mascot" src="${esc(overview.mascotUrl)}" alt="">` : ''}
          <div class="grow"><div class="small muted">${esc(now.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' }))}</div>
            <h1>Bugün <b>${esc(brand.name)}</b> için ne üretelim?</h1></div>
          <a class="btn btn-primary bh-create" href="#/m/${id}/post/yeni">${icon('plus')}İçerik oluştur</a>
        </header>
        <section class="card bh-ask" aria-label="Asistana iste">
          ${aiReady ? `<form class="bh-form" id="home-ask-form"><textarea class="textarea" id="home-ask" rows="1" maxlength="4000" aria-label="Asistana yaz" placeholder="Ör. haftaya 5 içerik fikri üret"></textarea><button class="btn btn-primary" type="submit" aria-label="Gönder">${icon('send')}</button></form>
            <div class="quick-row2">${QUICK.map((q, i) => `<button type="button" class="btn btn-sm" data-quick="${i}" title="${esc(q.sub)}">${icon(q.icon)}${q.title}</button>`).join('')}</div>`
            : `<div class="notice"><div><strong>AI bağlı değil.</strong> Asistanın ve hızlı işlemlerin çalışması için bir yapay zekâ sağlayıcısı bağla (Claude, OpenAI, OpenRouter ya da Gemini). Anahtar yalnızca bu bilgisayardaki sunucuda saklanır.</div><a class="btn btn-sm" href="#/ai/modeller">AI bağla</a></div>`}
        </section>

        <section class="card bh-recent">
          <div class="card-head"><h3>Kaldığın yerden devam et</h3><a class="small link" href="#/m/${id}/post">Tüm tasarımlar ›</a></div>
          <div id="bh-designs" class="bh-designs" aria-busy="true">${'<div class="skeleton"></div>'.repeat(4)}</div>
        </section>

        <div class="bh-duo">
          <section class="card" id="bh-flow">
            <div class="bh-tabs"><div class="bh-tablist" role="tablist" aria-label="İçerik akışı">
              <button type="button" role="tab" id="bh-t-todo" aria-controls="bh-p-todo" aria-selected="${Boolean(todo.length) || !upcoming.length}" data-flow="todo">İlgilenmen gerekenler <span class="count">${todo.length}</span></button>
              <button type="button" role="tab" id="bh-t-next" aria-controls="bh-p-next" aria-selected="${!todo.length && Boolean(upcoming.length)}" data-flow="next">Yaklaşan <span class="count">${upcoming.length}</span></button></div>
              <a class="small link ml-auto" href="#/m/${id}/takvim">Tümü ›</a>
            </div>
            <div role="tabpanel" id="bh-p-todo" aria-labelledby="bh-t-todo" ${todo.length || !upcoming.length ? '' : 'hidden'}>${todo.length ? flowList(todo, brand)
              : `<div class="empty-cta"><span class="ec-icon">${icon('check')}</span><div><b>Bugün bekleyen iş yok</b><p>Geciken, onay bekleyen ve bugün yayınlanacak içerikler burada görünür.</p></div>${upcoming.length ? '' : `<a class="btn btn-sm" href="#/m/${id}/takvim">${icon('plus')}İçerik planla</a>`}</div>`}</div>
            <div role="tabpanel" id="bh-p-next" aria-labelledby="bh-t-next" ${!todo.length && upcoming.length ? '' : 'hidden'}>${upcoming.length ? flowList(upcoming.map(c => ({ c, tone: '', why: c.scheduledAt ? dayLabel(c.scheduledAt) : 'Tarihsiz' })), brand)
              : `<div class="empty-cta"><span class="ec-icon">${icon('calendar')}</span><div><b>Planlanan içerik yok</b><p>Bir fikri takvime ekle ya da yeni tasarım yap.</p></div></div>`}</div>
          </section>
          <section class="card goal-card" id="goal-card">${goalCard(goal, monthCount, monthDone, bdg, now)}</section>
        </div>

        <div class="kpis stat-bar bstats">
          <a class="kpi k1" href="#/m/${id}/fikirler"><span class="kpi-icon">${icon('idea')}</span><span class="kpi-num">${overview.ideaCount}</span><span class="kpi-label">Fikir · ${overview.favoriteCount} favori</span></a>
          <a class="kpi k5 st-plan" href="#/m/${id}/takvim"><span class="kpi-icon">${icon('calendar')}</span><span class="kpi-num">${planned}</span><span class="kpi-label">Sırada bekleyen</span></a>
          <a class="kpi k4" href="#/m/${id}/kutuphane"><span class="kpi-icon">${icon('image')}</span><span class="kpi-num">${overview.assetTotal}</span><span class="kpi-label">Varlık</span></a>
          <a class="kpi k3 st-pub bh-id-kpi" href="#/m/${id}/kimlik"><span class="kpi-icon">${icon('identity')}</span><span class="kpi-num">%${overview.completeness.percent}</span><span class="kpi-label">Kimlik</span></a>
        </div>

        <div class="bh-duo even">
          <section class="card">
            <div class="card-head"><h3>Son fikirler</h3><a class="small link" href="#/m/${id}/fikirler">Tümü ›</a></div>
            <div id="idea-list">${ideaList(overview.recentIdeas.slice(0, 3))}</div>
          </section>
          <section class="card activity">
            <div class="card-head"><h3>Son çalışmalar</h3><a class="small link" href="#/m/${id}/arsiv">Tümü ›</a></div>
            ${overview.activity.length
              ? `<ul>${overview.activity.slice(0, 4).map(a => `<li><span class="a-dot"></span><div>${esc(a.summary)}<div class="muted xsmall">${timeAgo(a.createdAt)}</div></div></li>`).join('')}</ul>`
              : emptyState({ icon: 'refresh', title: 'Henüz bir çalışma yok', compact: true })}
          </section>
        </div>
      </div>

      <aside class="bg-side" aria-label="Asistan ve marka kimliği"><div class="bg-id">${identityCard(brand, overview)}</div><div class="bg-ai" id="ai-dock"></div></aside>
    </div>`;

  // AI Asistanı ana sayfada sağ kolona yerleşir (kimlik özetinin altında, sayfa kayarken yerinde durur)
  dockAssistant(view.querySelector('#ai-dock'));
  wire(view, brand);
  recentDesigns(view.querySelector('#bh-designs'), brand);
}

const dayLabel = v => new Date(v).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
// Bugün ilgilenilecekler: önce tarihi geçenler, sonra onay bekleyenler, sonra bugün yayınlanacaklar (her içerik bir kez)
export function attention(contents, now) {
  const day = d => new Date(d).toDateString();
  const rank = c => {
    if (c.done) return null;
    const t = c.scheduledAt ? new Date(c.scheduledAt) : null;
    if (t && t < now) return { o: 0, tone: 'late', why: day(t) === day(now) ? 'Saati geçti' : `${dayLabel(t)} · gecikti` };
    if (c.status === 'onay') return { o: 1, tone: 'wait', why: 'Onay bekliyor' };
    if (t && day(t) === day(now)) return { o: 2, tone: 'today', why: `Bugün ${t.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}` };
    return null;
  };
  return contents.map(c => ({ c, ...rank(c) })).filter(x => x.tone).sort((a, b) => a.o - b.o || Date.parse(a.c.scheduledAt || 0) - Date.parse(b.c.scheduledAt || 0));
}
function flowList(items, brand) {
  const href = `#/m/${esc(brand.id)}/takvim`;
  return `<div class="bh-flow">${items.slice(0, 4).map(({ c, why, tone }) => `<a class="bh-item" href="${href}"><span class="bh-why ${tone}">${esc(why)}</span><span class="bh-title">${esc(c.title)}</span><span class="tag">${esc(c.typeLabel)}</span></a>`).join('')}
    ${items.length > 4 ? `<a class="small link" href="${href}">${items.length - 4} içerik daha ›</a>` : ''}</div>`;
}
// Son düzenlenen tasarımlar: küçük resimler sayfa açıldıktan sonra gelir, ana sayfayı bekletmez
async function recentDesigns(box, brand) {
  const base = `#/m/${esc(brand.id)}/post`;
  try {
    const { posts } = await api.posts(brand.id); const meta = state.meta.posts;
    if (!box.isConnected) return;
    const list = posts.filter(p => !p.archived && p.data && p.data.slides && p.data.slides.length).slice(0, 4);
    box.innerHTML = list.length ? list.map(p => `<a class="bh-design" href="${base}/${esc(p.id)}"><span class="bh-thumb"><canvas aria-hidden="true"></canvas></span><b class="truncate">${esc(p.title)}</b><span class="xsmall muted">${timeAgo(p.updatedAt)}</span></a>`).join('') + (list.length < 4 ? `<a class="bh-design bh-new" href="${base}/yeni"><span class="bh-thumb">${icon('plus')}</span><b>Yeni tasarım</b></a>` : '')
      : `<div class="empty-cta"><span class="ec-icon">${icon('palette')}</span><div><b>Henüz tasarım yok</b><p>Hazır bir şablonla başla ya da asistandan iste.</p></div><a class="btn btn-sm" href="${base}/yeni">${icon('plus')}İlk tasarımı yap</a></div>`;
    box.classList.toggle('is-empty', !list.length);
    box.querySelectorAll('canvas').forEach((c, i) => drawThumb(c, list[i].data.slides[0], meta.formats[list[i].data.format] || meta.formats['4:5']));
  } catch (err) { if (box.isConnected) { box.classList.add('is-empty'); box.innerHTML = errorNotice(err); } }
  finally { box.removeAttribute('aria-busy'); }
}

// Örnek markada adım adım kullanım rehberi; her adım gerçek bir sayfaya veya işleme götürür
function demoGuide(brand, aiReady) {
  const id = esc(brand.id);
  const steps = [
    ['1', 'Marka kimliğini incele', 'Hedef kitle, iletişim dili, karakter: asistan her yanıtta bunları kullanır.', `<a class="btn btn-sm" href="#/m/${id}/kimlik">Marka dosyasını aç</a>`],
    ['2', 'Renk ve fontlara bak', 'Canlı önizlemede bir rengi değiştir, post nasıl değişiyor gör.', `<a class="btn btn-sm" href="#/m/${id}/kimlik/gorsel">Görsel kimlik</a>`],
    ['3', 'Logo ve maskot pozları', '"Çekirdek" maskotunun pozları ve logo varlık kütüphanesinde.', `<a class="btn btn-sm" href="#/m/${id}/kutuphane">Kütüphane</a>`],
    ['4', 'Asistandan fikir iste', aiReady ? 'Dene\'ye bas: hazır bir istek gönderilir, fikirler bu markanın diliyle üretilip kaydedilir.' : 'Önce Yapay zekâ sayfasından bir sağlayıcı bağla, sonra asistana yaz.',
      aiReady ? '<button class="btn btn-sm btn-primary" data-demo-try>Dene</button>' : '<a class="btn btn-sm" href="#/ai/modeller">AI bağla</a>'],
    ['5', 'Kendi markanı oluştur', 'Aynı adımları kendi markan için yap. Örnek markayı istediğin zaman silebilirsin.', '<a class="btn btn-sm" href="#/marka/yeni">Yeni marka</a>']
  ];
  return `
    <section class="card demo-guide">
      <div class="card-head"><h3>Örnek marka: nasıl kullanılır?</h3><div class="row"><span class="pill">Örnek</span><button type="button" class="btn btn-sm btn-ghost icon-btn" data-guide-close aria-label="Rehberi kapat" title="Kapat (Örnek markanın rehberi bir daha gösterilmez)">${icon('x')}</button></div></div>
      <p class="small muted mb-4">${esc(brand.name)} kurgusal bir kafe. Bütün bilgileri hazır doldurulmuş; uygulamanın parçalarının nasıl birlikte çalıştığını görmek için adımları sırayla dene.</p>
      <ol class="steps">${steps.map(([n, t, d, action]) => `<li><span class="step-n">${n}</span><div><div class="step-t">${t}</div><div class="small muted">${d}</div></div>${action}</li>`).join('')}</ol>
    </section>`;
}

function identityCard(brand, overview) {
  const c = overview.completeness;
  const colors = [brand.colors.primary, ...brand.colors.secondary].filter(Boolean);
  return `
    <section class="card">
      <div class="card-head"><h2 class="bh-id-t">Marka kimliği</h2>${colors.length ? `<div class="swatches">${colors.slice(0, 5).map(col => `<span class="swatch" style="background:${esc(col)}" title="${esc(col)}"></span>`).join('')}</div>` : ''}</div>
      <div class="identity">
        ${ring(c.percent, 52)}
        <div class="grow">
          <div class="strong truncate">${esc(brand.name)}</div>
          <div class="small muted">${esc(brand.slogan || brand.sector || 'Sektör ve slogan eklenmedi')}</div>
          ${c.missing.length ? `<p class="xsmall muted mt-2">Eksik: ${esc(c.missing.slice(0, 3).join(', '))}${c.missing.length > 3 ? '…' : ''}</p>` : '<p class="small strong mt-2" style="color:var(--teal-ink)">Kimlik tamam ✓</p>'}
        </div>
        <a class="btn btn-sm" aria-label="${c.missing.length ? 'Kimliği tamamla' : 'Kimliği düzenle'}" href="#/m/${esc(brand.id)}/kimlik">${c.missing.length ? 'Tamamla' : 'Düzenle'}</a>
      </div>
    </section>`;
}

function ideaList(ideas) {
  if (!ideas.length) return emptyState({ icon: 'idea', title: 'Henüz fikir yok', text: 'Asistandan fikir iste; ürettikleri buraya kaydedilir.', compact: true });
  return `<div class="idea-list">${ideas.map(i => `
    <div class="idea">
      <button class="star ${i.favorite ? 'on' : ''}" data-fav="${esc(i.id)}" aria-label="${i.favorite ? 'Favoriden çıkar' : 'Favorilere ekle'}" aria-pressed="${i.favorite}">★</button>
      <div><div class="i-title">${esc(i.title)}</div>${i.description ? `<div class="i-desc">${esc(i.description)}</div>` : ''}<span class="tag">${esc(i.categoryLabel)}</span></div>
    </div>`).join('')}</div>`;
}

// Asistanın uyguladığı işlemler: her biri ilgili modüle bağlantıyla; başarısız olan açıkça gösterilir
const ACTION_ERR = { save_ideas: 'Fikirler kaydedilemedi', update_idea: 'Fikir güncellenemedi', add_reels_ideas: 'Reels fikirleri eklenemedi', create_reels: 'Reels senaryosu yazılamadı',
  create_post: 'Post tasarımı üretilemedi', create_prompt: 'Prompt üretilemedi', create_image: 'Görsel üretilemedi', plan_content: 'Takvime eklenemedi', add_task: 'Görev eklenemedi', remember: 'Hafızaya kaydedilemedi', forbid_words: 'Yasaklı listeye eklenemedi' };
function actionHtml(a, brand) {
  const m = `#/m/${encodeURIComponent(brand.id)}`;
  const box = (title, inner = '') => `<div class="msg-actions"><div class="act-title">${title}</div>${inner}</div>`;
  const li = items => `<ul>${items.join('')}</ul>`;
  if (a.ok === false) return box(`<span class="act-fail">✗ ${esc(ACTION_ERR[a.type] || 'İşlem yapılamadı')}</span>`, `<div class="small muted">${esc(a.error || '')}</div>`);
  if (a.type === 'save_ideas' && a.ideas && a.ideas.length) return box(`✓ ${a.ideas.length} fikir fikir havuzuna kaydedildi`, li(a.ideas.map(i => `<li>${esc(i.title)} <span class="muted small">· ${esc(i.categoryLabel)}</span></li>`)));
  if (a.type === 'update_idea') return box(`✓ Fikir güncellendi: ${esc(a.idea.title)}`, `<a class="small" href="${m}/fikirler">Fikirlerde gör</a>`);
  if (a.type === 'add_reels_ideas') return box(`✓ ${a.items.length} Reels fikri fikir havuzuna eklendi`, li(a.items.map(i => `<li>${esc(i.text)}</li>`)) + `<a class="small" href="${m}/fikirler">İçerik fikirlerini aç</a>`);
  if (a.type === 'create_reels') return box(`✓ Reels senaryosu yazıldı: ${esc(a.title)}`, `<a class="btn btn-sm" href="${m}/prompt/${esc(a.id)}">Senaryoyu aç</a>`);
  if (a.type === 'create_post') return box(`✓ Post tasarımı hazır: ${esc(a.title)}`, `<a class="btn btn-sm" href="${m}/post/${esc(a.id)}">Tasarımı aç</a>`);
  if (a.type === 'create_prompt') return box(`✓ ${esc(a.kindLabel || '')} prompt'u yazıldı: ${esc(a.title)}`, `<a class="btn btn-sm" href="${m}/prompt/${esc(a.id)}">Prompt'u aç</a>`);
  if (a.type === 'create_image') return box(`✓ Görsel üretildi (${esc(a.modelLabel)}), kütüphaneye kaydedildi`, `<a href="${esc(a.asset.url)}" target="_blank" rel="noopener"><img class="act-img" src="${esc(a.asset.url)}" alt=""></a><a class="small" href="${m}/kutuphane">Kütüphaneyi aç</a>`);
  if (a.type === 'plan_content') return box(`✓ ${a.items.length} içerik takvime eklendi`, li(a.items.map(c => `<li>${esc(c.title)} <span class="muted small">· ${esc(c.typeLabel)}${c.scheduledAt ? ' · ' + esc(new Date(c.scheduledAt).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : ''}</span></li>`)) + `<a class="small" href="${m}/takvim">Takvimi aç</a>`);
  if (a.type === 'remember') return box(`✓ Hafızaya kaydedildi: ${esc(a.fact.title)} <span class="muted small">· ${esc(a.fact.categoryLabel)}</span>`, `<a class="small" href="${m}/kimlik/ses">Hafızayı aç</a>`);
  if (a.type === 'forbid_words') return box(`✓ Yasaklı listeye eklendi: ${esc(a.words.join(', '))}`, `<a class="small" href="${m}/kimlik/ses">Hafızayı aç</a>`);
  if (a.type === 'add_task') return box(`✓ Görev eklendi: ${esc(a.task.title)}${a.task.dueDate ? ` <span class="muted small">· son tarih ${esc(a.task.dueDate)}</span>` : ''}`, '<a class="small" href="#/gorevler">Görevleri aç</a>');
  return '';
}
export function messageHtml(m, brand) {
  const actions = (m.actions || []).map(a => actionHtml(a, brand)).join('');
  return `<div class="msg msg-${m.role}">${esc(m.content)}${actions}</div>`;
}

export function renderMessages(body, messages, brand) {
  body.innerHTML = messages.length
    ? messages.map(x => messageHtml(x, brand)).join('')
    : `<div class="msg msg-assistant">Merhaba! Ben ${esc(brand.name)} için çalışan içerik asistanınım. Marka kimliğini bilerek fikir üretip kaydedebilir, Reels fikir havuzunu doldurabilir, senaryo yazabilir, post tasarlayabilir, prompt hazırlayabilir, takvime içerik ve görev ekleyebilirim. Ör. "Haftaya 5 Reels fikri üret", "Bu senaryoya göre post tasarla". Nereden başlayalım?</div>`;
  body.scrollTop = body.scrollHeight;
}

function wire(view, brand) {
  view.querySelector('#goal-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const v = Math.max(0, Math.min(200, Math.round(Number(new FormData(e.target).get('goal')) || 0)));
    try {
      const { brand: b } = await busy(e.submitter, () => api.updateBrand(brand.id, { monthlyGoal: v }));
      brand.monthlyGoal = b ? b.monthlyGoal : v;
      toast(v ? `Aylık hedef: ${v} içerik.` : 'Aylık hedef kaldırıldı.', 'success');
      renderHome(view, brand);
    } catch (err) { toast(err.message, 'error'); }
  });
  const ask = view.querySelector('#home-ask');
  if (ask) {
    const sendAsk = () => { const t = ask.value.trim(); if (t) askAssistant(t); };
    view.querySelector('#home-ask-form').addEventListener('submit', e => { e.preventDefault(); sendAsk(); });
    ask.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendAsk(); } });
    ask.addEventListener('input', () => { ask.style.height = 'auto'; ask.style.height = `${Math.min(ask.scrollHeight + 2, 160)}px`; });
  }
  view.onclick = async e => {
    const tab = e.target.closest('[data-flow]');
    if (tab) { for (const k of ['todo', 'next']) { const on = k === tab.dataset.flow; view.querySelector(`#bh-t-${k}`).setAttribute('aria-selected', String(on)); view.querySelector(`#bh-p-${k}`).hidden = !on; } return; }
    if (e.target.closest('[data-del-brand]')) return deleteBrandFlow(brand);
    if (e.target.closest('[data-demo-try]')) return askAssistant('Sınav haftasında öğrencilere yönelik 3 içerik fikri üret ve kaydet: biri eğlenceli, biri eğitici, biri satış odaklı olsun.');
    const quick = e.target.closest('[data-quick]');
    if (quick) return askAssistant(QUICK[Number(quick.dataset.quick)].prompt);
    if (e.target.closest('[data-open-assistant]')) return openAssistant();
    if (e.target.closest('[data-guide-close]')) { try { localStorage.setItem('ium.guide.hidden.' + brand.id, '1'); } catch { /* yok */ } view.querySelector('.demo-guide').remove(); return; }
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      const on = !fav.classList.contains('on');
      try {
        await api.updateIdea(brand.id, fav.dataset.fav, { favorite: on });
        fav.classList.toggle('on', on);
        fav.setAttribute('aria-pressed', String(on));
      } catch (err) { toast(err.message, 'error'); }
    }
  };
}
