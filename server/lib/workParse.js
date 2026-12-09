// İş listesi yapıştırma ayrıştırıcısı (yapay zekâ kullanmaz, kural tabanlı).
// Kabul ettiği biçimler:
//  - Word / Google Docs tablosundan kopyalanan satırlar (hücreler sekmeyle ayrılır): "#  Sorun  Yapılacak  Kim"
//  - Markdown tablosu: "| 1 | Sorun | Yapılacak | Kim |"
//  - Grup başlıkları: "🔴 1. Kritik — önce bunlar", "🟠 2. Önemli", "🟡 Küçük düzeltmeler", "🔵 İçerik ve güven", "⚙️ Panel ve ölçüm"
//  - Numaralı ya da madde işaretli liste (toplantı gündemi): "1. Başlık — açıklama" ve altındaki "* alt madde" satırları nota gider
// Tanınmayan düz yazı (ör. tablodan sonra gelen açıklama bölümü) "ek metin" olarak ayrı döner; kullanıcı isterse listenin notuna eklenir.

export const WORK_GROUPS = ['kritik', 'onemli', 'kucuk', 'surekli', 'panel', 'genel'];
export const WORK_ROLES = ['gelistirici', 'cloudflare', 'pazarlama', 'icerik'];
export const WORK_STATUSES = ['yapilacak', 'devam', 'tamamlandi'];

const ROLE_MARKS = [
  { role: 'gelistirici', emoji: /\u{1F6E0}️?/gu, word: /geli[şs]tirici|yaz[ıi]l[ıi]mc[ıi]/i },
  { role: 'cloudflare', emoji: /☁️?/gu, word: /cloudflare|alan ad[ıi]/i },
  { role: 'pazarlama', emoji: /\u{1F464}️?/gu, word: /pazarlama/i },
  { role: 'icerik', emoji: /✍️?/gu, word: /i[çc]erik|hukuk[çc]u/i }
];

const GROUP_EMOJI = [
  ['kritik', /\u{1F534}/u], ['onemli', /\u{1F7E0}/u], ['kucuk', /\u{1F7E1}/u], ['surekli', /\u{1F535}/u], ['panel', /⚙/u]
];
const GROUP_WORDS = [
  ['kritik', /kritik|acil/i], ['onemli', /[öo]nemli/i], ['kucuk', /k[üu][çc][üu]k/i],
  ['surekli', /s[üu]rekli|i[çc]erik ve g[üu]ven/i], ['panel', /panel|[öo]l[çc][üu]m/i]
];
// Satır başındaki emoji ya da sembol (bayrak, renkli daire, dişli vb.)
const LEAD_SYMBOL = /^[\p{Extended_Pictographic}☀-➿\u{1F300}-\u{1FAFF}]/u;

const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const clean = s => String(s || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

// "Kim" hücresinden roller ve kişi adı: "☁️ 🛠" → [cloudflare, gelistirici]; "👤 Fatih" → [pazarlama] + "Fatih"
export function parseOwner(cell) {
  let rest = String(cell || '');
  const roles = [];
  for (const m of ROLE_MARKS) {
    if (rest.match(m.emoji)) { roles.push(m.role); rest = rest.replace(m.emoji, ' '); }
  }
  let person = clean(rest.replace(/[\p{Extended_Pictographic}️‍]/gu, ' ').replace(/[·,;/+]+/g, ' '));
  // Rol adı yazıyla verilmişse (ör. "Geliştirici") rol olur, kişi adı sayılmaz
  for (const m of ROLE_MARKS) {
    if (m.word.test(person)) { if (!roles.includes(m.role)) roles.push(m.role); person = clean(person.replace(m.word, ' ').replace(/\b(ad[ıi]|y[öo]neticisi|siz)\b/gi, ' ')); }
  }
  return { roles: WORK_ROLES.filter(r => roles.includes(r)), person: clip(person.replace(/^[\s\-–—/()]+|[\s\-–—/()]+$/g, ''), 80) };
}

function groupOf(line) {
  for (const [g, re] of GROUP_EMOJI) if (re.test(line)) return g;
  for (const [g, re] of GROUP_WORDS) if (re.test(line)) return g;
  return null;
}

// Grup başlığı: emojiyle başlayan kısa satır ya da "2. Önemli" gibi yalnız grup adı olan kısa satır
function headingGroup(line) {
  if (line.includes('\t') || line.length > 90) return undefined;
  if (LEAD_SYMBOL.test(line)) return groupOf(line) || 'genel';
  const bare = line.replace(/^\d+[.)]\s*/, '');
  if (bare.length <= 40 && /^(kritik|[öo]nemli|k[üu][çc][üu]k|s[üu]rekli|i[çc]erik ve g[üu]ven|panel)/i.test(bare)) return groupOf(bare);
  return undefined;
}

function cellsOf(line) {
  if (line.includes('\t')) return line.split('\t').map(clean);
  const t = line.trim();
  if (t.startsWith('|') && t.endsWith('|') && t.length > 2) return t.slice(1, -1).split('|').map(clean);
  return null;
}

