// Data access + posting logic. Written against a small DB interface so the same code
// runs on expo-sqlite in the app and on node:sqlite in tests.

import type { Role } from '../domain/permissions.ts';
import { toBaseMilli, movingAverage } from '../domain/quantity.ts';
import { isValidPin, normalizeBdPhone } from '../domain/phone.ts';

type Bind = (string | number | null)[];
export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: Bind): Promise<unknown>;
  getAllAsync<T>(sql: string, params: Bind): Promise<T[]>;
  getFirstAsync<T>(sql: string, params: Bind): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

/** Who/where is acting. Every write records this. */
export interface Ctx {
  tenantId: string;
  branchId: string;
  userId: string;
  deviceId: string;
  newId: () => string;
  now?: () => number;
}

const now = (ctx: Ctx) => (ctx.now ? ctx.now() : Date.now());
export const businessDate = (ms: number) => {
  const d = new Date(ms + 6 * 3600_000); // Asia/Dhaka, UTC+6, no DST
  return d.toISOString().slice(0, 10);
};

// ---------- settings ----------

export const SETTING = {
  tenantId: 'tenant_id',
  branchId: 'branch_id',
  deviceId: 'device_id',
  devicePrefix: 'device_prefix',
  shopLocationId: 'shop_location_id',
  shopNameBn: 'shop_name_bn',
  shopNameEn: 'shop_name_en',
  shopAddress: 'shop_address',
  shopPhone: 'shop_phone',
  memoFooter: 'memo_footer',
  memoExtra: 'memo_extra',   // trade licence / bKash merchant no. line
  memoPaper: 'memo_paper',   // a5 | 80mm | 58mm
  lang: 'lang',
} as const;

export async function getSetting(db: Db, key: string): Promise<string | null> {
  const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return r?.value ?? null;
}

export async function setSetting(db: Db, key: string, value: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

export async function audit(
  db: Db, ctx: Ctx, action: string, entity: string, entityId: string | null,
  before: unknown = null, after: unknown = null,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO audit_log (id, tenant_id, user_id, action, entity, entity_id, before_json, after_json, created_at, device_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [ctx.newId(), ctx.tenantId, ctx.userId || null, action, entity, entityId,
      before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after),
      now(ctx), ctx.deviceId],
  );
}

// ---------- first-run setup & users ----------

export type HashFn = (text: string) => Promise<string>;

export interface SetupInput {
  shopNameBn: string;
  shopNameEn: string;
  address: string;
  phone: string;
  ownerName: string;
  ownerPin: string;
  devicePrefix: string;
  lang?: 'en' | 'bn';
}

export async function isSetupDone(db: Db): Promise<boolean> {
  return (await getSetting(db, SETTING.tenantId)) != null;
}

export async function runFirstSetup(
  db: Db, input: SetupInput, newId: () => string, hash: HashFn, salt: string,
): Promise<string> {
  if (!isValidPin(input.ownerPin)) throw new Error('পিন ৫ সংখ্যার হতে হবে / PIN must be 5 digits');
  const ownerPhone = normalizeBdPhone(input.phone);
  if (!ownerPhone) throw new Error('মোবাইল নম্বর ঠিক নেই / Enter a valid mobile number');
  input = { ...input, phone: ownerPhone };
  const tenantId = newId();
  const branchId = newId();
  const deviceId = newId();
  const locationId = newId();
  const ownerId = newId();
  const pinHash = await hash(salt + input.ownerPin);
  const ts = Date.now();
  await db.withTransactionAsync(async () => {
    const s: [string, string][] = [
      [SETTING.tenantId, tenantId], [SETTING.branchId, branchId], [SETTING.deviceId, deviceId],
      [SETTING.devicePrefix, input.devicePrefix.toUpperCase()], [SETTING.shopLocationId, locationId],
      [SETTING.shopNameBn, input.shopNameBn], [SETTING.shopNameEn, input.shopNameEn],
      [SETTING.shopAddress, input.address], [SETTING.shopPhone, input.phone], [SETTING.lang, input.lang ?? 'en'],
      [SETTING.memoFooter, 'বিক্রিত মাল ফেরত নেওয়া হয় না'], // printed memos are always Bangla
    ];
    for (const [k, v] of s) await setSetting(db, k, v);
    await db.runAsync(
      `INSERT INTO location (id, tenant_id, branch_id, name, kind) VALUES (?, ?, ?, 'দোকান / Shop', 'shop')`,
      [locationId, tenantId, branchId],
    );
    await db.runAsync(
      `INSERT INTO app_user (id, tenant_id, name, phone, role, pin_salt, pin_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'owner', ?, ?, ?, ?)`,
      [ownerId, tenantId, input.ownerName, input.phone, salt, pinHash, ts, ts],
    );
    await audit(db, { tenantId, branchId, userId: ownerId, deviceId, newId }, 'setup', 'tenant', tenantId, null, {
      shop: input.shopNameEn,
    });
  });
  return ownerId;
}

export interface UserRow {
  id: string;
  name: string;
  phone: string | null;
  role: Role;
  active: number;
  locked_until: number | null;
}

export async function listUsers(db: Db): Promise<UserRow[]> {
  return db.getAllAsync<UserRow>(
    `SELECT id, name, phone, role, active, locked_until FROM app_user ORDER BY role = 'owner' DESC, name`, [],
  );
}

export async function getUser(db: Db, id: string): Promise<UserRow | null> {
  return db.getFirstAsync<UserRow>('SELECT id, name, phone, role, active, locked_until FROM app_user WHERE id = ?', [id]);
}

