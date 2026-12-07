import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import * as Crypto from 'expo-crypto';
import * as repo from '@/db/repo';
import { uuidv7 } from '@/domain/ids';
import { can, type Permission } from '@/domain/permissions';

export const newId = () => uuidv7((n) => Crypto.getRandomBytes(n));
export const hashPin: repo.HashFn = (s) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, s);
export const newSalt = () => Array.from(Crypto.getRandomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');

/** Lock the app if it stays in the background longer than this. */
const IDLE_LOCK_MS = 3 * 60_000;

interface Shop {
  tenantId: string;
  branchId: string;
  deviceId: string;
  devicePrefix: string;
  shopLocationId: string;
  nameBn: string;
  nameEn: string;
  address: string;
  phone: string;
  memoFooter: string;
  memoExtra: string;
  memoPaper: 'a5' | '80mm' | '58mm';
}

interface SessionValue {
  db: repo.Db;
  ready: boolean;
  shop: Shop | null;
  user: repo.UserRow | null;
  ctx: repo.Ctx | null;
  reloadShop: () => Promise<void>;
  signIn: (u: repo.UserRow) => void;
  signOut: () => void;
  can: (p: Permission) => boolean;
}

const SessionContext = createContext<SessionValue | null>(null);

async function fetchShop(db: repo.Db): Promise<Shop | null> {
  if (!(await repo.isSetupDone(db))) return null;
  const g = (k: string) => repo.getSetting(db, k).then((v) => v ?? '');
  return {
    tenantId: await g(repo.SETTING.tenantId),
    branchId: await g(repo.SETTING.branchId),
    deviceId: await g(repo.SETTING.deviceId),
    devicePrefix: await g(repo.SETTING.devicePrefix),
    shopLocationId: await g(repo.SETTING.shopLocationId),
    nameBn: await g(repo.SETTING.shopNameBn),
    nameEn: await g(repo.SETTING.shopNameEn),
    address: await g(repo.SETTING.shopAddress),
    phone: await g(repo.SETTING.shopPhone),
    memoFooter: await g(repo.SETTING.memoFooter),
    memoExtra: await g(repo.SETTING.memoExtra),
    memoPaper: ((await g(repo.SETTING.memoPaper)) || '80mm') as Shop['memoPaper'],
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const sqlite = useSQLiteContext();
  const db = sqlite as unknown as repo.Db; // expo-sqlite matches the Db interface
  const [shop, setShop] = useState<Shop | null>(null);
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<repo.UserRow | null>(null);
  const backgroundedAt = useRef<number | null>(null);

  const reloadShop = useCallback(async () => {
    setShop(await fetchShop(db));
    setReady(true);
  }, [db]);

  useEffect(() => {
    let live = true;
    fetchShop(db).then((v) => {
      if (!live) return;
      setShop(v);
      setReady(true);
    });
    return () => { live = false; };
  }, [db]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        if (backgroundedAt.current && Date.now() - backgroundedAt.current > IDLE_LOCK_MS) setUser(null);
        backgroundedAt.current = null;
      } else if (backgroundedAt.current == null) {
        backgroundedAt.current = Date.now();
      }
    });
    return () => sub.remove();
  }, []);

  const ctx = useMemo<repo.Ctx | null>(
    () => (shop && user ? { tenantId: shop.tenantId, branchId: shop.branchId, deviceId: shop.deviceId, userId: user.id, newId } : null),
    [shop, user],
  );

  const value: SessionValue = {
    db,
    ready,
    shop,
    user,
    ctx,
    reloadShop,
    signIn: setUser,
    signOut: () => setUser(null),
    can: (p) => (user ? can(user.role, p) : false),
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error('useSession must be used inside SessionProvider');
  return v;
}

/** For screens that need a signed-in user. Throws only if used outside the signed-in stack. */
export function useAuthed() {
  const s = useSession();
  if (!s.user || !s.ctx || !s.shop) throw new Error('Not signed in');
  return { ...s, user: s.user, ctx: s.ctx, shop: s.shop };
}
