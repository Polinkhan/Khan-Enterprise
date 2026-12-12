// Who is signed in, and the bound API they use. The app keeps no shop data on the phone:
// everything is read from and written to the server. The phone only stores (in the system's
// secure storage) the session token, the phone's device token, the last mobile number and the
// display language. With the PIN lock turned on (off by default, per user on each phone) it asks
// for the PIN when the app opens or comes back after a while; otherwise it opens straight in.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as auth from '@/api/auth';
import { isAuthError, isNetworkError, request, type Method } from '@/api/http';
import { getShop, updateShop, type Api, type ShopInfo } from '@/api/shop';
import { API_URL } from '@/config';
import { can, type Permission } from '@/domain/permissions';
import { DEFAULT_LANG, LangContext, type Lang } from '@/i18n';

/** Ask for the PIN again if the app stays in the background longer than this. */
const IDLE_LOCK_MS = 3 * 60_000;

// Each server registers the phone separately, so the device key and session are kept per server
// (switching to a local test server must not send the live server's key). The live server keeps the
// original names, so phones already in use stay signed in.
const DEFAULT_SERVER = 'https://shop.naeemkhan.xyz';
const perServer = (name: string) =>
  API_URL === DEFAULT_SERVER ? name : `${name}.${API_URL.replace(/^https?:\/\//, '').replace(/[^A-Za-z0-9._-]/g, '_')}`;

const K = { session: perServer('khan.session'), device: perServer('khan.device'), phone: 'khan.lastPhone', lang: 'khan.lang' } as const;
/** "1" when this user turned on the PIN lock on this phone. */
const pinLockKey = (userId: string) => perServer(`khan.pinLock.${userId.replace(/[^A-Za-z0-9._-]/g, '_')}`);

async function readStore(key: string): Promise<string | null> {
  try { return await SecureStore.getItemAsync(key); } catch { return null; }
}
async function writeStore(key: string, value: string | null): Promise<void> {
  try {
    if (value == null) await SecureStore.deleteItemAsync(key);
    else await SecureStore.setItemAsync(key, value);
  } catch { /* storage unavailable: the user signs in again next time */ }
}

export const rememberPhone = (phone: string) => writeStore(K.phone, phone);
export const lastPhone = () => readStore(K.phone);
export const deviceToken = () => readStore(K.device);

export type { SessionUser } from '@/api/auth';

interface SessionValue {
  ready: boolean;
  user: auth.SessionUser | null;
  shop: ShopInfo | null;
  /** Calls the server as the signed-in user. A refused session signs the user out. */
  api: Api;
  apiToken: string | null;
  reloadShop: () => Promise<void>;
  lang: Lang;
  /** Changes this phone's language; for owners also the shop's default. */
  setLang: (l: Lang) => Promise<void>;
  /** After the server accepted mobile number + password. */
  signIn: (r: auth.SignedIn) => Promise<void>;
  /** Signed in, but the PIN must be entered (app start, idle, or "Lock"). Only with the PIN lock on. */
  locked: boolean;
  lock: () => void;
  /** This user's PIN lock on this phone (off until they turn it on in Security). */
  pinLock: boolean;
  setPinLock: (on: boolean) => Promise<void>;
  /** Checks the PIN with the server; resolves when the app is open. */
  unlock: (pin: string) => Promise<void>;
  /** Ends the session here and on the server. Next time needs mobile number and password. */
  signOut: () => Promise<void>;
  can: (p: Permission) => boolean;
  /** The last server call failed for lack of connection (cleared by the next successful call). */
  offline: boolean;
  /** Retries: reloads the shop to check the connection. */
  retry: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<auth.SessionUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [shop, setShop] = useState<ShopInfo | null>(null);
  const [locked, setLocked] = useState(false);
  const [pinLock, setPinLockState] = useState(false);
  const pinLockRef = useRef(false);
  const [offline, setOffline] = useState(false);
  const [localLang, setLocalLang] = useState<Lang | null>(null);
  const backgroundedAt = useRef<number | null>(null);
  // The token is also kept in a ref so API calls made from callbacks always use the current one.
  const tokenRef = useRef<string | null>(null);

