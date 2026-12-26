// U.6: AI Asistanı sağ altta açılır-kapanır pencere; marka ana sayfasında istendiğinde sağ kenarda panel olarak açılır, kendiliğinden açılmaz. Her marka sayfasında aynı sohbet: o markanın kimliği, hafızası ve
// içerikleriyle çalışır (sunucudaki asistan servisi ve sohbet geçmişi aynen kullanılır). Sayfa açıkken kullanılmaya devam eder.
import { api } from './api.js';
import { esc, icon, toast, errorNotice, busy as busyBtn } from './ui.js';
import { state, refreshBrands, route, parseRoute } from './app.js';
import { messageHtml, renderMessages } from './views/home.js';
import { makeFloating } from './floatDock.js';
import { closeCoordinator } from './coordinator.js';

const CHIPS = [
  'Haftaya 5 Reels fikri üret',
  'Son fikre göre carousel tasarla',
  'Satış odaklı 3 fikir üret',
  'Yaklaşan özel günler için fikir öner',
  'Son fikirlerden hangisiyle başlamalıyım?'
];
const OPEN_KEY = 'ium.assistant.open';
function isOpenPref() { try { return localStorage.getItem(OPEN_KEY) === '1'; } catch { return false; } }
let host = null;
let brand = null;
let loadedFor = null;
let loading = Promise.resolve(); // süren ya da biten geçmiş yüklemesi
let sending = false;
let onPage = null; // son çizilen sayfa
const atHome = () => host.classList.contains('is-side');

function isOpen() { return host && !host.querySelector('.ai-panel').hidden; }
function setOpen(open, remember = true) {
  if (!host) return;
  host.querySelector('.ai-panel').hidden = !open;
  host.querySelector('.ai-fab').setAttribute('aria-expanded', String(open));
  host.classList.toggle('is-open', open);
  if (remember) { try { localStorage.setItem(OPEN_KEY, open ? '1' : '0'); } catch { /* tercih kaydedilemezse sorun değil */ } }
  if (open) { load(); setTimeout(() => { const i = host.querySelector('#chat-input'); if (i && !i.disabled) i.focus(); }, 0); }
}

// Asistan görünümü markaya uyar: marka ana rengi ve maskotu (yoksa logosu) avatar olur
const HEXC = /^#[0-9a-f]{6}$/i;
function onColor(hex) { const n = parseInt(hex.slice(1), 16); const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l > 0.62 ? '#111111' : '#ffffff'; }
function avatar(cls) {
  const src = brand.mascotUrl || brand.logoUrl;
  return src ? `<span class="${cls} has-img"><img src="${esc(src)}" alt=""></span>` : `<span class="${cls}">✦</span>`;
}
function theme() {
  const c = brand.colors && HEXC.test(brand.colors.primary || '') ? brand.colors.primary : null;
  if (c) { host.style.setProperty('--asst', c); host.style.setProperty('--asst-on', onColor(c)); host.classList.add('branded'); }
  else { host.style.removeProperty('--asst'); host.style.removeProperty('--asst-on'); host.classList.remove('branded'); }
}

