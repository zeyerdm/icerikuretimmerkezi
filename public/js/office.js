// Yönetim Merkezi'ndeki ofis: ekip masaları, haftanın panosu ve kullanıcının onay masası.
// Yalnız gerçek kayıtları gösterir: işi olmayanın masası boştur, yapılmamış iş yapılmış gibi görünmez.
import { esc, addDays, startOfDay, sameDay, TR_DAYS_SHORT } from './ui.js';

const TEAM = [
  { id: 'yazar', name: 'Yazar', job: 'Metin ve açıklamaları stüdyolarda sen başlatınca yapay zekâ yazar; kendiliğinden iş başlatmaz.' },
  { id: 'tasarimci', name: 'Tasarımcı', job: 'Tasarımları Post stüdyosunda sen başlatınca yapay zekâ hazırlar; kendiliğinden iş başlatmaz.' }
];
export const teamNote = id => { const t = TEAM.find(x => x.id === id); return t ? `${t.name} şu an dinleniyor. ${t.job}` : ''; };

// Fikirci'nin durumu kaynak taramasının gerçek kaydından gelir (GET /api/scout). r yoksa henüz bilinmiyordur.
export function scoutStatus(r) {
  if (r && r.scanning) return { on: true, text: 'Kaynakları tarıyor' };
  if (r && r.found) return { on: true, text: `Bugün ${r.found} fikir buldu` };
  return { on: false, text: 'Dinleniyor' };
}
export function scoutNote(r) {
  if (!r) return 'Fikirci\'nin bugünkü durumu alınamadı.';
  if (r.scanning) return 'Fikirci şu an kaynakları tarıyor. Yapay zekâ kullanmaz.';
  if (!r.sources) return 'Fikirci\'nin bakacağı kaynak yok. Marka kimliği → Bağlantılar bölümünden site ekleyince her gün tarar.';
  if (!r.scanned) return 'Fikirci bugün henüz kaynaklara bakmadı. Uygulama açıkken her kaynağı günde bir tarar.';
  const done = [`${r.scanned} kaynağa baktı`, r.found ? `${r.found} fikir buldu` : 'yeni fikir bulmadı', r.rejected && `${r.rejected} başlığı eledi`].filter(Boolean).join(', ');
  return `Fikirci bugün ${done}.${r.failed ? ` ${r.failed} kaynak açılmadı.` : ''} Yapay zekâ kullanmadı.`;
}

// Panodaki yedi gün: bugünden başlayarak planlı içeriklerin marka renkleri
function board(contents, now) {
  const from = startOfDay(now);
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(from, i);
    const list = contents.filter(c => c.scheduledAt && sameDay(c.scheduledAt, day));
    const name = TR_DAYS_SHORT[(day.getDay() + 6) % 7];
    return `<li class="${list.length ? '' : 'empty'}"><span>${name}</span><span class="of-dots">${list.slice(0, 3).map(c => `<i style="background:${esc(c.brandColor || '#7d6bf0')}"></i>`).join('')}</span><span class="sr-only">${list.length ? `${list.length} içerik` : 'boş'}</span></li>`;
  }).join('');
}

const seat = ({ id, name, on, text, hot }) => `<button type="button" class="of-seat ${on ? 'on' : ''}" data-team="${id}">
  <img src="/img/ofis/${id}${on ? '' : '-bos'}.webp" width="560" height="420" alt="" decoding="async">
  <span class="of-tag"><b>${name}</b><span class="of-say ${hot ? 'hot' : ''}">${text}</span></span></button>`;

export function officeScene({ contents, count, scout = null, now = new Date() }) {
  return `<div class="of-scene" role="group" aria-label="Ofis: ekip masaları ve onay masan">
    <div class="of-board"><b>Önümüzdeki 7 gün</b><ul>${board(contents, now)}</ul></div>
    <div class="of-seats">${seat({ id: 'fikirci', name: 'Fikirci', ...scoutStatus(scout) })}${TEAM.map(t => seat({ ...t, on: false, text: 'Dinleniyor' })).join('')}
      ${seat({ id: 'sen', name: 'Sen', on: count > 0, text: count ? `${count} iş bekliyor` : 'Masan temiz', hot: count > 0 })}</div></div>`;
}
