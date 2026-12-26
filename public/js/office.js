// Yönetim Merkezi'ndeki "Dijital ekibin" şeridi.
// Yalnız gerçek kayıtları gösterir: işi olmayanın masası boştur, yapılmamış iş yapılmış gibi görünmez.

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

const seat = ({ id, name, on, text }) => `<button type="button" class="tm ${on ? 'on' : ''}" data-team="${id}" aria-label="${name}: ${text}. Ayrıntısını göster">
  <img src="/img/ofis/${id}${on ? '' : '-bos'}.webp" width="560" height="420" alt="" decoding="async"><span><b>${name}</b><em>${text}</em></span></button>`;

export const teamStrip = scout => `<h2>Dijital ekibin</h2><div class="tm-list">${seat({ id: 'fikirci', name: 'Fikirci', ...scoutStatus(scout) })}${TEAM.map(t => seat({ ...t, on: false, text: 'Dinleniyor' })).join('')}</div>`;