const isRoleCell = c => c !== '' && clean(c.replace(/[\u{1F6E0}☁\u{1F464}✍️\s]/gu, '')) === '';

// Başlık satırından sütun eşlemesi: { problem, action, owner } sütun sıraları
function headerMap(cells) {
  const low = cells.map(c => c.toLocaleLowerCase('tr'));
  const find = re => low.findIndex(c => re.test(c));
  return { problem: find(/^sorun|^problem|^konu/), action: find(/yap[ıi]lacak|^[çc][öo]z[üu]m|^i[şs]$|^g[öo]rev/), owner: find(/^kim|sorumlu|rol/) };
}

const isHeaderRow = cells => cells.some(c => /^(#|no|sorun|yap[ıi]lacak|kim|sorumlu)$/i.test(c)) && !cells.some(c => c.length > 40);

export function parseWorkText(input) {
  const lines = String(input || '').replace(/\r\n?/g, '\n').split('\n');
  const items = [];
  const extras = [];
  let title = '';
  let group = 'genel';
  let map = null;            // aktif tablonun sütun eşlemesi
  let prose = false;         // tanınmayan bir başlığın altındaysak düz satırlar ek metne gider
  let lastListItem = null;   // numaralı maddenin alt maddeleri buna not olarak eklenir

  for (const raw of lines) {
    if (!raw.trim()) { continue; }
    const line = raw.replace(/\s+$/, '');
    const trimmed = clean(line);

    // Markdown tablo ayırıcı satırı
    if (/^\|?\s*:?-{3,}/.test(trimmed)) continue;

    const cells = cellsOf(line);
    if (cells && cells.filter(Boolean).length >= 2) {
      if (isHeaderRow(cells)) { map = headerMap(cells); prose = false; lastListItem = null; continue; }
      const c = cells.slice();
      if (/^\d+[.)]?$/.test(c[0] || '')) c.shift();
      let problem = '';
      let action = '';
      let owner = '';
      if (map) {
        // Başlıkta "#" sütunu varsa eşleme bir kaydırılır (numara sütununu yukarıda attık)
        const shift = cells.length > c.length ? 1 : 0;
        const at = i => (i >= 0 ? clean(c[i - shift] || '') : '');
        problem = at(map.problem); action = at(map.action); owner = at(map.owner);
      } else if (c.length >= 3) {
        [problem, action, owner] = c;
      } else if (c.length === 2) {
        if (isRoleCell(c[1])) [action, owner] = c; else [problem, action] = c;
      } else {
        action = c[0] || '';
      }
      if (!action && problem) { action = problem; problem = ''; }
      if (!action) continue;
      const o = parseOwner(owner);
      items.push({ grp: group, problem: clip(problem, 1200), action: clip(action, 2000), roles: o.roles, person: o.person, note: '' });
      prose = false; lastListItem = null;
      continue;
    }

    const hg = headingGroup(trimmed);
    if (hg !== undefined) {
      group = hg; map = null; lastListItem = null;
      prose = hg === 'genel';
      if (prose) extras.push(trimmed);
      continue;
    }

    // Alt madde: girintili ya da "*", "-", "•" ile başlayan satır → bir önceki numaralı maddenin notu
    const sub = line.match(/^\s*[*\-•◦▪]\s+(.+)/) || (lastListItem && line.match(/^\s{2,}(\S.*)/));
    if (sub && lastListItem && !prose) {
      lastListItem.note = clip((lastListItem.note ? lastListItem.note + '\n' : '') + '• ' + clean(sub[1]), 2000);
      continue;
    }

    const num = line.match(/^\s*(\d+)[.)]\s+(.+)/);
    if (num && !prose) {
      const textPart = clean(num[2]);
      const roleHit = parseOwner(textPart.match(/\(([^)]{2,40})\)\s*(?:—|-|$)/)?.[1] || '');
      const person = /^[\p{L} ]{2,30}$/u.test(roleHit.person) ? roleHit.person : '';
      lastListItem = { grp: group, problem: '', action: clip(textPart, 2000), roles: roleHit.roles, person, note: '' };
      items.push(lastListItem);
      continue;
    }
    if (sub && !prose && !lastListItem) {
      lastListItem = { grp: group, problem: '', action: clip(clean(sub[1]), 2000), roles: [], person: '', note: '' };
      items.push(lastListItem);
      lastListItem = null;
      continue;
    }

    // Liste başlığı: ilk maddeden önceki ilk düz satır
    if (!title && !items.length && !extras.length && trimmed.length <= 140 && !/^(kim yapar|durum tarihi)/i.test(trimmed)) {
      title = trimmed;
      continue;
    }
    // Rol açıklaması ("Kim yapar? 🛠 Geliştirici · ☁️ …") ve tarih satırı listeye girmez
    if (/^kim yapar/i.test(trimmed)) continue;
    extras.push(trimmed);
    lastListItem = null;
  }
  return { title: clip(title, 140), items: items.slice(0, 300), extras: extras.join('\n').slice(0, 8000) };
}