function draw() {
  const aiOff = state.settings.ai.policy.mode === 'kapali';
  const aiReady = state.settings.ai.configured || aiOff; // tokensız kullanımda kayıtlardan cevaplanan sorular çalışır
  theme();
  host.innerHTML = `
    <section class="ai-panel chat card" aria-label="AI asistanı" hidden>
      <div class="chat-head">
        ${avatar('ai-badge')}
        <div class="grow"><h3>AI Asistanı</h3><div class="xsmall muted">${esc(brand.name)} marka hafızasıyla çalışıyor</div></div>
        <button class="btn btn-sm btn-ghost" data-action="new-chat" title="Sohbet geçmişini sil">${icon('refresh')}Yeni sohbet</button>
        <button class="btn btn-sm btn-ghost icon-btn" data-ai-full aria-label="Tam ekran" title="Tam ekran (Esc ile çık)">${icon('expand')}</button>
        <button class="btn btn-sm btn-ghost icon-btn" data-ai-close aria-label="Asistanı kapat">${icon('x')}</button>
      </div>
      <div class="chat-body" id="chat-body" tabindex="0" role="region" aria-label="Sohbet"><div class="msg msg-assistant msg-typing">Yükleniyor…</div></div>
      <div class="chat-foot">
        ${aiOff ? '<div class="notice"><div><strong>Yapay zekâ kapalı:</strong> yalnızca kayıtlardan cevaplanabilen sorular yanıtlanır.</div><a class="btn btn-sm" href="#/ai/izin">Değiştir</a></div>' : aiReady ? `<div class="chips">${CHIPS.map(c => `<button type="button" class="chip" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}</div>`
          : '<div class="notice"><div><strong>Asistan kapalı:</strong> çalışması için bir yapay zekâ sağlayıcısı bağla.</div><a class="btn btn-sm" href="#/ai/modeller">Sağlayıcı bağla</a></div>'}
        <form class="composer" id="composer">
          <textarea class="textarea" id="chat-input" rows="1" placeholder="${aiOff ? 'Örn: Bu hafta ne var?' : aiReady ? 'Örn: Bu marka için haftaya 5 fikir üret' : 'Önce AI bağlantısını kur'}" ${aiReady ? '' : 'disabled'} maxlength="4000"></textarea>
          <button class="btn btn-primary" type="submit" ${aiReady ? '' : 'disabled'} aria-label="Gönder">${icon('send')}</button>
        </form>
      </div>
    </section>
    <button class="ai-fab" aria-expanded="false" aria-label="Asistan: ${esc(brand.name)} asistanı" title="${esc(brand.name)} asistanı">${avatar('ai-fab-av')}<span>Asistan</span></button>`;
  // Düğme sürüklenip taşınabilir, kenara saklanabilir (konum hatırlanır)
  makeFloating(host.querySelector('.ai-fab'), 'ium.float.asistan', { label: 'Asistan' });
  loadedFor = null;
}

// Yükleme sürerken yeniden çağrılırsa aynı istek beklenir
function load() {
  if (!brand) return Promise.resolve();
  if (loadedFor !== brand.id) { loadedFor = brand.id; loading = fetchChat(brand.id); }
  return loading;
}
async function fetchChat(id) {
  try {
    const chat = await api.chat(id);
    if (!brand || brand.id !== id) return;
    renderMessages(host.querySelector('#chat-body'), chat.messages, brand);
  } catch (err) { if (!brand || brand.id !== id) return; host.querySelector('#chat-body').innerHTML = `<div class="msg msg-assistant">${errorNotice(err)}</div>`; loadedFor = null; }
}

export async function askAssistant(text) {
  if (!host || !brand) return;
  openAssistant();
  await load();
  return send(text);
}
// Sağ kenardaki Koordinatör panelinin yerine açılır; ana sayfada açık kalması öbür sayfaların tercihini değiştirmez
export function openAssistant() { closeCoordinator({ focus: false }); setOpen(true, !atHome()); }
function closeAssistant() { setOpen(false, !atHome()); host.querySelector('.ai-fab').focus(); }

// Tam ekran: pencere sayfanın üzerinde büyür (yan paneldeyken de); tekrar basınca, arka plana tıklayınca ya da Esc ile eski yerine döner
function toggleFull(force) {
  const on = force == null ? !host.classList.contains('ai-full') : force;
  host.classList.toggle('ai-full', on);
  document.body.classList.toggle('ai-full-open', on);
  const b = host.querySelector('[data-ai-full]');
  if (b) { b.innerHTML = icon(on ? 'shrink' : 'expand'); b.setAttribute('aria-label', on ? 'Tam ekrandan çık' : 'Tam ekran'); }
  let bd = host.querySelector('.ai-backdrop');
  if (on && !bd) { bd = document.createElement('div'); bd.className = 'ai-backdrop'; host.prepend(bd); }
  if (!on && bd) bd.remove();
  if (on) setOpen(true, false);
  const i = host.querySelector('#chat-input'); if (i && !i.disabled) i.focus();
}

async function send(text) {
  const message = String(text || '').trim();
  if (!message || sending || !brand) return;
  const body = host.querySelector('#chat-body');
  const input = host.querySelector('#chat-input');
  const btn = input.closest('form').querySelector('[type=submit]');
  const b = brand;
  sending = true; btn.disabled = true; input.value = ''; input.style.height = '';
  await load(); // geç gelen geçmiş, yeni mesajın üstüne yazmasın
  if (body.querySelector('.msg-assistant:only-child')) body.innerHTML = '';
  body.insertAdjacentHTML('beforeend', messageHtml({ role: 'user', content: message }, b));
  body.insertAdjacentHTML('beforeend', '<div class="msg msg-assistant msg-typing" id="typing">Düşünüyorum… <button type="button" class="btn btn-sm btn-ghost" id="chat-stop" title="Asistanı durdur">Durdur</button></div>');
  body.scrollTop = body.scrollHeight;
  const ac = new AbortController();
  body.querySelector('#chat-stop').addEventListener('click', () => ac.abort());
  try {
    const res = await api.sendChat(b.id, message, ac.signal);
    body.querySelector('#typing').remove();
    body.insertAdjacentHTML('beforeend', messageHtml(res.assistantMessage, b));
    body.scrollTop = body.scrollHeight;
    // Fikir kaydedildiyse marka ana sayfasındaki listeler de güncellensin
    const saved = (res.assistantMessage.actions || []).some(a => a.ok !== false && ['save_ideas', 'update_idea'].includes(a.type));
    if (saved) { await refreshBrands(); const r = parseRoute(); if (r.layer === 'brand' && r.page === 'home' && r.brandId === b.id) route(); }
  } catch (err) {
    const t = body.querySelector('#typing'); if (t) t.remove();
    if (body.lastElementChild) body.lastElementChild.remove(); // gönderilemeyen mesaj geri alınır, metin kutuya döner
    input.value = message;
    if (err.code === 'AI_CANCELLED') body.insertAdjacentHTML('beforeend', '<div class="msg msg-assistant msg-typing">Durduruldu. Mesajın kutuda, istersen düzenleyip yeniden gönder.</div>');
    else body.insertAdjacentHTML('beforeend', `<div class="msg msg-assistant">${errorNotice(err)}</div>`);
    if (err.code === 'AI_NOT_CONFIGURED') toast('AI bağlı değil: Yapay zekâ sayfasından bir sağlayıcı bağla.', 'error');
  } finally {
    sending = false; btn.disabled = false; input.focus();
  }
}

// Marka sayfasına girince (ya da marka değişince) asistan o markaya bağlanır; marka dışında gizlenir
export function mountAssistant(current, { page } = {}) {
  if (!current) { if (host) host.hidden = true; brand = null; return; }
  if (!host) {
    host = document.createElement('div');
    host.className = 'ai-widget';
    document.body.appendChild(host);
    host.addEventListener('click', async e => {
      if (e.target.closest('.ai-fab')) return isOpen() ? closeAssistant() : openAssistant();
      if (e.target.closest('[data-ai-full]') || e.target.classList.contains('ai-backdrop')) return toggleFull();
      if (e.target.closest('[data-ai-close]')) { if (host.classList.contains('ai-full')) toggleFull(false); return closeAssistant(); }
      const chip = e.target.closest('[data-chip]');
      if (chip) return send(chip.dataset.chip);
      const nc = e.target.closest('[data-action="new-chat"]');
      if (nc) {
        if (!confirm('Bu markanın sohbet geçmişi silinsin mi? Kaydedilen fikirler silinmez.')) return;
        try { await busyBtn(nc, () => api.clearChat(brand.id)); loadedFor = null; load(); } catch (err) { toast(err.message, 'error'); }
      }
    });
    host.addEventListener('submit', e => { if (e.target.id === 'composer') { e.preventDefault(); send(host.querySelector('#chat-input').value); } });
    host.addEventListener('keydown', e => {
      if (e.target.id === 'chat-input' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e.target.value); }
      if (e.key === 'Escape' && host.classList.contains('ai-full')) return toggleFull(false);
      if (e.key === 'Escape' && isOpen()) closeAssistant();
    });
    host.addEventListener('input', e => { if (e.target.id === 'chat-input') { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px'; } });
  }
  host.hidden = false;
  if (host.classList.contains('ai-full')) toggleFull(false);
  const home = page === 'home';
  const moved = onPage !== page; onPage = page;
  host.classList.toggle('is-side', home);
  const changed = !brand || brand.id !== current.id || brand.mascotUrl !== current.mascotUrl || (brand.colors || {}).primary !== (current.colors || {}).primary;
  brand = current;
  if (changed) draw();
  // Ana sayfa her zaman kapalı başlar (sayfa yenilenirken açık sohbet kapanmaz); öbür sayfalarda son tercih geçerlidir
  if (changed || (moved && home)) setOpen(!home && isOpenPref(), false);
  else if (moved && !home && isOpen() !== isOpenPref()) setOpen(isOpenPref(), false);
}