export async function createUser(
  db: Db, ctx: Ctx, input: { name: string; phone: string; role: Role; pin: string },
  hash: HashFn, salt: string,
): Promise<string> {
  if (input.role === 'owner') throw new Error('মালিক শুধু সেটআপে তৈরি হয় / Only one owner is created at setup');
  if (!isValidPin(input.pin)) throw new Error('পিন ৫ সংখ্যার হতে হবে / PIN must be 5 digits');
  const phone = normalizeBdPhone(input.phone);
  if (!phone) throw new Error('সঠিক মোবাইল নম্বর দিন, এটা দিয়েই লগইন হবে / Enter a valid mobile number; it is used to sign in');
  const taken = await db.getFirstAsync<{ name: string }>('SELECT name FROM app_user WHERE phone = ?', [phone]);
  if (taken) throw new Error(`এই নম্বর ${taken.name}-এর নামে আছে / This mobile number already belongs to ${taken.name}`);
  input = { ...input, phone };
  const id = ctx.newId();
  const pinHash = await hash(salt + input.pin);
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO app_user (id, tenant_id, name, phone, role, pin_salt, pin_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, ctx.tenantId, input.name, input.phone || null, input.role, salt, pinHash, now(ctx), now(ctx)],
    );
    await audit(db, ctx, 'create', 'app_user', id, null, { name: input.name, role: input.role });
  });
  return id;
}

export async function setUserActive(db: Db, ctx: Ctx, userId: string, active: boolean): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(`UPDATE app_user SET active = ?, updated_at = ? WHERE id = ? AND role <> 'owner'`,
      [active ? 1 : 0, now(ctx), userId]);
    await audit(db, ctx, active ? 'activate' : 'deactivate', 'app_user', userId);
  });
}

export const MAX_PIN_ATTEMPTS = 5;

export type PinResult =
  | { ok: true; user: UserRow }
  | { ok: false; reason: 'wrong_pin' | 'locked' | 'inactive'; attemptsLeft?: number; lockedUntil?: number };

/** Checks a PIN with lockout: after 5 wrong tries the user is locked, doubling each time (1, 2, 4… min). */
export async function findUserByPhone(db: Db, phone: string): Promise<UserRow | null> {
  const p = normalizeBdPhone(phone);
  if (!p) return null;
  return db.getFirstAsync<UserRow>('SELECT id, name, phone, role, active, locked_until FROM app_user WHERE phone = ?', [p]);
}

export async function verifyPin(db: Db, userId: string, pin: string, hash: HashFn, at = Date.now()): Promise<PinResult> {
  const u = await db.getFirstAsync<UserRow & { pin_salt: string; pin_hash: string; failed_attempts: number }>(
    'SELECT * FROM app_user WHERE id = ?', [userId],
  );
  if (!u || !u.active) return { ok: false, reason: 'inactive' };
  if (u.locked_until && u.locked_until > at) return { ok: false, reason: 'locked', lockedUntil: u.locked_until };
  const h = await hash(u.pin_salt + pin);
  if (h === u.pin_hash) {
    await db.runAsync('UPDATE app_user SET failed_attempts = 0, locked_until = NULL WHERE id = ?', [userId]);
    return { ok: true, user: u };
  }
  const attempts = u.failed_attempts + 1;
  if (attempts % MAX_PIN_ATTEMPTS === 0) {
    const minutes = 2 ** (attempts / MAX_PIN_ATTEMPTS - 1);
    const until = at + minutes * 60_000;
    await db.runAsync('UPDATE app_user SET failed_attempts = ?, locked_until = ? WHERE id = ?', [attempts, until, userId]);
    return { ok: false, reason: 'locked', lockedUntil: until };
  }
  await db.runAsync('UPDATE app_user SET failed_attempts = ? WHERE id = ?', [attempts, userId]);
  return { ok: false, reason: 'wrong_pin', attemptsLeft: MAX_PIN_ATTEMPTS - (attempts % MAX_PIN_ATTEMPTS) };
}

// ---------- catalog ----------

export interface UomRow { code: string; name_bn: string; name_en: string; must_be_whole: number }

export async function listUoms(db: Db): Promise<UomRow[]> {
  return db.getAllAsync<UomRow>('SELECT * FROM uom ORDER BY name_en', []);
}

export interface AltUnitInput { uom: string; factorToBase: number; salePrice?: number | null }

export interface ProductInput {
  name: string;
  groupName?: string;
  brand?: string;
  /** A brand picked from the shop's list; wins over `brand` (free text, older callers). */
  brandId?: string | null;
  category?: string;
  /** A category picked from the shop's list; wins over `category` (free text, older callers). */
  categoryId?: string | null;
  size?: string;
  grade?: string;
  color?: string;
  sku?: string;
  barcode?: string;
  baseUom: string;
  salePrice: number;   // poisha per base unit
  minPrice: number;    // poisha per base unit
  reorderLevel: number; // in base units (not milli)
  altUnits: AltUnitInput[];
  openingQty: number;  // in base units
  openingCost: number; // poisha per base unit
}

async function findOrCreateNamed(db: Db, ctx: Ctx, table: 'brand' | 'category', name?: string): Promise<string | null> {
  const n = name?.trim();
  if (!n) return null;
  const r = await db.getFirstAsync<{ id: string }>(`SELECT id FROM ${table} WHERE name = ? COLLATE NOCASE`, [n]);
  if (r) return r.id;
  const id = ctx.newId();
  await db.runAsync(`INSERT INTO ${table} (id, tenant_id, name) VALUES (?, ?, ?)`, [id, ctx.tenantId, n]);
  return id;
}

