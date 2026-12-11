// Hesaplar: e-posta + şifre, oturumlar ve şifre sıfırlama bağlantıları.
// Ayrı bir veritabanındadır (accounts.db); her hesabın içerik verisi kendi klasöründeki
// app.db'de durur, bu dosyada yalnız giriş bilgileri vardır.
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

const MIGRATIONS = [
  `
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    pass TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_login_at TEXT,
    disabled INTEGER NOT NULL DEFAULT 0
  );
  -- Oturum ve sıfırlama anahtarlarının yalnız SHA-256 özeti saklanır; dosya sızsa da kullanılamaz
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX idx_sessions_account ON sessions(account_id);
  CREATE TABLE resets (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT
  );
  CREATE INDEX idx_resets_account ON resets(account_id);
  `,
  // Demo sözleşmesi / KVKK onayı: hangi metin sürümü, ne zaman; yurt dışına aktarım rızasının zamanı
  `
  ALTER TABLE accounts ADD COLUMN terms_version TEXT;
  ALTER TABLE accounts ADD COLUMN terms_accepted_at TEXT;
  ALTER TABLE accounts ADD COLUMN abroad_consent_at TEXT;
  `
];

export const SESSION_DAYS = 30;
export const RESET_MINUTES = 60;
export const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;
const SCRYPT = { N: 16384, r: 8, p: 1, len: 64 };

export class AccountError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const sha = v => crypto.createHash('sha256').update(v).digest('hex');
const token = () => crypto.randomBytes(32).toString('base64url');
const iso = d => new Date(d).toISOString();

export function normalizeEmail(v) {
  const e = String(v || '').trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new AccountError('EMAIL', 'Geçerli bir e-posta adresi yaz.');
  return e;
}

function checkPassword(v) {
  const p = String(v || '');
  if (p.length < MIN_PASSWORD) throw new AccountError('PASSWORD', `Şifre en az ${MIN_PASSWORD} karakter olmalı.`);
  if (p.length > MAX_PASSWORD) throw new AccountError('PASSWORD', 'Şifre çok uzun.');
  return p;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, SCRYPT.len, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  const [kind, N, r, p, salt, key] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !key) return false;
  const want = Buffer.from(key, 'base64');
  const got = crypto.scryptSync(String(password || ''), Buffer.from(salt, 'base64'), want.length, { N: Number(N), r: Number(r), p: Number(p) });
  return crypto.timingSafeEqual(want, got);
}

// Var olmayan e-postayla girişte de aynı süre harcansın (hesap var mı yok mu, süreden anlaşılmasın)
const DUMMY = hashPassword(crypto.randomBytes(12).toString('hex'));

