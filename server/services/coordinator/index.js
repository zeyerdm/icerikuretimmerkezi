// Koordinatör: yazılan komutu kurallarla görev işlemine çevirir. Yapay zekâ çağırmaz.
// Akış: komut → (eksik bilgi varsa) soru → önizleme → onay → uygula → geri al. Onaydan önce hiçbir görev değişmez.
// Görevler yine görev tablosundadır; burada yalnız komutun kendisi (ne istendi, ne soruldu, ne yapıldı) saklanır.
import { createHash } from 'node:crypto';
import { badRequest, notFound, HttpError, newId, now, text, oneOf, parseJson } from '../../lib/http.js';
import { transaction } from '../../db.js';
import { CONTENT_TYPES, TASK_PRIORITIES, statusText } from '../workspace.js';
import { PLATFORMS } from '../strategy.js';
import { isTaskLate, serverDay, waitText } from '../../../public/js/rules.js';
import { parseCommand, matchScore, fold, addDays, monday } from './parse.js';
import { looksLikePlan, parsePlan } from './plan.js';
import { createDayClose } from './dayClose.js';

const MAX_ITEMS = 50; // bir komutla en çok bu kadar görev
const MAX_OPEN = 50; // yarım bekleyen komut
const LIST = 20; // cevapta görünen satır
const TASKS = 50;
const MAX_TEXT = 6000; // yapıştırılan plan dâhil
const DONE_EVENTS = ['task.completed', 'content.completed', 'content.review'];
const realDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Date.parse(d) > 0 && new Date(Date.parse(d)).toISOString().slice(0, 10) === d;
const LONG = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', weekday: 'long', timeZone: 'UTC' });
const dayText = (d, today) => (!d ? 'tarihsiz' : d === today ? 'bugün' : d === addDays(today, 1) ? 'yarın' : LONG.format(new Date(`${d}T00:00:00Z`)));
const SHORT = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const weekText = d => { const [a, b] = [d, addDays(d, 6)].map(x => SHORT.format(new Date(`${x}T00:00:00Z`))); return a.split(' ')[1] === b.split(' ')[1] ? `${a.split(' ')[0]}–${b}` : `${a} – ${b}`; };
const listText = a => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} ve ${a.at(-1)}`);
const quote = s => `“${s}”`;

export const CANNOT = {
  tekrar: { text: 'Tekrarlayan görev henüz kurulamıyor. İstersen bunu tek bir görev olarak ekleyebilirim.' },
  silme: { text: 'Komutla görev silinmez. Görevler sayfasından silebilirsin; silinen görev çöp kutusundan geri alınır.', link: { label: 'Görevleri aç', href: '#/gorevler' }, noTask: true },
  sira: { text: 'Görevin sırası komutla değişmiyor. Koordinatör sayfasındaki görev sırasında ok düğmelerini kullanabilirsin.', link: { label: 'Görev sırasını aç', href: '#/koordinator' }, noTask: true },
  hafta_plani: { text: 'Haftayı kendiliğinden planlayamıyorum. Hazır planını yapıştırırsan görevlere çevirebilirim; içerik takvimini de takvimden planlayabilirsin.', calendar: true }
};
export const EXAMPLES = ['Bugün için müşteri sunumunu hazırla, sonra teklifi gönder', 'Kalan işleri yarına taşı', 'İkinci görev bitti', 'Geciken görevleri göster', 'Eksikleri kontrol et'];

export function createCoordinatorService({ db, ownerId, brands, workspace, ideas, insights, trash }) {
  const dayOf = d => { if (d == null || d === '') return serverDay(); if (!realDay(d)) throw badRequest('Gün geçersiz.'); return d; };
  const row = id => { const r = db.prepare('SELECT * FROM coordinator_commands WHERE id = ? AND owner_id = ?').get(String(id), ownerId); if (!r) throw notFound('Komut bulunamadı.'); return r; };
  const openRow = id => { const r = row(id); if (r.status !== 'acik') throw new HttpError(409, 'COMMAND_CLOSED', 'Bu komut daha önce sonuçlandı.'); return r; };
  const names = () => new Map(brands.list().map(b => [b.id, b]));
  const save = (r, slots) => db.prepare('UPDATE coordinator_commands SET slots = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(slots), now(), r.id);

  // --- Komuttan eksik alanlı taslağa ---
  function start(p, ctx) {
    if (p.intent === 'ekle') {
      const items = [];
      for (const i of p.items) {
        const base = { key: i.key, after: i.after || [], inOrder: i.inOrder, title: i.title, date: i.date, dateChoices: i.dateChoices, priority: i.priority || 'orta', ideas: i.ideas, ...(p.plan ? { wd: i.wd, repeat: i.repeat } : {}) };
        if (i.brandIds.length) i.brandIds.forEach(id => items.push({ ...base, brandId: id }));
        else if (i.all) items.push({ ...base, all: true });
        else if (i.guess) items.push({ ...base, ask: true, guess: i.guess });
        // Uzun planda her markasız satır tek tek sorulmaz; önizlemede söylenir ve düzenlenebilir
        else items.push(ctx ? { ...base, brandId: ctx } : p.plan ? { ...base, brandId: null } : { ...base, ask: true });
      }
      if (items.length > MAX_ITEMS) throw badRequest(`Bir komutla en çok ${MAX_ITEMS} görev eklenebilir.`);
      return { intent: 'ekle', items, ...(p.plan ? { plan: p.plan } : {}) };
    }
    return { intent: p.intent, targets: p.targets, guess: p.guess, scope: p.all ? null : p.brandIds.length ? p.brandIds : ctx ? [ctx] : null,
      fromPage: !p.all && !p.brandIds.length && Boolean(ctx), date: p.date || null, dateChoices: p.dateChoices || null, taskIds: null };
  }

  const openTasks = scope => (scope && scope.length === 1 ? workspace.listTasks({ brandId: scope[0], open: true }) : workspace.listTasks({ open: true }).filter(t => !scope || scope.includes(t.brandId)));

  // Komuttaki tarif hangi açık görevlere uyuyor? sure: tek ve kesin eşleşme
  function match(target, tasks, today) {
    // Numara, ekranda numarası görünen görevlerindir: başka görevi bekleyenler numara almaz
    if (target.nth) { const t = tasks.filter(x => !x.waiting)[target.nth - 1]; return t ? { ids: [t.id], sure: true } : { ids: [], sure: false }; }
    if (target.set) {
      const pick = { kalan: t => t.status === 'devam' || (t.dueDate && t.dueDate <= today), geciken: t => isTaskLate(t, today), bugun: t => t.dueDate === today, hepsi: () => true }[target.set];
      return { ids: tasks.filter(pick).map(t => t.id), sure: true, set: true };
    }
    const scored = tasks.map(t => ({ id: t.id, n: matchScore(target.words, t.title) })).filter(x => x.n >= 0.5).sort((a, b) => b.n - a.n);
    const best = scored.filter(x => x.n === 1);
    return best.length === 1 ? { ids: [best[0].id], sure: true } : { ids: (best.length ? best : scored).map(x => x.id), sure: false };
  }

  // --- Taslağın bugünkü hâli: sıradaki soru ya da önizleme. Her okunuşta kayıtlardan yeniden hesaplanır. ---
  function state(slots, today) {
    const map = names();
    return slots.intent === 'ekle' ? addState(slots, today, map) : taskState(slots, today, map);
  }
  const brandOptions = (map, first = []) => [...first.map(id => map.get(id)).filter(Boolean), ...[...map.values()].filter(b => !first.includes(b.id))].map(b => ({ id: b.id, label: b.name }));
  const dateQuestion = (txt, detail, choices, today) => ({ id: 'tarih', kind: 'date', text: txt, detail, options: (choices || [addDays(today, 1), addDays(today, 7)]).map(d => ({ id: d, label: d === today ? 'Bugün' : d === addDays(today, 1) ? 'Yarın' : dayText(d, today) })) });

  function addState(s, today, map) {
    const items = s.items.map(i => (i.brandId && !map.has(i.brandId) ? { ...i, brandId: undefined, ask: true } : i));
    if (items.some(i => i.wd != null)) {
      const now = monday(today); const n = items.filter(i => i.wd != null).length;
      return { question: { id: 'hafta', kind: 'one', text: 'Bu plan hangi haftanın?', detail: `${n} görevde yalnız gün adı yazıyor.`,
        options: [{ id: now, label: `Bu hafta (${weekText(now)})` }, { id: addDays(now, 7), label: `Gelecek hafta (${weekText(addDays(now, 7))})` }] } };
    }
    const ask = items.find(i => i.ask);
    if (ask) {
      return { question: { id: 'marka', kind: 'one', text: ask.guess ? `${quote(ask.guess.text)} adlı bir marka yok. Hangi markayı kastettin?` : 'Hangi marka için?', detail: ask.title,
        options: [...brandOptions(map, ask.guess ? ask.guess.ids : []), { id: '', label: 'Markasız görev' }] } };
    }
    const every = items.find(i => i.all);
    if (every) {
      const n = map.size; const fits = items.length - 1 + n <= MAX_ITEMS;
      return { question: { id: 'her_marka', kind: 'one', text: 'Her markaya ayrı görev mi eklensin?', detail: every.title,
        options: [...(fits && n ? [{ id: 'her', label: `Her markaya ayrı (${n} görev)` }] : []), { id: 'tek', label: 'Tek, markasız görev' }] } };
    }
    const undated = items.find(i => i.dateChoices);
    if (undated) return { question: dateQuestion('Bugün mü, haftaya mı?', undated.title, undated.dateChoices, today) };
    const past = items.filter(i => i.date && i.date < today && !rowsOf(s, items).filter(r => r.key === i.key).every(r => r.existsId));
    if (past.length) return { question: dateQuestion(past.length > 1 ? `${past.length} görevin günü geçmiş. Hangi güne alınsın?` : 'Yazılan tarih geçmiş. Hangi gün olsun?', past.slice(0, 3).map(i => i.title).join(', ') + (past.length > 3 ? '…' : ''), s.plan ? [today, addDays(today, 1)] : null, today) };
    // "İki prompt": hangi fikirler kullanılacak? Havuz boşsa sorulmaz
    for (const [i, x] of items.entries()) {
      if (!x.ideas || x.ideaIds || !x.brandId) continue;
      const pool = ideas.list(x.brandId, { status: 'kullanilmamis', limit: 100 });
      if (!pool.length) continue;
      const max = Math.min(x.ideas, pool.length);
      return { question: { id: `fikir:${i}`, kind: 'many', text: max === 1 ? 'Hangi fikir kullanılsın?' : `Hangi ${max} fikir kullanılsın?`, min: max, max,
        detail: `${map.get(x.brandId).name} · ${pool.length} uygun fikir${pool.length < x.ideas ? ` (${x.ideas} istendi)` : ''}`, options: pool.map(p => ({ id: p.id, label: p.title })), skip: 'Fikir seçmeden devam et' } };
    }
    const found = rowsOf(s, items); const rows = found.filter(r => !r.existsId); const exists = found.length - rows.length;
    if (!rows.length) return { problem: exists ? 'Bu plandaki görevlerin hepsi zaten var.' : 'Eklenecek görev kalmadı.' };
    // Satır numarası yalnız görünen satırlara göredir
    const no = new Map(rows.map((r, i) => [r, i])); const waits = r => { const seen = r.after.filter(x => no.has(x)).map(x => no.get(x)); const old = r.after.filter(x => x.existsId).map(x => quote(x.title));
      return [seen.length && `${listText(seen.map(n => `${n + 1}.`))} görevi bekler`, old.length && `${listText(old)} görevini bekler`].filter(Boolean).join(', '); };
    const unbranded = s.plan ? rows.filter(r => !r.brandId).length : 0;
    const same = new Set(workspace.listTasks({ open: true }).map(t => `${t.brandId || ''}|${fold(t.title)}`));
    return { preview: { title: `${rows.length} görev eklenecek`, apply: rows.length === 1 ? 'Görevi ekle' : 'Görevleri ekle', editable: true,
      rows: rows.map(r => { const k = `${r.brandId || ''}|${fold(r.title)}`; const twin = same.has(k); same.add(k); return { title: r.title, brandId: r.brandId || null, brandName: r.brandId ? map.get(r.brandId).name : null, date: r.date, priority: r.priority, after: r.after.filter(x => no.has(x)).map(x => no.get(x)), waits: waits(r),
        detail: [r.brandId ? map.get(r.brandId).name : 'Markasız', dayText(r.date, today), r.priority !== 'orta' && `${TASK_PRIORITIES[r.priority].toLocaleLowerCase('tr-TR')} öncelik`].filter(Boolean).join(' · '), warn: [twin && 'Aynı adla açık bir görev var', r.repeat && 'Tekrar kurulmaz; bir kez eklenir'].filter(Boolean).join('. ') }; }),
      notes: ['Yalnız görev eklenir; işin kendisi yapılmaz.', exists && `${exists} görev zaten var; yeniden eklenmez.`, unbranded && `${unbranded} görevde marka yazmıyor; markasız eklenir, Düzenle ile seçebilirsin.`,
        s.plan && s.plan.done.length && `${s.plan.done.length} satır yapılmış göründüğü için alınmadı: ${clip(s.plan.done)}`, s.plan && s.plan.heads.length && `${s.plan.heads.length} satır başlık sayıldı: ${clip(s.plan.heads)}`].filter(Boolean) } };
  }
  const clip = a => `${a.slice(0, 3).map(x => quote(x.slice(0, 60))).join(', ')}${a.length > 3 ? '…' : ''}`;
  // Eklenecek satırlar ve aralarındaki bağlar. Aynı işin birkaç satırı varsa (iki fikir, her marka) bekleyen hepsini bekler; ortak marka varsa yalnız o markanınkini.
  // Planda birebir aynı görev (ad, marka, gün) daha önce açılmışsa yeniden eklenmez; tarihsiz ve bitmiş görev yeni işe engel olmaz
  function rowsOf(s, items) {
    const rows = addRows(items);
    rows.forEach((r, n) => {
      const before = rows.slice(0, n).filter(x => r.wait.includes(x.key)); const mine = before.filter(x => x.brandId === r.brandId);
      r.after = r.inOrder && n && rows[n - 1].key === r.key && rows[n - 1].brandId === r.brandId ? [rows[n - 1]] : mine.length ? mine : before;
    });
    if (s.plan) {
      const k = (b, t, d) => `${b || ''}|${fold(t)}|${d || ''}`;
      const have = new Map(workspace.listTasks().filter(t => !t.done || t.dueDate).map(t => [k(t.brandId, t.title, t.dueDate), t.id]));
      rows.forEach(r => { r.existsId = have.get(k(r.brandId, r.title, r.date)); });
    }
    return rows;
  }
  // Fikir seçildiyse her fikir ayrı görev olur
  const addRows = items => items.flatMap(i => {
    const base = { key: i.key, wait: i.after || [], inOrder: i.inOrder, repeat: i.repeat, brandId: i.brandId || null, date: i.date || null, priority: i.priority };
    if (!i.ideaIds || !i.ideaIds.length) return [{ ...base, title: i.title }];
    // Bu arada silinen fikir atlanır; hiçbiri kalmadıysa görev yazıldığı gibi eklenir
    const picked = i.ideaIds.map(id => ({ ...base, idea: db.prepare('SELECT title FROM ideas WHERE id = ? AND brand_id = ?').get(id, i.brandId) })).filter(r => r.idea);
    return !picked.length ? [{ ...base, title: i.title }] : picked.map(({ idea, ...r }) => ({ ...r, title: `Prompt hazırla: ${idea.title}`.slice(0, 200), description: `Kayıtlı fikir: ${idea.title}` }));
  });

  // Bitirilen görev hâlâ açık bir görevi bekliyorsa ya da taşınınca sıra tersine dönüyorsa söylenir; engellenmez
  const waitWarn = (t, picked) => { const left = t.after.filter(a => !a.done && !picked.some(p => p.id === a.id)); return left.length ? `Beklediği görev açık: ${listText(left.map(a => a.title))}` : ''; };
  function orderWarn(t, date, open, picked) {
    const at = x => (picked.some(p => p.id === x.id) ? date : x.dueDate);
    const later = t.after.map(a => open.get(a.id)).filter(a => a && at(a) && at(a) > date); if (later.length) return `Beklediği görev daha geç: ${listText(later.map(a => a.title))}`;
    const early = [...open.values()].filter(x => x.after.some(a => a.id === t.id) && at(x) && at(x) < date); return early.length ? `Bunu bekleyen görev daha erken: ${listText(early.map(a => a.title))}` : '';
  }
  function taskState(s, today, map) {
    if (s.guess) return { question: { id: 'marka', kind: 'one', text: `${quote(s.guess.text)} adlı bir marka yok. Hangi markayı kastettin?`, detail: '', options: [...brandOptions(map, s.guess.ids), { id: '', label: 'Bütün görevlerde ara' }] } };
    const moving = s.intent === 'tasi';
    let tasks = openTasks(s.scope);
    let ids = s.taskIds;
    if (!ids) {
      let found = s.targets.map(t => match(t, tasks, today));
      // Marka sayfasında yazıldı ama görev o markada değil: bütün görevlerde aranır
      if (s.fromPage && found.every(f => !f.ids.length && !f.set)) { tasks = openTasks(null); found = s.targets.map(t => match(t, tasks, today)); }
      const all = [...new Set(found.flatMap(f => f.ids))];
      if (!tasks.length || (found.every(f => f.set) && !all.length)) return { problem: !tasks.length ? 'Açık görev yok.' : moving ? 'Taşınacak görev bulunamadı.' : 'Bu tarife uyan açık görev yok.' };
      if (!found.every(f => f.sure)) {
        const list = [...tasks].sort((a, b) => all.includes(b.id) - all.includes(a.id)).slice(0, LIST);
        return { question: { id: 'gorev', kind: 'many', min: 1, max: list.length, text: moving ? 'Hangi görevin tarihi değişsin?' : 'Hangi görev bitti?', detail: all.length ? 'Birden çok görev uyabilir; en yakınlar üstte.' : 'Bu tarife uyan bir görev bulamadım.',
          options: list.map(t => ({ id: t.id, label: t.title, detail: [t.brandName, dayText(t.dueDate, today)].filter(Boolean).join(' · ') })) } };
      }
      ids = all;
    }
    const open = new Map(workspace.listTasks({ open: true }).map(t => [t.id, t]));
    const live = ids.map(id => open.get(id)).filter(Boolean);
    if (!live.length) return { problem: 'Seçilen görev artık açık değil.' };
    if (moving) {
      if (s.dateChoices) return { question: dateQuestion('Bugün mü, haftaya mı?', '', s.dateChoices, today) };
      if (!s.date) return { question: dateQuestion('Hangi güne alınsın?', live.length === 1 ? live[0].title : `${live.length} görev`, null, today) };
      if (s.date < today) return { question: dateQuestion('Yazılan tarih geçmiş. Hangi gün olsun?', live.length === 1 ? live[0].title : `${live.length} görev`, null, today) };
    }
    const rows = (moving ? live.filter(t => t.dueDate !== s.date) : live);
    if (!rows.length) return { problem: `Görevlerin tarihi zaten ${dayText(s.date, today)}.` };
    const gone = ids.length - live.length;
    return { preview: { title: moving ? `${rows.length} görevin tarihi ${dayText(s.date, today)} olacak` : `${rows.length} görev tamamlandı olacak`, apply: moving ? 'Tarihi değiştir' : 'Tamamlandı yap', editable: false,
      rows: rows.map(t => ({ taskId: t.id, title: t.title, brandId: t.brandId || null, brandName: t.brandName, date: t.dueDate,
        detail: [t.brandName || 'Markasız', moving ? `${dayText(t.dueDate, today)} → ${dayText(s.date, today)}` : dayText(t.dueDate, today)].join(' · '), warn: moving ? orderWarn(t, s.date, open, live) : waitWarn(t, live) })),
      notes: [moving && 'Yalnız görevler taşınır; takvimdeki içeriklerin tarihi değişmez.', gone && `${gone} görev bu arada kapandığı için listede yok.`].filter(Boolean) } };
  }

  // Önizleme değiştiyse eski onay geçmez: onay, görülen satırların özetine bağlıdır
  const tokenOf = (preview, date) => createHash('sha256').update(JSON.stringify([preview.rows.map(r => [r.taskId, r.title, r.brandId, r.date, r.priority, r.waits]), date || null])).digest('hex').slice(0, 24);
  function view(r, today, map = names()) {
    const slots = parseJson(r.slots, {});
    const out = { id: r.id, text: r.text, brandId: r.brand_id, brandName: r.brand_id && map.has(r.brand_id) ? map.get(r.brand_id).name : null, status: r.status, createdAt: r.created_at };
    if (r.status !== 'acik') return { ...out, summary: r.summary, doneAt: r.done_at, canUndo: r.status === 'bitti', ready: parseJson(r.result, {}).ready || [] };
    const s = state(slots, today);
    if (s.preview) s.preview.token = tokenOf(s.preview, slots.date);
    return { ...out, ...s };
  }

  // --- Yalnız okuyan cevaplar (kaydedilmez, hiçbir şey değiştirmez) ---
  const taskItem = (t, today) => ({ title: t.title, detail: [t.brandName, t.dueDate && (isTaskLate(t, today) ? `gecikti, ${dayText(t.dueDate, today)}` : dayText(t.dueDate, today)), t.waiting && waitText(t), t.done && 'tamamlandı'].filter(Boolean).join(' · '), href: '#/gorevler', late: isTaskLate(t, today) });
  const listReply = (title, all, map, href, empty) => ({ kind: 'liste', title: all.length ? `${title}: ${all.length}` : empty, items: all.slice(0, LIST).map(map), more: Math.max(0, all.length - LIST), href });

  function answerList(p, ctx, today, tz) {
    const map = names();
    const scope = p.all ? null : p.brandIds.length ? p.brandIds : ctx ? [ctx] : null;
    const where = scope ? `${scope.map(id => map.get(id).name).join(', ')}: ` : '';
    const inScope = id => !scope || scope.includes(id);
    const range = p.week ? [p.week, addDays(p.week, 7)] : p.date ? [p.date, addDays(p.date, 1)] : null;
    if (p.list === 'bitenler') {
      const [from, to] = range || [today, addDays(today, 1)];
      const rows = events(startOf(from, tz), startOf(to, tz), scope);
      return listReply(`${where}Tamamlanan işlem`, rows, e => ({ title: e.summary, detail: e.brandName || '', href: e.brandId ? `#/m/${e.brandId}/takvim` : '#/gorevler' }), null, `${where}Bu aralıkta tamamlanan işlem yok.`);
    }
    if (p.list === 'denetim') {
      const rows = scope ? scope.flatMap(id => insights.list({ brandId: id })) : insights.list();
      return listReply(`${where}Denetim bulgusu`, rows, i => ({ title: i.title, detail: `${i.brandName} · ${i.text}`, href: i.action && i.action.href, level: LEVEL[i.priority] }), null, `${where}Denetimde bulgu yok.`);
    }
    if (p.list === 'onay' || p.list === 'icerikler') {
      const one = scope && scope.length === 1 ? { brandId: scope[0] } : {};
      const span = range ? { from: startOf(range[0], tz), to: startOf(range[1], tz) } : {};
      const rows = workspace.listContents({ ...one, ...span, ...(p.list === 'onay' ? { status: 'onay' } : { open: true }), ...(p.type ? { type: p.type } : {}), ...(p.platform ? { platform: p.platform } : {}) }).filter(c => inScope(c.brandId)).reverse();
      const what = [p.platform && PLATFORMS[p.platform], p.type && CONTENT_TYPES[p.type]].filter(Boolean).join(' ');
      return listReply(`${where}${p.list === 'onay' ? 'Onay bekleyen içerik' : `Üretimi süren ${what ? `${what} içeriği` : 'içerik'}`}`, rows,
        c => ({ title: c.title, detail: [c.brandName, c.statusLabel, c.scheduledAt && dayText(localDay(c.scheduledAt, tz), today)].filter(Boolean).join(' · '), href: `#/m/${c.brandId}/takvim` }), null, `${where}Bu tarife uyan içerik yok.`);
    }
    const tasks = openTasks(scope).filter(t => (p.list === 'geciken' ? isTaskLate(t, today) : !range || (t.dueDate && t.dueDate >= range[0] && t.dueDate < range[1])));
    return listReply(`${where}${p.list === 'geciken' ? 'Geciken görev' : 'Açık görev'}`, tasks, t => taskItem(t, today), '#/gorevler', `${where}${p.list === 'geciken' ? 'Geciken görev yok.' : 'Bu tarife uyan açık görev yok.'}`);
  }

  // Ekrandaki sıra: her görevin altında onu bekleyenler. no yalnız sırası gelmiş görevlerde; up ve down aynı günün komşularıdır
  function inOrder(tasks) {
    const here = new Set(tasks.map(t => t.id)); const parent = t => t.waiting && t.after.filter(a => !a.done && here.has(a.id)).at(-1);
    const kids = new Map(); const out = []; let no = 0;
    tasks.forEach(t => { const p = parent(t); if (p) kids.set(p.id, [...(kids.get(p.id) || []), t]); });
    const put = (t, depth) => { out.push({ t, depth, no: t.waiting ? null : ++no }); (kids.get(t.id) || []).forEach(k => put(k, depth + 1)); };
    const free = tasks.filter(t => !t.waiting); free.forEach(t => put(t, 0));
    tasks.filter(t => t.waiting && !parent(t)).forEach(t => put(t, 0));
    const at = new Map(out.map(x => [x.t, x]));
    free.forEach((t, i) => { const row = at.get(t); const near = n => (free[n] && free[n].dueDate === t.dueDate ? free[n].id : null); row.up = near(i - 1); row.down = near(i + 1); });
    return out;
  }

  const startOf = (day, tz) => new Date(Date.parse(`${day}T00:00:00Z`) - tz * 60000).toISOString();
  const localDay = (iso, tz) => new Date(Date.parse(iso) + tz * 60000).toISOString().slice(0, 10);
  const inBrands = (col, scope) => (scope ? ` AND ${col} IN (${scope.map(() => '?').join(',')})` : '');
  const events = (from, to, scope) => db.prepare(`SELECT a.id, a.type, a.summary, a.created_at AS at, a.brand_id AS brandId, b.name AS brandName FROM activity a LEFT JOIN brands b ON b.id = a.brand_id
    WHERE a.owner_id = ? AND a.created_at >= ? AND a.created_at < ? AND a.type IN (${DONE_EVENTS.map(() => '?').join(',')})${inBrands('a.brand_id', scope)} ORDER BY a.created_at DESC, a.rowid DESC LIMIT 200`).all(ownerId, from, to, ...DONE_EVENTS, ...(scope || [])).map(r => ({ ...r }));
  const LEVEL = { yuksek: 'uyari', orta: 'oneri', dusuk: 'bilgi' };

  // Bugün tamamlananlar: komutla yapılanlar tek satırda (geri alınabilir), elle yapılanlar kendi kayıtlarından
  function history(today, tz, scope) {
    const from = startOf(today, tz); const to = startOf(addDays(today, 1), tz);
    const map = names();
    const cmds = db.prepare("SELECT * FROM coordinator_commands WHERE owner_id = ? AND done_at >= ? AND done_at < ? ORDER BY done_at DESC LIMIT 100").all(ownerId, from, to);
    const mine = new Set(cmds.flatMap(c => parseJson(c.result, {}).events || []));
    const rows = cmds.filter(c => !scope || (parseJson(c.result, {}).brandIds || []).some(id => scope.includes(id)))
      .map(c => ({ kind: 'komut', id: c.id, title: c.summary, detail: c.text.length > 120 ? `${c.text.slice(0, 119).trim()}…` : c.text, at: c.done_at, undone: c.status === 'geri_alindi', canUndo: c.status === 'bitti' && (parseJson(c.result, {}).changes || []).length > 0, brandNames: (parseJson(c.result, {}).brandIds || []).map(id => (map.get(id) || {}).name).filter(Boolean) }));
    return [...rows, ...events(from, to, scope).filter(e => !mine.has(e.id)).map(e => ({ kind: 'kayit', id: e.id, title: e.summary, detail: e.brandName || '', at: e.at }))]
      .sort((a, b) => b.at.localeCompare(a.at)).slice(0, TASKS);
  }

  const checkTz = tz => { const n = Math.round(Number(tz || 0)); if (!(Math.abs(n) <= 900)) throw badRequest('Saat dilimi geçersiz.'); return n; };

  // Tanınmayan cümle, kullanıcı isterse olduğu gibi tek görev olur
  function taskOf(raw, known) {
    const p = parseCommand(raw, known);
    return { ...p, intent: 'ekle', items: p.items || [{ ...(p.item || { brandIds: p.brandIds || [], all: false, guess: null, date: null, dateChoices: null, priority: null }), key: 0, after: [], title: (p.item && p.item.title) || raw.slice(0, 200), ideas: 0 }] };
  }
  // Düzenlenen satır yalnız kendinden önceki satırları bekleyebilir; böylece halka oluşmaz
  const cleanAfter = (v, n) => { const a = v == null ? [] : v; if (!Array.isArray(a) || a.some(x => !Number.isInteger(x) || x < 0 || x >= n)) throw badRequest('Beklenen görev geçersiz.'); return [...new Set(a)]; };

  const closing = createDayClose({ db, ownerId, brands, workspace, trash, openTasks, startOf, localDay, dayText });
  const eventMark = () => db.prepare('SELECT COALESCE(MAX(rowid), 0) AS n FROM activity').get().n;
  const eventsAfter = mark => db.prepare('SELECT id FROM activity WHERE rowid > ? AND owner_id = ?').all(mark, ownerId).map(a => a.id);

  const service = {
    examples: EXAMPLES,

    // Günü kapatma: özet yalnız okur; close seçimleri uygular ve geri alınabilen tek komut olarak geçmişe yazar
    daySummary: ({ day: d, tz = 0 } = {}) => closing.summary(dayOf(d), checkTz(tz)),
    closeDay({ day: d, tz = 0, token, choices } = {}) {
      const today = dayOf(d); const offset = checkTz(tz); const id = newId(); let out;
      transaction(db, () => {
        const mark = eventMark(); out = closing.apply(today, offset, { token, choices }); const t = now();
        db.prepare("INSERT INTO coordinator_commands (id, owner_id, brand_id, text, status, slots, result, summary, created_at, updated_at, done_at) VALUES (?, ?, NULL, 'Günü kapat', 'bitti', '{}', ?, ?, ?, ?, ?)")
          .run(id, ownerId, JSON.stringify({ intent: 'gun', changes: out.changes, ready: out.ready, events: eventsAfter(mark), brandIds: [...new Set(out.changes.map(c => c.brandId).filter(Boolean))] }), out.summary, t, t, t);
      });
      return { id, summary: out.summary, ready: out.ready, canUndo: out.changes.length > 0 };
    },

    overview({ brandId = '', day, tz = 0, audit = false, skip = [], log = false } = {}) {
      const today = dayOf(day); const offset = checkTz(tz);
      const scope = brandId ? [brands.get(brandId).id] : null;
      const map = names();
      const touches = c => !scope || c.brandId === scope[0] || JSON.stringify([c.preview, c.slotBrands]).includes(scope[0]);
      const commands = db.prepare("SELECT * FROM coordinator_commands WHERE owner_id = ? AND status = 'acik' ORDER BY created_at DESC, rowid DESC").all(ownerId)
        .map(r => ({ ...view(r, today, map), slotBrands: brandsIn(parseJson(r.slots, {})) })).filter(touches).map(({ slotBrands, ...c }) => c);
      const tasks = openTasks(scope);
      const out = {
        day: today, commands, taskCount: tasks.length, lateCount: tasks.filter(t => isTaskLate(t, today)).length, todayCount: tasks.filter(t => t.dueDate === today).length,
        waitCount: tasks.filter(t => t.waiting).length,
        tasks: inOrder(tasks).slice(0, TASKS).map(({ t, depth, no, up = null, down = null }) => ({ no, depth: Math.min(depth, 3), up, down, waiting: t.waiting, waits: t.waiting ? waitText(t) : '', id: t.id, title: t.title, brandId: t.brandId, brandName: t.brandName, brandColor: t.brandColor, dueDate: t.dueDate, priority: t.priority, status: t.status, late: isTaskLate(t, today), when: t.dueDate ? dayText(t.dueDate, today) : '' }))
      };
      if (audit) {
        const list = insights.list(scope ? { brandId: scope[0] } : {}).filter(i => !skip.includes(i.kind));
        const n = k => list.filter(i => i.priority === k).length;
        out.audit = { uyari: n('yuksek'), oneri: n('orta'), bilgi: n('dusuk'), items: list.slice(0, LIST).map(i => ({ level: LEVEL[i.priority], title: i.title, text: i.text, brandName: i.brandName, action: i.action, kind: i.kind, date: i.date, contentIds: i.contentIds || [] })) };
      }
      if (log) out.history = history(today, offset, scope);
      return out;
    },

    // asTask: tanınmayan cümle, kullanıcı isterse olduğu gibi görev olur
    // plan: "Haftalık plan yapıştır" kutusundan geldi; değilse satırlardan anlaşılır
    command({ text: input, brandId = '', day, tz = 0, asTask = false, plan = false } = {}) {
      const today = dayOf(day); const offset = checkTz(tz);
      const raw = text(input, { field: 'Komut', max: MAX_TEXT, required: true });
      const ctx = brandId ? brands.get(brandId).id : null;
      const known = { brands: brands.list(), today };
      const read = asTask || plan ? null : parseCommand(raw, known);
      // Bağlantı listesi görev planı sanılmasın
      const p = asTask ? taskOf(raw, known) : plan || (read.intent !== 'kaynak' && looksLikePlan(raw, today)) ? parsePlan(raw, known) : read;
      if (p.plan && !p.items.length) return { reply: { kind: 'bilgi', text: p.plan.done.length ? 'Bu planda yapılacak iş kalmamış; bütün satırlar yapılmış görünüyor.' : 'Bu metinde görev bulamadım. Her işi ayrı satıra, gün adını da başlık olarak yaz.' } };
      if (p.intent === 'liste') {
        if (p.guess) return { reply: { kind: 'bilgi', text: `${quote(p.guess.text)} adlı bir marka yok. ${p.guess.ids.map(id => brands.get(id).name).join(' ya da ')} mı demek istedin?` } };
        return { reply: answerList(p, ctx, today, offset) };
      }
      if (p.intent === 'kaynak') {
        const ids = p.brandIds.length ? p.brandIds : p.guess ? p.guess.ids : ctx ? [ctx] : known.brands.length === 1 ? [known.brands[0].id] : [];
        const one = ids.length === 1 && !(p.guess && !p.brandIds.length);
        const b = one ? brands.get(ids[0]) : null;
        return { reply: { kind: 'bilgi', asTask: !p.links,
          text: b ? (p.links ? `${p.links} bağlantı buldum. ${b.name} kaynaklarında aç; ekleyince tekrarlar ayrılır, başlık ve tarih sayfadan okunur.` : `${b.name} kaynaklarını kendi sayfasında kontrol edebilirsin.`)
            : 'Bu kaynaklar hangi marka için?',
          ...(p.links ? { links: raw } : {}),
          ...(b ? { link: { label: 'Kaynaklarda aç', href: `#/m/${b.id}/kaynaklar` } } : { choices: (ids.length ? ids.map(id => brands.get(id)) : known.brands).slice(0, 12).map(x => ({ label: x.name, href: `#/m/${x.id}/kaynaklar` })) }) } };
      }
      if (p.intent === 'karisik') return { reply: { kind: 'bilgi', text: 'Bu cümlede hem yeni iş hem biten ya da taşınan iş var. Yanlış anlamamak için ikisini ayrı ayrı yaz.' } };
      if (p.intent === 'gun_sonu') return { reply: { kind: 'bilgi', text: 'Günü kapatma ekranında her açık iş için ne olacağını sen seçersin.', dayClose: true } };
      if (p.intent === 'yapamam') {
        const c = CANNOT[p.what]; const b = p.brandIds[0] || ctx;
        return { reply: { kind: 'bilgi', text: c.text, link: c.calendar ? { label: 'Takvimi aç', href: b ? `#/m/${b}/takvim` : '#/koordinator' } : c.link, asTask: !c.noTask } };
      }
      if (p.intent === 'bilinmiyor') return { reply: { kind: 'bilgi', unknown: true, text: 'Bunu anlayamadım. Yapay zekâya da göndermedim.', examples: EXAMPLES, asTask: true } };

      const slots = start(p, ctx);
      const first = state(slots, today);
      if (first.problem) return { reply: { kind: 'bilgi', text: first.problem } };
      // Aynı komut iki kez gönderilirse ikinci kayıt açılmaz
      const twin = db.prepare("SELECT * FROM coordinator_commands WHERE owner_id = ? AND status = 'acik' AND text = ? AND brand_id IS ? AND created_at >= ?").get(ownerId, raw, ctx, new Date(Date.now() - 60000).toISOString());
      if (twin) return { command: view(twin, today) };
      if (db.prepare("SELECT COUNT(*) AS n FROM coordinator_commands WHERE owner_id = ? AND status = 'acik'").get(ownerId).n >= MAX_OPEN) throw badRequest('Yarım kalan çok komut var. Önce birkaçını tamamla ya da vazgeç.');
      const id = newId(); const t = now();
      db.prepare('INSERT INTO coordinator_commands (id, owner_id, brand_id, text, slots, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, ownerId, ctx, raw, JSON.stringify(slots), t, t);
      return { command: view(row(id), today) };
    },

    answer(id, { question, value, day } = {}) {
      const today = dayOf(day); const r = openRow(id); const s = parseJson(r.slots, {});
      const q = state(s, today).question;
      if (!q || q.id !== question) throw new HttpError(409, 'QUESTION_CHANGED', 'Bu soru artık geçerli değil; güncel hâli gösteriliyor.');
      const known = new Set(q.options.map(o => o.id));
      if (q.kind === 'one' && !known.has(String(value ?? '\0'))) throw badRequest('Seçenek geçersiz.');
      if (q.kind === 'date' && (!realDay(value) || value < today)) throw badRequest('Bugün ya da sonrası için bir gün seç.');
      let picked = [];
      if (q.kind === 'many') {
        picked = [...new Set(Array.isArray(value) ? value.map(String) : [])];
        const skipped = q.skip && !picked.length;
        if (!skipped && (picked.some(v => !known.has(v)) || picked.length < q.min || picked.length > q.max)) throw badRequest(q.min === q.max ? `${q.min} seçim yap.` : 'En az bir seçim yap.');
      }
      if (s.intent === 'ekle') {
        // Silinmiş markaya bağlı satır da yeniden sorulur
        const map = names(); s.items.forEach(i => { if (i.brandId && !map.has(i.brandId)) { i.ask = true; i.guess = null; delete i.brandId; } });
        if (q.id === 'hafta') s.items.filter(i => i.wd != null).forEach(i => { i.date = addDays(value, i.wd); i.wd = null; });
        else if (q.id === 'marka') { const g = (s.items.find(i => i.ask).guess || {}).text; s.items.filter(i => i.ask && (i.guess || {}).text === g).forEach(i => { delete i.ask; delete i.guess; i.brandId = value || null; }); }
        else if (q.id === 'her_marka') s.items = s.items.flatMap(({ all, ...i }) => (!all ? [i] : value === 'tek' ? [{ ...i, brandId: null }] : [...map.keys()].map(b => ({ ...i, brandId: b }))));
        else if (q.id === 'tarih') {
          const by = s.items.some(i => i.dateChoices) ? i => i.dateChoices : i => i.date && i.date < today;
          s.items.filter(by).forEach(i => { i.date = value; i.dateChoices = null; });
        } else s.items[Number(q.id.split(':')[1])].ideaIds = picked;
      } else if (q.id === 'marka') { s.guess = null; s.scope = value ? [value] : null; }
      else if (q.id === 'tarih') { s.date = value; s.dateChoices = null; }
      else s.taskIds = picked;
      save(r, s);
      return { command: view(row(id), today) };
    },

    // Eklenecek görevler onaydan önce düzeltilebilir
    edit(id, { items, day } = {}) {
      const today = dayOf(day); const r = openRow(id); const s = parseJson(r.slots, {});
      const p = state(s, today).preview;
      if (!p || !p.editable) throw badRequest('Bu komutun önizlemesi düzenlenemez.');
      if (!Array.isArray(items) || !items.length || items.length > MAX_ITEMS) throw badRequest('En az bir görev kalmalı.');
      s.items = items.map((i, n) => ({
        key: n, after: cleanAfter(i && i.after, n),
        title: text(i && i.title, { field: 'Görev', max: 200, required: true }), brandId: i.brandId ? brands.get(i.brandId).id : null,
        date: i.date ? dayOf(i.date) : null, dateChoices: null, priority: oneOf(i.priority || 'orta', Object.keys(TASK_PRIORITIES), 'Öncelik'), ideas: 0
      }));
      if (s.items.some(i => i.date && i.date < today)) throw badRequest('Bugün ya da sonrası için bir gün seç.');
      save(r, s);
      return { command: view(row(id), today) };
    },

    apply(id, { token, day } = {}) {
      const today = dayOf(day); const r = openRow(id); const s = parseJson(r.slots, {});
      const { preview: p } = state(s, today);
      if (!p || tokenOf(p, s.date) !== token) throw new HttpError(409, 'PREVIEW_CHANGED', 'Önizleme bu arada değişti. Güncel hâline bakıp yeniden onayla.');
      transaction(db, () => {
        const mark = eventMark();
        let changes; let summary; let ready = [];
        if (s.intent === 'ekle') {
          // Aynı günde son eklenen üstte görünür; önizlemedeki sıra korunsun diye sondan başlanır, bağlar en son kurulur
          const rows = rowsOf(s, s.items); const fresh = rows.filter(x => !x.existsId);
          changes = [...fresh].reverse().map(x => { const t = workspace.createTask({ title: x.title, description: x.description || '', brandId: x.brandId, dueDate: x.date, priority: x.priority }); x.id = t.id; return { id: t.id, brandId: t.brandId, updatedAt: t.updatedAt }; }).reverse();
          fresh.filter(x => x.after.length).forEach(x => workspace.linkTask(x.id, x.after.map(a => a.id || a.existsId)));
          summary = `${changes.length} görev eklendi`;
        } else {
          const old = new Map(workspace.listTasks({ open: true }).map(t => [t.id, t]));
          changes = p.rows.map(x => {
            const was = old.get(x.taskId);
            const t = workspace.updateTask(x.taskId, s.intent === 'tasi' ? { dueDate: s.date } : { status: 'tamamlandi' });
            return { id: t.id, brandId: t.brandId, dueDate: was.dueDate, status: was.status, completedAt: t.completedAt };
          });
          if (s.intent === 'bitir') ready = [...new Map(changes.flatMap(c => workspace.readyAfter(c.id)).map(x => [x.id, x.title])).values()];
          summary = s.intent === 'tasi' ? `${changes.length} görevin tarihi ${LONG.format(new Date(`${s.date}T00:00:00Z`))} oldu` : `${changes.length} görev tamamlandı`;
        }
        const logged = eventsAfter(mark);
        const t = now();
        db.prepare("UPDATE coordinator_commands SET status = 'bitti', summary = ?, result = ?, updated_at = ?, done_at = ? WHERE id = ?")
          .run(summary, JSON.stringify({ intent: s.intent, date: s.date || null, changes, ready, events: logged, brandIds: [...new Set(changes.map(c => c.brandId).filter(Boolean))] }), t, t, r.id);
      });
      return { command: view(row(id), today) };
    },

    // Yalnız komuttan sonra elle değişmemiş görevler geri alınır; değişenlere dokunulmaz ve sayısı söylenir
    undo(id) {
      const r = row(id);
      if (r.status !== 'bitti') throw new HttpError(409, 'COMMAND_CLOSED', 'Bu komut geri alınamaz.');
      const res = parseJson(r.result, {});
      let undone = 0;
      transaction(db, () => {
        const get = db.prepare('SELECT * FROM tasks WHERE id = ? AND owner_id = ?');
        // Silinenler son silinenden başlayarak döner: birbirini bekleyen iki görevin bağı da kurulur
        for (const c of res.intent === 'gun' ? [...res.changes].reverse() : res.changes) {
          const t = get.get(c.id, ownerId);
          if (res.intent === 'gun') { if (closing.revert(c, t)) undone++; continue; }
          if (!t) continue;
          if (res.intent === 'ekle') { if (t.updated_at !== c.updatedAt) continue; trash.capture('task', t.id, () => workspace.deleteTask(t.id)); }
          else if (res.intent === 'tasi') { if (t.due_date !== res.date) continue; workspace.updateTask(t.id, { dueDate: c.dueDate }); }
          else { if (t.status !== 'tamamlandi' || t.completed_at !== c.completedAt) continue; workspace.updateTask(t.id, { status: c.status }); }
          undone++;
        }
        if (undone) db.prepare("UPDATE coordinator_commands SET status = 'geri_alindi', summary = ?, updated_at = ? WHERE id = ?").run(`${r.summary} (geri alındı${undone < res.changes.length ? `: ${undone}/${res.changes.length}` : ''})`, now(), r.id);
      });
      if (!undone) throw new HttpError(409, 'NOTHING_TO_UNDO', 'Görevler bu komuttan sonra değişmiş ya da silinmiş; geri alınacak bir şey kalmadı.');
      return { undone, kept: res.changes.length - undone };
    },

    cancel(id) { db.prepare('DELETE FROM coordinator_commands WHERE id = ?').run(openRow(id).id); }
  };
  const brandsIn = s => (s.items ? s.items.map(i => i.brandId) : s.scope || []).filter(Boolean);
  return service;
}