export async function createProduct(db: Db, ctx: Ctx, p: ProductInput, shopLocationId: string): Promise<string> {
  if (!p.name.trim()) throw new Error('পণ্যের নাম দিন / Product name is required');
  if (p.minPrice > p.salePrice) throw new Error('সর্বনিম্ন দাম বিক্রয় মূল্যের বেশি হতে পারে না / Minimum price cannot exceed sale price');
  const id = ctx.newId();
  const ts = now(ctx);
  await db.withTransactionAsync(async () => {
    const brandId = p.brandId ?? await findOrCreateNamed(db, ctx, 'brand', p.brand);
    const categoryId = p.categoryId ?? await findOrCreateNamed(db, ctx, 'category', p.category);
    await db.runAsync(
      `INSERT INTO product (id, tenant_id, group_name, name, category_id, brand_id, size, grade, color, sku, barcode,
         base_uom, sale_price, min_price, reorder_level, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, ctx.tenantId, p.groupName || null, p.name.trim(), categoryId, brandId, p.size || null, p.grade || null,
        p.color || null, p.sku || null, p.barcode || null, p.baseUom, p.salePrice, p.minPrice,
        toBaseMilli(p.reorderLevel, 1), ts, ts],
    );
    await db.runAsync(
      'INSERT INTO item_uom (product_id, uom_code, factor_to_base, sale_price) VALUES (?, ?, 1, NULL)',
      [id, p.baseUom],
    );
    for (const u of p.altUnits) {
      if (u.uom === p.baseUom) continue;
      if (!(u.factorToBase > 0)) throw new Error(`${u.uom}: একক রূপান্তর ভুল / Invalid conversion for ${u.uom}`);
      await db.runAsync(
        'INSERT INTO item_uom (product_id, uom_code, factor_to_base, sale_price) VALUES (?, ?, ?, ?)',
        [id, u.uom, u.factorToBase, u.salePrice ?? null],
      );
    }
    await db.runAsync('INSERT INTO stock_balance (product_id, location_id, qty_base, avg_cost) VALUES (?, ?, 0, 0)', [
      id, shopLocationId,
    ]);
    if (p.openingQty > 0) {
      await postMovementInTxn(db, ctx, {
        productId: id, locationId: shopLocationId, type: 'opening',
        qty: p.openingQty, uom: p.baseUom, factor: 1, unitCost: p.openingCost,
      });
    }
    await audit(db, ctx, 'create', 'product', id, null, p);
  });
  return id;
}

export async function updateShopSettings(db: Db, ctx: Ctx, values: Partial<Record<keyof typeof SETTING, string>>) {
  const allowed: (keyof typeof SETTING)[] = ['shopNameBn', 'shopNameEn', 'shopAddress', 'shopPhone', 'memoFooter',
    'memoExtra', 'memoPaper', 'lang'];
  await db.withTransactionAsync(async () => {
    for (const k of allowed) {
      const v = values[k];
      if (v == null) continue;
      const before = await getSetting(db, SETTING[k]);
      if (before === v) continue;
      await setSetting(db, SETTING[k], v);
      await audit(db, ctx, 'update', 'settings', SETTING[k], before, v);
    }
  });
}

export async function updateProductPrices(
  db: Db, ctx: Ctx, productId: string, salePrice: number, minPrice: number,
): Promise<void> {
  if (minPrice > salePrice) throw new Error('সর্বনিম্ন দাম বিক্রয় মূল্যের বেশি হতে পারে না / Minimum price cannot exceed sale price');
  await db.withTransactionAsync(async () => {
    const before = await db.getFirstAsync('SELECT sale_price, min_price FROM product WHERE id = ?', [productId]);
    await db.runAsync('UPDATE product SET sale_price = ?, min_price = ?, updated_at = ? WHERE id = ?', [
      salePrice, minPrice, now(ctx), productId,
    ]);
    await audit(db, ctx, 'price_change', 'product', productId, before, { sale_price: salePrice, min_price: minPrice });
  });
}

export interface ProductListRow {
  id: string;
  name: string;
  brand: string | null;
  size: string | null;
  base_uom: string;
  uom_bn: string;
  uom_en: string;
  sale_price: number;
  reorder_level: number;
  qty_base: number;
  avg_cost: number;
  category_id: string | null;
  category: string | null;
  /** Set by the server when the item has a photo (last change time, for cache busting). */
  photo_at?: number | null;
}

/** Items matching the search; with `categoryId`, only that category and the categories under it. */
export async function listProducts(db: Db, search = '', onlyLow = false, categoryId?: string): Promise<ProductListRow[]> {
  const q = `%${search.trim()}%`;
  const params: (string | number)[] = [q, q, q, q, search.trim(), search.trim()];
  if (categoryId) params.push(categoryId, categoryId);
  return db.getAllAsync<ProductListRow>(
    `SELECT p.id, p.name, b.name AS brand, p.size, p.base_uom, u.name_bn AS uom_bn, u.name_en AS uom_en, p.sale_price, p.reorder_level,
            p.category_id, c.name AS category,
            COALESCE(SUM(sb.qty_base), 0) AS qty_base, COALESCE(MAX(sb.avg_cost), 0) AS avg_cost
       FROM product p
       JOIN uom u ON u.code = p.base_uom
       LEFT JOIN brand b ON b.id = p.brand_id
       LEFT JOIN category c ON c.id = p.category_id
       LEFT JOIN stock_balance sb ON sb.product_id = p.id
      WHERE p.active = 1
        AND (p.name LIKE ? OR IFNULL(b.name,'') LIKE ? OR IFNULL(p.size,'') LIKE ? OR IFNULL(c.name,'') LIKE ?
             OR IFNULL(p.sku,'') = ? OR IFNULL(p.barcode,'') = ?)
        ${categoryId ? 'AND (p.category_id = ? OR c.parent_id = ?)' : ''}
      GROUP BY p.id
     ${onlyLow ? 'HAVING qty_base <= p.reorder_level' : ''}
      ORDER BY p.name`,
    params,
  );
}

// ---------- brands ----------

export interface BrandRow { id: string; name: string; product_count: number }

export async function listBrands(db: Db): Promise<BrandRow[]> {
  return db.getAllAsync<BrandRow>(
    `SELECT b.id, b.name, (SELECT COUNT(*) FROM product p WHERE p.brand_id = b.id AND p.active = 1) AS product_count
       FROM brand b ORDER BY b.name COLLATE NOCASE`, [],
  );
}

async function assertBrandNameFree(db: Db, name: string, exceptId?: string) {
  const dup = await db.getFirstAsync<{ id: string }>('SELECT id FROM brand WHERE name = ? COLLATE NOCASE AND id <> ?', [name, exceptId ?? '']);
  if (dup) throw new Error('এই নামে ব্র্যান্ড আগেই আছে / A brand with this name already exists');
}

export async function createBrand(db: Db, ctx: Ctx, rawName: string): Promise<string> {
  const name = rawName.trim();
  if (!name) throw new Error('ব্র্যান্ডের নাম দিন / Enter a brand name');
  const id = ctx.newId();
  await db.withTransactionAsync(async () => {
    await assertBrandNameFree(db, name);
    await db.runAsync('INSERT INTO brand (id, tenant_id, name) VALUES (?, ?, ?)', [id, ctx.tenantId, name]);
    await audit(db, ctx, 'create', 'brand', id, null, { name });
  });
  return id;
}

export async function renameBrand(db: Db, ctx: Ctx, id: string, rawName: string): Promise<void> {
  const name = rawName.trim();
  if (!name) throw new Error('ব্র্যান্ডের নাম দিন / Enter a brand name');
  await db.withTransactionAsync(async () => {
    const before = await db.getFirstAsync<{ name: string }>('SELECT name FROM brand WHERE id = ?', [id]);
    if (!before) throw new Error('ব্র্যান্ড পাওয়া যায়নি / Brand not found');
    await assertBrandNameFree(db, name, id);
    await db.runAsync('UPDATE brand SET name = ? WHERE id = ?', [name, id]);
    await audit(db, ctx, 'rename', 'brand', id, { name: before.name }, { name });
  });
}

/** Only a brand no item uses can go. */
export async function deleteBrand(db: Db, ctx: Ctx, id: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    const before = await db.getFirstAsync<{ name: string }>('SELECT name FROM brand WHERE id = ?', [id]);
    if (!before) throw new Error('ব্র্যান্ড পাওয়া যায়নি / Brand not found');
    const used = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM product WHERE brand_id = ?', [id]);
    if (used && used.n > 0) throw new Error('এই ব্র্যান্ডের পণ্য আছে / Items still use this brand');
    await db.runAsync('DELETE FROM brand WHERE id = ?', [id]);
    await audit(db, ctx, 'delete', 'brand', id, { name: before.name }, null);
  });
}

// ---------- units ----------
// The shop starts with common units (piece, feet, length…) and can add its own (e.g. "গজ").

export interface UomUsageRow extends UomRow { product_count: number }

export async function listUomsWithUsage(db: Db): Promise<UomUsageRow[]> {
  return db.getAllAsync<UomUsageRow>(
    `SELECT u.*, (SELECT COUNT(DISTINCT iu.product_id) FROM item_uom iu WHERE iu.uom_code = u.code) AS product_count
       FROM uom u ORDER BY u.name_en COLLATE NOCASE`, [],
  );
}

interface UomInput { nameBn: string; nameEn: string; mustBeWhole: boolean }

function cleanUom(input: UomInput) {
  const bn = input.nameBn.trim();
  const en = input.nameEn.trim();
  if (!bn && !en) throw new Error('এককের নাম দিন / Enter a unit name');
  // One name is enough; it is shown in both languages then.
  return { bn: bn || en, en: en || bn, whole: input.mustBeWhole ? 1 : 0 };
}

async function assertUomNameFree(db: Db, bn: string, en: string, exceptCode?: string) {
  const dup = await db.getFirstAsync<{ code: string }>(
    'SELECT code FROM uom WHERE (name_bn = ? COLLATE NOCASE OR name_en = ? COLLATE NOCASE) AND code <> ?', [bn, en, exceptCode ?? ''],
  );
  if (dup) throw new Error('এই নামে একক আগেই আছে / A unit with this name already exists');
}

export async function createUom(db: Db, ctx: Ctx, input: UomInput): Promise<string> {
  const u = cleanUom(input);
  const code = `u_${ctx.newId().replace(/-/g, '').slice(-10)}`;
  await db.withTransactionAsync(async () => {
    await assertUomNameFree(db, u.bn, u.en);
    await db.runAsync('INSERT INTO uom (code, name_bn, name_en, must_be_whole) VALUES (?, ?, ?, ?)', [code, u.bn, u.en, u.whole]);
    await audit(db, ctx, 'create', 'uom', code, null, { name_bn: u.bn, name_en: u.en, must_be_whole: u.whole });
  });
  return code;
}

/** Renaming is safe: items keep the unit's code. Whole-number rule only changes for later entries. */
export async function updateUom(db: Db, ctx: Ctx, code: string, input: UomInput): Promise<void> {
  const u = cleanUom(input);
  await db.withTransactionAsync(async () => {
    const before = await db.getFirstAsync<UomRow>('SELECT * FROM uom WHERE code = ?', [code]);
    if (!before) throw new Error('একক পাওয়া যায়নি / Unit not found');
    await assertUomNameFree(db, u.bn, u.en, code);
    await db.runAsync('UPDATE uom SET name_bn = ?, name_en = ?, must_be_whole = ? WHERE code = ?', [u.bn, u.en, u.whole, code]);
    await audit(db, ctx, 'update', 'uom', code, before, { name_bn: u.bn, name_en: u.en, must_be_whole: u.whole });
  });
}

/** Only a unit no item uses can go. */
export async function deleteUom(db: Db, ctx: Ctx, code: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    const before = await db.getFirstAsync<UomRow>('SELECT * FROM uom WHERE code = ?', [code]);
    if (!before) throw new Error('একক পাওয়া যায়নি / Unit not found');
    const used = await db.getFirstAsync<{ n: number }>(
      'SELECT (SELECT COUNT(*) FROM item_uom WHERE uom_code = ?) + (SELECT COUNT(*) FROM product WHERE base_uom = ?) AS n', [code, code],
    );
    if (used && used.n > 0) throw new Error('এই একক কোনো পণ্যে ব্যবহার হচ্ছে / Items still use this unit');
    await db.runAsync('DELETE FROM uom WHERE code = ?', [code]);
    await audit(db, ctx, 'delete', 'uom', code, before, null);
  });
}

// ---------- categories ----------
// Two levels are enough for the shop: e.g. "স্যানিটারি" with "পাইপ" and "ফিটিংস" under it.

export interface CategoryRow { id: string; name: string; parent_id: string | null; product_count: number }

export async function listCategories(db: Db): Promise<CategoryRow[]> {
  return db.getAllAsync<CategoryRow>(
    `SELECT c.id, c.name, c.parent_id,
            (SELECT COUNT(*) FROM product p WHERE p.category_id = c.id AND p.active = 1) AS product_count
       FROM category c ORDER BY c.name COLLATE NOCASE`, [],
  );
}

async function assertCategoryNameFree(db: Db, name: string, parentId: string | null, exceptId?: string) {
  const dup = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM category WHERE name = ? COLLATE NOCASE AND IFNULL(parent_id, '') = ? AND id <> ?`,
    [name, parentId ?? '', exceptId ?? ''],
  );
  if (dup) throw new Error('এই নামে ক্যাটাগরি আগেই আছে / A category with this name already exists');
}

export async function createCategory(db: Db, ctx: Ctx, input: { name: string; parentId?: string | null }): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error('ক্যাটাগরির নাম দিন / Enter a category name');
  const parentId = input.parentId || null;
  if (parentId) {
    const parent = await db.getFirstAsync<{ parent_id: string | null }>('SELECT parent_id FROM category WHERE id = ?', [parentId]);
    if (!parent) throw new Error('মূল ক্যাটাগরি পাওয়া যায়নি / Parent category not found');
    if (parent.parent_id) throw new Error('দুই ধাপের বেশি ক্যাটাগরি হয় না / Categories can only be two levels deep');
  }
  const id = ctx.newId();
  await db.withTransactionAsync(async () => {
    await assertCategoryNameFree(db, name, parentId);
    await db.runAsync('INSERT INTO category (id, tenant_id, parent_id, name) VALUES (?, ?, ?, ?)', [id, ctx.tenantId, parentId, name]);
    await audit(db, ctx, 'create', 'category', id, null, { name, parent_id: parentId });
  });
  return id;
}

export async function renameCategory(db: Db, ctx: Ctx, id: string, newName: string): Promise<void> {
  const name = newName.trim();
  if (!name) throw new Error('ক্যাটাগরির নাম দিন / Enter a category name');
  await db.withTransactionAsync(async () => {
    const before = await db.getFirstAsync<{ name: string; parent_id: string | null }>('SELECT name, parent_id FROM category WHERE id = ?', [id]);
    if (!before) throw new Error('ক্যাটাগরি পাওয়া যায়নি / Category not found');
    await assertCategoryNameFree(db, name, before.parent_id, id);
    await db.runAsync('UPDATE category SET name = ? WHERE id = ?', [name, id]);
    await audit(db, ctx, 'rename', 'category', id, { name: before.name }, { name });
  });
}

/** Only an empty category can go: no items in it and nothing under it. */
export async function deleteCategory(db: Db, ctx: Ctx, id: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    const before = await db.getFirstAsync<{ name: string }>('SELECT name FROM category WHERE id = ?', [id]);
    if (!before) throw new Error('ক্যাটাগরি পাওয়া যায়নি / Category not found');
    const used = await db.getFirstAsync<{ n: number }>(
      `SELECT (SELECT COUNT(*) FROM product WHERE category_id = ?) + (SELECT COUNT(*) FROM category WHERE parent_id = ?) AS n`, [id, id],
    );
    if (used && used.n > 0) throw new Error('এই ক্যাটাগরিতে পণ্য বা ভেতরে ক্যাটাগরি আছে / This category still has items or sub-categories');
    await db.runAsync('DELETE FROM category WHERE id = ?', [id]);
    await audit(db, ctx, 'delete', 'category', id, { name: before.name }, null);
  });
}