export function createAccountStore(file, { clock = () => Date.now() } = {}) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  const current = db.prepare('PRAGMA user_version').get().user_version;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try { db.exec(MIGRATIONS[v]); db.exec(`PRAGMA user_version = ${v + 1}`); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; }
  }
  const now = () => iso(clock());
  const pub = row => row && { id: row.id, email: row.email, createdAt: row.created_at, lastLoginAt: row.last_login_at, termsVersion: row.terms_version || null, termsAcceptedAt: row.terms_accepted_at || null };

  function newSession(accountId) {
    const t = token();
    db.prepare('INSERT INTO sessions (id, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .run(sha(t), accountId, now(), iso(clock() + SESSION_DAYS * 864e5));
    return { token: t, maxAge: SESSION_DAYS * 86400 };
  }

  return {
    register(email, password) {
      const e = normalizeEmail(email);
      const p = checkPassword(password);
      if (e.endsWith('@kod.zanvas')) throw new AccountError('EMAIL', 'Geçerli bir e-posta adresi yaz.');
      if (db.prepare('SELECT 1 FROM accounts WHERE email = ?').get(e)) throw new AccountError('EXISTS', 'Bu e-postayla bir hesap zaten var. Giriş yapmayı dene.');
      const id = crypto.randomUUID();
      db.prepare('INSERT INTO accounts (id, email, pass, created_at, last_login_at) VALUES (?, ?, ?, ?, ?)').run(id, e, hashPassword(p), now(), now());
      return { account: pub(db.prepare('SELECT * FROM accounts WHERE id = ?').get(id)), session: newSession(id) };
    },

    login(email, password) {
      let e;
      try { e = normalizeEmail(email); } catch { e = ''; }
      const row = e ? db.prepare('SELECT * FROM accounts WHERE email = ?').get(e) : null;
      const ok = verifyPassword(password, row ? row.pass : DUMMY) && row && !row.disabled;
      if (!ok) throw new AccountError('LOGIN', 'E-posta ya da şifre yanlış.');
      db.prepare('UPDATE accounts SET last_login_at = ? WHERE id = ?').run(now(), row.id);
      return { account: pub(row), session: newSession(row.id) };
    },

    // Kodla giriş: her kodun etiketi (ör. "zeynep") bir hesaptır; ilk girişte hesap açılır.
    // Kodun kendisi burada değil, sunucunun ACCESS_CODES ayarındadır (gateway doğrular).
    loginLabel(label) {
      const email = `${label}@kod.zanvas`;
      let row = db.prepare('SELECT * FROM accounts WHERE email = ?').get(email);
      if (!row) {
        const id = crypto.randomUUID();
        db.prepare('INSERT INTO accounts (id, email, pass, created_at) VALUES (?, ?, ?, ?)').run(id, email, 'kod', now());
        row = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
      }
      if (row.disabled) throw new AccountError('LOGIN', 'Bu kod kapatıldı.');
      db.prepare('UPDATE accounts SET last_login_at = ? WHERE id = ?').run(now(), row.id);
      return { account: pub(row), session: newSession(row.id) };
    },

    // Çereztaki anahtardan hesabı bulur; süresi dolan oturum silinir
    fromSession(t) {
      if (!t) return null;
      const row = db.prepare('SELECT s.expires_at, a.* FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.id = ?').get(sha(String(t)));
      if (!row) return null;
      if (row.disabled || Date.parse(row.expires_at) <= clock()) { db.prepare('DELETE FROM sessions WHERE id = ?').run(sha(String(t))); return null; }
      return pub(row);
    },

    // Sözleşme ve aydınlatma metni onayı (yurt dışına aktarım rızası ayrı alanda)
    acceptTerms(accountId, version) {
      const t = now();
      db.prepare('UPDATE accounts SET terms_version = ?, terms_accepted_at = ?, abroad_consent_at = ? WHERE id = ?').run(String(version), t, t, accountId);
    },

    logout(t) { if (t) db.prepare('DELETE FROM sessions WHERE id = ?').run(sha(String(t))); },

    changePassword(accountId, oldPassword, newPassword) {
      const row = db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId);
      if (!row || !verifyPassword(oldPassword, row.pass)) throw new AccountError('LOGIN', 'Mevcut şifre yanlış.');
      const p = checkPassword(newPassword);
      db.prepare('UPDATE accounts SET pass = ? WHERE id = ?').run(hashPassword(p), accountId);
      // Diğer cihazlardaki oturumlar kapanır, bu cihaza yeni oturum verilir
      db.prepare('DELETE FROM sessions WHERE account_id = ?').run(accountId);
      return newSession(accountId);
    },

    // Sıfırlama bağlantısı: hesap yoksa null döner (arayüz yine de aynı mesajı gösterir)
    createReset(email) {
      let e;
      try { e = normalizeEmail(email); } catch { return null; }
      const row = db.prepare('SELECT * FROM accounts WHERE email = ? AND disabled = 0').get(e);
      if (!row) return null;
      const t = token();
      db.prepare('UPDATE resets SET used_at = ? WHERE account_id = ? AND used_at IS NULL').run(now(), row.id);
      db.prepare('INSERT INTO resets (id, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
        .run(sha(t), row.id, now(), iso(clock() + RESET_MINUTES * 6e4));
      return { token: t, email: row.email };
    },

    resetValid(t) {
      if (!t) return false;
      const r = db.prepare('SELECT * FROM resets WHERE id = ?').get(sha(String(t)));
      return Boolean(r && !r.used_at && Date.parse(r.expires_at) > clock());
    },

    useReset(t, newPassword) {
      const r = t ? db.prepare('SELECT * FROM resets WHERE id = ?').get(sha(String(t))) : null;
      if (!r || r.used_at || Date.parse(r.expires_at) <= clock()) throw new AccountError('RESET', 'Bu bağlantının süresi dolmuş ya da kullanılmış. Yeni bağlantı iste.');
      const p = checkPassword(newPassword);
      db.prepare('UPDATE accounts SET pass = ? WHERE id = ?').run(hashPassword(p), r.account_id);
      db.prepare('UPDATE resets SET used_at = ? WHERE id = ?').run(now(), r.id);
      db.prepare('DELETE FROM sessions WHERE account_id = ?').run(r.account_id);
      return { account: pub(db.prepare('SELECT * FROM accounts WHERE id = ?').get(r.account_id)), session: newSession(r.account_id) };
    },

    purgeExpired() {
      const n = now();
      db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(n);
      db.prepare('DELETE FROM resets WHERE expires_at <= ?').run(n);
    },

    count: () => db.prepare('SELECT COUNT(*) AS n FROM accounts').get().n,
    close: () => db.close()
  };
}