  // On start: a phone that was signed in stays signed in; locked only if its user turned the PIN lock on.
  useEffect(() => {
    let live = true;
    (async () => {
      const [saved, l] = await Promise.all([readStore(K.session), readStore(K.lang)]);
      if (!live) return;
      if (l === 'bn' || l === 'en') setLocalLang(l);
      if (saved) {
        try {
          const s = JSON.parse(saved) as { token: string; user: auth.SessionUser };
          const on = (await readStore(pinLockKey(s.user.id))) === '1';
          tokenRef.current = s.token;
          pinLockRef.current = on;
          setPinLockState(on);
          setLocked(on);
          setUser(s.user);
          setToken(s.token);
        } catch { await writeStore(K.session, null); }
      }
      setReady(true);
    })();
    return () => { live = false; };
  }, []);

  const signOut = useCallback(async () => {
    const t = tokenRef.current;
    tokenRef.current = null;
    setUser(null);
    setToken(null);
    setShop(null);
    setLocked(false);
    pinLockRef.current = false;
    setPinLockState(false);
    await writeStore(K.session, null);
    if (t) await auth.logout(API_URL, t);
  }, []);

  const api = useMemo<Api>(() => ({
    async request<T>(method: Method, path: string, body?: unknown): Promise<T> {
      try {
        const out = await request<T>(API_URL, method, `/api${path}`, tokenRef.current ? `Bearer ${tokenRef.current}` : null, body);
        setOffline(false);
        return out;
      } catch (e) {
        setOffline(isNetworkError(e));
        // Session ended on the server (expired, signed out elsewhere, account reset or turned off).
        if (isAuthError(e)) await signOut();
        throw e;
      }
    },
  }), [signOut]);

  const reloadShop = useCallback(async () => { setShop(await getShop(api)); }, [api]);

  const signIn = useCallback(async (r: auth.SignedIn) => {
    tokenRef.current = r.session.token;
    if (r.device.token) await writeStore(K.device, r.device.token);
    await writeStore(K.session, JSON.stringify({ token: r.session.token, user: r.user }));
    const on = (await readStore(pinLockKey(r.user.id))) === '1';
    pinLockRef.current = on;
    setPinLockState(on);
    setToken(r.session.token);
    setUser(r.user);
    setShop(await getShop(api));
    setLocked(false);
  }, [api]);

  const setPinLock = useCallback(async (on: boolean) => {
    if (!user) return;
    await writeStore(pinLockKey(user.id), on ? '1' : null);
    pinLockRef.current = on;
    setPinLockState(on);
    if (!on) setLocked(false);
  }, [user]);

  const unlock = useCallback(async (pin: string) => {
    if (!tokenRef.current) throw new Error('Not signed in');
    try {
      const r = await auth.unlock(API_URL, tokenRef.current, pin);
      // The server is the authority on name and role; keep the saved copy fresh.
      setUser(r.user);
      await writeStore(K.session, JSON.stringify({ token: tokenRef.current, user: r.user }));
      setShop(await getShop(api));
      setLocked(false);
    } catch (e) {
      if (isAuthError(e)) await signOut();
      throw e;
    }
  }, [api, signOut]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        if (pinLockRef.current && backgroundedAt.current && Date.now() - backgroundedAt.current > IDLE_LOCK_MS) setLocked(true);
        backgroundedAt.current = null;
      } else if (backgroundedAt.current == null) {
        backgroundedAt.current = Date.now();
      }
    });
    return () => sub.remove();
  }, []);

  // This phone's own choice wins; otherwise the shop's default language.
  const lang: Lang = localLang ?? shop?.lang ?? DEFAULT_LANG;
  const setLang = async (l: Lang) => {
    setLocalLang(l);
    await writeStore(K.lang, l);
    if (shop && user && can(user.role, 'settings.manage')) setShop(await updateShop(api, { lang: l }));
  };

  const value: SessionValue = {
    ready, user, shop, api, apiToken: token, reloadShop, lang, setLang, signIn, locked,
    lock: () => { if (pinLockRef.current) setLocked(true); }, pinLock, setPinLock, unlock, signOut,
    can: (p) => (user ? can(user.role, p) : false),
    offline,
    retry: () => reloadShop().catch(() => {}),
  };
  return (
    <SessionContext.Provider value={value}>
      <LangContext.Provider value={lang}>{children}</LangContext.Provider>
    </SessionContext.Provider>
  );
}

export function useSession(): SessionValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error('useSession must be used inside SessionProvider');
  return v;
}