export interface ProductDetail extends ProductListRow {
  min_price: number;
  grade: string | null;
  color: string | null;
  sku: string | null;
  barcode: string | null;
  category: string | null;
  units: { uom_code: string; name_bn: string; name_en: string; factor_to_base: number; sale_price: number | null }[];
  movements: { id: string; movement_type: string; qty_base: number; unit_cost: number; reason: string | null;
    business_date: string; created_by_name: string | null; txn_uom: string | null; txn_qty: number | null }[];
}

export async function getProduct(db: Db, id: string): Promise<ProductDetail | null> {
  const p = await db.getFirstAsync<ProductDetail>(
    `SELECT p.*, b.name AS brand, c.name AS category, u.name_bn AS uom_bn, u.name_en AS uom_en,
            COALESCE((SELECT SUM(qty_base) FROM stock_balance WHERE product_id = p.id), 0) AS qty_base,
            COALESCE((SELECT MAX(avg_cost) FROM stock_balance WHERE product_id = p.id), 0) AS avg_cost
       FROM product p JOIN uom u ON u.code = p.base_uom
       LEFT JOIN brand b ON b.id = p.brand_id LEFT JOIN category c ON c.id = p.category_id
      WHERE p.id = ?`, [id],
  );
  if (!p) return null;
  p.units = await db.getAllAsync(
    `SELECT iu.uom_code, u.name_bn, u.name_en, iu.factor_to_base, iu.sale_price
       FROM item_uom iu JOIN uom u ON u.code = iu.uom_code WHERE iu.product_id = ? ORDER BY iu.factor_to_base`, [id],
  );
  p.movements = await db.getAllAsync(
    `SELECT m.id, m.movement_type, m.qty_base, m.unit_cost, m.reason, m.business_date, m.txn_uom, m.txn_qty,
            au.name AS created_by_name
       FROM stock_movement m LEFT JOIN app_user au ON au.id = m.created_by
      WHERE m.product_id = ? ORDER BY m.created_at DESC LIMIT 50`, [id],
  );
  return p;
}

