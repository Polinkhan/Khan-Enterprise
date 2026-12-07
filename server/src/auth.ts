// Authentication and role-based access control.
//
// - Accounts are made only by the owner (or on the server with `npm run create-shop`). A new account
//   has password 00000 and PIN 00000; the first sign-in must replace both before anything else works.
// - A *user* signs in with mobile number + password and gets a session token that lasts 30 days from
//   last use: "Authorization: Bearer <token>". Roles are always read fresh from the database.
// - The phone they sign in on becomes a trusted *device* ("Authorization: Device <token>") used for sync.
//   Day to day the phone only asks for the 5-digit PIN, checked on the phone, until they sign out.
// - Permissions use the same deny-by-default matrix as the app (mobile/src/domain/permissions.ts).
// Tokens are random 256-bit values; only their SHA-256 is stored, so a stolen database leaks no tokens.

import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { can, type Permission, type Role } from '../../mobile/src/domain/permissions.ts';
import { q } from './db.ts';

export const SESSION_MS = 30 * 24 * 3600_000;
/** A first sign-in with the default password gets this long to set a new password and PIN. */
export const CHANGE_MS = 15 * 60_000;
/** New accounts and resets start with this password and PIN. */
export const DEFAULT_SECRET = '00000';
export const MIN_PASSWORD = 6;
export const MAX_PIN_ATTEMPTS = 5;

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

export interface Tenant { id: string; branch_id: string; location_id: string; owner_id: string }
export interface DeviceRow { id: string; tenant_id: string; name: string; prefix: string; registered_by: string; revoked_at: number | null }
export interface UserRow { id: string; tenant_id: string; name: string; phone: string | null; role: Role; active: number; pin_salt: string; pin_hash: string }

declare module 'express-serve-static-core' {
  interface Request {
    tenant?: Tenant;
    device?: DeviceRow;
    user?: UserRow;
  }
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getTenant(raw: DatabaseSync): Tenant | null {
  return q(raw).get<Tenant>('SELECT * FROM tenant LIMIT 1');
}

function bearer(req: Request, scheme: 'Device' | 'Bearer'): string | null {
  const h = req.header('authorization') ?? '';
  const [s, token] = h.split(' ');
  return s === scheme && token ? token : null;
}

/** Same PIN check the phone uses (salted SHA-256), compared in constant time. */
export function pinMatches(user: Pick<UserRow, 'pin_salt' | 'pin_hash'>, pin: string): boolean {
  return safeEqual(sha256(user.pin_salt + pin), user.pin_hash);
}

const safeEqual = (x: string, y: string) => {
  const a = Buffer.from(x);
  const b = Buffer.from(y);
  return a.length === b.length && timingSafeEqual(a, b);
};

export const passwordHash = (password: string, salt: string) => scryptSync(password, salt, 32).toString('hex');

export interface SecretRow { user_id: string; pw_salt: string; pw_hash: string }

/** True if the password is right. Accounts without a saved password still have the default one. */
export function passwordMatches(secret: SecretRow | null, password: string): boolean {
  if (!secret) return safeEqual(password, DEFAULT_SECRET);
  return safeEqual(passwordHash(password, secret.pw_salt), secret.pw_hash);
}

/** Runs a credential check with lockout: 5 wrong tries lock the user for 1, then 2, 4… minutes. */
export function checkWithLockout(raw: DatabaseSync, userId: string, ok: () => boolean, at = Date.now()): void {
  const db = q(raw);
  const att = db.get<{ failed: number; locked_until: number | null }>('SELECT * FROM login_attempt WHERE user_id = ?', userId);
  if (att?.locked_until && att.locked_until > at) {
    const min = Math.max(1, Math.ceil((att.locked_until - at) / 60_000));
    throw new HttpError(429, `অনেকবার ভুল হয়েছে, ${min} মিনিট পরে চেষ্টা করুন / Too many wrong tries. Try again in ${min} min.`);
  }
  if (ok()) {
    db.run('DELETE FROM login_attempt WHERE user_id = ?', userId);
    return;
  }
  const failed = (att?.failed ?? 0) + 1;
  const locked = failed % MAX_PIN_ATTEMPTS === 0 ? at + 2 ** (failed / MAX_PIN_ATTEMPTS - 1) * 60_000 : null;
  db.run(
    `INSERT INTO login_attempt (user_id, failed, locked_until) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET failed = excluded.failed, locked_until = excluded.locked_until`,
    userId, failed, locked,
  );
  throw new HttpError(401, 'Wrong password');
}

/** Checks a PIN with the same lockout. */
export function checkPinWithLockout(raw: DatabaseSync, user: UserRow, pin: string, at = Date.now()): void {
  checkWithLockout(raw, user.id, () => pinMatches(user, pin), at);
}

/**
 * A 'full' session works everywhere. A 'change' session (first sign-in with the default password)
 * can only set a new password and PIN, and expires in 15 minutes.
 */
export function issueSession(
  raw: DatabaseSync, tenantId: string, userId: string, deviceId: string, purpose: 'full' | 'change' = 'full',
): { token: string; expiresAt: number } {
  const token = newToken();
  const now = Date.now();
  const expiresAt = now + (purpose === 'full' ? SESSION_MS : CHANGE_MS);
  q(raw).run(
    'INSERT INTO session (token_hash, tenant_id, user_id, device_id, created_at, expires_at, purpose) VALUES (?, ?, ?, ?, ?, ?, ?)',
    sha256(token), tenantId, userId, deviceId, now, expiresAt, purpose,
  );
  return { token, expiresAt };
}

/** Requires a trusted, not-revoked device. */
export function requireDevice(raw: DatabaseSync): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = bearer(req, 'Device');
    if (!token) return next(new HttpError(401, 'Device token required'));
    const device = q(raw).get<DeviceRow>('SELECT * FROM device WHERE token_hash = ?', sha256(token));
    if (!device || device.revoked_at) return next(new HttpError(401, 'This phone is not connected to the shop'));
    q(raw).run('UPDATE device SET last_seen_at = ? WHERE id = ?', Date.now(), device.id);
    req.device = device;
    req.tenant = getTenant(raw) ?? undefined;
    next();
  };
}

