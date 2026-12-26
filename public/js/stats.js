// Yönetim merkezi ve analizlerin ortak hesapları. Girdi: /api/dashboard yanıtı (gerçek kayıtlar).
// Günler ve haftalar kullanıcının yerel saatine göre hesaplanır.
import { startOfDay, startOfWeek, addDays, TR_MONTHS, TR_DAYS_SHORT, SERIES_COLORS } from './ui.js';
import { isLate, isTaskLate, localDay, weeklyGoal, inNext7, STAGES } from './rules.js';

export const DONE = c => c.done;
const inRange = (iso, from, to) => { if (!iso) return false; const t = new Date(iso).getTime(); return t >= from.getTime() && t < to.getTime(); };

export function counts(d) {
  return {
    brands: d.brands.length,
    contents: d.contents.length,
    reels: d.contents.filter(c => c.type === 'reels').length,
    designsDone: d.contents.filter(c => c.done && c.type !== 'reels').length,
    pending: d.contents.filter(c => !c.done).length,
    ideas: d.ideas.length,
    // U.2: yönetici özeti (yalnızca mevcut kayıtlardan). Üretimi biten içerik tamamdır; yayını doğrulanan ayrı sayılır
    thisMonth: d.contents.filter(c => { const t = new Date(c.createdAt); const n = new Date(); return t.getFullYear() === n.getFullYear() && t.getMonth() === n.getMonth(); }).length,
    published: d.contents.filter(c => c.status === 'yayinlandi').length,
    ready: d.contents.filter(c => c.done && c.status === 'tamamlandi').length,
    approval: d.contents.filter(c => c.status === 'onay').length,
    planned: d.contents.filter(c => !c.done && c.scheduledAt && new Date(c.scheduledAt) >= new Date()).length,
    openTasks: d.tasks.filter(t => !t.done).length,
    overdueTasks: d.tasks.filter(t => isTaskLate(t, localDay())).length
  };
}

// Son N hafta: üretilen (içerik + fikir) ve tamamlanan içerik
export function weeks(d, n = 8, now = new Date()) {
  const first = addDays(startOfWeek(now), -7 * (n - 1));
  return Array.from({ length: n }, (_, i) => {
    const from = addDays(first, 7 * i);
    const to = addDays(from, 7);
    return {
      label: `${from.getDate()} ${TR_MONTHS[from.getMonth()].slice(0, 3)}`,
      values: [
        d.contents.filter(c => inRange(c.createdAt, from, to)).length + d.ideas.filter(x => inRange(x.createdAt, from, to)).length,
        d.contents.filter(c => inRange(c.completedAt, from, to)).length
      ]
    };
  });
}

// Son N ay: oluşturulan içerik sayısı
export function months(d, n = 6, now = new Date()) {
  return Array.from({ length: n }, (_, i) => {
    const from = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
    const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);
    return {
      label: TR_MONTHS[from.getMonth()].slice(0, 3),
      values: [d.contents.filter(c => inRange(c.createdAt, from, to)).length, d.contents.filter(c => inRange(c.completedAt, from, to)).length]
    };
  });
}

export function byBrand(d) {
  return d.brands.map(b => ({
    label: b.name, color: (b.colors && b.colors.primary) || '#7d6bf0',
    value: d.contents.filter(c => c.brandId === b.id).length,
    sub: `${d.contents.filter(c => c.brandId === b.id && c.done).length} tamamlandı · ${d.ideas.filter(x => x.brandId === b.id).length} fikir`
  })).sort((a, b) => b.value - a.value);
}

export function byType(d, types) {
  return Object.entries(types).map(([id, label], i) => ({ label, value: d.contents.filter(c => c.type === id).length, color: SERIES_COLORS[i % SERIES_COLORS.length] }));
}

export function byStatus(d, statuses) {
  const colors = { taslak: '#b9bdd0', hazirlaniyor: '#e09612', onay: '#e5486b', tamamlandi: '#3b6fd8', yayinlandi: '#12a48f' };
  const segs = Object.entries(statuses).map(([id, label]) => ({ label, value: d.contents.filter(c => c.status === id && !c.stage).length, color: colors[id] || '#999' }));
  const waiting = d.contents.filter(c => c.stage).length;
  if (waiting) segs.splice(3, 0, { label: 'Onaylandı, üretimi bitmedi', value: waiting, color: '#8a5cf0' });
  return segs;
}

export function ideasByCategory(d, categories) {
  return Object.entries(categories).map(([id, label], i) => ({ label, value: d.ideas.filter(x => x.category === id).length, color: SERIES_COLORS[i % SERIES_COLORS.length] }))
    .filter(x => x.value).sort((a, b) => b.value - a.value);
}