// ---------- stock ----------

export type MovementType =
  | 'opening' | 'purchase_receipt' | 'purchase_return' | 'sale_issue' | 'sale_return'
  | 'adjustment_in' | 'adjustment_out' | 'damage_out' | 'count_correction';

const OUTBOUND: ReadonlySet<MovementType> = new Set(['purchase_return', 'sale_issue', 'adjustment_out', 'damage_out']);
const COST_SETTING: ReadonlySet<MovementType> = new Set(['opening', 'purchase_receipt']);

export interface MovementInput {
  productId: string;
  locationId: string;
  type: MovementType;
  qty: number;        // positive, in `uom`
  uom: string;
  factor: number;     // factor_to_base of `uom`
  unitCost?: number;  // poisha per BASE unit; required for opening / purchase_receipt
  reason?: string;
  sourceType?: string;
  sourceId?: string;
  reversesMovementId?: string;
}

/** Posts one stock movement and updates the balance cache. Must be called inside a transaction.
 *  Returns the movement id and the unit cost (poisha per base unit) it was valued at. */
export async function postMovementInTxn(db: Db, ctx: Ctx, m: MovementInput): Promise<{ id: string; unitCost: number }> {
  if (!(m.qty > 0)) throw new Error('পরিমাণ শূন্যের বেশি হতে হবে / Quantity must be positive');
  const magnitude = toBaseMilli(m.qty, m.factor);
  const signed = OUTBOUND.has(m.type) ? -magnitude : magnitude;
  const bal = await db.getFirstAsync<{ qty_base: number; avg_cost: number }>(
    'SELECT qty_base, avg_cost FROM stock_balance WHERE product_id = ? AND location_id = ?', [m.productId, m.locationId],
  );
  const curQty = bal?.qty_base ?? 0;
  const curAvg = bal?.avg_cost ?? 0;
  let unitCost = curAvg;
  let newAvg = curAvg;
  if (COST_SETTING.has(m.type)) {
    if (m.unitCost == null || m.unitCost < 0) throw new Error('ক্রয়মূল্য দিন / Unit cost is required');
    unitCost = m.unitCost;
    newAvg = movingAverage(curQty, curAvg, magnitude, unitCost);
  }
  const id = ctx.newId();
  const ts = now(ctx);
  await db.runAsync(
    `INSERT INTO stock_movement (id, tenant_id, branch_id, product_id, location_id, qty_base, unit_cost, movement_type,
       txn_uom, txn_qty, txn_factor, source_type, source_id, reverses_movement_id, reason, business_date, created_at,
       created_by, device_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, ctx.tenantId, ctx.branchId, m.productId, m.locationId, signed, unitCost, m.type, m.uom, m.qty, m.factor,
      m.sourceType ?? null, m.sourceId ?? null, m.reversesMovementId ?? null, m.reason ?? null, businessDate(ts), ts,
      ctx.userId, ctx.deviceId],
  );
  await db.runAsync(
    `INSERT INTO stock_balance (product_id, location_id, qty_base, avg_cost) VALUES (?, ?, ?, ?)
     ON CONFLICT(product_id, location_id) DO UPDATE SET qty_base = qty_base + excluded.qty_base, avg_cost = ?`,
    [m.productId, m.locationId, signed, newAvg, newAvg],
  );
  return { id, unitCost };
}

export async function postStockMovement(db: Db, ctx: Ctx, m: MovementInput): Promise<string> {
  if ((m.type === 'adjustment_in' || m.type === 'adjustment_out' || m.type === 'damage_out') && !m.reason?.trim()) {
    throw new Error('সমন্বয়ের কারণ লিখুন / A reason is required for adjustments');
  }
  let id = '';
  await db.withTransactionAsync(async () => {
    ({ id } = await postMovementInTxn(db, ctx, m));
    await audit(db, ctx, 'stock_' + m.type, 'product', m.productId, null, m);
  });
  return id;
}

/**
 * Recomputes the cached balance and moving-average cost for one product from its movements.
 * Used after rows arrive from another phone, since their order may interleave with local ones.
 */
export async function rebuildStockBalance(db: Db, productId: string): Promise<void> {
  const moves = await db.getAllAsync<{ location_id: string; qty_base: number; unit_cost: number; movement_type: string }>(
    `SELECT location_id, qty_base, unit_cost, movement_type FROM stock_movement
      WHERE product_id = ? ORDER BY created_at, id`, [productId],
  );
  const byLoc = new Map<string, { qty: number; avg: number }>();
  for (const m of moves) {
    const cur = byLoc.get(m.location_id) ?? { qty: 0, avg: 0 };
    if (COST_SETTING.has(m.movement_type as MovementType)) cur.avg = movingAverage(cur.qty, cur.avg, m.qty_base, m.unit_cost);
    cur.qty += m.qty_base;
    byLoc.set(m.location_id, cur);
  }
  for (const [loc, v] of byLoc) {
    await db.runAsync(
      `INSERT INTO stock_balance (product_id, location_id, qty_base, avg_cost) VALUES (?, ?, ?, ?)
       ON CONFLICT(product_id, location_id) DO UPDATE SET qty_base = excluded.qty_base, avg_cost = excluded.avg_cost`,
      [productId, loc, v.qty, v.avg],
    );
  }
}

/** Nightly check: the cache must equal the sum of the ledger. Returns mismatched product ids. */
export async function checkStockIntegrity(db: Db): Promise<string[]> {
  const rows = await db.getAllAsync<{ product_id: string }>(
    `SELECT sb.product_id FROM stock_balance sb
      LEFT JOIN (SELECT product_id, location_id, SUM(qty_base) AS s FROM stock_movement GROUP BY product_id, location_id) m
        ON m.product_id = sb.product_id AND m.location_id = sb.location_id
      WHERE sb.qty_base <> COALESCE(m.s, 0)`, [],
  );
  return rows.map((r) => r.product_id);
}

// ---------- parties & baki ledger ----------

export type PartyKind = 'customer' | 'supplier' | 'both' | 'mistri';

export interface PartyInput {
  kind: PartyKind;
  name: string;
  phone: string;
  address: string;
  note?: string;
  creditLimit?: number | null;
  smsConsent: boolean;
  openingDue: number; // poisha; >0 = they owe us
}

export async function createParty(db: Db, ctx: Ctx, p: PartyInput): Promise<string> {
  if (!p.name.trim()) throw new Error('নাম দিন / Name is required');
  const phone = p.phone.replace(/[^\d+]/g, '');
  const id = ctx.newId();
  const ts = now(ctx);
  await db.withTransactionAsync(async () => {
    if (phone) {
      const dup = await db.getFirstAsync<{ name: string }>('SELECT name FROM party WHERE phone = ?', [phone]);
      if (dup) throw new Error(`এই নম্বর ${dup.name}-এর নামে আছে / This phone number already belongs to ${dup.name}`);
    }
    await db.runAsync(
      `INSERT INTO party (id, tenant_id, kind, name, phone, address, note, credit_limit, consent_sms_at, owner_user_id,
         created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, ctx.tenantId, p.kind, p.name.trim(), phone || null, p.address || null, p.note || null,
        p.creditLimit ?? null, p.smsConsent ? ts : null, ctx.userId, ts, ts],
    );
    if (p.openingDue !== 0) {
      await db.runAsync(
        `INSERT INTO ledger_entry (id, tenant_id, branch_id, party_id, debit, credit, entry_type, note, business_date,
           created_at, created_by, device_id) VALUES (?, ?, ?, ?, ?, ?, 'opening', 'Opening balance', ?, ?, ?, ?)`,
        [ctx.newId(), ctx.tenantId, ctx.branchId, id, Math.max(p.openingDue, 0), Math.max(-p.openingDue, 0),
          businessDate(ts), ts, ctx.userId, ctx.deviceId],
      );
    }
    await audit(db, ctx, 'create', 'party', id, null, { ...p, phone });
  });
  return id;
}

