// Yapıştırılan haftalık planı satır satır görevlere ayırır: gün ve marka başlıkları, maddeler, yapılmış satırlar.
// Hiçbir satır sessizce kaybolmaz: görev sayılmayanlar heads ve doneLines ile geri bildirilir. Yapay zekâ kullanmaz.
import { fold, findDate, findBrands, addDays, monday, readLine, DONE, MOVE, VERB_END, REPEAT } from './parse.js';

const SHORT = { pzt: 0, pts: 0, sal: 1, car: 2, crs: 2, per: 3, prs: 3, cum: 4, cmt: 5, cts: 5, paz: 6 };
const DONE_MARK = /^[\s\-*•]*(?:[✓✔✅☑]|\[[xX✓]\])/;
const BULLET = /^\s*(?:[-*•–—▪·☐□]+(?!\d)|\d{1,2}[.)](?=\s))\s*(?:\[ ?\]\s*)?/;
const TITLE = /(?<![a-z0-9])(?:haftalik|haftanin|haftaki|hafta|plan[a-z]*|yapilacak[a-z]*|program[a-z]*)(?![a-z0-9])/;
const lines = raw => raw.split('\n').map(l => l.replace(/\*\*|__|^\s*#+\s*/g, '').trim()).filter(l => /[\p{L}\d]/u.test(l));

// Satırın başındaki gün: "Pazartesi:", "Salı (29 Aralık)", "30.12 Çarşamba -", "Pzt: metni yaz"
function dayHead(line, today) {
  const f = fold(line); let at = 0; let wd = null; let date = null;
  for (;;) {
    at += /^[\s(),]*/.exec(f.slice(at))[0].length;
    const rest = f.slice(at); const d = findDate(rest, today); const s = /^([a-z]{3})(?![a-z0-9'])\.?/.exec(rest);
    if (d && d.start === 0 && !d.week) { if (d.wd != null) wd = d.wd; else date = d.date; at += d.end; } else if (s && SHORT[s[1]] != null && wd == null) { wd = SHORT[s[1]]; at += s[0].length; } else break;
  }
  if (wd == null && !date) return null;
  const sep = /^\s*(?::|[-–—](?=\s|$)|$)\s*/.exec(f.slice(at));
  return sep && { wd, date, rest: line.slice(at + sep[0].length) };
}

// Yalnız marka adından oluşan satır: "DevOrtak:", "Lexonomi için". Yazım hatalı ad yalnız iki noktayla bitiyorsa sorulur
function brandHead(line, brands) {
  const bare = line.replace(/\s*:\s*$/, ''); const colon = bare !== line;
  const f = fold(bare); const { spots } = findBrands(bare, f, brands);
  const left = spots.reduceRight((s, x) => s.slice(0, x.start) + s.slice(x.end), f).replace(/(?<![a-z0-9])(?:ve|icin|marka[a-z]*)(?![a-z0-9])|[^a-z0-9]/g, '');
  if (spots.length && !left) return { brandIds: [...new Set(spots.map(s => s.id))], guess: null };
  if (!colon) return null;
  const said = `${bare} için`; const { guess } = findBrands(said, fold(said), brands);
  return guess && guess.start === 0 && guess.end >= bare.length ? { brandIds: [], guess: { ids: guess.ids, text: guess.text } } : null;
}

const isTitle = line => { const f = fold(line); return !BULLET.test(line) && TITLE.test(f) && (/:\s*$/.test(line) || !VERB_END.test(f)); };

// Birden çok satır: gün başlığı, plan başlığı ya da madde listesi varsa plandır. "Sunum bitti / rapor bitti" gibi listeler komut kalır
export function looksLikePlan(raw, today) {
  const list = lines(raw); if (list.length < 2) return false;
  if (list.some(l => dayHead(l.replace(BULLET, ''), today)) || isTitle(list[0])) return true;
  return list.filter(l => BULLET.test(l)).length > 1 && !list.some(l => DONE.test(fold(l)) || MOVE.test(fold(l)));
}

export function parsePlan(raw, { brands, today }) {
  const items = []; const heads = []; const doneLines = [];
  let week = null; let day = null; let brand = null; let outer = null; // outer: ilk görülen başlık türü; o değişince içteki sıfırlanır
  const setBrand = b => { if (!outer) outer = 'brand'; if (outer === 'brand') day = null; brand = b; };
  for (const line of lines(raw)) {
    if (DONE_MARK.test(line)) { doneLines.push(line); continue; }
    if (isTitle(line) && !dayHead(line, today)) {
      const f = fold(line); const d = findDate(f, today); const b = findBrands(line, f, brands);
      if (/(?:gelecek|onumuzdeki) hafta|(?<![a-z0-9])haftaya/.test(f)) week = addDays(monday(today), 7);
      else if (/bu hafta/.test(f)) week = monday(today);
      else if (d && d.date) week = monday(d.date);
      if (b.spots.length) setBrand({ brandIds: [...new Set(b.spots.map(s => s.id))], guess: null });
      else if (!/hafta|plan|program|yapilacak/.test(f.replace(/[^a-z ]/g, ''))) heads.push(line);
      continue;
    }
    let text = line.replace(BULLET, '');
    const h = dayHead(text, today);
    if (h) { if (!outer) outer = 'day'; if (outer === 'day') brand = null; day = h; text = h.rest.replace(BULLET, ''); if (!/[\p{L}\d]/u.test(text)) continue; }
    const b = brandHead(text, brands);
    if (b) { setBrand(b); continue; }
    if (/:\s*$/.test(text)) { heads.push(line); continue; }
    if (DONE.test(fold(text))) { doneLines.push(line); continue; }
    const repeat = REPEAT.test(fold(text));
    for (const x of readLine(text, { brands, today, from: items.length })) {
      const own = x.brandIds.length || x.all || x.guess;
      const when = x.said ? { date: x.wd == null ? x.date : null, wd: x.wd } : day ? { date: day.date, wd: day.date ? null : day.wd } : { date: week && addDays(week, 6), wd: null };
      if (when.wd != null && week) { when.date = addDays(week, when.wd); when.wd = null; }
      items.push({ ...x, ...(own ? {} : { brandIds: brand ? brand.brandIds : [], guess: brand ? brand.guess : null }), ...when, dateChoices: null, repeat });
    }
  }
  // Yalnız gün adı yazılmış ve bu haftanın o günleri geçmişse plan ancak gelecek haftanındır; belirsizse sorulur
  const open = items.filter(i => i.wd != null); const start = monday(today);
  if (open.length && open.every(i => addDays(start, i.wd) < today)) open.forEach(i => { i.date = addDays(start, 7 + i.wd); i.wd = null; });
  return { intent: 'ekle', plan: { heads, done: doneLines }, items, brandIds: [], all: false, guess: null };
}
