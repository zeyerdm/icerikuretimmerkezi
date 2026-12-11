// Çevrimiçi sürümün merkezi hata kaydı: her hesabın kendi hata günlüğüne ek olarak, bütün hesaplardaki
// beklenmeyen sunucu ve arayüz hataları işletmecinin göreceği tek dosyaya (<dir>/hatalar.log, satır başına JSON)
// yazılır. İçerik metni ve dosyalar yazılmaz; anahtar, belirteç ve e-posta benzeri dizgiler gizlenir.
// E-posta ayarlıysa (RESEND_API_KEY + MAIL_FROM) ALERT_EMAIL adresine uyarı gider: en fazla yarım saatte bir,
// aradaki hatalar sayılıp bir sonraki uyarıda bildirilir. Kayıtlar 90 gün tutulur.
import fs from 'node:fs';
import { redact } from '../services/errorLog.js';

const KEEP_DAYS = 90;
const MAX_BYTES = 5 * 1024 * 1024;
const MEMORY = 300;

export function createIncidentLog({ file, mailer = null, alertTo = '', publicUrl = '', clock = () => Date.now(), log = () => {}, throttleMs = 30 * 6e4 } = {}) {
  let recent = [];
  let lastSent = 0;
  let suppressed = 0;
  let total = 0;

  const fresh = e => clock() - Date.parse(e.at) < KEEP_DAYS * 864e5;
  function load() {
    try {
      const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
      const parsed = lines.map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
      const keep = parsed.filter(fresh);
      // Eski kayıtlar ya da büyüyen dosya: süresi dolanlar atılarak yeniden yazılır
      if (keep.length !== parsed.length || Buffer.byteLength(lines.join('\n')) > MAX_BYTES) {
        const tail = keep.slice(-2000);
        fs.writeFileSync(file, tail.map(e => JSON.stringify(e)).join('\n') + (tail.length ? '\n' : ''));
        recent = tail.slice(-MEMORY);
      } else recent = keep.slice(-MEMORY);
    } catch { recent = []; }
  }
  load();

  async function alert(entry) {
    if (!mailer || !mailer.configured || !alertTo) return;
    const t = clock();
    if (t - lastSent < throttleMs) { suppressed++; return; }
    const extra = suppressed;
    lastSent = t;
    suppressed = 0;
    const link = publicUrl ? `${publicUrl.replace(/\/+$/, '')}/hesap/hatalar` : '';
    const body = [
      `Zanvas deneme sürümünde bir hata oluştu.`,
      '',
      `Zaman: ${entry.at}`,
      `Hesap: ${entry.account}`,
      `Tür: ${entry.kind}`,
      `Yer: ${entry.source}`,
      `Hata: ${entry.message}`,
      extra ? `\nSon uyarıdan beri ${extra} hata daha kaydedildi.` : '',
      link ? `\nBütün kayıtlar: ${link}` : ''
    ].join('\n');
    try { await mailer.send({ to: alertTo, subject: `Zanvas hata: ${entry.message.slice(0, 80)}`, text: body }); }
    catch (err) { log(`  Hata uyarısı gönderilemedi: ${err.message}`); }
  }

  return {
    record({ account = '', kind = 'sunucu', source = '', message = '', detail = '' } = {}) {
      const entry = {
        at: new Date(clock()).toISOString(),
        account: String(account).slice(0, 8) || 'giris',
        kind: String(kind).slice(0, 20),
        source: redact(source).slice(0, 200),
        message: redact(message).slice(0, 500),
        detail: redact(detail).slice(0, 1500)
      };
      recent.push(entry);
      if (recent.length > MEMORY) recent.shift();
      total++;
      try { fs.appendFileSync(file, JSON.stringify(entry) + '\n'); } catch (err) { log(`  Hata kaydı yazılamadı: ${err.message}`); }
      alert(entry);
      return entry;
    },
    list: (n = 200) => recent.slice(-n).reverse(),
    prune: load,
    get total() { return total; }
  };
}