export interface PartyListRow {
  id: string;
  kind: PartyKind;
  name: string;
  phone: string | null;
  address: string | null;
  balance: number; // poisha, >0 = they owe us
  last_activity: number | null;
}

export async function listParties(
  db: Db, opts: { search?: string; kind?: PartyKind | 'all'; onlyDue?: boolean; ownerUserId?: string } = {},
): Promise<PartyListRow[]> {
  const q = `%${(opts.search ?? '').trim()}%`;
  const where: string[] = ['p.active = 1', '(p.name LIKE ? OR IFNULL(p.phone, \'\') LIKE ?)'];
  const params: Bind = [q, q];
  if (opts.kind && opts.kind !== 'all') { where.push('p.kind = ?'); params.push(opts.kind); }
  if (opts.ownerUserId) { where.push('p.owner_user_id = ?'); params.push(opts.ownerUserId); }
  return db.getAllAsync<PartyListRow>(
    `SELECT p.id, p.kind, p.name, p.phone, p.address,
            COALESCE(SUM(l.debit - l.credit), 0) AS balance, MAX(l.created_at) AS last_activity
       FROM party p LEFT JOIN ledger_entry l ON l.party_id = p.id
      WHERE ${where.join(' AND ')}
      GROUP BY p.id
     ${opts.onlyDue ? 'HAVING balance > 0' : ''}
      ORDER BY ${opts.onlyDue ? 'balance DESC' : 'p.name'}`,
    params,
  );
}

