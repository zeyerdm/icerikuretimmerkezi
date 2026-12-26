// Yönetim Merkezi'ndeki dijital ofis: beş kişinin durumu, kısa özeti ve tıklanınca açılan ayrıntısı.
// Durumlar yalnız gerçek kayıtlardan gelir (GET /api/office, /api/coordinator, /api/center); yapılmayan iş yapılıyor gibi görünmez.
// Çizimler hazır dosyalardır: durum değişince yalnız dosya adı değişir, yapay zekâ çağrılmaz.
import { esc, icon, fmtDate } from './ui.js';

export const STATES = { dinleniyor: 'Dinleniyor', calisiyor: 'Çalışıyor', bekliyor: 'Seni bekliyor' };
const NAMES = { sen: 'Sen', koordinator: 'Koordinatör', fikirci: 'Fikirci', yazar: 'Yazar', tasarimci: 'Tasarımcı' };
const rest = (text = STATES.dinleniyor) => ({ state: 'dinleniyor', text, error: '' });
const join = list => list.filter(Boolean).join(', ');
const cap = s => (s ? s[0].toLocaleUpperCase('tr-TR') + s.slice(1) : s);

// Kullanıcı: sayı selam satırıyla aynıdır (deskCounts)
export const youStatus = n => (n ? { state: 'bekliyor', text: `${n} iş bekliyor`, error: '' } : rest('Bekleyen iş yok'));
export const youNote = c => (c.jobs ? `${[c.late && `${c.late} geciken içerik`, c.wait && `${c.wait} onay`].filter(Boolean).join(' ve ')} seni bekliyor.` : 'Geciken ya da onayını bekleyen içerik yok.') + ' Karar hep sende; ekip onayın olmadan yayın yapmaz.';

// Koordinatör: görev ve komut sayıları (GET /api/coordinator). busy: gönderilen komut şu an işleniyor. d yoksa henüz bilinmiyordur.
export function planStatus(d, busy = false) {
  if (busy) return { state: 'calisiyor', text: 'Komutu işliyor', error: '' };
  if (!d) return rest();
  if (d.commands.length) return { state: 'bekliyor', text: `${d.commands.length} komut yarım`, error: '' };
  if (d.lateCount) return { state: 'bekliyor', text: `${d.lateCount} görev gecikti`, error: '' };
  if (d.todayCount) return rest(`Bugün ${d.todayCount} görev`);
  return rest(d.taskCount ? `${d.taskCount} açık görev` : undefined);
}
export function planNote(d) {
  if (!d) return 'Koordinatör\'ün bugünkü durumu alınamadı.';
  const parts = join([d.lateCount && `${d.lateCount} geciken`, d.todayCount && `${d.todayCount} bugünkü`]);
  return `Koordinatör ${d.taskCount ? `${d.taskCount} açık görevi izliyor${parts ? ` (${parts})` : ''}` : 'şu an görev izlemiyor'}.${d.commands.length ? ` ${d.commands.length} komut cevabını ya da onayını bekliyor.` : ''}`;
}

// Fikirci: kaynak taraması, karar bekleyen fikirler ve fikir üretimi
export function scoutStatus(r) {
  if (!r) return rest();
  const error = r.error || (r.failed ? `${r.failed} kaynak açılmadı.` : '');
  if (r.scanning) return { state: 'calisiyor', text: 'Kaynak tarıyor', error };
  if (r.writing) return { state: 'calisiyor', text: 'Fikir üretiyor', error };
  if (r.pending) return { state: 'bekliyor', text: `${r.pending} fikir hazır`, error };
  return { ...rest(), error };
}
export function scoutNote(r) {
  if (!r) return 'Fikirci\'nin bugünkü durumu alınamadı.';
  const wait = r.pending ? ` ${r.pending} fikir kararını bekliyor.` : '';
  if (r.scanning) return `Fikirci şu an kaynakları tarıyor. Yapay zekâ kullanmaz.${wait}`;
  if (!r.sources) return `Fikirci'nin bakacağı kaynak yok. Marka kimliği → Bağlantılar bölümünden site ekleyince her gün tarar.${wait}`;
  if (!r.scanned) return `Fikirci bugün henüz kaynaklara bakmadı. Uygulama açıkken her kaynağı günde bir tarar.${wait}`;
  const done = join([`${r.scanned} kaynağa baktı`, r.found ? `${r.found} fikir buldu` : 'yeni fikir bulmadı', r.rejected && `${r.rejected} başlığı eledi`]);
  return `Fikirci bugün ${done}.${wait} Taramada yapay zekâ kullanılmadı.`;
}