// Üretim performansı
export function performance(d, now = new Date()) {
  const total = d.contents.length;
  const done = d.contents.filter(DONE);
  const withDate = done.filter(c => c.scheduledAt && c.completedAt);
  const onTime = withDate.filter(c => new Date(c.completedAt) <= addDays(startOfDay(c.scheduledAt), 1)).length;
  const eightWeeksAgo = addDays(startOfWeek(now), -49);
  const recent = d.contents.filter(c => new Date(c.createdAt) >= eightWeeksAgo).length;
  return {
    completionRate: total ? Math.round((done.length / total) * 100) : 0,
    onTimeRate: withDate.length ? Math.round((onTime / withDate.length) * 100) : null,
    weeklyAverage: Math.round((recent / 8) * 10) / 10,
    overdue: d.contents.filter(c => isLate(c, now)).length
  };
}

export const dayLabel = v => new Date(v).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
// Bugün ilgilenilecekler: önce tarihi geçenler, sonra onay bekleyenler, sonra bugün yayınlanacaklar (her içerik bir kez)
export function attention(contents, now) {
  const day = d => new Date(d).toDateString();
  const rank = c => {
    if (c.done) return null;
    const t = c.scheduledAt ? new Date(c.scheduledAt) : null;
    if (isLate(c, now)) return { o: 0, tone: 'late', why: [day(t) === day(now) ? 'Saati geçti' : `${dayLabel(t)} · gecikti`, c.stage && STAGES[c.stage].split(', ')[1]].filter(Boolean).join(' · ') };
    if (c.status === 'onay') return { o: 1, tone: 'wait', why: 'Onay bekliyor' };
    if (t && day(t) === day(now)) return { o: 2, tone: 'today', why: `Bugün ${t.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}` };
    return null;
  };
  return contents.map(c => ({ c, ...rank(c) })).filter(x => x.tone).sort((a, b) => a.o - b.o || Date.parse(a.c.scheduledAt || 0) - Date.parse(b.c.scheduledAt || 0));
}
// Marka ana sayfasındaki "Öncelikli işler": geciken ve onay bekleyen kayıtlar tek tek, kalanı Koordinatör'ün denetim bulguları
const AUDIT_RANK = { uyari: 1, oneri: 3, bilgi: 4 };
export function priorities({ contents, tasks, audit }, now) {
  return [
    ...attention(contents, now).filter(x => x.tone !== 'today').map(x => ({ rank: x.tone === 'late' ? 0 : 2, kind: x.tone === 'late' ? 'gec' : 'onay', tone: x.tone, title: x.c.title, text: x.why, c: x.c })),
    ...tasks.filter(t => t.late).map(t => ({ rank: 0, kind: 'gorev', tone: 'late', title: t.title, text: `Görev · ${dayLabel(`${t.dueDate}T12:00`)} · gecikti`, task: t })),
    ...audit.map(i => ({ rank: AUDIT_RANK[i.level], kind: i.kind, tone: i.level, title: i.title, text: i.text, date: i.date, href: i.action && i.action.href, label: i.action && i.action.label,
      c: i.contentIds.length === 1 ? contents.find(c => c.id === i.contentIds[0]) : null }))
  ].sort((a, b) => a.rank - b.rank);
}
// Önümüzdeki 7 günde yayınlanacaklar (bugün dahil), en yakın önce
export const comingWeek = (contents, now) => contents.filter(c => c.scheduledAt && c.status !== 'yayinlandi' && new Date(c.scheduledAt) >= now && inNext7(c.scheduledAt, startOfDay(now)))
  .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
export const isWaiting = c => c.status === 'onay';
// Marka tablosu: haftalık plan, bekleyen işler ve durum; en acil marka üstte. Sayılar sunucudan hazır gelir (GET /api/center).
export function brandRows(d) {
  const RANK = { late: 0, wait: 1, gap: 2, ok: 3, none: 4 };
  // none: hedefi de planı da olmayan marka; eksik sayılmaz ama "yolunda" da denmez
  return d.brands.map(b => ({ b, goal: weeklyGoal(b.monthlyGoal), status: b.late ? 'late' : b.total ? 'wait' : b.gap ? 'gap' : b.plan ? 'ok' : 'none' }))
    .sort((x, y) => RANK[x.status] - RANK[y.status] || y.b.late - x.b.late || y.b.total - x.b.total || x.b.name.localeCompare(y.b.name, 'tr'));
}
// Üstteki sayılar: bir içerik hem gecikmiş hem onayda olabilir; toplam iş sayısı her içeriği bir kez sayar
export function deskCounts(d) {
  const sum = k => d.brands.reduce((n, b) => n + b[k], 0);
  return { brands: d.brands.length, jobs: sum('total'), late: sum('late'), wait: sum('wait'), gap: d.brands.filter(b => b.gap).length };
}
// Satırdaki açıklama: neden bekliyor (sunucunun saatine göre)
export const jobsOf = (list, now) => attention(list, new Date(now)).map(({ c, why, tone }) => ({ kind: tone, c, why: tone === 'wait' && c.scheduledAt ? `${why} · ${dayLabel(c.scheduledAt)}` : why }));
