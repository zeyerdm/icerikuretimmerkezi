// Marka ana sayfası: üstte tek AI girişi; altında sayılar, son fikirler ve çalışmalar, son tasarımlar.
// Sağda marka kimliği, öncelikli işler ve bu hafta. Asistan yalnız istendiğinde sağ panel olarak açılır. Sayfanın kendisi yapay zekâ çağırmaz.
import { deleteBrandFlow } from './identity.js';
import { api } from '../api.js';
import { esc, icon, toast, timeAgo, timeStr, errorNotice, ring, emptyState, busy, openModal } from '../ui.js';
import { state, go } from '../app.js';
import { badges } from '../badges.js';
import { askAssistant } from '../assistantWidget.js';
import { drawThumb } from '../postCanvas.js';
import { priorities, comingWeek } from '../stats.js';
import { doneText } from '../rules.js';
import { onCoordinator, tellCoordinator } from '../coordinator.js';
import { contentModal } from './forms.js';
import { weekPlanModal } from './calendar.js';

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
  return `${goal ? `<div class="goal-line small"><b>${esc(month)} hedefi</b><span>%${pct}</span></div>
      <div class="goal-bar ${pct >= 100 ? 'full' : ''}" role="progressbar" aria-label="${esc(month)} hedefi" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${count}"><i style="width:${pct}%"></i></div>
      <div class="goal-meta xsmall"><b>${count} / ${goal}</b> içerik planlandı · ${done} tamamlandı · ${pct >= 100 ? 'Hedefe ulaşıldı!' : `${left} içerik daha, ${daysLeft} gün kaldı`}</div>` : ''}
    <details class="goal-edit"><summary class="small link">${goal ? 'Hedefi değiştir' : 'Aylık içerik hedefi koy'}</summary>${form}</details>
    ${chips}`;
}

