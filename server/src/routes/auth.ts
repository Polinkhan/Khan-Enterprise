import { Router, type Request } from 'express';
import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { audit } from '../../../mobile/src/db/repo.ts';
import { isValidPin, normalizeBdPhone } from '../../../mobile/src/domain/phone.ts';
import { asDb, newId, q } from '../db.ts';
import {
  DEFAULT_SECRET, HttpError, MAX_PIN_ATTEMPTS, MIN_PASSWORD, checkWithLockout, pinMatches, getTenant, issueSession, newToken, passwordHash,
  passwordMatches, requireDevice, requireUser, sha256, type DeviceRow, type SecretRow, type Tenant, type UserRow,
} from '../auth.ts';

/** Slows down guessing: at most 20 failed sign-ins per address per 15 minutes. */
const FAIL_WINDOW_MS = 15 * 60_000;
const MAX_FAILS_PER_IP = 20;
const failsByIp = new Map<string, number[]>();
function ipGuard(req: Request) {
  const ip = req.ip ?? 'unknown';
  const now = Date.now();
  const recent = (failsByIp.get(ip) ?? []).filter((t) => now - t < FAIL_WINDOW_MS);
  failsByIp.set(ip, recent);
  if (recent.length >= MAX_FAILS_PER_IP) throw new HttpError(429, 'Too many failed sign-ins. Try again later.');
  return () => { recent.push(now); failsByIp.set(ip, recent); };
}

const WRONG_LOGIN = 'মোবাইল নম্বর বা পাসওয়ার্ড ভুল / Wrong mobile number or password';

/** Next free phone letter (A, B, C…). S is kept for memos made through the API. */
function nextPrefix(raw: DatabaseSync): string {
  const used = new Set(q(raw).all<{ prefix: string }>('SELECT prefix FROM device WHERE revoked_at IS NULL').map((d) => d.prefix));
  for (const c of 'ABCDEFGHJKLMNPQRTUVWXYZ') if (!used.has(c)) return c;
  throw new HttpError(409, 'All phone letters are in use. Disconnect an old phone first.');
}