export interface LedgerRow {
  id: string;
  entry_type: string;
  debit: number;
  credit: number;
  note: string | null;
  business_date: string;
  created_at: number;
  created_by_name: string | null;
  method: string | null;
  trx_id: string | null;
  reversed: number;
  source_type: string | null;
  source_id: string | null;
  memo_id: string | null;
  running: number;
}

export async function getParty(db: Db, id: string) {
  const party = await db.getFirstAsync<PartyListRow & { note: string | null; credit_limit: number | null;
    consent_sms_at: number | null }>(
    `SELECT p.*, COALESCE((SELECT SUM(debit - credit) FROM ledger_entry WHERE party_id = p.id), 0) AS balance
       FROM party p WHERE p.id = ?`, [id],
  );
  if (!party) return null;
  const rows = await db.getAllAsync<Omit<LedgerRow, 'running'>>(
    `SELECT l.id, l.entry_type, l.debit, l.credit, l.note, l.business_date, l.created_at, au.name AS created_by_name,
            pay.method, pay.trx_id, l.source_type, l.source_id,
            CASE WHEN l.source_type = 'sales_document' THEN l.source_id
                 WHEN pay.source_type = 'sales_document' THEN pay.source_id END AS memo_id,
            EXISTS (SELECT 1 FROM ledger_entry r WHERE r.reverses_entry_id = l.id) AS reversed
       FROM ledger_entry l
       LEFT JOIN app_user au ON au.id = l.created_by
       LEFT JOIN payment pay ON l.source_type = 'payment' AND pay.id = l.source_id
      WHERE l.party_id = ? ORDER BY l.created_at, l.id`, [id],
  );
  let running = 0;
  const ledger: LedgerRow[] = rows.map((r) => {
    running += r.debit - r.credit;
    return { ...r, running };
  });
  return { party, ledger: ledger.reverse() };
}

export type PayMethod = 'cash' | 'bkash' | 'nagad' | 'rocket' | 'upay' | 'bank' | 'card' | 'cheque';

