// Yönetim Merkezi'ndeki ofis sahnesi: ekip masaları, haftanın panosu ve kullanıcının onay masası.
// Yalnız gerçek kayıtları gösterir: gece hazırlığı olmadığı için ekip dinlenir, yapılmamış iş yapılmış gibi görünmez.
import { esc, addDays, startOfDay, sameDay, TR_DAYS_SHORT } from './ui.js';

const TEAM = [
  { id: 'fikirci', name: 'Fikirci', x: 150, cls: 'p1', hair: 'kisa', job: 'boş günler için fikir bulacak' },
  { id: 'yazar', name: 'Yazar', x: 390, cls: 'p2', hair: 'uzun', job: 'açıklamaları markanın diliyle yazacak' },
  { id: 'tasarimci', name: 'Tasarımcı', x: 630, cls: 'p3', hair: 'topuz', job: 'post taslaklarını hazırlayacak' }
];
export const teamNote = id => { const t = TEAM.find(x => x.id === id); return t ? `${t.name} şu an dinleniyor. Gece hazırlığı hazır olunca ${t.job}; yaptığı her iş burada görünecek.` : ''; };

const HAIR = {
  kisa: '<path class="of-hair" d="M-19 -1a19 19 0 0 1 38 0q-3-9-12-10q-13 5-26 10z"/>',
  uzun: '<path class="of-hair" d="M-20 24q-3-14-1-26a21 21 0 0 1 42 0q2 12-1 26h-7V0q-13 0-20-8q-2 7-6 9v23z"/>',
  topuz: '<circle class="of-hair" cy="-22" r="8"/><path class="of-hair" d="M-19 0a19 19 0 0 1 38 0q-8-10-19-10T-19 0z"/>',
  kivircik: '<g class="of-hair"><circle cx="-15" cy="-7" r="9"/><circle cx="-5" cy="-15" r="10"/><circle cx="7" cy="-15" r="10"/><circle cx="16" cy="-6" r="9"/><circle cx="-19" cy="4" r="6"/><circle cx="19" cy="4" r="6"/></g>'
};
// Uyuyan karakter başını kollarına koyar; uyanık olan sana bakar
function person({ x, cls, hair, awake }) {
  const face = awake
    ? '<circle cx="-6" cy="3" r="2" class="of-eye"/><circle cx="6" cy="3" r="2" class="of-eye"/><path class="of-line" d="M-5 9q5 4 10 0"/>'
    : '<path class="of-line" d="M-9 3q3 3 6 0M3 3q3 3 6 0M-2 10h4"/>';
  const back = hair === 'uzun' ? '<path class="of-hair" d="M-20 26q-3-14-1-28a21 21 0 0 1 42 0q2 14-1 28z"/>' : '';
  const front = hair === 'uzun' ? '<path class="of-hair" d="M-19 0a19 19 0 0 1 38 0q-12-1-20-9q-5 8-18 9z"/>' : HAIR[hair];
  return `<g transform="translate(${x} 0)" class="of-person ${cls}">
    <path class="of-body" d="M-25 ${awake ? 196 : 198}v-16q0-19 19-19h12q19 0 19 19v16z"/>
    <g class="${awake ? 'of-awake' : 'of-asleep'}"><g transform="translate(0 ${awake ? 153 : 162}) ${awake ? '' : 'rotate(9)'}">${back}<circle r="18" class="of-skin"/>${front}${face}</g></g>
    ${awake ? '' : '<path class="of-arm" d="M-31 188q31-15 62 0"/><g class="of-z"><text x="30" y="154">z</text><text x="42" y="143">z</text></g>'}</g>`;
}
const desk = x => `<g transform="translate(${x} 188)"><rect class="of-top" x="-82" width="164" height="12" rx="5"/><rect class="of-leg" x="-72" y="12" width="9" height="30"/><rect class="of-leg" x="63" y="12" width="9" height="30"/></g>`;
const bubble = (x, y, text, cls = '') => `<g class="of-bubble ${cls}"><rect x="${x - 82}" y="${y}" width="164" height="28" rx="14"/><text x="${x}" y="${y + 19}" text-anchor="middle">${text}</text></g>`;