export async function renderHome(view, brand) {
  // Aynı marka yeniden çizilirken sayfa boşalmaz, kutuda yazılı metin kalır
  const old = view.querySelector(`.bhome[data-brand="${CSS.escape(brand.id)}"]`);
  if (!old) view.innerHTML = '<div class="bhome bgrid" aria-busy="true"><div class="stack"><div class="skeleton" style="height:64px"></div><div class="skeleton" style="height:120px"></div><div class="skeleton" style="height:300px"></div></div><div class="stack"><div class="skeleton" style="height:120px"></div><div class="skeleton" style="height:200px"></div></div></div>';
  const [overview, { contents, failed }] = await Promise.all([api.overview(brand.id), api.contents({ brandId: brand.id }).catch(err => ({ contents: [], failed: err }))]);
  if (state.workspaceBrandId !== brand.id) return; // yüklenirken başka sayfaya geçildiyse eski çizimi bırak
  const aiReady = state.settings.ai.configured;
  let guideHidden = false;
  try { guideHidden = localStorage.getItem('ium.guide.hidden.' + brand.id) === '1'; } catch { /* yok */ }
  const id = esc(brand.id);
  const now = new Date();
  const planned = contents.filter(c => !c.done && c.scheduledAt && new Date(c.scheduledAt) >= now).length;
  // S.2 aylık hedef: bu ay tarihlenen içerikler / hedef
  const monthCount = contents.filter(c => { const d = c.scheduledAt && new Date(c.scheduledAt); return d && d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); }).length;
  const monthDone = contents.filter(c => c.done && c.completedAt && new Date(c.completedAt).getMonth() === now.getMonth() && new Date(c.completedAt).getFullYear() === now.getFullYear()).length;
  const goal = brand.monthlyGoal || 0;
  const bdg = badges({ contents, ideas: [] });
  const draft = old && old.querySelector('#home-ask') ? old.querySelector('#home-ask').value : '';

  view.innerHTML = `
    <div class="bhome bgrid ${brand.isDemo && !guideHidden ? 'has-guide' : ''}" data-brand="${id}">
      ${brand.isDemo && !guideHidden ? `<div class="bg-guide">${demoGuide(brand, aiReady)}</div>` : ''}
      <div class="bg-top">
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

      </div>

      <aside class="bg-side" aria-label="Marka durumu">
        ${identityCard(brand, overview)}
        <section class="card" aria-labelledby="bh-pri-t"><div class="card-head"><h2 class="bh-side-t" id="bh-pri-t">Öncelikli işler</h2><span class="count" id="bh-pri-n" hidden></span></div>
          <div id="bh-pri" aria-live="polite" aria-busy="true"><div class="skeleton" style="height:96px"></div></div></section>
        <section class="card" aria-labelledby="bh-week-t"><div class="card-head"><h2 class="bh-side-t" id="bh-week-t">${icon('calendar')}Bu hafta</h2><a class="small link" href="#/m/${id}/takvim">Tümü ›</a></div>
          <div id="bh-week">${failed ? errorNotice(failed) : weekList(comingWeek(contents, now), brand)}</div>
          <div class="goal-card" id="goal-card">${goalCard(goal, monthCount, monthDone, bdg, now)}</div></section>
      </aside>

      <div class="bg-main">
        <div class="stat-bar bstats">
          <a class="kpi k1" href="#/m/${id}/fikirler"><span class="kpi-icon">${icon('idea')}</span><span class="kpi-num">${overview.ideaCount}</span><span class="kpi-label">Fikir</span></a>
          <a class="kpi k5" href="#/m/${id}/fikirler"><span class="kpi-icon">${icon('star')}</span><span class="kpi-num" id="bh-favs">${overview.favoriteCount}</span><span class="kpi-label">Favori fikir</span></a>
          <a class="kpi st-plan" href="#/m/${id}/takvim"><span class="kpi-icon">${icon('clock')}</span><span class="kpi-num">${failed ? '–' : planned}</span><span class="kpi-label">Sırada bekleyen</span></a>
          <a class="kpi k4" href="#/m/${id}/kutuphane"><span class="kpi-icon">${icon('layers')}</span><span class="kpi-num">${overview.assetTotal}</span><span class="kpi-label">Varlık</span></a>
        </div>

        <div class="bh-duo">
          <section class="card">
            <div class="card-head"><h3>Son fikirler</h3><a class="small link" href="#/m/${id}/fikirler">Tümü ›</a></div>
            <div id="idea-list">${ideaList(overview.recentIdeas.slice(0, 4))}</div>
          </section>
          <section class="card activity">
            <div class="card-head"><h3>Son çalışmalar</h3><a class="small link" href="#/m/${id}/arsiv">Tümü ›</a></div>
            ${overview.activity.length
              ? `<ul>${overview.activity.slice(0, 4).map(a => `<li><span class="bh-act" title="${esc(a.summary)}">${esc(a.summary)}</span><time class="xsmall muted" datetime="${esc(a.createdAt)}">${timeAgo(a.createdAt)}</time></li>`).join('')}</ul>`
              : emptyState({ icon: 'refresh', title: 'Henüz bir çalışma yok', compact: true })}
          </section>
        </div>

        <section class="card bh-recent">
          <div class="card-head"><h3>Kaldığın yerden devam et</h3><a class="small link" href="#/m/${id}/post">Tüm tasarımlar ›</a></div>
          <div id="bh-designs" class="bh-designs" aria-busy="true">${'<div class="skeleton"></div>'.repeat(4)}</div>
        </section>
      </div>
    </div>`;

  const ask = view.querySelector('#home-ask');
  if (ask && draft) ask.value = draft;
  wire(view, brand, { contents, ideas: overview.recentIdeas });
  recentDesigns(view.querySelector('#bh-designs'), brand);
  mountPriorities(view, brand, contents, failed);
}

