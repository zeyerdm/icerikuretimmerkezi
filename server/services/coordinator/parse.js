// Koordinatör komutlarını kurallarla anlar: yapay zekâ çağırmaz, kayıt okumaz, hiçbir şeyi değiştirmez.
// Yalnız emin olduğu alanları doldurur; emin olmadığını boş bırakır ki sorulsun. Tanımadığı cümleye "bilinmiyor" der.

// Harf harf sadeleştirir; metnin uzunluğu değişmez, böylece bulunan yer özgün metinden aynen kesilebilir
export const fold = s => Array.from({ length: s.length }, (_, i) => {
  const c = s[i];
  if (/[’‘´`]/.test(c)) return "'";
  const f = c.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');
  return f.length === 1 ? f : c;
}).join('');

const NUM = { bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10 };
const NUM_RE = `\\d{1,2}|${Object.keys(NUM).join('|')}`;
const toNum = w => NUM[w] || Number(w);
const ORDINAL = { ilk: 1, birinci: 1, ikinci: 2, ucuncu: 3, dorduncu: 4, besinci: 5, altinci: 6, yedinci: 7, sekizinci: 8, dokuzuncu: 9, onuncu: 10 };

// --- Tarih ---
const DAY = 86400000;
const WEEKDAYS = ['pazartesi', 'sali', 'carsamba', 'persembe', 'cuma', 'cumartesi', 'pazar'];
const MONTHS = ['ocak', 'subat', 'mart', 'nisan', 'mayis', 'haziran', 'temmuz', 'agustos', 'eylul', 'ekim', 'kasim', 'aralik'];
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const weekday = day => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7; // pazartesi 0
export const monday = day => addDays(day, -weekday(day));
const real = (y, m, d) => { const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; const t = Date.parse(`${s}T00:00:00Z`); return t > 0 && new Date(t).toISOString().slice(0, 10) === s ? s : null; };
// Yılı yazılmamış gün geçtiyse gelecek yıl sayılır
const nextYearly = (today, m, d) => { const y = Number(today.slice(0, 4)); const s = real(y, m, d); return s && s < today ? real(y + 1, m, d) : s; };

const WD = `(${[...WEEKDAYS].sort((a, b) => b.length - a.length).join('|')})(?:'?(?:y?[aei]|n?[iu]n|[dt][ae]n?))?(?: gun(?:une|unde|u)?)?`;
const DATES = [
  [`(?:haftaya|gelecek hafta(?:nin|ya)?|onumuzdeki hafta(?:nin|ya)?) ${WD}`, (m, t) => ({ date: addDays(monday(t), 7 + WEEKDAYS.indexOf(m[1])) })],
  [`(?:gelecek|onumuzdeki) ${WD}`, (m, t) => ({ date: addDays(t, ((WEEKDAYS.indexOf(m[1]) - weekday(t) + 7) % 7) || 7) })],
  [`(${NUM_RE}) gun (?:sonra(?:ya|si|sina)?|icinde)`, (m, t) => ({ date: addDays(t, toNum(m[1])) })],
  [`(${NUM_RE}) hafta (?:sonra(?:ya|si|sina)?|icinde)`, (m, t) => ({ date: addDays(t, 7 * toNum(m[1])) })],
  [`(\\d{1,2}) (${MONTHS.join('|')})(?:'?[a-z]{1,3})?(?: (20\\d\\d))?`, (m, t) => ({ date: m[3] ? real(Number(m[3]), MONTHS.indexOf(m[2]) + 1, Number(m[1])) : nextYearly(t, MONTHS.indexOf(m[2]) + 1, Number(m[1])) })],
  ['(\\d{1,2})[./](0[1-9]|1[0-2])(?:[./](20\\d\\d))?(?:\'?[a-z]{1,3})?', (m, t) => ({ date: m[3] ? real(Number(m[3]), Number(m[2]), Number(m[1])) : nextYearly(t, Number(m[2]), Number(m[1])) })],
  ["ayin (\\d{1,2})(?:'?[a-z]{1,3})?", (m, t) => { const [y, mo] = t.split('-').map(Number); const s = real(y, mo, Number(m[1])); return { date: s && s < t ? real(mo === 12 ? y + 1 : y, mo % 12 + 1, Number(m[1])) : s }; }],
  ['(?:bugun(?:den|e|un|ku)?)', (m, t) => ({ date: t })],
  ['(?:obur|ertesi) gun(?:e|u)?|yarindan sonra(?:ki gun)?', (m, t) => ({ date: addDays(t, 2) })],
  ['yarin(?:dan|a|ki|i)?', (m, t) => ({ date: addDays(t, 1) })],
  ['(?:bu )?hafta sonu(?:na|nda)?', (m, t) => ({ date: weekday(t) > 4 ? t : addDays(monday(t), 5) })],
  ['(?:bu )?ay(?:in)? sonu(?:na|nda)?', (m, t) => { const [y, mo] = t.split('-').map(Number); return { date: addDays(real(mo === 12 ? y + 1 : y, mo % 12 + 1, 1), -1) }; }],
  ['(?:haftaya|(?:gelecek|onumuzdeki) hafta(?:ya|ki)?)', (m, t) => ({ date: addDays(monday(t), 7), week: addDays(monday(t), 7) })],
  ['bu hafta(?:ki)?', (m, t) => ({ date: addDays(monday(t), 6), week: monday(t) })],
  // Yalın gün adı bugünse "bugün mü, haftaya mı?" diye sorulur
  [`(?:bu )?${WD}`, (m, t) => { const n = (WEEKDAYS.indexOf(m[1]) - weekday(t) + 7) % 7; const wd = WEEKDAYS.indexOf(m[1]); return n ? { date: addDays(t, n), wd } : { date: null, wd, choices: [t, addDays(t, 7)] }; }]
].map(([re, fn]) => [new RegExp(`(?<![a-z0-9.'])(?:${re})(?: kadar)?(?![a-z0-9])`, 'g'), fn]);
// "Pazar araştırması", "saat 14.10" ve "her cuma" tarih değildir
const notDate = (f, start, end) => /(?:saat|her) $/.test(f.slice(0, start)) || (/^pazar$/.test(f.slice(start, end)) && /^ (?:arastirma|analiz|pay|yer)/.test(f.slice(end)));

export function findDate(f, today) {
  let best = null;
  for (const [re, fn] of DATES) {
    for (const m of f.matchAll(re)) {
      const start = m.index; const end = start + m[0].length;
      if (notDate(f, start, end) || (best && !(start < best.start || (start === best.start && end > best.end)))) continue;
      const d = fn(m, today);
      if (d && (d.date || d.choices)) best = { ...d, start, end };
      break;
    }
  }
  return best;
}

// --- Marka ---
const SUFFIX = "(?:'?(?:n?[iu]n(?:ki)?|y?[aeiu]|n?[dt][ae]n?|y?l[ae]|n[aeiu]))?";
const AFTER = '(?: marka(?:si|sinin|nin)?)?(?: icin)?';
const tokens = s => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

// Adı geçen markalar. Tam eşleşme yoksa yakın adlar "guess" olarak döner; onlarla iş yapılmaz, sorulur.
export function findBrands(raw, f, brands) {
  const spots = []; let left = f;
  for (const b of [...brands].sort((x, y) => y.name.length - x.name.length)) {
    const t = tokens(b.name); if (!t.length) continue;
    const re = new RegExp(`(?<![a-z0-9])(${t.join('[^a-z0-9]*')})(${SUFFIX})(${AFTER})(?![a-z0-9])`, 'g');
    for (const m of left.matchAll(re)) {
      // Kısa adlar gündelik bir sözcük olabilir ("Ada", "On"): büyük harf, kesme işareti ya da "için" aranır
      if (t.join('').length <= 4 && raw[m.index] === f[m.index] && !m[2].startsWith("'") && !m[3]) continue;
      spots.push({ id: b.id, start: m.index, end: m.index + m[0].length });
    }
    spots.forEach(s => { left = left.slice(0, s.start) + ' '.repeat(s.end - s.start).replace(/ /g, '\u0001') + left.slice(s.end); });
  }
  if (spots.length) return { spots: spots.sort((a, b) => a.start - b.start), guess: null };
  const words = [...f.matchAll(/[a-z0-9]+(?:'[a-z]+)?/g)].map(m => ({ w: m[0].split("'")[0], start: m.index, end: m.index + m[0].length, own: m[0].includes("'") }));
  for (const [i, x] of words.entries()) {
    const near = [];
    for (const b of brands) {
      const t = tokens(b.name); const name = t.join(''); const part = words.slice(i, i + t.length);
      const said = part.map(p => p.w).join('');
      const max = name.length >= 8 ? 2 : name.length >= 5 ? 1 : 0;
      const last = part.at(-1); const named = last && (last.own || /^ (?:icin|marka)/.test(f.slice(last.end)));
      if (max && part.length === t.length && named && distance(said, name, max) <= max) near.push({ id: b.id, end: last.end });
      else if (t.length > 1 && x.w.length >= 4 && x.w === t[0] && (x.own || /^ (?:icin|marka)/.test(f.slice(x.end)))) near.push({ id: b.id, end: x.end });
    }
    if (near.length) {
      const end = Math.max(...near.map(n => n.end));
      return { spots: [], guess: { ids: near.map(n => n.id), text: raw.slice(x.start, end).split(/['’]/)[0], start: x.start, end: end + (/^(?: marka(?:si)?)?(?: icin)?/.exec(f.slice(end)) || [''])[0].length } };
    }
  }
  return { spots: [], guess: null };
}

// --- Cümle parçaları ---
const VERBS = 'hazirla|tasarla|yaz|yap|duzenle|et|gonder|bul|olustur|ekle|paylas|uret|sec|cek|ara|planla|guncelle|tamamla|bitir|incele|gecir|topla|ilet|iste|konus|gorus|sor|ayarla|yukle|indir|kur|kes|cevir|oku|izle|hatirlat|belirle|cikar|at|al|ver|onayla|kaydet|degistir|karsilastir|arastir|dene|basla|sun|bagla|koy|kaldir|temizle|yayinla|tasi|ertele|sil|ol|toparla|sirala|ciz|boya|kirp|isaretle|goster|listele|bak|kapat|git|gel|say|yanitla|cevapla|bildir|tani[mt]|kontrol';
export const VERB_END = new RegExp(`(?:^|[^a-z0-9])(?:(?:${VERBS})(?:y?[iu]n(?:[iu]z)?)?|[a-z]+(?:[ea]c[ea][kg]\\w*|[ea]lim|[ae]y[iu]m|m[ea]l[iy](?:y[iu][mz])?|(?<!nasi)[nl]s[iu]n(?:l[ae]r)?)|gerek(?:iyor)?|lazim|bitti|bitirdim|tamamlandi|tamamladim|hallettim|yaptim)[.!]?$`);
export const DONE = /(?<![a-z0-9])(?:tamamlandi|bitti|bitirdi[mk]|tamamladi[mk]|hallettim|hallettik|halloldu|yaptim|yaptik)(?![a-z0-9])/;
const TASK = /(?<![a-z0-9])(?:gorev[a-z]*|is(?:i|ler[a-z]*|imi|ini)?)(?![a-z0-9])/;
const LEFTOVER = /(?<![a-z0-9])(?:yarim kalan|kalan|bitmeyen|bitmemis|tamamlanmayan|tamamlanmamis|yetismeyen)[a-z]*/;

// Kendinden öncekini bekleyen iş: "metni yaz, sonra görseli tasarla". Virgül ve "ve" sıra bildirmez
const THEN = /^\W*(?:ve )?(?:daha sonra|sonra|ardindan|sonrasinda)(?![a-z0-9])/;
const IN_ORDER = /(?<![a-z0-9])(?:sirayla|sirasiyla)(?![a-z0-9])/;

// Virgül, "ve" ve "sonra" yalnız solundaki parça bir işle bitiyorsa böler: "post, reklam ve ürün görsellerini hazırla" tek iştir
function segments(f) {
  const cuts = []; let from = 0; let then = false;
  for (const m of f.matchAll(/[\n;]+|,? (?:daha sonra|sonra|ardindan|sonrasinda|ve) |, ?|\. /g)) {
    const left = f.slice(from, m.index).trim();
    if (!/[\n;]/.test(m[0]) && !VERB_END.test(left)) continue;
    cuts.push([from, m.index, then]); from = m.index + m[0].length; then = THEN.test(m[0]);
  }
  cuts.push([from, f.length, then]);
  return cuts.filter(([a, b]) => /[a-z0-9]/.test(f.slice(a, b)));
}

const LEAD = /^(?:[\s\-•*–.,:;]+|\d{1,2}[.)] +|(?:once|ilk olarak|sonra|daha sonra|ardindan|sonrasinda|ve|bir de|ayrica|lutfen)(?![a-z0-9]) *)+/;
const PRIORITY = /(?<![a-z0-9])(?:(yuksek|dusuk|orta) oncelikli(?: olarak)?|oncelikli(?: olarak)?|acil(?:en)?)(?![a-z0-9])/;
const NOISE = /^(?:(?:hepsini|bunlari|onlari|hepsi)? ?(?:sirayla|sirasiyla)? ?(?:yap[a-z]*)?)$/;

// Marka, tarih ve öncelik sözleri çıkarılmış görev adı
function cleanTitle(raw, f, ranges) {
  let out = ''; let at = 0;
  for (const r of ranges.filter(Boolean).sort((a, b) => a.start - b.start)) { if (r.start < at) continue; out += `${raw.slice(at, r.start)} `; at = r.end; }
  out = (out + raw.slice(at)).replace(/\s+/g, ' ').trim();
  out = out.slice((LEAD.exec(fold(out)) || [''])[0].length).replace(/[\s.,;:]+$/, '').trim();
  return NOISE.test(fold(out)) ? '' : out.charAt(0).toLocaleUpperCase('tr-TR') + out.slice(1);
}

function readItem(raw, f, today, brands) {
  const { spots, guess } = findBrands(raw, f, brands);
  const p = PRIORITY.exec(f); const pr = p && { start: p.index, end: p.index + p[0].length };
  const all = /(?<![a-z0-9])(?:butun|tum) markalar(?:im)?(?:da|in|a|daki)?(?: icin)?|(?<![a-z0-9])her marka(?:ya|nin|da)?(?: icin)?/.exec(f);
  const everyone = all && { start: all.index, end: all.index + all[0].length };
  const date = findDate(f, today);
  const need = new RegExp(`(?<![a-z0-9])(${NUM_RE}) (?:[a-z]+ ){0,2}?(?:prompt|fikirden|fikir icin)`).exec(f);
  return {
    title: cleanTitle(raw, f, [...spots, guess, pr, everyone, date]).slice(0, 200),
    brandIds: [...new Set(spots.map(s => s.id))], all: Boolean(all), guess: guess && { ids: guess.ids, text: guess.text },
    date: date ? date.date : null, dateChoices: (date && date.choices) || null, week: (date && date.week) || null, wd: date && date.wd != null ? date.wd : null, said: Boolean(date),
    priority: p ? (p[1] === 'dusuk' ? 'dusuk' : p[1] === 'orta' ? 'orta' : 'yuksek') : null,
    ideas: need && /prompt/.test(f) ? Math.min(10, toNum(need[1])) : 0
  };
}

const COMMAND_WORDS = /^(?:gorev[a-z]*|is(?:i|ini|imi|ler[a-z]*)?|olarak|isaretle|tamamla[a-z]*|bitir[a-z]*|bitti|hallet[a-z]*|halloldu|yapti[mk]|kapat|tasi|ertele|kaydir|al|cek|tarih[a-z]*|degistir|yap|butun|tum|hepsi[a-z]*|tarihine|gun|gunu|gunune|artik|ve|kadar|bugunku|icin)$/;

// Hangi görev(ler): sıra ("ikinci görev"), küme ("kalan işler") ya da adındaki sözcükler
function readTarget(f, item) {
  const o = new RegExp(`(?<![a-z0-9])(?:(\\d{1,2})\\.|(${Object.keys(ORDINAL).join('|')})) (?:siradaki )?(?:gorev|is)`).exec(f);
  if (o) return { nth: o[1] ? Number(o[1]) : ORDINAL[o[2]] };
  if (LEFTOVER.test(f)) return { set: 'kalan' };
  if (/(?<![a-z0-9])geciken/.test(f)) return { set: 'geciken' };
  if (/(?<![a-z0-9])bugunku (?:gorevler|isler)/.test(f)) return { set: 'bugun' };
  if (/(?<![a-z0-9])(?:butun|tum) (?:gorevler|isler)/.test(f)) return { set: 'hepsi' };
  return { words: tokens(item.title.replace(/['’][a-zçğıöşü]+/gi, '')).filter(w => w.length > 1 && !COMMAND_WORDS.test(w)) };
}

export const MOVE = /(?<![a-z0-9])(?:ertele|erteliyorum|erteleyelim)(?![a-z0-9])/;
const kindOf = (f, dated, title) => {
  if (DONE.test(f) || (/(?<![a-z0-9])gorev/.test(f) && /(?<![a-z0-9])(?:tamamla|bitir|kapat|isaretle)[.!]?$/.test(f))) return 'done';
  if (MOVE.test(f)) return 'move';
  const target = TASK.test(f) || LEFTOVER.test(f);
  if (/(?<![a-z0-9])(?:tasi|kaydir)(?:yalim)?[.!]?$/.test(f) && (dated || target)) return 'move';
  if (target && dated && /(?<![a-z0-9])(?:al|cek)(?:alim|elim)?[.!]?$/.test(f)) return 'move';
  if (/(?<![a-z0-9])tarihini(?![a-z0-9])/.test(f) && /(?<![a-z0-9])(?:yap|degistir|al|cek)[.!]?$/.test(f)) return 'move';
  // "5 post tasarla acil", "raporu yaz yarın": sondaki öncelik ve tarih sözü fiili gizlemesin
  return VERB_END.test(f) || VERB_END.test(fold(title)) ? 'add' : '';
};

const PLATFORM = { instagram: 'instagram', linkedin: 'linkedin', youtube: 'youtube', tiktok: 'tiktok' };
const TYPES = { carousel: 'carousel', story: 'story', hikaye: 'story', reels: 'reels', reklam: 'reklam', post: 'post' };
const LISTED = /(?<![a-z0-9])(?:goster|listele|neler(?: var)?|ne var|kac tane|kac|var mi|nedir|hangileri)\s*\??$|\?$|^(?:neler|hangi|kac|ne )/;
function readList(f) {
  if (/(?<![a-z0-9])(?:tamamlanan|biten|bitirdik|bitirdigim|yaptik|yaptigim|yapilan)[a-z]*/.test(f)) return 'bitenler';
  if (/(?<![a-z0-9])(?:eksik|tutarsiz|uyari|denetim|sorun)[a-z]*/.test(f)) return 'denetim';
  if (/(?<![a-z0-9])onay[a-z]* bekle/.test(f)) return 'onay';
  if (/(?<![a-z0-9])gecik[a-z]*/.test(f) && !/icerik/.test(f)) return 'geciken';
  if (/(?<![a-z0-9])(?:icerik|post|paylasim|yayin|carousel|story|hikaye|reels|reklam)[a-z]*/.test(f)) return 'icerikler';
  if (TASK.test(f) || /(?<![a-z0-9])(?:yapilacak|bugun ne var|yarin ne var|bu hafta ne var|plan)[a-z]*/.test(f)) return 'gorevler';
  return '';
}

// Tanıdığı ama yapamadığı işler: yapmış gibi davranmaz, nereden yapılacağını söyler
export const REPEAT = /(?<![a-z0-9])her (?:gun|hafta|ay|sabah|aksam|pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar)(?![a-z0-9])/;
const CANNOT = [
  [REPEAT, 'tekrar'],
  [/(?<![a-z0-9])(?:basa|one|ust(?:e| siraya)|ilk siraya|sona) (?:al|cek|tasi|koy)[.!]?$/, 'sira'],
  [/(?<![a-z0-9])(?:gorev|is)[a-z]*(?: [a-z]+)? (?:sil|iptal et)[.!]?$/, 'silme'],
  [/(?<![a-z0-9])(?:bu)?gun(?:u|umu) (?:kapat|bitir)|gun sonu (?:degerlendirme|rapor)|^gun sonu[.!]?$/, 'gun_sonu'],
  [/(?<![a-z0-9])hafta(?:yi|sini|mi)? planla[.!]?$|(?<![a-z0-9])haftalik plan[a-z]* (?:yap|hazirla|olustur|cikar)[.!]?$/, 'hafta_plani']
];

// Bir satırdaki işler. Marka, tarih ve öncelik sonraki parçalara taşınır: "Bugün DevOrtak için metni yaz, sonra görseli tasarla".
// key ve after: hangi iş hangisini bekliyor (from: numaralamanın başladığı yer)
function chain(parts, lead, inOrder, from = 0) {
  let prev = lead || {};
  const items = [];
  for (const { item, then } of parts) {
    const own = item.brandIds.length || item.all || item.guess;
    const x = { ...item, ...(own ? {} : { brandIds: prev.brandIds || [], all: prev.all || false, guess: prev.guess || null }),
      ...(item.said ? {} : { date: prev.date || null, dateChoices: prev.dateChoices || null, wd: prev.wd ?? null, said: Boolean(prev.said) }), priority: item.priority || prev.priority || null };
    prev = x;
    if (!x.title) continue;
    const key = from + items.length;
    items.push({ ...x, key, after: (then || inOrder) && key > 0 && (items.length || then) ? [key - 1] : [], inOrder });
  }
  return items;
}
const readParts = (raw, f, brands, today) => segments(f).map(([a, b, then]) => {
  const s = raw.slice(a, b).trim(); const g = f.slice(a, b).trim();
  return { f: g, item: readItem(s, g, today, brands), then: then || THEN.test(g) };
});
export const readLine = (line, { brands, today, from }) => { const f = fold(line); return chain(readParts(line, f, brands, today), null, IN_ORDER.test(f), from); };

// "Bu kaynakları düzenle: https://… https://…". Tarih söylenmişse iştir ("yarın kaynakları kontrol et"), görev olarak eklenir.
const LINK = /(?:https?:\/\/|www\.)\S+/g;
const LINKS_ASK = (verbs) => new RegExp(`(?<![a-z0-9])(?:kaynak|baglanti|link)[a-z]*(?: [a-z]+){0,2} (?:${verbs})(?:r misin)?(?![a-z0-9])`);
const LINKS_CARE = LINKS_ASK('duzenle|kontrol et|ayikla|sirala|toparla|denetle|tara'); const LINKS_ANY = LINKS_ASK('duzenle|kontrol et|ayikla|sirala|toparla|denetle|tara|topla|kaydet|ekle|incele');
function linksIn(raw, brands, today) {
  const n = (raw.match(LINK) || []).length; const rest = raw.replace(LINK, ' ').replace(/[ \t]+/g, ' ').trim(); const f = fold(rest);
  // Adres yoksa cümlenin tamamı bu istek olmalı: "kaynakları kontrol et, sonra postu tasarla" iki görevdir
  if (n ? !LINKS_ANY.test(f) && /[a-z0-9]/.test(f) : !LINKS_CARE.test(f) || segments(f).length > 1) return null;
  const item = readItem(rest, f, today, brands);
  return item.said || REPEAT.test(f) ? null : { intent: 'kaynak', links: n, brandIds: item.brandIds, all: item.all, guess: item.guess };
}

export function parseCommand(input, { brands = [], today }) {
  const links = linksIn(String(input).normalize('NFC'), brands, today);
  if (links) return links;
  const raw = String(input).normalize('NFC').replace(/[ \t]+/g, ' ').trim();
  const f = fold(raw);
  if (!/[a-z0-9]/.test(f)) return { intent: 'bilinmiyor' };
  const whole = readItem(raw, f, today, brands);
  const scope = { brandIds: whole.brandIds, all: whole.all, guess: whole.guess };
  const cannot = CANNOT.find(([re]) => re.test(f));
  if (cannot && cannot[1] === 'gun_sonu') return { intent: 'gun_sonu', ...scope };
  if (cannot) return { intent: 'yapamam', what: cannot[1], item: whole, ...scope };

  // "Görev ekle: ..." ve "Bu haftaki planıma ekle: ..." başlıkları
  const head = /^[^:\n]*?(?:gorev|plan|yapilacak)[^:\n]*:\s*/.exec(f) || /^gorev ekle[:\s]\s*/.exec(f);
  if (!head) {
    const list = readList(f);
    if (list && (LISTED.test(f) || (list === 'denetim' && /(?:kontrol et|denetle|tara|bul|incele)[.!]?$/.test(f))) && !(DONE.test(f) && !/\?$/.test(f))) {
      const platform = Object.keys(PLATFORM).find(p => f.includes(p)); const type = Object.keys(TYPES).find(t => new RegExp(`(?<![a-z0-9])${t}`).test(f));
      return { intent: 'liste', list, date: whole.date, week: whole.week, platform: platform ? PLATFORM[platform] : null, type: type ? TYPES[type] : null, ...scope };
    }
    // "Sunum bitti mi?" bir soru; görevi tamamlamaz, görevleri gösterir
    if (DONE.test(f) && /\?$/.test(f)) return { intent: 'liste', list: 'gorevler', date: null, week: null, platform: null, type: null, ...scope };
    if (LISTED.test(f)) return { intent: 'bilinmiyor', item: whole, ...scope };
  }

  const from = head ? head[0].length : 0;
  const lead = head ? readItem(raw.slice(0, from), f.slice(0, from), today, brands) : null;
  const parts = readParts(raw.slice(from), f.slice(from), brands, today).map(p => ({ ...p, kind: head ? 'add' : kindOf(p.f, p.item.said, p.item.title) }));
  // "Sunum ve rapor bitti" bölünmez; ama işi bitirme ile yeni iş tek cümlede karışırsa ayrı yazılması istenir
  const kinds = new Set(parts.map(p => p.kind).filter(Boolean));
  if ((kinds.has('done') || kinds.has('move')) && kinds.size > 1) return { intent: 'karisik', ...scope };
  if (kinds.has('done') || kinds.has('move')) {
    const dated = parts.find(p => p.item.said);
    return { intent: kinds.has('done') ? 'bitir' : 'tasi', targets: parts.map(p => readTarget(p.f, p.item)), ...scope,
      ...(kinds.has('move') ? { date: dated ? dated.item.date : null, dateChoices: dated ? dated.item.dateChoices : null } : {}) };
  }
  if (!head && !kinds.has('add')) return { intent: 'bilinmiyor', item: whole, ...scope };

  const items = chain(parts, lead, IN_ORDER.test(f));
  return items.length ? { intent: 'ekle', items, ...scope } : { intent: 'bilinmiyor', item: whole, ...scope };
}

// Komuttaki sözcükler görev adıyla ne kadar örtüşüyor (0–1). Ekler yüzünden baştan ortak harflere bakılır.
export function matchScore(words, title) {
  if (!words.length) return 0;
  const t = tokens(title);
  const same = (a, b) => { let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++; return n >= Math.max(3, Math.min(a.length, b.length) - 1) || a === b; };
  return words.filter(w => t.some(x => same(w, x))).length / words.length;
}
