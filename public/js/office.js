// Yönetim Merkezi'ndeki "Dijital ekibin" şeridi.
// Yalnız gerçek kayıtları gösterir: işi olmayanın masası boştur, yapılmamış iş yapılmış gibi görünmez.

// Kullanıcı: masadaki sayı Yönetim Merkezi'nin selam satırıyla aynıdır (deskCounts)
export const youStatus = n => (n ? { on: true, text: `${n} iş seni bekliyor` } : { on: false, text: 'Bekleyen iş yok' });
export const youNote = c => (c.jobs ? `${[c.late && `${c.late} geciken içerik`, c.wait && `${c.wait} onay`].filter(Boolean).join(' ve ')} seni bekliyor. Karar hep sende; ekip onayın olmadan yayın yapmaz.` : 'Geciken ya da onayını bekleyen içerik yok. Karar hep sende; ekip onayın olmadan yayın yapmaz.');

// Koordinatör: görev ve komut sayıları (GET /api/coordinator). d yoksa henüz bilinmiyordur.
export function planStatus(d) {
  if (!d) return { on: false, text: 'Dinleniyor' };
  if (d.commands.length) return { on: true, text: `${d.commands.length} komut yarım` };
  if (d.lateCount) return { on: true, text: `${d.lateCount} görev gecikti` };
  if (d.todayCount) return { on: true, text: `Bugün ${d.todayCount} görev` };
  return { on: false, text: d.taskCount ? `${d.taskCount} açık görev` : 'Dinleniyor' };
}
export function planNote(d) {
  if (!d) return 'Koordinatör\'ün bugünkü durumu alınamadı.';
  const parts = [d.lateCount && `${d.lateCount} geciken`, d.todayCount && `${d.todayCount} bugünkü`].filter(Boolean).join(', ');
  return `Koordinatör ${d.taskCount ? `${d.taskCount} açık görevi izliyor${parts ? ` (${parts})` : ''}` : 'şu an görev izlemiyor'}.${d.commands.length ? ` ${d.commands.length} komut cevabını ya da onayını bekliyor.` : ''} Yazdığını göreve çevirir, onaylamadan bir şey değiştirmez. Yapay zekâ kullanmaz.`;
}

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

// Koordinatör'ün kişi çizimi yok: masası her durumda aynı görünür
const picture = (id, on) => (id === 'koordinator' ? 'koordinator.svg' : `${id}${on ? '' : '-bos'}.webp`);
const seat = ({ id, name, on, text }) => `<button type="button" class="tm ${on ? 'on' : ''}" data-team="${id}" aria-label="${name}: ${text}. Ayrıntısını göster">
  <img src="/img/ofis/${picture(id, on)}" width="560" height="420" alt="" decoding="async"><span><b>${name}</b><em>${text}</em></span></button>`;

export const teamStrip = ({ scout, plan, jobs }) => `<h2>Dijital ekibin</h2><div class="tm-list">${seat({ id: 'sen', name: 'Sen', ...youStatus(jobs) })}${seat({ id: 'koordinator', name: 'Koordinatör', ...planStatus(plan) })}${seat({ id: 'fikirci', name: 'Fikirci', ...scoutStatus(scout) })}${TEAM.map(t => seat({ ...t, on: false, text: 'Dinleniyor' })).join('')}</div>`;