// --- Öncelikli işler: içerik takvimi ile Koordinatör'ün görev ve denetim kayıtları. Yapay zekâ kullanmaz. ---
const SHOW = 4; // ilk görünen iş
const PLAN = ['plan_bos', 'hafta_plani'];
const ROW_ICON = { gec: 'clock', onay: 'check', gorev: 'tasks', plan_bos: 'calendar', hafta_plani: 'calendar', ozel_gun: 'calendar', tasarimsiz: 'image', metinsiz: 'edit' };
function priorityRow(x, i) {
  const b = (label, act, primary) => `<button type="button" class="btn btn-sm ${primary ? 'btn-primary' : ''}" data-pri="${act}" data-i="${i}" aria-label="${label}: ${esc(x.title)}">${label}</button>`;
  const act = x.kind === 'gec' ? b('Tarih ver', 'open') : x.kind === 'onay' ? b('İncele', 'open') : x.kind === 'gorev' ? b('Bitti', 'done') : PLAN.includes(x.kind) ? b('Planla', 'plan', x.kind === 'plan_bos')
    : x.kind === 'ozel_gun' ? b('Planla', 'day')
    : x.c ? b('Aç', 'open') : x.href ? `<a class="btn btn-sm" href="${esc(x.href)}" aria-label="${esc(x.label)}: ${esc(x.title)}">Aç</a>` : '';
  return `<li><span class="bh-pi ${x.tone}">${icon(ROW_ICON[x.kind] || 'alert')}</span><div><b title="${esc(x.title)}">${esc(x.title)}</b><span class="xsmall" title="${esc(x.text)}">${esc(x.text)}</span></div>${act}</li>`;
}
function mountPriorities(view, brand, contents, failed) {
  const box = view.querySelector('#bh-pri'); const badge = view.querySelector('#bh-pri-n');
  let rows = []; let all = false;
  const draw = () => {
    badge.textContent = rows.length; badge.hidden = !rows.length;
    box.innerHTML = !rows.length ? `<p class="bh-ok small">${icon('check')}Her şey yolunda, bekleyen iş yok.</p>`
      : `<ul class="bh-pri">${(all ? rows : rows.slice(0, SHOW)).map(priorityRow).join('')}</ul>${rows.length > SHOW ? `<button type="button" class="link small" data-pri="more" aria-expanded="${all}">${all ? 'Daha az göster' : `${rows.length - SHOW} iş daha`}</button>` : ''}`;
  };
  const load = async () => {
    try {
      if (failed) throw failed;
      const d = await api.coordinator({ brandId: brand.id, audit: 'marka' });
      if (!box.isConnected) return;
      rows = priorities({ contents, tasks: d.tasks, audit: d.audit.items }, new Date()); draw();
    } catch (err) { if (box.isConnected) { badge.hidden = true; box.innerHTML = errorNotice(err); } } finally { box.removeAttribute('aria-busy'); }
  };
  const again = () => { if (box.isConnected) renderHome(view, brand); };
  box.addEventListener('click', async e => {
    const btn = e.target.closest('[data-pri]'); if (!btn) return;
    const x = rows[Number(btn.dataset.i)];
    try {
      if (btn.dataset.pri === 'more') { all = !all; draw(); return box.querySelector('[data-pri="more"]').focus({ preventScroll: true }); }
      if (btn.dataset.pri === 'plan') return weekPlanModal(brand.id, true, again);
      if (btn.dataset.pri === 'day') return contentModal({ date: `${x.date}T12:00`, title: x.title.replace(/ (bugün|\d+ gün sonra)$/, ''), brandId: brand.id, lockBrand: true, onSaved: again });
      if (btn.dataset.pri === 'open') return contentModal({ content: x.c, lockBrand: true, onSaved: again });
      if (btn.dataset.pri === 'done') { toast(doneText(await busy(btn, () => api.updateTask(x.task.id, { status: 'tamamlandi' }))), 'success'); tellCoordinator(); }
    } catch (err) { toast(err.message, 'error'); }
  });
  onCoordinator(box, load);
  load();
}