// Yazar ve Tasarımcı: süren üretim, toplu üretim kuyruğu, onay bekleyen çıktılar
const failed = r => r.error || (r.queue.failed ? `Toplu üretimde ${r.queue.failed} iş tamamlanamadı.` : '');
export function makerStatus(r, who) {
  if (!r) return rest();
  const error = failed(r); const text = who === 'yazar';
  if (r.writing || r.drawing || r.queue.working) return { state: 'calisiyor', text: text ? 'Metin yazıyor' : r.queue.working ? `${r.queue.working} iş üretiyor` : 'Görsel üretiyor', error };
  if (r.approve) return { state: 'bekliyor', text: `${r.approve} ${text ? 'metin' : 'tasarım'} onayda`, error };
  if (r.queue.permit) return { state: 'bekliyor', text: `${r.queue.permit} izin bekliyor`, error };
  if (r.download) return { state: 'bekliyor', text: `${r.download} iş indirilecek`, error };
  return { ...rest(), error };
}
export function makerNote(r, who, off) {
  const name = NAMES[who]; if (!r) return `${name} için bugünkü durum alınamadı.`;
  const text = who === 'yazar'; const st = makerStatus(r, who); const q = r.queue;
  const now = st.state === 'calisiyor' ? (text ? 'şu an metin yazıyor' : 'şu an üretim yapıyor') : st.state === 'dinleniyor' ? 'dinleniyor' : '';
  const list = [now, r.approve && `${r.approve} ${text ? 'tasarımsız içerik' : 'tasarım'} onayını bekliyor`, r.download && `${r.download} onaylı tasarımın son hâli indirilmeyi bekliyor`,
    q.waiting && `üretim kuyruğunda ${q.waiting} iş var`, q.permit && `${q.permit} iş yapay zekâ iznini bekliyor`].filter(Boolean);
  return `${name}: ${list.join('; ')}. ${off ? 'Yapay zekâ kapalı; yeni üretim elle yapılır.' : `Kendiliğinden iş başlatmaz; ${text ? 'metinleri stüdyolarda' : 'tasarımları Post stüdyosunda'} sen başlatırsın.`}`;
}

// Görevin adından kimin işi olduğu; emin olunmayan görev yalnız Koordinatör'de görünür
export function taskRole(title) {
  const t = String(title).toLocaleLowerCase('tr-TR');
  if (/tasarla|tasarım|çizim/.test(t)) return 'tasarimci';
  if (/\byaz|metin|metn|açıklama|senaryo/.test(t)) return 'yazar';
  return /görsel|kapak|afiş/.test(t) ? 'tasarimci' : '';
}

const btn = (attr, label, primary) => `<button type="button" class="btn btn-sm ${primary ? 'btn-primary' : ''}" ${attr}>${esc(label)}</button>`;
function makerRows(r, who, tasks) {
  if (!r) return '';
  const mine = tasks.filter(t => taskRole(t.title) === who).slice(0, 5);
  const list = (title, rows) => (rows.length ? `<div><h3>${title}</h3><ul class="kd-list">${rows.join('')}</ul></div>` : '');
  const more = r.missing.count - r.missing.items.length;
  return list(`Önümüzdeki 7 günde ${who === 'yazar' ? 'açıklama metni' : 'tasarımı'} eksik: ${r.missing.count}`, r.missing.items.map(c => `<li><div><b>${esc(c.title)}</b><span class="small muted">${esc(c.brandName)} · ${esc(fmtDate(c.scheduledAt, { day: 'numeric', month: 'short' }))}</span></div>${btn(`data-content="${esc(c.id)}" aria-label="Aç: ${esc(c.title)}"`, 'Aç')}</li>`).concat(more > 0 ? [`<li class="small muted">${more} içerik daha</li>`] : []))
    + list(who === 'yazar' ? 'Metinle ilgili görevler' : 'Tasarım görevleri', mine.map(t => `<li><div><b>${esc(t.title)}</b><span class="small muted">${esc(join([t.brandName, t.dueDate && fmtDate(`${t.dueDate}T12:00`, { day: 'numeric', month: 'short' })]) || 'Tarihsiz')}</span></div>${btn(`data-task="${esc(t.id)}" aria-label="Aç: ${esc(t.title)}"`, 'Aç')}</li>`));
}