/** Customer pays off baki: records a payment and credits their ledger. */
export async function receivePayment(
  db: Db, ctx: Ctx, input: { partyId: string; amount: number; method: PayMethod; trxId?: string; note?: string },
): Promise<string> {
  if (!(input.amount > 0)) throw new Error('টাকার পরিমাণ শূন্যের বেশি হতে হবে / Amount must be more than zero');
  if (input.method !== 'cash' && input.method !== 'cheque' && input.method !== 'card' && !input.trxId?.trim()) {
    throw new Error('Transaction ID is required for mobile wallet / bank payments');
  }
  const paymentId = ctx.newId();
  const ts = now(ctx);
  const bd = businessDate(ts);
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO payment (id, tenant_id, branch_id, party_id, direction, amount, method, trx_id, note, business_date,
         created_at, created_by, device_id) VALUES (?, ?, ?, ?, 'in', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [paymentId, ctx.tenantId, ctx.branchId, input.partyId, input.amount, input.method, input.trxId?.trim() || null,
        input.note || null, bd, ts, ctx.userId, ctx.deviceId],
    );
    await db.runAsync(
      `INSERT INTO ledger_entry (id, tenant_id, branch_id, party_id, debit, credit, entry_type, source_type, source_id,
         note, business_date, created_at, created_by, device_id)
       VALUES (?, ?, ?, ?, 0, ?, 'payment', 'payment', ?, ?, ?, ?, ?, ?)`,
      [ctx.newId(), ctx.tenantId, ctx.branchId, input.partyId, input.amount, paymentId, input.note || null, bd, ts,
        ctx.userId, ctx.deviceId],
    );
    await audit(db, ctx, 'receive_payment', 'party', input.partyId, null, input);
  });
  return paymentId;
}

/** Adds a due manually (e.g. sale recorded before memos exist in the app). */
export async function addDue(db: Db, ctx: Ctx, partyId: string, amount: number, note: string): Promise<void> {
  if (!(amount > 0)) throw new Error('টাকার পরিমাণ শূন্যের বেশি হতে হবে / Amount must be more than zero');
  if (!note.trim()) throw new Error('নোট লিখুন / A note is required');
  const ts = now(ctx);
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO ledger_entry (id, tenant_id, branch_id, party_id, debit, credit, entry_type, note, business_date,
         created_at, created_by, device_id) VALUES (?, ?, ?, ?, ?, 0, 'adjustment', ?, ?, ?, ?, ?)`,
      [ctx.newId(), ctx.tenantId, ctx.branchId, partyId, amount, note.trim(), businessDate(ts), ts, ctx.userId, ctx.deviceId],
    );
    await audit(db, ctx, 'add_due', 'party', partyId, null, { amount, note });
  });
}

/** Cancels a ledger entry by posting its mirror image. The original stays visible. */
export async function reverseLedgerEntry(db: Db, ctx: Ctx, entryId: string, reason: string): Promise<void> {
  if (!reason.trim()) throw new Error('কারণ লিখুন / A reason is required');
  await db.withTransactionAsync(async () => {
    const e = await db.getFirstAsync<{ party_id: string; debit: number; credit: number; entry_type: string;
      source_type: string | null; from_memo: number }>(
      `SELECT l.party_id, l.debit, l.credit, l.entry_type, l.source_type,
              EXISTS (SELECT 1 FROM payment p WHERE l.source_type = 'payment' AND p.id = l.source_id
                        AND p.source_type = 'sales_document') AS from_memo
         FROM ledger_entry l WHERE l.id = ?`, [entryId],
    );
    if (!e) throw new Error('এন্ট্রি পাওয়া যায়নি / Entry not found');
    if (e.entry_type === 'reversal') throw new Error('বাতিল এন্ট্রি আবার বাতিল করা যায় না / A reversal cannot be reversed');
    if (e.entry_type === 'sale' || e.source_type === 'payment' && e.from_memo) {
      throw new Error('মেমোর এন্ট্রি মেমো বাতিল করে ঠিক করুন / Cancel the memo instead');
    }
    const already = await db.getFirstAsync('SELECT 1 FROM ledger_entry WHERE reverses_entry_id = ?', [entryId]);
    if (already) throw new Error('এই এন্ট্রি আগেই বাতিল / This entry is already reversed');
    const ts = now(ctx);
    await db.runAsync(
      `INSERT INTO ledger_entry (id, tenant_id, branch_id, party_id, debit, credit, entry_type, reverses_entry_id, note,
         business_date, created_at, created_by, device_id) VALUES (?, ?, ?, ?, ?, ?, 'reversal', ?, ?, ?, ?, ?, ?)`,
      [ctx.newId(), ctx.tenantId, ctx.branchId, e.party_id, e.credit, e.debit, entryId, reason.trim(), businessDate(ts), ts,
        ctx.userId, ctx.deviceId],
    );
    await audit(db, ctx, 'reverse', 'ledger_entry', entryId, e, { reason });
  });
}

// ---------- dashboard ----------

export async function dashboardSummary(db: Db, today: string) {
  const dues = await db.getFirstAsync<{ total: number; count: number }>(
    `SELECT COALESCE(SUM(b), 0) AS total, COUNT(*) AS count FROM
       (SELECT SUM(debit - credit) AS b FROM ledger_entry GROUP BY party_id HAVING b > 0)`, [],
  );
  const collected = await db.getFirstAsync<{ total: number }>(
    `SELECT COALESCE(SUM(amount), 0) AS total FROM payment WHERE direction = 'in' AND business_date = ?`, [today],
  );
  const low = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) AS count FROM (
       SELECT p.id FROM product p LEFT JOIN stock_balance sb ON sb.product_id = p.id
        WHERE p.active = 1 GROUP BY p.id HAVING COALESCE(SUM(sb.qty_base), 0) <= p.reorder_level)`, [],
  );
  const stockValue = await db.getFirstAsync<{ total: number }>(
    `SELECT COALESCE(SUM(qty_base * avg_cost / 1000), 0) AS total FROM stock_balance WHERE qty_base > 0`, [],
  );
  return {
    duesTotal: dues?.total ?? 0,
    duesCount: dues?.count ?? 0,
    collectedToday: collected?.total ?? 0,
    lowStockCount: low?.count ?? 0,
    stockValue: Math.round(stockValue?.total ?? 0),
  };
}