// Panodaki yedi gün: bugünden başlayarak planlı içeriklerin marka renkleri
function board(contents, now) {
  const from = startOfDay(now);
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(from, i);
    const list = contents.filter(c => c.scheduledAt && sameDay(c.scheduledAt, day));
    const x = 296 + i * 38;
    return `<text class="of-day" x="${x + 15}" y="34" text-anchor="middle">${TR_DAYS_SHORT[(day.getDay() + 6) % 7]}</text>` + (list.length
      ? list.slice(0, 3).map((c, k) => `<rect x="${x}" y="${41 + k * 13}" width="30" height="10" rx="3" style="fill:${esc(c.brandColor || '#7d6bf0')}"/>`).join('')
      : `<rect class="of-empty" x="${x + .5}" y="41.5" width="29" height="35" rx="4"/>`);
  }).join('');
}

export function officeScene({ contents, count, now = new Date() }) {
  const h = now.getHours();
  const night = h < 7 || h >= 19;
  const papers = Math.min(count, 6);
  return `<svg class="of-scene" viewBox="0 0 1120 268" role="group" aria-label="Ofis: ekip masaları ve onay masan">
    <rect class="of-floor" width="1120" height="268"/><rect class="of-wall" width="1120" height="172"/>
    <ellipse class="of-rug" cx="930" cy="238" rx="168" ry="24"/>
    <g class="of-window ${night ? 'night' : ''}"><rect x="70" y="16" width="150" height="66" rx="8"/>${night ? '<circle class="of-moon" cx="180" cy="38" r="11"/><circle class="of-star" cx="98" cy="36" r="2"/><circle class="of-star" cx="126" cy="58" r="2"/><circle class="of-star" cx="148" cy="30" r="1.5"/>' : '<circle class="of-sun" cx="182" cy="38" r="12"/><path class="of-cloud" d="M92 62a9 9 0 0 1 9-10a13 13 0 0 1 24-2a10 10 0 0 1 14 12z"/>'}<path class="of-frame" d="M145 16v66M70 49h150"/></g>
    <g class="of-board"><rect x="284" y="12" width="284" height="74" rx="8"/>${board(contents, now)}</g>
    <g class="of-shelf"><rect x="640" y="72" width="120" height="7" rx="3"/><rect class="s1" x="650" y="42" width="11" height="30" rx="2"/><rect class="s2" x="663" y="48" width="11" height="24" rx="2"/><rect class="s3" x="676" y="38" width="13" height="34" rx="2"/><path class="of-pot" d="M718 58h24l-4 14h-16z"/><path class="of-leaf" d="M730 58q-16-6-14-22q14 4 14 22q0-20 14-24q4 18-14 24z"/></g>
    <g class="of-sign"><rect x="850" y="22" width="160" height="36" rx="10"/><text x="930" y="46" text-anchor="middle">Onay masası</text></g>
    ${TEAM.map(t => `<g class="of-hit" role="button" tabindex="0" data-team="${t.id}" aria-label="${t.name}: dinleniyor"><rect class="of-area" x="${t.x - 96}" y="94" width="192" height="168" rx="14"/>
      ${bubble(t.x, 98, 'Dinleniyor', 'rest')}${person({ ...t, awake: false })}${desk(t.x)}<path class="of-mug" d="M${t.x + 50} 172h15v16h-15zM${t.x + 65} 176q8 0 8 5t-8 4"/><text class="of-name" x="${t.x}" y="254" text-anchor="middle">${t.name}</text></g>`).join('')}
    <g class="of-hit" role="button" tabindex="0" data-team="sen" aria-label="Senin masan: bütün markaların işleri"><rect class="of-area" x="834" y="94" width="192" height="168" rx="14"/>
      ${bubble(930, 98, count ? `${count} iş bekliyor` : 'Masan temiz', count ? 'hot' : '')}${person({ x: 930, cls: 'p4', hair: 'kivircik', awake: true })}${desk(930)}
      ${Array.from({ length: papers }, (_, i) => `<rect class="of-paper" x="${868 + (i % 2) * 3}" y="${182 - i * 6}" width="34" height="6" rx="1.5"/>`).join('')}<path class="of-pen" d="M968 186l22-9"/><text class="of-name" x="930" y="254" text-anchor="middle">Sen</text></g>
    <g class="of-plant"><path class="of-pot" d="M1062 208h36l-6 34h-24z"/><path class="of-leaf" d="M1080 208q-30-14-26-46q26 10 26 46q0-46 28-58q8 42-28 58z"/></g></svg>`;
}
