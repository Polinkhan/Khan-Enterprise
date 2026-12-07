// Creating the shop and its owner happens on the server, not in the app: nobody can register
// themselves. Run `npm run create-shop -- --owner "Name" --phone 017XXXXXXXX` once.

import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { normalizeBdPhone } from '../../mobile/src/domain/phone.ts';
import { audit } from '../../mobile/src/db/repo.ts';
import { asDb, newId, q } from './db.ts';
import { DEFAULT_SECRET, getTenant, HttpError, sha256, type Tenant } from './auth.ts';

export interface NewShop {
  ownerName: string;
  ownerPhone: string;
  shopNameEn?: string;
  shopNameBn?: string;
  address?: string;
  lang?: 'en' | 'bn';
}

/** Creates the shop and its owner. The owner starts with password and PIN 00000 and must change both. */
export async function createShop(raw: DatabaseSync, input: NewShop): Promise<{ tenant: Tenant; ownerId: string }> {
  if (getTenant(raw)) throw new HttpError(409, 'This server already has a shop');
  const ownerName = input.ownerName?.trim();
  if (!ownerName) throw new HttpError(400, 'Owner name is required');
  const phone = normalizeBdPhone(input.ownerPhone ?? '');
  if (!phone) throw new HttpError(400, 'Enter a valid Bangladeshi mobile number for the owner');
  const db = q(raw);
  const now = Date.now();
  const tenant: Tenant = { id: newId(), branch_id: newId(), location_id: newId(), owner_id: newId() };
  const salt = randomBytes(16).toString('hex');
  const settings: Record<string, string> = {
    shop_name_bn: input.shopNameBn?.trim() || 'খান এন্টারপ্রাইজ',
    shop_name_en: input.shopNameEn?.trim() || 'Khan Enterprise',
    shop_address: input.address?.trim() ?? '',
    shop_phone: phone,
    memo_footer: 'বিক্রিত মাল ফেরত নেওয়া হয় না',
    memo_paper: '80mm',
    lang: input.lang === 'bn' ? 'bn' : 'en',
  };
  raw.exec('BEGIN');
  try {
    db.run('INSERT INTO tenant (id, branch_id, location_id, owner_id, created_at) VALUES (?, ?, ?, ?, ?)',
      tenant.id, tenant.branch_id, tenant.location_id, tenant.owner_id, now);
    db.run(`INSERT INTO app_user (id, tenant_id, name, phone, role, pin_salt, pin_hash, active, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'owner', ?, ?, 1, ?, ?)`,
      tenant.owner_id, tenant.id, ownerName, phone, salt, sha256(salt + DEFAULT_SECRET), now, now);
    db.run(`INSERT INTO location (id, tenant_id, branch_id, name, kind) VALUES (?, ?, ?, 'দোকান / Shop', 'shop')`,
      tenant.location_id, tenant.id, tenant.branch_id);
    for (const [k, v] of Object.entries(settings)) {
      db.run('INSERT INTO tenant_setting (tenant_id, key, value, updated_at) VALUES (?, ?, ?, ?)', tenant.id, k, v, now);
    }
    await audit(asDb(raw), { tenantId: tenant.id, branchId: tenant.branch_id, userId: tenant.owner_id, deviceId: 'server', newId },
      'create', 'tenant', tenant.id, null, { shop: settings.shop_name_en });
    raw.exec('COMMIT');
  } catch (e) {
    raw.exec('ROLLBACK');
    throw e;
  }
  return { tenant, ownerId: tenant.owner_id };
}