function registerDevice(raw: DatabaseSync, tenant: Tenant, dev: { id?: unknown; name?: unknown }, registeredBy: string) {
  const token = newToken();
  const prefix = nextPrefix(raw);
  const id = typeof dev.id === 'string' && dev.id ? dev.id : newId();
  q(raw).run(`INSERT INTO device (id, tenant_id, name, prefix, token_hash, registered_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id, tenant.id, typeof dev.name === 'string' && dev.name ? dev.name.slice(0, 60) : `Phone ${prefix}`, prefix,
    sha256(token), registeredBy, Date.now());
  return { id, prefix, token };
}

/** The phone's Device token, if it sent one. A revoked phone is refused. */
function deviceOf(raw: DatabaseSync, req: Request): DeviceRow | null {
  const auth = req.header('authorization') ?? '';
  if (!auth.startsWith('Device ')) return null;
  const device = q(raw).get<DeviceRow>('SELECT * FROM device WHERE token_hash = ?', sha256(auth.slice(7)));
  if (!device || device.revoked_at) throw new HttpError(401, 'This phone was disconnected from the shop. Ask the owner.');
  return device;
}

/**
 * Finishes a sign-in: opens a session on this phone. A phone not yet connected is connected now and
 * gets a letter and a Device token; it then downloads the shop.
 */
function signedIn(raw: DatabaseSync, req: Request, tenant: Tenant, user: UserRow) {
  const existing = deviceOf(raw, req);
  const device = existing ?? registerDevice(raw, tenant, req.body?.device ?? {}, user.id);
  if (existing) q(raw).run('UPDATE device SET last_seen_at = ? WHERE id = ?', Date.now(), existing.id);
  const session = issueSession(raw, tenant.id, user.id, device.id);
  return {
    status: existing ? 200 : 201,
    body: {
      session,
      user: { id: user.id, name: user.name, role: user.role, phone: user.phone },
      shop: { tenantId: tenant.id, branchId: tenant.branch_id, locationId: tenant.location_id },
      device: { id: device.id, prefix: device.prefix, ...('token' in device ? { token: device.token } : {}) },
    },
  };
}

function validPin(raw: unknown): string {
  const pin = String(raw ?? '');
  if (!isValidPin(pin)) throw new HttpError(400, 'পিন ৫ সংখ্যার হতে হবে / PIN must be 5 digits');
  if (pin === DEFAULT_SECRET || /^(\d)\1{4}$/.test(pin) || pin === '12345') {
    throw new HttpError(400, 'এই পিন খুব সহজ, অন্যটা দিন / This PIN is too easy to guess. Choose another.');
  }
  return pin;
}

/** The PIN is optional: it is only needed by people who turn on the PIN lock (set later in the app). */
function validNewSecrets(b: { password?: unknown; pin?: unknown }): { password: string; pin: string | null } {
  const password = typeof b.password === 'string' ? b.password : '';
  if (password.length < MIN_PASSWORD || password.length > 100) {
    throw new HttpError(400, `পাসওয়ার্ড অন্তত ${MIN_PASSWORD} অক্ষরের হতে হবে / Password must be at least ${MIN_PASSWORD} characters`);
  }
  const pin = b.pin == null || b.pin === '' ? null : validPin(b.pin);
  if (pin && password === pin) throw new HttpError(400, 'পাসওয়ার্ড আর পিন আলাদা রাখুন / Password and PIN must be different');
  return { password, pin };
}

/** New accounts and resets carry PIN 00000, which means "no PIN chosen yet". */
const hasOwnPin = (u: Pick<UserRow, 'pin_salt' | 'pin_hash'>) => !pinMatches(u, DEFAULT_SECRET);

export function authRoutes(raw: DatabaseSync): Router {
  const r = Router();
  const db = q(raw);

  /**
   * Sign in with mobile number and password. The server finds the user and their role.
   * An account still on the default password gets only a short "change" token: it must set a new
   * password and PIN (POST /change-credentials) before it can do anything else.
   */
  r.post('/login', (req, res) => {
    const tenant = getTenant(raw);
    if (!tenant) throw new HttpError(404, 'This server has no shop yet');
    const fail = ipGuard(req);
    const phone = normalizeBdPhone(String(req.body?.phone ?? ''));
    const user = phone ? db.get<UserRow>('SELECT * FROM app_user WHERE phone = ? AND tenant_id = ?', phone, tenant.id) : null;
    if (!user) { fail(); throw new HttpError(401, WRONG_LOGIN); }
    if (!user.active) throw new HttpError(403, 'এই অ্যাকাউন্ট বন্ধ / This account is turned off. Ask the owner.');
    deviceOf(raw, req); // a disconnected phone can't sign in
    const secret = db.get<SecretRow>('SELECT * FROM user_secret WHERE user_id = ?', user.id);
    try {
      checkWithLockout(raw, user.id, () => passwordMatches(secret, String(req.body?.password ?? '')));
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) { fail(); throw new HttpError(401, WRONG_LOGIN); }
      throw e;
    }
    if (!secret) {
      const change = issueSession(raw, tenant.id, user.id, 'pending', 'change');
      return res.json({ mustChange: true, changeToken: change.token, user: { id: user.id, name: user.name, role: user.role } });
    }
    const out = signedIn(raw, req, tenant, user);
    return res.status(out.status).json(out.body);
  });

  /**
   * Set a new password and PIN. Either right after a first sign-in (body.changeToken), which then
   * finishes signing in, or later by a signed-in user (Bearer token + body.currentPassword).
   */
  r.post('/change-credentials', async (req, res) => {
    const tenant = getTenant(raw);
    if (!tenant) throw new HttpError(404, 'This server has no shop yet');
    const b = req.body ?? {};
    let user: UserRow | null = null;
    let firstTime = false;
    if (typeof b.changeToken === 'string' && b.changeToken) {
      const s = db.get<{ user_id: string; expires_at: number; purpose: string }>(
        'SELECT user_id, expires_at, purpose FROM session WHERE token_hash = ?', sha256(b.changeToken));
      if (!s || s.purpose !== 'change' || s.expires_at < Date.now()) {
        throw new HttpError(401, 'সময় শেষ, আবার লগইন করুন / This took too long. Sign in again.');
      }
      user = db.get<UserRow>('SELECT * FROM app_user WHERE id = ?', s.user_id);
      firstTime = true;
    } else {
      const auth = req.header('authorization') ?? '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
      const s = token ? db.get<{ user_id: string; expires_at: number; purpose: string }>(
        'SELECT user_id, expires_at, purpose FROM session WHERE token_hash = ?', sha256(token)) : null;
      if (!s || s.purpose !== 'full' || s.expires_at < Date.now()) throw new HttpError(401, 'Session expired. Sign in again.');
      user = db.get<UserRow>('SELECT * FROM app_user WHERE id = ?', s.user_id);
      if (user) {
        const secret = db.get<SecretRow>('SELECT * FROM user_secret WHERE user_id = ?', user.id);
        try {
          checkWithLockout(raw, user.id, () => passwordMatches(secret, String(b.currentPassword ?? '')));
        } catch (e) {
          if (e instanceof HttpError && e.status === 401) throw new HttpError(401, 'বর্তমান পাসওয়ার্ড ভুল / Current password is wrong');
          throw e;
        }
      }
    }
    if (!user || !user.active) throw new HttpError(403, 'এই অ্যাকাউন্ট বন্ধ / This account is turned off. Ask the owner.');
    const { password, pin } = validNewSecrets(b);
    if (password === DEFAULT_SECRET) throw new HttpError(400, 'নতুন পাসওয়ার্ড দিন / Choose a new password');

    const now = Date.now();
    const pwSalt = randomBytes(16).toString('hex');
    const pinSalt = randomBytes(16).toString('hex');
    raw.exec('BEGIN');
    try {
      db.run(`INSERT INTO user_secret (user_id, pw_salt, pw_hash, changed_at) VALUES (?, ?, ?, ?)
              ON CONFLICT(user_id) DO UPDATE SET pw_salt = excluded.pw_salt, pw_hash = excluded.pw_hash, changed_at = excluded.changed_at`,
        user.id, pwSalt, passwordHash(password, pwSalt), now);
      if (pin) db.run('UPDATE app_user SET pin_salt = ?, pin_hash = ?, updated_at = ? WHERE id = ?', pinSalt, sha256(pinSalt + pin), now, user.id);
      db.run('DELETE FROM login_attempt WHERE user_id = ?', user.id);
      if (firstTime) db.run('DELETE FROM session WHERE token_hash = ?', sha256(b.changeToken));
      await audit(asDb(raw), { tenantId: tenant.id, branchId: tenant.branch_id, userId: user.id, deviceId: 'server', newId },
        'change_credentials', 'app_user', user.id);
      raw.exec('COMMIT');
    } catch (e) {
      raw.exec('ROLLBACK');
      throw e;
    }
    if (!firstTime) return res.json({ ok: true });
    const fresh = db.get<UserRow>('SELECT * FROM app_user WHERE id = ?', user.id)!;
    const out = signedIn(raw, req, tenant, fresh);
    return res.status(out.status).json(out.body);
  });

  r.post('/logout', requireUser(raw), (req, res) => {
    const token = (req.header('authorization') ?? '').split(' ')[1] ?? '';
    db.run('DELETE FROM session WHERE token_hash = ?', sha256(token));
    res.status(204).end();
  });

  r.get('/me', requireUser(raw), (req, res) => {
    const u = req.user!;
    res.json({ user: { id: u.id, name: u.name, role: u.role, phone: u.phone }, device: { id: req.device!.id, name: req.device!.name, prefix: req.device!.prefix } });
  });

  /** Whether this user has chosen a PIN (needed before the PIN lock can be turned on). */
  r.get('/pin', requireUser(raw), (req, res) => { res.json({ hasPin: hasOwnPin(req.user!) }); });

  /**
   * Choose a PIN (turning the PIN lock on for the first time) or change it. Changing an existing PIN
   * needs the current one, with the same lockout as unlocking.
   */
  r.post('/pin', requireUser(raw), async (req, res) => {
    const u = req.user!;
    if (hasOwnPin(u)) {
      try {
        checkWithLockout(raw, u.id, () => pinMatches(u, String(req.body?.currentPin ?? '')));
      } catch (e) {
        if (e instanceof HttpError && e.status === 401) {
          return res.status(400).json({ error: 'Current PIN is wrong', error_bn: 'বর্তমান পিন মেলেনি', code: 'wrong_pin' });
        }
        throw e;
      }
    }
    const pin = validPin(req.body?.pin);
    const salt = randomBytes(16).toString('hex');
    db.run('UPDATE app_user SET pin_salt = ?, pin_hash = ?, updated_at = ? WHERE id = ?', salt, sha256(salt + pin), Date.now(), u.id);
    db.run('DELETE FROM login_attempt WHERE user_id = ?', u.id);
    const tenant = req.tenant!;
    await audit(asDb(raw), { tenantId: tenant.id, branchId: tenant.branch_id, userId: u.id, deviceId: req.device?.id ?? 'server', newId },
      'set_pin', 'app_user', u.id);
    res.json({ hasPin: true });
  });

  /** Opening the app on a signed-in phone: check the 5-digit PIN (same lockout as passwords). */
  r.post('/unlock', requireUser(raw), (req, res) => {
    const u = req.user!;
    if (!hasOwnPin(u)) {
      return res.status(400).json({ error: 'No PIN is set for this account', error_bn: 'এই অ্যাকাউন্টে কোনো পিন নেই', code: 'no_pin' });
    }
    try {
      checkWithLockout(raw, u.id, () => pinMatches(u, String(req.body?.pin ?? '')));
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) {
        const att = db.get<{ failed: number }>('SELECT failed FROM login_attempt WHERE user_id = ?', u.id);
        const left = MAX_PIN_ATTEMPTS - ((att?.failed ?? 0) % MAX_PIN_ATTEMPTS);
        return res.status(400).json({ error: `Wrong PIN. ${left} tries left.`, error_bn: `পিন মেলেনি। আর ${left} বার চেষ্টা করা যাবে।`, code: 'wrong_pin', attemptsLeft: left });
      }
      throw e;
    }
    res.json({ user: { id: u.id, name: u.name, role: u.role, phone: u.phone } });
  });

  r.get('/device', requireDevice(raw), (req, res) => {
    res.json({ id: req.device!.id, prefix: req.device!.prefix, name: req.device!.name });
  });

  return r;
}

export function ctxOf(req: { tenant?: { id: string; branch_id: string }; user?: { id: string }; device?: { id: string } }) {
  return { tenantId: req.tenant!.id, branchId: req.tenant!.branch_id, userId: req.user!.id, deviceId: req.device?.id ?? 'server', newId };
}