// d: { office, plan, planBusy, counts, tasks }
const statusOf = (id, d) => ({ sen: () => youStatus(d.counts.jobs), koordinator: () => planStatus(d.plan, d.planBusy), fikirci: () => scoutStatus(d.office && d.office.fikirci) }[id] || (() => makerStatus(d.office && d.office[id], id)))();
const noteOf = (id, d) => ({ sen: () => youNote(d.counts), koordinator: () => planNote(d.plan), fikirci: () => scoutNote(d.office && d.office.fikirci) }[id] || (() => makerNote(d.office && d.office[id], id, d.office && d.office.aiOff)))();
// "Sen" için tek çizim var: bekleyen iş olduğunu yazı ve renk söyler
export const pictureOf = (id, state) => `/img/ofis/${id}-${id === 'sen' ? 'dinleniyor' : state}.webp`;

const seat = (id, d, open) => {
  const s = statusOf(id, d);
  return `<button type="button" class="tm ${s.state}" data-team="${id}" aria-expanded="${open === id}" aria-controls="tm-panel" title="${esc(noteOf(id, d))}">
    <img src="${pictureOf(id, s.state)}" width="404" height="372" alt="" decoding="async"><span><b>${NAMES[id]}</b><em>${esc(s.text)}</em>${s.error ? `<i class="tm-err">${icon('alert')}Hata</i>` : ''}</span></button>`;
};
export const teamStrip = (d, open = '') => `<h2 class="sr-only">Dijital ekibin</h2><div class="tm-list">${Object.keys(NAMES).map(id => seat(id, d, open)).join('')}</div>`;

// Tıklanan kişinin ayrıntısı. audit: Koordinatör'ün denetim bulguları (hazır HTML)
export function teamPanel(id, d, audit = '') {
  if (!id) return '<div class="tm-panel" id="tm-panel" hidden></div>';
  const s = statusOf(id, d); const r = d.office && d.office[id]; const acts = [];
  if (id === 'sen') { if (d.counts.late) acts.push(btn('data-crew="late"', `${d.counts.late} gecikeni göster`)); if (d.counts.wait) acts.push(btn('data-crew="wait"', `${d.counts.wait} onayı göster`)); }
  if (id === 'koordinator') acts.push(btn('data-crew="komut"', 'Komut yaz', true), '<a class="btn btn-sm" href="#/koordinator">Görevler ve takvim</a>');
  if (id === 'tasarimci') acts.push(btn('data-crew="denetle"', 'Şablonları denetle'));
  if (id === 'fikirci' && r) acts.push(...r.pendingBrands.map(b => btn(`data-ideas="${esc(b.id)}"`, `${b.name}: ${b.n} fikri aç`)));
  if (r && r.approve) acts.push(btn('data-crew="wait"', 'Onay bekleyenleri göster'));
  if (r && r.queue && r.queue.brandId && r.queue.waiting + r.queue.working + r.queue.permit + r.queue.failed) acts.push(`<a class="btn btn-sm" href="#/m/${esc(r.queue.brandId)}/${id === 'yazar' ? 'prompt' : 'post'}">Üretim kuyruğunu aç</a>`);
  return `<div class="tm-panel" id="tm-panel" role="region" aria-label="${NAMES[id]}"><div class="tm-top"><p class="tm-note" role="status">${esc(noteOf(id, d))}</p><div class="tm-acts">${acts.join('')}</div></div>
    ${s.error ? `<p class="tm-fail">${icon('alert')}<span>${esc(cap(s.error))}</span><a class="link small" href="#/ayarlar/hatalar">Hata günlüğü</a></p>` : ''}
    ${id === 'yazar' || id === 'tasarimci' ? `<div class="tm-rows">${makerRows(r, id, d.tasks)}</div>` : ''}${id === 'koordinator' ? audit : ''}</div>`;
}
