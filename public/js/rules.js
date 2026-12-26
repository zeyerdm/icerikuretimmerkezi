// Ortak kurallar: "tamamlandı", "gecikti", "haftalık hedef" ve "önümüzdeki 7 gün" bütün ekranlarda ve sunucuda buradan hesaplanır.
// Sunucu da bu dosyayı kullanır; tarayıcıya özgü hiçbir şey içermez.

const DAY = 86400000;
export const WEEK_DAYS = 7;

// Onay verilmiş durumlar. Onay tek başına "tamamlandı" demek değildir:
// tasarımlı içerikte tasarımın güncel hâli indirilmiş, tasarımsız içerikte "Üretim tamam" denmiş olmalıdır.
export const APPROVED = ['tamamlandi', 'yayinlandi'];
export const isApproved = status => APPROVED.includes(status);
// Yayınlandı bilgisi isteğe bağlıdır; girilmişse içerik tamamdır, girilmemişse eksik sayılmaz
export const isDone = (status, completedAt) => status === 'yayinlandi' || (status === 'tamamlandi' && Boolean(completedAt));

// Onaylanmış ama üretimi bitmemiş içeriğin bekleyen adımı
export const STAGES = {
  indir: 'Onaylandı, indirilmeyi bekliyor',
  guncelle: 'Onaylandı, güncel sürüm indirilmedi',
  uretim: 'Onaylandı, üretimi bekliyor'
};
export const stageOf = ({ status, completedAt, hasDesign, reopened }) =>
  (status !== 'tamamlandi' || isDone(status, completedAt) ? '' : !hasDesign ? 'uretim' : reopened ? 'guncelle' : 'indir');

// Prompt türleri dört amaca ayrılır. Görsel prompt bir hazırlıktır: içeriğin tasarımı sayılmaz.
// Reels senaryosu ve video promptu ise içeriğin üretim planıdır; o içeriğe ayrıca tasarım beklenmez.
export const PROMPT_ROLES = { senaryo: 'Reels senaryosu', gorsel: 'Görsel prompt', video: 'Video promptu', metin: 'Metin promptu' };
const ROLE_OF = { reels: 'senaryo', gorsel: 'gorsel', post: 'gorsel', reklam: 'gorsel', urun: 'gorsel', video: 'video', maskot: 'video' };
export const promptRole = kind => (kind ? ROLE_OF[kind] || 'metin' : '');
export const SCRIPT_KINDS = Object.keys(ROLE_OF).filter(k => ROLE_OF[k] !== 'gorsel');

// Gecikme: yayın saati geçmiş ve üretimi bitmemiş. Tamamlanan içerik yayın doğrulanmasa da gecikmiş sayılmaz.
export const isLate = (c, now = Date.now()) => Boolean(!c.done && c.scheduledAt && Date.parse(c.scheduledAt) < +now);
// Görev, son günü bittikten sonra gecikir. today: YYYY-AA-GG
// Beklediği görevlerin adı (yalnız hâlâ açık olanlar)
export const waitText = t => { const a = (t.after || []).filter(x => !x.done).map(x => x.title); return a.length ? `${a[0]}${a.length > 1 ? ` ve ${a.length - 1} görev daha` : ''} bitince` : ''; };
// Görev bitince gösterilen bildirim: sırası gelen iş varsa onu da söyler (PATCH /api/tasks yanıtı)
export const doneText = r => { const a = r.ready || []; return a.length ? `Görev tamamlandı. Sırası gelen: ${a[0].title}${a.length > 1 ? ` ve ${a.length - 1} görev daha` : ''}` : 'Görev tamamlandı.'; };
export const isTaskLate = (t, today) => Boolean(!t.done && t.dueDate && t.dueDate < today);
// Yerel takvim günü (YYYY-AA-GG)
export const localDay = (d = new Date()) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

// Haftalık hedef: aylık hedef × 7 / 30, yukarı yuvarlanır (ayda 10 içerik → haftada 3)
export const weeklyGoal = monthly => (Number(monthly) > 0 ? Math.ceil(Number(monthly) * WEEK_DAYS / 30) : 0);
// Plan eksiği (marka tablosu ve denetim aynı kuralı kullanır): önümüzdeki 7 günün planı haftalık hedefin altında; hedef yoksa
// son 30 günde üretim olduğu hâlde 7 gün bomboş. Hedefi de üretimi de olmayan markada eksik sayılmaz.
export const planShort = ({ weekly, next7, recent30 }) => (weekly ? next7 < weekly : recent30 > 0 && next7 === 0);
// Önümüzdeki 7 gün: bugünün başından itibaren yedi gün (bugün dahil)
export const inNext7 = (iso, dayStart) => { const t = iso ? Date.parse(iso) : NaN; return t >= +dayStart && t < +dayStart + WEEK_DAYS * DAY; };

// Sunucu günü: sunucunun saat dilimi ne olursa olsun Türkiye saati (UTC+3, yaz saati yok)
const TR = 3 * 3600000;
export const serverDay = (t = Date.now()) => new Date(+t + TR).toISOString().slice(0, 10);
export const serverDayStart = (t = Date.now()) => Date.parse(`${serverDay(t)}T00:00:00+03:00`);
