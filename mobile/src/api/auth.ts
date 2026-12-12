// Sign-in calls. They don't need a session yet, so they take the server address directly.
import type { Role } from '@/domain/permissions';
import { request } from './http';

export interface SessionUser { id: string; name: string; role: Role; phone: string | null }

export interface SignedIn {
  session: { token: string; expiresAt: number };
  user: SessionUser;
  device: { id: string; prefix: string; token?: string };
}

export interface MustChange { mustChange: true; changeToken: string; user: SessionUser }

const deviceAuth = (deviceToken: string | null) => (deviceToken ? `Device ${deviceToken}` : null);

/** Mobile number + password. A new account (password 00000) gets `mustChange` instead of a session. */
export function login(base: string, deviceToken: string | null, input: { phone: string; password: string; deviceName: string }) {
  return request<SignedIn | MustChange>(base, 'POST', '/api/auth/login', deviceAuth(deviceToken), {
    phone: input.phone, password: input.password, device: { name: input.deviceName },
  });
}

/** First sign-in: choose a password; this also finishes signing in. (The PIN is set later, if wanted.) */
export function completeFirstSignIn(
  base: string, deviceToken: string | null, input: { changeToken: string; password: string; deviceName: string },
) {
  return request<SignedIn>(base, 'POST', '/api/auth/change-credentials', deviceAuth(deviceToken), {
    changeToken: input.changeToken, password: input.password, device: { name: input.deviceName },
  });
}

export function changePassword(base: string, token: string, input: { currentPassword: string; password: string }) {
  return request<{ ok: true }>(base, 'POST', '/api/auth/change-credentials', `Bearer ${token}`, input);
}

/** Whether the user has chosen a PIN yet. */
export function pinStatus(base: string, token: string) {
  return request<{ hasPin: boolean }>(base, 'GET', '/api/auth/pin', `Bearer ${token}`);
}

/** Choose a PIN, or change it (then `currentPin` is required). */
export function setPin(base: string, token: string, input: { pin: string; currentPin?: string }) {
  return request<{ hasPin: true }>(base, 'POST', '/api/auth/pin', `Bearer ${token}`, input);
}

/** Checks the 5-digit PIN on the server. */
export function unlock(base: string, token: string, pin: string) {
  return request<{ user: SessionUser }>(base, 'POST', '/api/auth/unlock', `Bearer ${token}`, { pin });
}

export async function logout(base: string, token: string): Promise<void> {
  try { await request(base, 'POST', '/api/auth/logout', `Bearer ${token}`, {}); } catch { /* signed out here anyway */ }
}
