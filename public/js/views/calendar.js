// İçerik takvimi: aylık ve haftalık görünüm. Yönetim merkezinde bütün markalar (marka filtresiyle),
// marka çalışma alanında yalnızca o marka. Boş güne tıklayınca o gün için içerik planlanır.
import { api } from '../api.js';
import { esc, icon, toast, startOfDay, startOfWeek, addDays, sameDay, timeStr, TR_MONTHS, TR_DAYS_SHORT, fmtDate, pageHead, emptyState, openModal, busy } from '../ui.js';
import { state } from '../app.js';
import { contentModal } from './forms.js';
import { drawThumb } from '../postCanvas.js';
import { platformIcon } from '../platformIcon.js';
import { isLate } from '../rules.js';

const PREF = 'ium.calendar.mode';
const DAY_CAP = 3; // Ajanda haftasında günde ilk gösterilen içerik; kalanı "+n içerik" ile açılır
const SPECIAL_PREF = 'ium.calendar.special';
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export async function renderCalendar(view, { brand, embedded = false, initialMode = null } = {}) {
  // Ajandada (embedded) varsayılan haftalık ve ayrı tercih, ek olarak liste görünümü; marka takviminde aylık
  const prefKey = embedded ? 'ium.desk.calendar.mode' : PREF;
  let mode = embedded ? 'hafta' : 'ay';
  try { const v = localStorage.getItem(prefKey); if (v === 'hafta' || v === 'ay' || (embedded && v === 'liste')) mode = v; } catch { /* tercih okunamazsa varsayılan */ }
  if (initialMode) mode = initialMode;
  // Takvim boyutu: küçük / orta / büyük / ekrana sığdır (tam sayfada varsayılan); tercih hatırlanır
  const SIZES = embedded ? [['kucuk', 'Küçük'], ['orta', 'Orta'], ['buyuk', 'Büyük']] : [['kucuk', 'Küçük'], ['orta', 'Orta'], ['buyuk', 'Büyük'], ['sigdir', 'Ekrana sığdır']];
  let size = embedded ? 'orta' : 'sigdir';
  try { const v = localStorage.getItem(prefKey + '.size'); if (SIZES.some(([k]) => k === v)) size = v; } catch { /* varsayılan */ }
  const ROOM = { kucuk: 1, orta: 2, sigdir: 2, buyuk: 4 };
  let cursor = startOfDay(new Date());
  let brandFilter = brand ? brand.id : '';
  let items = [];
  let root = null; // bu takvimin şu anki çizimi (bkz. alive)
  let unscheduled = [];
  let specials = [];
  let upcoming = [];
  let showSpecial = true;
  const openDays = new Set(); // Ajanda: "+n içerik" ile açılan günler
  const posts = new Map(); // küçük resimler: postId → kayıt (bir kez istenir)
  // O3 süzgeçleri: kanal, amaç, sütun, kitle (yüklenen içerikler üzerinde; sunucuya ek istek yok)
  const filters = { platform: '', purpose: '', pillar: '', audience: '' };
  let raw = [];
  const pass = c => (!filters.platform || c.platform === filters.platform) && (!filters.purpose || c.purpose === filters.purpose)
    && (!filters.pillar || (filters.pillar === 'yok' ? !c.pillarId : c.pillarId === filters.pillar))
    && (!filters.audience || c.audience.toLocaleLowerCase('tr') === filters.audience);
  const filterCount = () => Object.values(filters).filter(Boolean).length;
  try { showSpecial = localStorage.getItem(SPECIAL_PREF) !== '0'; } catch { /* varsayılan: göster */ }

  const specialToggle = () => `<label class="check"><input type="checkbox" id="cal-special" ${showSpecial ? 'checked' : ''}> Özel günler</label>`;
  const sizeSelect = () => (mode === 'ay' ? `<select class="select w-auto input-sm" id="cal-size" aria-label="Takvim boyutu" title="Takvim boyutu">${SIZES.map(([k, v]) => `<option value="${k}" ${size === k ? 'selected' : ''}>Boyut: ${v}</option>`).join('')}</select>` : '');
  let filtersOpen = false;
  function filtersHtml() {
    const m = state.meta;
    const opt = (list, cur) => list.map(([k, v]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(v)}</option>`).join('');
    const pillars = [...new Map(raw.filter(c => c.pillarId).map(c => [c.pillarId, c.pillarName])).entries()];
    const auds = [...new Map(raw.filter(c => c.audience).map(c => [c.audience.toLocaleLowerCase('tr'), c.audience])).entries()];
    return `<div class="row cal-filters mt-2" role="group" aria-label="Takvim süzgeçleri">
      <select class="select w-auto input-sm" data-flt="platform" aria-label="Kanal"><option value="">Bütün kanallar</option>${opt(Object.entries(m.platforms || {}), filters.platform)}</select>
      <select class="select w-auto input-sm" data-flt="purpose" aria-label="Amaç"><option value="">Bütün amaçlar</option>${opt(Object.entries(m.purposes || {}), filters.purpose)}</select>
      <select class="select w-auto input-sm" data-flt="pillar" aria-label="İçerik sütunu"><option value="">Bütün sütunlar</option>${opt(pillars, filters.pillar)}<option value="yok" ${filters.pillar === 'yok' ? 'selected' : ''}>Sütunsuz</option></select>
      <select class="select w-auto input-sm" data-flt="audience" aria-label="Hedef kitle"><option value="">Bütün kitleler</option>${opt(auds, filters.audience)}</select>
      ${embedded ? specialToggle() + sizeSelect() : ''}
      ${filterCount() ? '<button class="btn btn-sm btn-ghost" data-flt-clear>Temizle</button>' : ''}
      <span class="xsmall muted">Seçenekler bu görünümdeki içeriklerden gelir.</span>
    </div>`;
  }

  function range() {
    if (mode === 'hafta') { const from = startOfWeek(cursor); return { from, to: addDays(from, 7) }; }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    if (mode === 'liste') return { from: first, to: new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1) };
    const from = startOfWeek(first);
    return { from, to: addDays(from, 42) };
  }

  async function load() {
    const { from, to } = range();
    const [inRange, noDate, sd, up] = await Promise.all([
      api.contents({ from: from.toISOString(), to: to.toISOString(), brandId: brandFilter }),
      api.contents({ unscheduled: '1', brandId: brandFilter }),
      showSpecial ? api.specialDays(iso(from), iso(addDays(to, -1)), brandFilter).catch(() => ({ days: [] })) : { days: [] },
      showSpecial ? api.specialDays(iso(startOfDay(new Date())), iso(addDays(startOfDay(new Date()), 30)), brandFilter).catch(() => ({ days: [] })) : { days: [] }
    ]);
    raw = inRange.contents.concat(noDate.contents);
    items = inRange.contents.filter(pass);
    unscheduled = noDate.contents.filter(pass);
    specials = sd.days;
    upcoming = up.days.filter(d => !d.end || d.date >= iso(startOfDay(new Date())));
  }

  const title = () => {
    if (mode !== 'hafta') return `${TR_MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}`;
    const from = startOfWeek(cursor);
    const to = addDays(from, 6);
    return `${from.getDate()} ${from.getMonth() !== to.getMonth() ? TR_MONTHS[from.getMonth()] + ' ' : ''}– ${to.getDate()} ${TR_MONTHS[to.getMonth()]} ${to.getFullYear()}`;
  };

  const chip = c => `<button class="cal-item status-${esc(c.status)}" data-item="${esc(c.id)}" draggable="true" style="--item-color:${esc(c.brandColor || '#7d6bf0')}" title="${esc(`${timeStr(c.scheduledAt)} · ${c.title} · ${c.brandName} · ${c.typeLabel} · ${c.statusLabel}`)}">
      <span class="ci-time">${timeStr(c.scheduledAt)}</span><span class="ci-title">${esc(c.title)}</span></button>`;

  // Tek günlük özel günler hücrede; dönemler yalnızca başladıkları gün (görünümde başlamıyorsa ilk gün)
  const daySpecials = day => {
    const k = iso(day);
    const { from } = range();
    const rank = { yuksek: 0, orta: 1, dusuk: 2 };
    return specials.filter(s => (!s.end && s.date === k) || (s.end && (s.date === k || (s.date < iso(from) && k === iso(from))))).sort((a, b) => (rank[a.importance] ?? 1) - (rank[b.importance] ?? 1));
  };
  // Geri sayım: bugün, yarın, n gün sonra (yalnızca önümüzdeki 14 gün)
  const daysTo = date => Math.round((new Date(`${date}T12:00:00`) - startOfDay(new Date()).setHours(12)) / 86400000);
  const countdown = s => { const n = daysTo(s.date); return n === 0 ? 'Bugün' : n === 1 ? 'Yarın' : n > 1 && n <= 14 ? `${n} gün sonra` : ''; };
  // Hücrede geri sayım rozeti yok (üstteki şerit gösteriyor): adın tamamı sığsın
  const spChip = s => { const cd = '';
    return `<button class="cal-special cat-${esc(s.category)} imp-${esc(s.importance || 'orta')}" data-special="${esc(s.date + '|' + s.name)}" title="${esc(`${s.name} · ${s.categoryLabel}${s.importanceLabel ? ' · ' + s.importanceLabel : ''}${s.brands ? ' · ' + s.brands.join(', ') : ''}${s.end ? ` · ${s.date} – ${s.end}` : ''}`)}"><i class="cs-dot" aria-hidden="true"></i><span class="cs-name">${esc(s.name)}</span>${cd ? `<span class="cs-cd">${cd}</span>` : ''}</button>`; };
  const SP_LEGEND = [['sektor', 'Markana özel'], ['resmi', 'Resmî / millî'], ['ticari', 'Ticari'], ['dini', 'Dinî'], ['dunya', 'Dünya günü'], ['anma', 'Anma (ticari içerik yok)'], ['donem', 'Dönem']];
  // Üst şerit: yalnız önümüzdeki 10 gün (bugün dahil); hepsi görünür, kaydırma çubuğu yok
  const soon = () => upcoming.filter(u => { const n = daysTo(u.date); return (n >= 0 && n <= 10) || (u.end && u.date < iso(startOfDay(new Date())) && u.end >= iso(startOfDay(new Date()))); });
  const upcomingHtml = () => (showSpecial && soon().length ? `<div class="cal-upcoming" aria-label="Önümüzdeki 10 günün özel günleri"><b>Önümüzdeki 10 gün</b>${soon().slice(0, 8).map(u => `<button class="cu-item cat-${esc(u.category)} imp-${esc(u.importance || 'orta')}" data-special-up="${esc(u.date + '|' + u.name)}"><span>${esc(u.name)}</span><em>${esc(countdown(u) || fmtDate(new Date(`${u.date}T12:00:00`), { day: 'numeric', month: 'short' }))}</em></button>`).join('')}</div>` : '');

  function monthGrid() {
    const { from } = range();
    const today = new Date();
    const cells = Array.from({ length: 42 }, (_, i) => addDays(from, i));
    // 8.17: ızgara rolü satır yapısı istediği için kullanılmaz; her gün odaklanabilir, adıyla okunan bir düğmedir
    return `<div class="cal-month" role="group" aria-label="${esc(title())}">
      ${TR_DAYS_SHORT.map((d, i) => `<div class="cal-dow ${today.getMonth() === cursor.getMonth() && today.getFullYear() === cursor.getFullYear() && (today.getDay() + 6) % 7 === i ? 'today-dow' : ''}" aria-hidden="true"><span>${d}</span></div>`).join('')}
      ${cells.map(day => {
        const list = items.filter(c => sameDay(c.scheduledAt, day)).sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
        const out = day.getMonth() !== cursor.getMonth();
        const top = daySpecials(day).find(x => !x.end || x.date === iso(day));
        const past = startOfDay(day) < startOfDay(today);
        return `<div class="cal-cell ${out ? 'out' : ''} ${past ? 'past' : ''} ${sameDay(day, today) ? 'today' : ''} ${top && top.category !== 'donem' ? `sp-day sp-${esc(top.category)} imp-${esc(top.importance || 'orta')}` : ''}" role="group" tabindex="0" data-day="${day.getTime()}" aria-label="${esc(fmtDate(day, { day: 'numeric', month: 'long' }))}: ${list.length} içerik.${past ? ' Geçmiş gün' : ' İçerik planlamak için Enter'}">
          <div class="cal-num-row"><div class="cal-num">${day.getDate()}</div>${sameDay(day, today) ? '<span class="cal-today-tag">Bugün</span>' : ''}${list.length && daySpecials(day).length ? (() => { const all = daySpecials(day); return `<button type="button" class="cal-sp-mini cat-${esc(all[0].category)}" data-special-more="${esc(iso(day))}" title="${esc(all.map(x => x.name).join('\n'))}" aria-label="Özel gün: ${esc(all.map(x => x.name).join(', '))}"><i class="cs-dot" aria-hidden="true"></i>${all.length > 1 ? all.length : ''}</button>`; })() : ''}</div>
          ${(() => { // hücre sabit yükseklikte: özel günler + içerikler en çok 2 satır, fazlası "+n daha"
            // İçerik varsa öncelik içeriklerin: özel günler gün numarasının yanında küçük rozet olur (üstüne gelince adları, tıklayınca liste)
            // İçerik yoksa özel günler en çok 2 (küçük boyutta 1); fazlası "+n" işareti
            const allSp = list.length ? [] : daySpecials(day); const cap = size === 'kucuk' ? 1 : 2;
            const sp = allSp.slice(0, cap); const rest = allSp.slice(cap); // ilk adlar her zaman görünür
            const spMore = rest.length ? `<button type="button" class="cal-sp-more" data-special-more="${esc(iso(day))}" title="${esc(rest.map(x => x.name).join('\n'))}" aria-label="${rest.length} özel gün daha: ${esc(rest.map(x => x.name).join(', '))}">+${rest.length} özel gün</button>` : '';
            const room = ROOM[size] - sp.length - (rest.length ? 1 : 0); const shown = list.length <= room ? list.length : Math.max(0, room - 1);
            return `${sp.map(spChip).join('')}${spMore}${list.slice(0, shown).map(chip).join('')}${list.length > shown ? `<button class="cal-more" data-more="${day.getTime()}">+${list.length - shown} daha</button>` : ''}`; })()}
        </div>`;
      }).join('')}
    </div>`;
  }

  function weekGrid() {
    const from = startOfWeek(cursor);
    const today = new Date();
    return `<div class="cal-week">${Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((day, i) => {
      const list = items.filter(c => sameDay(c.scheduledAt, day)).sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
      const top = daySpecials(day).find(x => !x.end || x.date === iso(day));
      const past = startOfDay(day) < startOfDay(today);
      return `<div class="cw-col ${past ? 'past' : ''} ${sameDay(day, today) ? 'today' : ''} ${top && top.category !== 'donem' ? `sp-day sp-${esc(top.category)}` : ''}" data-day="${day.getTime()}">
        <div class="cw-head"><span>${TR_DAYS_SHORT[i]}</span><b>${day.getDate()}</b></div>
        <div class="cw-body">${daySpecials(day).map(spChip).join('')}${list.map(c => `<button class="cw-item status-${esc(c.status)}" data-item="${esc(c.id)}" draggable="true" style="--item-color:${esc(c.brandColor || '#7d6bf0')}">
            <span class="ci-time">${timeStr(c.scheduledAt)}</span><b>${esc(c.title)}</b>
            <span class="cw-meta">${brand ? '' : esc(c.brandName) + ' · '}${esc(c.typeLabel)}</span><span class="st">${esc(c.statusLabel)}</span></button>`).join('')}
          ${past ? '' : `<button class="cw-add" data-add="${day.getTime()}" aria-label="${esc(fmtDate(day))} için içerik planla">${icon('plus')}</button>`}</div>
      </div>`;
    }).join('')}</div>`;
  }

  // ---- Ajanda (embedded): sade hafta, ay ve liste; altta marka dağılımı ----
  const color = c => esc(c.brandColor || '#7d6bf0');
  // Durum kartta küçük işaretle, adı ekran okuyucuda ve üstüne gelince okunur
  const mark = c => {
    const k = isLate(c) ? 'late' : c.done ? 'done' : c.status === 'onay' || c.stage ? 'wait' : '';
    return k ? `<span class="aj-mark ${k}">${icon(k === 'late' ? 'alert' : k === 'done' ? 'check' : 'clock')}</span>` : '';
  };
  const stateText = c => c.statusLabel + (isLate(c) ? ', tarihi geçti' : '');
  const agendaItem = c => `<button type="button" class="aj-item" data-item="${esc(c.id)}" draggable="true" style="--c:${color(c)}" title="${esc(`${timeStr(c.scheduledAt)} · ${c.title} · ${c.brandName} · ${c.typeLabel} · ${stateText(c)}`)}">
      <span class="aj-brand">${esc(c.brandName)}</span><b>${esc(c.title)}</b>
      <span class="aj-when">${platformIcon(c.platform)}<span>${timeStr(c.scheduledAt)}</span>${mark(c)}<span class="sr-only">${esc(c.platformLabel)}, ${esc(stateText(c))}</span></span>
      ${c.postId ? `<canvas class="aj-thumb" data-thumb="${esc(c.postId)}" data-brand="${esc(c.brandId)}" aria-hidden="true"></canvas>` : ''}</button>`;

  function agendaWeek() {
    const from = startOfWeek(cursor);
    const today = new Date();
    return `<div class="aj-week">${Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((day, i) => {
      const list = items.filter(c => sameDay(c.scheduledAt, day)).sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
      const past = startOfDay(day) < startOfDay(today);
      const sp = daySpecials(day);
      const all = openDays.has(iso(day));
      const rest = list.length - DAY_CAP;
      return `<section class="aj-col${past ? ' past' : ''}${sameDay(day, today) ? ' today' : ''}" data-day="${day.getTime()}" aria-label="${esc(fmtDate(day, { day: 'numeric', month: 'long', weekday: 'long' }))}">
        <div class="aj-dh"><span>${TR_DAYS_SHORT[i]}</span><b>${day.getDate()}</b>${sp.length ? `<button type="button" class="aj-star" data-special-more="${esc(iso(day))}" title="${esc(sp.map(x => x.name).join('\n'))}" aria-label="${sp.length} özel gün: ${esc(sp.map(x => x.name).join(', '))}">${icon('star')}</button>` : ''}
          ${past ? '' : `<button type="button" class="aj-add" data-add="${day.getTime()}" title="İçerik planla" aria-label="${esc(fmtDate(day))} için içerik planla">${icon('plus')}</button>`}</div>
        <div class="aj-items">${(all ? list : list.slice(0, DAY_CAP)).map(agendaItem).join('')}
          ${rest > 0 ? `<button type="button" class="aj-more" data-expand="${esc(iso(day))}" aria-expanded="${all}">${all ? 'Daha az göster' : `+${rest} içerik`}</button>` : ''}</div>
      </section>`;
    }).join('')}</div>`;
  }

  function agendaList() {
    const today = startOfDay(new Date());
    const list = [...items].sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
    if (!list.length) return emptyState({ icon: 'calendar', title: 'Bu ay planlı içerik yok', text: 'İçerik planla düğmesiyle ekleyebilir ya da başka bir aya bakabilirsin.', compact: true });
    const days = [...new Set(list.map(c => startOfDay(new Date(c.scheduledAt)).getTime()))];
    const next = days.find(d => d >= today.getTime());
    return `<div class="aj-listing">${days.map(d => `<section class="aj-lday${d === today.getTime() ? ' today' : ''}" ${d === next ? 'data-now' : ''}>
        <h3>${esc(fmtDate(new Date(d), { day: 'numeric', month: 'long', weekday: 'long' }))}${d === today.getTime() ? ' · Bugün' : ''}</h3>
        ${list.filter(c => sameDay(c.scheduledAt, new Date(d))).map(c => `<button type="button" class="aj-row" data-item="${esc(c.id)}" style="--c:${color(c)}"><span class="aj-rt">${timeStr(c.scheduledAt)}</span>${platformIcon(c.platform)}<b>${esc(c.title)}</b><span class="brand-dot"><i style="background:${color(c)}"></i>${esc(c.brandName)}</span><span class="status-badge status-${esc(c.status)}">${esc(c.statusLabel)}</span>${isLate(c) ? '<span class="aj-due late">Tarihi geçti</span>' : ''}</button>`).join('')}
      </section>`).join('')}</div>`;
  }
  function scrollToToday() {
    const box = view.querySelector('.aj-body');
    const el = box && box.querySelector('[data-now]');
    if (el) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top;
  }

  function agendaFoot() {
    // Ay ızgarası komşu ayların günlerini de gösterir; sayım yalnız seçili aya aittir
    const list = mode === 'ay' ? items.filter(c => new Date(c.scheduledAt).getMonth() === cursor.getMonth()) : items;
    const by = new Map();
    list.forEach(c => { const x = by.get(c.brandId) || { id: c.brandId, name: c.brandName, color: color(c), n: 0 }; x.n++; by.set(c.brandId, x); });
    const rows = [...by.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'tr'));
    return `<div class="aj-foot"><div class="aj-lgs">${rows.slice(0, 6).map(x => `<button type="button" class="aj-lg" data-brand-pick="${esc(x.id)}" aria-pressed="${brandFilter === x.id}" title="${brandFilter === x.id ? 'Bütün markaları göster' : 'Yalnız bu markayı göster'}"><i style="background:${x.color}"></i><b>${esc(x.name)}</b> · ${x.n} içerik</button>`).join('')}${rows.length > 6 ? `<span class="small muted">+${rows.length - 6} marka</span>` : ''}
        </div>${unscheduled.length ? `<button type="button" class="aj-lg" data-unsched>${icon('inbox')}<b>${unscheduled.length} tarihsiz</b></button>` : ''}<span class="aj-total">${icon('calendar')}Toplam ${list.length} içerik</span></div>`;
  }

  const agendaSpecials = () => {
    const list = showSpecial ? soon() : [];
    if (!list.length) return '';
    return `<div class="aj-sp" role="group" aria-label="Yaklaşan özel günler">${icon('calendar')}<b>Yaklaşan özel günler</b>${list.slice(0, 4).map(u => `<button type="button" class="aj-pill" data-special-up="${esc(u.date + '|' + u.name)}" title="${esc([u.name, countdown(u)].filter(Boolean).join(' · '))}"><b>${esc(fmtDate(new Date(`${u.date}T12:00:00`), { day: 'numeric', month: 'short' }))}</b> · ${esc(u.name)}</button>`).join('')}${list.length > 4 ? `<button type="button" class="aj-pill" data-up-more>+${list.length - 4}</button>` : ''}</div>`;
  };

  function agendaHtml() {
    const n = filterCount();
    return `<div class="card aj-card${mode === 'ay' ? ` cal-card cal-size-${size}` : ''}">
        <div class="aj-bar">
          <div class="row"><button type="button" class="btn icon-btn" data-nav="-1" aria-label="Önceki">${icon('chevronLeft')}</button><button type="button" class="btn" data-today>Bugün</button><button type="button" class="btn icon-btn" data-nav="1" aria-label="Sonraki">${icon('chevronRight')}</button><h2 class="cal-title">${esc(title())}</h2></div>
          <div class="row"><div class="seg" role="tablist" aria-label="Görünüm">${[['hafta', 'Hafta'], ['ay', 'Ay'], ['liste', 'Liste']].map(([k, v]) => `<button type="button" role="tab" data-mode="${k}" class="${mode === k ? 'active' : ''}" aria-selected="${mode === k}">${v}</button>`).join('')}</div>
            <select class="select w-auto" id="cal-brand" aria-label="Marka filtresi"><option value="">Tüm markalar</option>${state.brands.map(b => `<option value="${esc(b.id)}" ${b.id === brandFilter ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>
            <button type="button" class="btn icon-btn aj-filter${n ? ' on' : ''}" data-filters aria-expanded="${filtersOpen}" aria-label="Süzgeç${n ? ` (${n} seçili)` : ''}" title="Süzgeç">${icon('filter')}${n ? `<em>${n}</em>` : ''}</button></div>
        </div>
        ${filtersOpen ? filtersHtml() : ''}
        ${agendaSpecials()}
        <div class="aj-body cal-scroll" tabindex="0" role="group" aria-label="${esc(title())}">${mode === 'ay' ? monthGrid() : mode === 'liste' ? agendaList() : agendaWeek()}</div>
        ${agendaFoot()}</div>`;
  }

  // Tasarımlar takvim çizildikten sonra gelir; tasarımı bulunamayan kartta boş kutu kalmaz
  function thumbs() {
    const formats = state.meta.posts.formats;
    view.querySelectorAll('[data-thumb]').forEach(async cv => {
      const id = cv.dataset.thumb;
      if (!posts.has(id)) posts.set(id, api.post(cv.dataset.brand, id).then(r => r.post).catch(() => null));
      const p = await posts.get(id);
      const slide = p && p.data && p.data.slides && p.data.slides[0];
      if (!cv.isConnected) return;
      if (slide) drawThumb(cv, slide, formats[p.data.format] || formats['4:5']); else cv.remove();
    });
  }

  // Pencerede liste: kapatır ve seçileni açar
  function pickModal(head, body, onPick) {
    const m = openModal({ title: head, submitLabel: 'Kapat', body: `<div class="stack-sm">${body}</div>`, onSubmit: () => {} });
    m.form.addEventListener('click', e => {
      const b = e.target.closest('[data-pick]');
      if (!b) return;
      e.preventDefault();
      m.form.closest('.modal-backdrop').remove();
      onPick(b.dataset.pick);
    });
  }

  async function draw() {
    await load();
    if (embedded) { view.innerHTML = agendaHtml(); return wire(); }
    const statuses = state.meta.contentStatuses;
    view.innerHTML = `
      ${pageHead({
        title: brand ? 'Takvim' : 'İçerik Takvimi',
        desc: brand ? esc(brand.name) + ' markasının planlanan ve yayınlanan içerikleri. Bir güne tıklayarak içerik planla.' : 'Bütün markaların planlanan gönderileri. Boş bir güne tıklayarak içerik planla.',
        actions: `<a class="btn" href="${brand ? `/api/brands/${esc(brand.id)}/calendar.ics` : '/api/export/calendar.ics'}" download title="Google Takvim: Ayarlar → İçe aktar · Outlook: Dosya → Aç ve Dışarı Aktar → İçeri Aktar">${icon('download')}Takvime aktar (.ics)</a><button class="btn" data-week-plan>${icon('calendar')}Haftalık plan</button><button class="btn btn-primary" data-new>${icon('plus')}İçerik planla</button>`
      })}
      <div class="card cal-card cal-size-${size}">
        <div class="cal-toolbar">
          <div class="row">
            <button class="btn icon-btn" data-nav="-1" aria-label="Önceki">${icon('chevronLeft')}</button>
            <button class="btn" data-today>Bugün</button>
            <button class="btn icon-btn" data-nav="1" aria-label="Sonraki">${icon('chevronRight')}</button>
            <h2 class="cal-title">${esc(title())}</h2>
          </div>
          <div class="row">
            ${brand ? '' : `<select class="select w-auto" id="cal-brand" aria-label="Marka filtresi"><option value="">Bütün markalar</option>${state.brands.map(b => `<option value="${esc(b.id)}" ${b.id === brandFilter ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>`}
            <button class="btn btn-sm${filterCount() ? ' btn-primary' : ''}" data-filters aria-expanded="${filtersOpen}">Süzgeç${filterCount() ? ` (${filterCount()})` : ''}</button>
            ${specialToggle()}
            ${sizeSelect()}
            <div class="seg" role="tablist" aria-label="Görünüm">
              <button role="tab" data-mode="ay" class="${mode === 'ay' ? 'active' : ''}" aria-selected="${mode === 'ay'}">Aylık</button>
              <button role="tab" data-mode="hafta" class="${mode === 'hafta' ? 'active' : ''}" aria-selected="${mode === 'hafta'}">Haftalık</button>
            </div>
          </div>
        </div>
        ${filtersOpen ? filtersHtml() : ''}
        ${upcomingHtml()}
        ${mode === 'ay' ? monthGrid() : weekGrid()}
        <div class="cal-legend"><div class="lg-row"><span class="lg-h">İçerik durumu</span>${Object.entries(statuses).map(([k, v]) => `<span class="lg status-${k}"><i></i>${esc(v)}</span>`).join('')}
          ${brand ? '' : '<span class="small muted">Renkli çizgi: içeriğin markası</span>'}</div>
          ${showSpecial ? `<div class="lg-row"><span class="lg-h">Özel günler</span>${SP_LEGEND.map(([k, v]) => `<span class="lg-sp cat-${k}"><i></i>${esc(v)}</span>`).join('')}</div>` : ''}</div>
      </div>
      ${unscheduled.length ? `<section class="card mt-5"><div class="card-head"><h3>Tarihsiz içerikler</h3><span class="small muted">${unscheduled.length}</span></div>
        <div class="unsched">${unscheduled.map(c => `<button class="ag-item status-${esc(c.status)}" data-item="${esc(c.id)}" style="--item-color:${esc(c.brandColor || '#7d6bf0')}"><span class="ag-title">${esc(c.title)}</span><span class="ag-meta">${esc(c.brandName)} · ${esc(c.typeLabel)} · <span class="st">${esc(c.statusLabel)}</span></span></button>`).join('')}</div></section>` : ''}`;
    wire();
  }

  // Çizimden sonra: süzgeç ve tercih alanları
  function wire() {
    root = view.querySelector('.cal-card, .aj-card');
    const spBox = view.querySelector('#cal-special');
    if (spBox) spBox.addEventListener('change', e => {
      showSpecial = e.target.checked;
      try { localStorage.setItem(SPECIAL_PREF, showSpecial ? '1' : '0'); } catch { /* tercih kaydedilemezse sorun değil */ }
      draw().catch(err => toast(err.message, 'error'));
    });
    const sz = view.querySelector('#cal-size');
    if (sz) sz.addEventListener('change', () => { size = sz.value; try { localStorage.setItem(prefKey + '.size', size); } catch { /* tercih kaydedilemezse sorun değil */ } draw().catch(err => toast(err.message, 'error')); });
    const sel = view.querySelector('#cal-brand');
    if (sel) sel.addEventListener('change', () => { brandFilter = sel.value; filters.pillar = ''; draw().catch(err => toast(err.message, 'error')); });
    view.querySelector('[data-filters]').addEventListener('click', () => { filtersOpen = !filtersOpen; draw().catch(err => toast(err.message, 'error')); });
    view.querySelectorAll('[data-flt]').forEach(el => el.addEventListener('change', () => { filters[el.dataset.flt] = el.value; draw().catch(err => toast(err.message, 'error')); }));
    const clr = view.querySelector('[data-flt-clear]');
    if (clr) clr.addEventListener('click', () => { Object.keys(filters).forEach(k => { filters[k] = ''; }); draw().catch(err => toast(err.message, 'error')); });
    if (embedded) { thumbs(); if (mode === 'liste') scrollToToday(); }
  }

  // Geçmiş günler: içerik planlanmaz, içerik oraya taşınmaz (var olan içerikler açılıp görülebilir)
  const isPast = day => startOfDay(new Date(Number(day))) < startOfDay(new Date());
  const plan = day => {
    if (isPast(day)) return toast('Geçmiş bir güne içerik planlanamaz. Bugün ya da ileri bir tarih seç.', 'info', 3500);
    const d = new Date(Number(day));
    d.setHours(12, 0, 0, 0);
    try {
      contentModal({ date: d, brandId: brand ? brand.id : (brandFilter || null), lockBrand: Boolean(brand), onSaved: () => draw() });
    } catch (err) { toast(err.message, 'error'); }
  };

  // Özel gün penceresi: bilgi, içerik ipucu, "bu güne içerik planla" ve markanın asistanına fikir ürettirme
  function specialModal(s) {
    const brandId = brand ? brand.id : (brandFilter || (state.brands[0] && state.brands[0].id));
    const day = new Date(`${s.date}T12:00:00`);
    const m = openModal({
      title: s.name, submitLabel: 'Bu güne içerik planla',
      body: `<p><span class="tag">${esc(s.categoryLabel)}</span> ${esc(fmtDate(day, { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }))}${s.end ? ` – ${esc(fmtDate(new Date(`${s.end}T12:00:00`), { day: 'numeric', month: 'long' }))}` : ''}</p>
        <p class="small mt-2">${s.importanceLabel ? `<span class="tag imp-tag imp-${esc(s.importance)}">${esc(s.importanceLabel)}</span> ` : ''}${countdown(s) ? `<b>${esc(countdown(s))}</b>` : ''}${s.sector ? ` · ${esc(s.sector)} sektörüne özel${s.brands ? ` (${esc(s.brands.join(', '))})` : ''}` : ''}</p>
        ${s.category === 'anma' ? '<p class="small mt-2"><b>Anma günü:</b> ticari içerik ve kampanya paylaşma; sade bir anma paylaşımı yap.</p>' : ''}
        <p class="card-text mt-2"><b>İçerik ipucu:</b> ${esc(s.tip)}</p>
        ${s.category === 'dini' ? '<p class="xsmall muted mt-2">Dinî bayram tarihleri Diyanet takvimine göredir.</p>' : ''}
        ${brandId && state.brands.length ? `<div class="row mt-4">${brand ? '' : `<select class="select w-auto" id="sp-brand" aria-label="Marka">${state.brands.map(b => `<option value="${esc(b.id)}" ${b.id === brandId ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>`}
          <button type="button" class="btn" data-sp-ideas>${icon('sparkle')}Bu gün için 3 fikir üret</button></div><div class="xsmall muted mt-1" id="sp-note">Fikirler markanın fikir havuzuna kaydedilir.</div>` : ''}`,
      onSubmit: async () => {
        setTimeout(() => {
          try { contentModal({ date: day, title: `${s.name}: `, brandId: brand ? brand.id : ((m.form.querySelector('#sp-brand') || {}).value || brandId), lockBrand: Boolean(brand), onSaved: () => draw() }); } catch (err) { toast(err.message, 'error'); }
        }, 0);
      }
    });
    const ib = m.form.querySelector('[data-sp-ideas]');
    if (ib) ib.addEventListener('click', async () => {
      const bid = brand ? brand.id : ((m.form.querySelector('#sp-brand') || {}).value || brandId);
      try {
        const res = await busy(ib, () => api.sendChat(bid, `${s.date} tarihindeki "${s.name}" için markaya uygun 3 içerik fikri üret ve fikir havuzuna kaydet. İpucu: ${s.tip}`));
        const saved = (res.assistantMessage.actions || []).find(a => a.type === 'save_ideas' && a.ok !== false);
        m.form.querySelector('#sp-note').textContent = saved ? `${saved.ideas.length} fikir kaydedildi: ${saved.ideas.map(i => i.title).join(' · ')}` : res.assistantMessage.content;
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  // Sayfa değişince bu takvimin çizimi DOM'dan kalkar; görünüm öğesinde (ör. #view) kalan eski işleyiciler
  // iç içe çizilen başka bir takvimin (Ajanda) olaylarını işlemesin
  const alive = () => Boolean(root && root.isConnected);
  view.onclick = async e => {
    if (!alive()) return;
    const t = e.target;
    const sp = t.closest('[data-special]');
    if (sp) { const s = specials.find(x => `${x.date}|${x.name}` === sp.dataset.special); if (s) specialModal(s); return; }
    const spm = t.closest('[data-special-more]');
    if (spm) {
      const day = new Date(`${spm.dataset.specialMore}T12:00:00`);
      const all = daySpecials(day);
      const m = openModal({ title: `${fmtDate(day, { day: 'numeric', month: 'long' })} · özel günler`, submitLabel: 'Kapat', body: `<div class="stack-sm">${all.map(spChip).join('')}</div>`, onSubmit: () => {} });
      m.form.addEventListener('click', e2 => { const b = e2.target.closest('[data-special]'); if (!b) return; e2.preventDefault(); const s2 = all.find(x => `${x.date}|${x.name}` === b.dataset.special); if (s2) { m.form.closest('.modal-backdrop').remove(); specialModal(s2); } });
      return;
    }
    const spu = t.closest('[data-special-up]');
    if (spu) { const s = upcoming.find(x => `${x.date}|${x.name}` === spu.dataset.specialUp); if (s) specialModal(s); return; }
    if (embedded) {
      const ex = t.closest('[data-expand]');
      if (ex) { const k = ex.dataset.expand; if (!openDays.delete(k)) openDays.add(k); await draw(); const b = view.querySelector(`[data-expand="${k}"]`); if (b) b.focus(); return; }
      const pick = t.closest('[data-brand-pick]');
      if (pick) { brandFilter = brandFilter === pick.dataset.brandPick ? '' : pick.dataset.brandPick; filters.pillar = ''; return draw(); }
      if (t.closest('[data-up-more]')) return pickModal('Yaklaşan özel günler', soon().map((u, i) => `<button type="button" class="aj-pill" data-pick="${i}"><b>${esc(fmtDate(new Date(`${u.date}T12:00:00`), { day: 'numeric', month: 'short' }))}</b> · ${esc(u.name)}</button>`).join(''), i => specialModal(soon()[Number(i)]));
      if (t.closest('[data-unsched]')) {
        return pickModal('Tarihsiz içerikler', unscheduled.map(c => `<button type="button" class="aj-row" data-pick="${esc(c.id)}" style="--c:${color(c)}">${platformIcon(c.platform)}<b>${esc(c.title)}</b><span class="brand-dot"><i style="background:${color(c)}"></i>${esc(c.brandName)}</span><span class="status-badge status-${esc(c.status)}">${esc(c.statusLabel)}</span></button>`).join(''),
          id => contentModal({ content: unscheduled.find(x => x.id === id), onSaved: () => draw() }));
      }
    }
    const item = t.closest('[data-item]');
    if (item) {
      const c = items.concat(unscheduled).find(x => x.id === item.dataset.item);
      return contentModal({ content: c, lockBrand: Boolean(brand), onSaved: () => draw() });
    }
    if (t.closest('[data-new]')) return plan(addDays(startOfDay(new Date()), 1).getTime());
    if (t.closest('[data-week-plan]')) return weekPlanModal(brand ? brand.id : (brandFilter || (state.brands[0] && state.brands[0].id)), Boolean(brand), () => draw());
    const nav = t.closest('[data-nav]');
    if (nav) {
      const step = Number(nav.dataset.nav);
      cursor = mode !== 'hafta' ? new Date(cursor.getFullYear(), cursor.getMonth() + step, 1) : addDays(cursor, 7 * step);
      return draw();
    }
    if (t.closest('[data-today]')) { cursor = startOfDay(new Date()); return draw(); }
    const m = t.closest('[data-mode]');
    if (m) {
      mode = m.dataset.mode;
      try { localStorage.setItem(prefKey, mode); } catch { /* tercih kaydedilemezse sorun değil */ }
      return draw();
    }
    const more = t.closest('[data-more]');
    if (more) { cursor = startOfDay(new Date(Number(more.dataset.more))); mode = 'hafta'; return draw(); }
    const add = t.closest('[data-add]');
    if (add) return plan(add.dataset.add);
    const cell = t.closest('.cal-cell');
    if (cell && !t.closest('button')) return plan(cell.dataset.day);
  };

  // S.3: Sürükle-bırak: içeriği başka bir güne taşı (saat aynı kalır)
  let dragId = null;
  const dropZone = t => t && t.closest && t.closest('.cal-cell[data-day]:not(.past), .cw-col[data-day]:not(.past), .aj-col[data-day]:not(.past)');
  view.ondragstart = e => {
    const it = alive() && e.target.closest && e.target.closest('[data-item][draggable]');
    if (!it) return;
    dragId = it.dataset.item;
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', dragId); } catch { /* bazı tarayıcılar */ }
    it.classList.add('dragging');
  };
  view.ondragend = () => { dragId = null; view.querySelectorAll('.dragging, .drop-over').forEach(x => x.classList.remove('dragging', 'drop-over')); };
  view.ondragover = e => {
    const z = alive() && dragId && dropZone(e.target);
    if (!z) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    view.querySelectorAll('.drop-over').forEach(x => x !== z && x.classList.remove('drop-over'));
    z.classList.add('drop-over');
  };
  view.ondragleave = e => { const z = dropZone(e.target); if (z && !z.contains(e.relatedTarget)) z.classList.remove('drop-over'); };
  view.ondrop = async e => {
    const z = alive() && dragId && dropZone(e.target);
    if (!z) return;
    e.preventDefault();
    const id = dragId; dragId = null;
    z.classList.remove('drop-over');
    const c = items.find(x => x.id === id);
    if (!c || !c.scheduledAt) return;
    const from = new Date(c.scheduledAt); const day = new Date(Number(z.dataset.day));
    if (sameDay(from, day)) return;
    const to = new Date(day.getFullYear(), day.getMonth(), day.getDate(), from.getHours(), from.getMinutes());
    try {
      await api.updateContent(id, { scheduledAt: to.toISOString() });
      toast(`“${c.title}” ${fmtDate(to, { day: 'numeric', month: 'long' })} tarihine taşındı.`, 'success');
      await draw();
    } catch (err) { toast(err.message, 'error'); }
  };

  // Klavye: gün hücresinde Enter/boşluk içerik planlar
  view.onkeydown = e => {
    if (!alive()) return;
    const cell = e.target.classList && e.target.classList.contains('cal-cell') ? e.target : null;
    if (cell && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); plan(cell.dataset.day); }
  };

  await draw();
  return { planNew: () => plan(addDays(startOfDay(new Date()), 1).getTime()) };
}

// 8.16 Haftalık plan sihirbazı: N içerik → taslak (fikir havuzu, Reels havuzu, özel günler, aylık hedef) → düzenle → takvime yaz
export function weekPlanModal(brandId, lockBrand, onDone, { thisWeekFirst = false } = {}) {
  if (!brandId) return toast('Önce bir marka oluştur.', 'error');
  const types = state.meta.contentTypes;
  const mon = d => { const x = startOfWeek(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const thisWeek = mon(new Date());
  const nextWeek = mon(addDays(new Date(), 7));
  const SRC = { fikir: 'Fikir havuzu', 'reels-havuzu': 'Fikir havuzu (Reels)', 'ozel-gun': 'Özel gün', bos: 'Başlığı düzenle' };
  let draft = null;
  const m = openModal({
    title: 'Haftalık plan', submitLabel: 'Takvime yaz',
    body: `<div class="form-grid">
        ${lockBrand ? '' : `<div class="field"><label for="wp-brand">Marka</label><select class="select" id="wp-brand">${state.brands.map(b => `<option value="${esc(b.id)}" ${b.id === brandId ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></div>`}
        <div class="field"><label for="wp-week">Hafta</label><select class="select" id="wp-week"><option value="${nextWeek}">Gelecek hafta</option><option value="${thisWeek}" ${thisWeekFirst ? 'selected' : ''}>Bu hafta</option></select></div>
        <div class="field"><label for="wp-count">İçerik sayısı</label><input class="input" type="number" id="wp-count" min="1" max="14" value="5"></div>
        <div class="field"><label for="wp-time">Saat</label><input class="input" type="time" id="wp-time" value="12:00"></div>
      </div>
      <div class="row mt-2"><button type="button" class="btn btn-primary" data-wp-draft>Taslak oluştur</button><span class="xsmall muted">Yapay zekâ kullanmaz; fikir havuzu, özel günler ve aylık hedefe göre hazırlanır.</span></div>
      <div id="wp-out" class="mt-3"></div>`,
    onSubmit: async (fd, form) => {
      if (!draft) throw new Error('Önce "Taslak oluştur"a bas.');
      const rows = [...form.querySelectorAll('[data-wp-row]')].filter(r => r.querySelector('[data-wp-on]').checked).map(r => {
        const x = draft.items[Number(r.dataset.wpRow)];
        const day = r.querySelector('[data-wp-date]').value;
        const tm = form.querySelector('#wp-time').value || '12:00';
        return { title: r.querySelector('[data-wp-title]').value, type: r.querySelector('[data-wp-type]').value, scheduledAt: new Date(`${day}T${tm}`).toISOString(), ideaId: x.ideaId || null, note: x.note || '' };
      });
      if (!rows.length) throw new Error('En az bir satır seç.');
      const bid = lockBrand ? brandId : form.querySelector('#wp-brand').value;
      const r = await api.weekApply(bid, rows);
      toast(`${r.created.length} içerik takvime yazıldı.`, 'success');
      onDone && onDone();
    }
  });
  const dk = iso => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  m.form.querySelector('[data-wp-draft]').addEventListener('click', async e => {
    const bid = lockBrand ? brandId : m.form.querySelector('#wp-brand').value;
    try {
      draft = await busy(e.target, () => api.weekDraft(bid, { weekStart: m.form.querySelector('#wp-week').value, count: Number(m.form.querySelector('#wp-count').value), time: m.form.querySelector('#wp-time').value, tz: new Date().getTimezoneOffset() }));
      m.form.querySelector('#wp-out').innerHTML = `${draft.notes.map(n => `<p class="small muted">${esc(n)}</p>`).join('')}
        <div class="table-wrap"><table class="table"><thead><tr><th></th><th>Gün</th><th>Tür</th><th>Başlık</th><th>Kaynak</th></tr></thead><tbody>
        ${draft.items.map((x, i) => `<tr data-wp-row="${i}"><td><input type="checkbox" data-wp-on ${dk(x.scheduledAt) < dk(new Date()) ? '' : 'checked'} aria-label="Bu satırı ekle"></td>
          <td><input class="input input-sm" type="date" data-wp-date value="${dk(x.scheduledAt)}" aria-label="Gün"></td>
          <td><select class="select input-sm" data-wp-type aria-label="Tür">${Object.entries(types).map(([k, v]) => `<option value="${k}" ${k === x.type ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></td>
          <td><input class="input input-sm" data-wp-title maxlength="200" value="${esc(x.title)}" aria-label="Başlık"></td>
          <td class="xsmall ${x.source === 'bos' ? 'cost-warn' : 'muted'}">${esc(SRC[x.source] || x.source)}</td></tr>`).join('')}
        </tbody></table></div>`;
    } catch (err) { toast(err.message, 'error'); }
  });
}