// Bu hafta: markanın takvimindeki en yakın yayınlar
const WEEK_ROWS = 4;
function weekList(list, brand) {
  if (!list.length) return `<p class="small muted bh-none">Önümüzdeki 7 günde planlı içerik yok.</p>`;
  return `<ul class="bh-week">${list.slice(0, WEEK_ROWS).map(c => { const d = new Date(c.scheduledAt); const f = o => d.toLocaleDateString('tr-TR', o);
    return `<li><button type="button" data-content="${esc(c.id)}"><span class="bh-date"><b>${d.getDate()}</b><span>${f({ month: 'short' })}</span><span>${f({ weekday: 'short' })}</span></span><span class="bh-wt"><b title="${esc(c.title)}">${esc(c.title)}</b><span class="xsmall">${esc(c.platformLabel)} · <time datetime="${esc(c.scheduledAt)}">${timeStr(d)}</time></span></span></button></li>`; }).join('')}</ul>
    ${list.length > WEEK_ROWS ? `<a class="link small" href="#/m/${esc(brand.id)}/takvim">Takvimde ${list.length - WEEK_ROWS} içerik daha ›</a>` : ''}`;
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
      <div class="card-head"><h2 class="bh-side-t">Marka kimliği</h2>${colors.length ? `<div class="swatches">${colors.slice(0, 5).map(col => `<span class="swatch" style="background:${esc(col)}" title="${esc(col)}"></span>`).join('')}</div>` : ''}</div>
      <div class="identity">
        ${ring(c.percent, 68)}
        <div class="grow">
          <div class="strong truncate">${esc(brand.name)}</div>
          <div class="small muted bh-sector">${esc(brand.sector || brand.slogan || 'Sektör eklenmedi')}</div>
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
      <button type="button" class="i-open" data-idea="${esc(i.id)}" title="${esc(i.title)}">${esc(i.title)}</button><span class="tag">${esc(i.categoryLabel)}</span>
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

function wire(view, brand, { contents, ideas }) {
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
    const sendAsk = () => { const t = ask.value.trim(); if (!t) return; ask.value = ''; ask.style.height = ''; askAssistant(t); };
    view.querySelector('#home-ask-form').addEventListener('submit', e => { e.preventDefault(); sendAsk(); });
    ask.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendAsk(); } });
    ask.addEventListener('input', () => { ask.style.height = 'auto'; ask.style.height = `${Math.min(ask.scrollHeight + 2, 160)}px`; });
  }
  view.onclick = async e => {
    if (e.target.closest('[data-del-brand]')) return deleteBrandFlow(brand);
    if (e.target.closest('[data-demo-try]')) return askAssistant('Sınav haftasında öğrencilere yönelik 3 içerik fikri üret ve kaydet: biri eğlenceli, biri eğitici, biri satış odaklı olsun.');
    const quick = e.target.closest('[data-quick]');
    if (quick) return askAssistant(QUICK[Number(quick.dataset.quick)].prompt);
    const row = e.target.closest('[data-content]');
    if (row) return contentModal({ content: contents.find(c => c.id === row.dataset.content), lockBrand: true, onSaved: () => renderHome(view, brand) });
    const idea = e.target.closest('[data-idea]');
    if (idea) {
      const i = ideas.find(x => x.id === idea.dataset.idea);
      return openModal({ title: i.title, submitLabel: 'Fikirlerde aç', body: `<span class="tag">${esc(i.categoryLabel)}</span><p class="bh-idea-full">${i.description ? esc(i.description) : '<span class="muted">Bu fikirde açıklama yok.</span>'}</p>`, onSubmit: () => go(`#/m/${brand.id}/fikirler`) });
    }
    if (e.target.closest('[data-guide-close]')) { try { localStorage.setItem('ium.guide.hidden.' + brand.id, '1'); } catch { /* yok */ } view.querySelector('.demo-guide').remove(); return; }
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      const on = !fav.classList.contains('on');
      try {
        await api.updateIdea(brand.id, fav.dataset.fav, { favorite: on });
        fav.classList.toggle('on', on);
        fav.setAttribute('aria-pressed', String(on)); fav.setAttribute('aria-label', on ? 'Favoriden çıkar' : 'Favorilere ekle');
        const n = view.querySelector('#bh-favs'); n.textContent = Number(n.textContent) + (on ? 1 : -1);
      } catch (err) { toast(err.message, 'error'); }
    }
  };
}