/** Requires a signed-in, active user. */
export function requireUser(raw: DatabaseSync): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = bearer(req, 'Bearer');
    if (!token) return next(new HttpError(401, 'Sign-in required'));
    const now = Date.now();
    const s = q(raw).get<{ user_id: string; device_id: string; expires_at: number; purpose: string }>(
      'SELECT user_id, device_id, expires_at, purpose FROM session WHERE token_hash = ?', sha256(token),
    );
    if (!s || s.expires_at < now || s.purpose !== 'full') return next(new HttpError(401, 'Session expired. Sign in again.'));
    // Sliding expiry: a phone in daily use stays signed in until someone signs out.
    q(raw).run('UPDATE session SET expires_at = ? WHERE token_hash = ?', now + SESSION_MS, sha256(token));
    const user = q(raw).get<UserRow>('SELECT * FROM app_user WHERE id = ?', s.user_id);
    const device = q(raw).get<DeviceRow>('SELECT * FROM device WHERE id = ?', s.device_id);
    if (!user || !user.active) return next(new HttpError(403, 'This account is turned off'));
    if (!device || device.revoked_at) return next(new HttpError(401, 'This phone is no longer connected'));
    req.user = user;
    req.device = device;
    req.tenant = getTenant(raw) ?? undefined;
    next();
  };
}

/** Deny by default: every listed permission must be allowed for the user's role. */
export function requirePerm(...perms: Permission[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const role = req.user?.role;
    if (!role) return next(new HttpError(401, 'Sign-in required'));
    const missing = perms.find((p) => !can(role, p));
    if (missing) return next(new HttpError(403, `Your role (${role}) is not allowed to do this (${missing})`));
    next();
  };
}

export function userCan(req: Request, p: Permission): boolean {
  return !!req.user && can(req.user.role, p);
}
