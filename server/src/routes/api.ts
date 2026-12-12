// REST API for signed-in users (e.g. an owner dashboard or integrations). Every route states the
// permission it needs; reads are trimmed by role (salesmen never see cost or profit, and only see
// customers and memos of their own). Writes reuse the app's own posting rules (repo.ts, sales.ts).

import { Router, type Request } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import * as repo from '../../../mobile/src/db/repo.ts';
import * as sales from '../../../mobile/src/db/sales.ts';
import { ROLES, type Role } from '../../../mobile/src/domain/permissions.ts';
import { docNumber } from '../../../mobile/src/domain/ids.ts';
import { SHARED_SETTINGS } from '../../../mobile/src/sync/tables.ts';
import { asDb, q } from '../db.ts';
import { randomBytes } from 'node:crypto';
import { DEFAULT_SECRET, HttpError, requirePerm, requireUser, sha256, userCan } from '../auth.ts';
import { ctxOf } from './auth.ts';

const PAY_METHODS = ['cash', 'bkash', 'nagad', 'rocket', 'upay', 'bank', 'card', 'cheque'];

function positiveInt(v: unknown, name: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `${name} must be a positive whole number (poisha)`);
  return n;
}

export function apiRoutes(raw: DatabaseSync): Router {
  const r = Router();
  const db = asDb(raw);
  const sq = q(raw);
  r.use(requireUser(raw));

  const hideCost = <T extends Record<string, unknown>>(req: Request, row: T): T => {
    if (userCan(req, 'cost.view')) return row;
    const { avg_cost: _a, cost_total: _c, unit_cost_at_sale: _u, ...rest } = row as Record<string, unknown>;
    return rest as T;
  };

  /** Customers a user may see: everyone with party.view_all_dues, otherwise only their own. */
  const assertPartyVisible = (req: Request, partyId: string) => {
    if (userCan(req, 'party.view_all_dues')) return;
    const p = sq.get<{ owner_user_id: string | null }>('SELECT owner_user_id FROM party WHERE id = ?', partyId);
    if (!p || p.owner_user_id !== req.user!.id) throw new HttpError(404, 'Customer not found');
  };

  // ---------------------------------------------------------------- shop
  const SHOP_KEYS = {
    nameBn: 'shop_name_bn', nameEn: 'shop_name_en', address: 'shop_address', phone: 'shop_phone',
    memoFooter: 'memo_footer', memoExtra: 'memo_extra', memoPaper: 'memo_paper', lang: 'lang',
  } as const;
  const readShop = (tenantId: string) => {
    const rows = sq.all<{ key: string; value: string }>('SELECT key, value FROM tenant_setting WHERE tenant_id = ?', tenantId);
    const m = Object.fromEntries(rows.map((x) => [x.key, x.value]));
    return Object.fromEntries(Object.entries(SHOP_KEYS).map(([k, key]) => [k, m[key] ?? ''])) as Record<keyof typeof SHOP_KEYS, string>;
  };

  r.get('/shop', (req, res) => { res.json(readShop(req.tenant!.id)); });

  r.patch('/shop', requirePerm('settings.manage'), async (req, res) => {
    const b = req.body ?? {};
    if (b.memoPaper != null && !['a5', '80mm', '58mm'].includes(b.memoPaper)) throw new HttpError(400, 'memoPaper must be a5, 80mm or 58mm');
    if (b.lang != null && !['en', 'bn'].includes(b.lang)) throw new HttpError(400, 'lang must be en or bn');
    const before = readShop(req.tenant!.id);
    for (const [k, key] of Object.entries(SHOP_KEYS) as [keyof typeof SHOP_KEYS, string][]) {
      const v = b[k];
      if (typeof v !== 'string' || v.length > 500 || v === before[k]) continue;
      sq.run(`INSERT INTO tenant_setting (tenant_id, key, value, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(tenant_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, req.tenant!.id, key, v, Date.now());
      await repo.audit(db, ctxOf(req), 'update', 'settings', key, before[k], v);
    }
    res.json(readShop(req.tenant!.id));
  });

  /** Home screen numbers, trimmed to what the role may see. */
  r.get('/dashboard', async (req, res) => {
    const d = await repo.dashboardSummary(db, String(req.query.date ?? repo.businessDate(Date.now())));
    res.json({
      ...d,
      stockValue: userCan(req, 'cost.view') ? d.stockValue : 0,
      duesTotal: userCan(req, 'party.view_all_dues') ? d.duesTotal : 0,
      duesCount: userCan(req, 'party.view_all_dues') ? d.duesCount : 0,
      collectedToday: userCan(req, 'report.view') ? d.collectedToday : 0,
    });
  });

  // ---------------------------------------------------------------- units & brands
  // Everyone can see the lists (to pick from them); only the owner sets them up.
  r.get('/uoms', async (_req, res) => { res.json(await repo.listUomsWithUsage(db)); });

  const uomBody = (b: Record<string, unknown> | undefined) =>
    ({ nameBn: String(b?.nameBn ?? ''), nameEn: String(b?.nameEn ?? ''), mustBeWhole: !!b?.mustBeWhole });

  r.post('/uoms', requirePerm('settings.manage'), async (req, res) => {
    res.status(201).json({ code: await repo.createUom(db, ctxOf(req), uomBody(req.body)) });
  });

  r.patch('/uoms/:code', requirePerm('settings.manage'), async (req, res) => {
    await repo.updateUom(db, ctxOf(req), String(req.params.code), uomBody(req.body));
    res.status(204).end();
  });

  r.delete('/uoms/:code', requirePerm('settings.manage'), async (req, res) => {
    await repo.deleteUom(db, ctxOf(req), String(req.params.code));
    res.status(204).end();
  });

  r.get('/brands', async (_req, res) => { res.json(await repo.listBrands(db)); });

  r.post('/brands', requirePerm('settings.manage'), async (req, res) => {
    res.status(201).json({ id: await repo.createBrand(db, ctxOf(req), String(req.body?.name ?? '')) });
  });

  r.patch('/brands/:id', requirePerm('settings.manage'), async (req, res) => {
    await repo.renameBrand(db, ctxOf(req), String(req.params.id), String(req.body?.name ?? ''));
    res.status(204).end();
  });

  r.delete('/brands/:id', requirePerm('settings.manage'), async (req, res) => {
    await repo.deleteBrand(db, ctxOf(req), String(req.params.id));
    res.status(204).end();
  });

  // ---------------------------------------------------------------- products & stock
  r.get('/products/:id/units', async (req, res) => { res.json(await sales.productUnits(db, String(req.params.id))); });

  const photoTimes = () => new Map(sq.all<{ product_id: string; updated_at: number }>(
    'SELECT product_id, updated_at FROM product_photo').map((x) => [x.product_id, x.updated_at]));

  r.get('/products', async (req, res) => {
    const rows = await repo.listProducts(db, String(req.query.search ?? ''), req.query.low === '1',
      req.query.category ? String(req.query.category) : undefined);
    const photos = photoTimes();
    res.json(rows.map((p) => hideCost(req, { ...p, photo_at: photos.get(p.id) ?? null } as unknown as Record<string, unknown>)));
  });

  r.get('/products/:id', async (req, res) => {
    const p = await repo.getProduct(db, String(req.params.id));
    if (!p) throw new HttpError(404, 'Item not found');
    const photo = sq.get<{ updated_at: number }>('SELECT updated_at FROM product_photo WHERE product_id = ?', p.id);
    const out = hideCost(req, { ...p, photo_at: photo?.updated_at ?? null } as unknown as Record<string, unknown>);
    if (!userCan(req, 'cost.view')) out.movements = p.movements.map((m) => ({ ...m, unit_cost: undefined }));
    res.json(out);
  });

  r.post('/products', requirePerm('product.edit'), async (req, res) => {
    const b = req.body ?? {};
    if ((b.salePrice || b.minPrice) && !userCan(req, 'product.edit_price')) throw new HttpError(403, 'Your role cannot set prices');
    if (b.openingQty > 0 && !userCan(req, 'stock.adjust') && !userCan(req, 'purchase.create')) {
      throw new HttpError(403, 'Your role cannot enter opening stock');
    }
    const id = await repo.createProduct(db, ctxOf(req), {
      name: String(b.name ?? ''), brand: b.brand, brandId: b.brandId ? String(b.brandId) : null, category: b.category, categoryId: b.categoryId ? String(b.categoryId) : null, size: b.size, grade: b.grade, color: b.color,
      sku: b.sku, barcode: b.barcode, baseUom: String(b.baseUom ?? 'pcs'), salePrice: Number(b.salePrice ?? 0),
      minPrice: Number(b.minPrice ?? 0), reorderLevel: Number(b.reorderLevel ?? 0), altUnits: Array.isArray(b.altUnits) ? b.altUnits : [],
      openingQty: Number(b.openingQty ?? 0), openingCost: Number(b.openingCost ?? 0),
    }, req.tenant!.location_id);
    res.status(201).json({ id });
  });

  r.patch('/products/:id/prices', requirePerm('product.edit_price'), async (req, res) => {
    await repo.updateProductPrices(db, ctxOf(req), String(req.params.id), positiveInt(req.body?.salePrice, 'salePrice'),
      Number(req.body?.minPrice ?? 0));
    res.status(204).end();
  });

  // ---------------------------------------------------------------- item photos
  const PHOTO_MIME = ['image/jpeg', 'image/png', 'image/webp'];
  const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

  r.get('/products/:id/photo', (req, res) => {
    const ph = sq.get<{ mime: string; data: Uint8Array }>('SELECT mime, data FROM product_photo WHERE product_id = ?', String(req.params.id));
    if (!ph) throw new HttpError(404, 'No photo');
    // The URL carries ?v=<updated_at>, so a changed photo gets a new URL and old copies can be kept.
    res.set('Cache-Control', 'private, max-age=31536000, immutable');
    res.type(ph.mime).send(Buffer.from(ph.data));
  });

  /** Body: { mime, base64 }. The phone shrinks the photo first (about 800px), so it stays small. */
  r.put('/products/:id/photo', requirePerm('product.edit'), async (req, res) => {
    const id = String(req.params.id);
    if (!sq.get('SELECT id FROM product WHERE id = ?', id)) throw new HttpError(404, 'Item not found');
    const mime = String(req.body?.mime ?? 'image/jpeg');
    if (!PHOTO_MIME.includes(mime)) throw new HttpError(400, 'Photo must be JPEG, PNG or WebP');
    const data = Buffer.from(String(req.body?.base64 ?? ''), 'base64');
    if (!data.length) throw new HttpError(400, 'Photo is empty');
    if (data.length > MAX_PHOTO_BYTES) throw new HttpError(400, 'Photo is too large (2 MB at most)');
    const at = Date.now();
    sq.run(`INSERT INTO product_photo (product_id, mime, data, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(product_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = excluded.updated_at`,
      id, mime, data, at);
    await repo.audit(db, ctxOf(req), 'photo_set', 'product', id, null, { bytes: data.length });
    res.json({ photo_at: at });
  });

  r.delete('/products/:id/photo', requirePerm('product.edit'), async (req, res) => {
    const id = String(req.params.id);
    if (sq.run('DELETE FROM product_photo WHERE product_id = ?', id).changes) {
      await repo.audit(db, ctxOf(req), 'photo_remove', 'product', id);
    }
    res.status(204).end();
  });

  // ---------------------------------------------------------------- categories
  // Everyone can see the list (to pick from it); only the owner sets it up.
  r.get('/categories', async (_req, res) => { res.json(await repo.listCategories(db)); });

  r.post('/categories', requirePerm('settings.manage'), async (req, res) => {
    const id = await repo.createCategory(db, ctxOf(req), { name: String(req.body?.name ?? ''), parentId: req.body?.parentId ?? null });
    res.status(201).json({ id });
  });

  r.patch('/categories/:id', requirePerm('settings.manage'), async (req, res) => {
    await repo.renameCategory(db, ctxOf(req), String(req.params.id), String(req.body?.name ?? ''));
    res.status(204).end();
  });

  r.delete('/categories/:id', requirePerm('settings.manage'), async (req, res) => {
    await repo.deleteCategory(db, ctxOf(req), String(req.params.id));
    res.status(204).end();
  });

  r.post('/products/:id/stock', async (req, res) => {
    const b = req.body ?? {};
    const type = String(b.type) as repo.MovementType;
    const allowed: Record<string, Parameters<typeof requirePerm>[0]> = {
      purchase_receipt: 'purchase.create', adjustment_in: 'stock.adjust', adjustment_out: 'stock.adjust', damage_out: 'stock.adjust',
    };
    const perm = allowed[type];
    if (!perm) throw new HttpError(400, 'type must be purchase_receipt, adjustment_in, adjustment_out or damage_out');
    if (!userCan(req, perm)) throw new HttpError(403, `Your role is not allowed to do this (${perm})`);
    const unit = sq.get<{ factor_to_base: number }>('SELECT factor_to_base FROM item_uom WHERE product_id = ? AND uom_code = ?',
      String(req.params.id), String(b.uom ?? ''));
    if (!unit) throw new HttpError(400, 'Unknown unit for this item');
    const id = await repo.postStockMovement(db, ctxOf(req), {
      productId: String(req.params.id), locationId: req.tenant!.location_id, type, qty: Number(b.qty), uom: String(b.uom),
      factor: unit.factor_to_base, unitCost: b.unitCost == null ? undefined : Number(b.unitCost), reason: b.reason,
    });
    res.status(201).json({ id });
  });

  // ---------------------------------------------------------------- customers & ledger
  r.get('/parties', async (req, res) => {
    res.json(await repo.listParties(db, {
      search: String(req.query.search ?? ''), kind: (req.query.kind as repo.PartyKind) ?? 'all', onlyDue: req.query.due === '1',
      ownerUserId: userCan(req, 'party.view_all_dues') ? undefined : req.user!.id,
    }));
  });

  r.get('/parties/:id', async (req, res) => {
    assertPartyVisible(req, String(req.params.id));
    const p = await repo.getParty(db, String(req.params.id));
    if (!p) throw new HttpError(404, 'Customer not found');
    res.json(p);
  });

  r.post('/parties', requirePerm('customer.create'), async (req, res) => {
    const b = req.body ?? {};
    const id = await repo.createParty(db, ctxOf(req), {
      kind: b.kind ?? 'customer', name: String(b.name ?? ''), phone: String(b.phone ?? ''), address: String(b.address ?? ''),
      note: b.note, creditLimit: b.creditLimit ?? null, smsConsent: !!b.smsConsent, openingDue: Number(b.openingDue ?? 0),
    });
    res.status(201).json({ id });
  });

  r.post('/parties/:id/payments', requirePerm('payment.receive'), async (req, res) => {
    assertPartyVisible(req, String(req.params.id));
    const b = req.body ?? {};
    if (!PAY_METHODS.includes(b.method)) throw new HttpError(400, `method must be one of ${PAY_METHODS.join(', ')}`);
    const id = await repo.receivePayment(db, ctxOf(req), {
      partyId: String(req.params.id), amount: positiveInt(b.amount, 'amount'), method: b.method, trxId: b.trxId, note: b.note,
    });
    res.status(201).json({ id });
  });

  r.post('/parties/:id/dues', requirePerm('customer.edit'), async (req, res) => {
    await repo.addDue(db, ctxOf(req), String(req.params.id), positiveInt(req.body?.amount, 'amount'), String(req.body?.note ?? ''));
    res.status(201).end();
  });

  r.post('/ledger/:entryId/reverse', requirePerm('sale.void'), async (req, res) => {
    await repo.reverseLedgerEntry(db, ctxOf(req), String(req.params.entryId), String(req.body?.reason ?? ''));
    res.status(201).end();
  });

  // ---------------------------------------------------------------- sales memos
  /** Without report.view a user only sees their own memos; ?mine=1 asks for one's own anyway. */
  const salesmanScope = (req: Request) => (!userCan(req, 'report.view') || req.query.mine === '1' ? req.user!.id : undefined);

  r.get('/sales', async (req, res) => {
    res.json(await sales.listSales(db, {
      date: req.query.date ? String(req.query.date) : undefined, search: String(req.query.search ?? ''),
      salesmanId: salesmanScope(req),
    }));
  });

  r.get('/sales/summary', async (req, res) => {
    const sum = await sales.salesSummary(db, String(req.query.date ?? repo.businessDate(Date.now())), salesmanScope(req));
    res.json({ ...sum, profit: userCan(req, 'cost.view') ? sum.profit : 0 });
  });

  r.get('/sales/:id', async (req, res) => {
    const s = await sales.getSale(db, String(req.params.id));
    if (!s) throw new HttpError(404, 'Memo not found');
    const own = sq.get<{ salesman_id: string }>('SELECT salesman_id FROM sales_document WHERE id = ?', String(req.params.id));
    if (!userCan(req, 'report.view') && own?.salesman_id !== req.user!.id) throw new HttpError(404, 'Memo not found');
    res.json({ ...s, doc: hideCost(req, s.doc as unknown as Record<string, unknown>),
      lines: s.lines.map((l) => hideCost(req, l as unknown as Record<string, unknown>)) });
  });

  /** Memos are numbered by the server: M-000001, M-000002… for the whole shop. */
  r.post('/sales', requirePerm('sale.create'), async (req, res) => {
    const b = req.body ?? {};
    const numbering = async () => {
      const row = sq.get<{ seq: number }>(`INSERT INTO doc_counter (tenant_id, doc_type, seq) VALUES (?, 'memo', 1)
        ON CONFLICT(tenant_id, doc_type) DO UPDATE SET seq = seq + 1 RETURNING seq`, req.tenant!.id);
      return docNumber('M', row!.seq);
    };
    const id = await sales.postSale(db, ctxOf(req), req.user!.role, {
      customerId: b.customerId ?? null, walkin: b.walkin, referrerId: b.referrerId ?? null, lines: Array.isArray(b.lines) ? b.lines : [],
      memoDiscount: Number(b.memoDiscount ?? 0), payments: Array.isArray(b.payments) ? b.payments : [], note: b.note,
      locationId: req.tenant!.location_id,
    }, numbering);
    res.status(201).json({ id });
  });

  r.post('/sales/:id/cancel', requirePerm('sale.void'), async (req, res) => {
    await sales.cancelSale(db, ctxOf(req), req.user!.role, String(req.params.id), String(req.body?.reason ?? ''));
    res.status(204).end();
  });

  // ---------------------------------------------------------------- reports
  r.get('/reports/summary', requirePerm('report.view'), async (req, res) => {
    const date = String(req.query.date ?? repo.businessDate(Date.now()));
    const [dash, sum] = await Promise.all([repo.dashboardSummary(db, date), sales.salesSummary(db, date)]);
    const out: Record<string, unknown> = { date, ...dash, sales: { count: sum.count, total: sum.total, due: sum.due, byMethod: sum.byMethod } };
    if (userCan(req, 'cost.view')) (out.sales as Record<string, unknown>).profit = sum.profit;
    else delete out.stockValue;
    res.json(out);
  });

  r.get('/audit', requirePerm('audit.view'), (req, res) => {
    const limit = Math.min(Number(req.query.limit ?? 200) || 200, 1000);
    res.json(sq.all(`SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN app_user u ON u.id = a.user_id
      ORDER BY a.created_at DESC LIMIT ?`, limit));
  });

  // ---------------------------------------------------------------- staff
  r.get('/users', requirePerm('user.manage'), async (_req, res) => {
    res.json(await repo.listUsers(db));
  });

  /** Only the owner makes accounts. New staff start with password and PIN 00000 and must change both. */
  r.post('/users', requirePerm('user.manage'), async (req, res) => {
    const b = req.body ?? {};
    if (!ROLES.includes(b.role) || b.role === 'owner') throw new HttpError(400, 'role must be a staff role');
    const salt = randomBytes(16).toString('hex');
    const id = await repo.createUser(db, ctxOf(req),
      { name: String(b.name ?? '').trim(), phone: String(b.phone ?? ''), role: b.role as Role, pin: DEFAULT_SECRET },
      async (s) => sha256(s), salt);
    res.status(201).json({ id });
  });

  r.patch('/users/:id', requirePerm('user.manage'), async (req, res) => {
    if (typeof req.body?.active !== 'boolean') throw new HttpError(400, 'active must be true or false');
    const target = sq.get<{ role: string }>('SELECT role FROM app_user WHERE id = ?', String(req.params.id));
    if (!target) throw new HttpError(404, 'No such user');
    if (target.role === 'owner') throw new HttpError(400, 'The owner can’t be turned off');
    await repo.setUserActive(db, ctxOf(req), String(req.params.id), req.body.active);
    if (!req.body.active) sq.run('DELETE FROM session WHERE user_id = ?', String(req.params.id));
    res.status(204).end();
  });

  /** Forgotten password or PIN: back to 00000 for both, signed out everywhere, must change at next sign-in. */
  r.post('/users/:id/reset', requirePerm('user.manage'), async (req, res) => {
    const id = String(req.params.id);
    const target = sq.get<{ role: string }>('SELECT role FROM app_user WHERE id = ?', id);
    if (!target) throw new HttpError(404, 'No such user');
    if (target.role === 'owner') throw new HttpError(400, 'The owner’s password can only be reset on the server');
    const salt = randomBytes(16).toString('hex');
    sq.run('DELETE FROM user_secret WHERE user_id = ?', id);
    sq.run('UPDATE app_user SET pin_salt = ?, pin_hash = ?, updated_at = ? WHERE id = ?', salt, sha256(salt + DEFAULT_SECRET), Date.now(), id);
    sq.run('DELETE FROM session WHERE user_id = ?', id);
    sq.run('DELETE FROM login_attempt WHERE user_id = ?', id);
    await repo.audit(db, ctxOf(req), 'reset_credentials', 'app_user', id);
    res.status(204).end();
  });

  // ---------------------------------------------------------------- devices & settings
  r.get('/devices', requirePerm('user.manage'), (_req, res) => {
    res.json(sq.all('SELECT id, name, prefix, registered_by, created_at, last_seen_at, revoked_at FROM device ORDER BY created_at'));
  });

  r.post('/devices/:id/revoke', requirePerm('user.manage'), async (req, res) => {
    if (String(req.params.id) === req.device!.id) throw new HttpError(400, 'You cannot disconnect the phone you are using');
    sq.run('UPDATE device SET revoked_at = ? WHERE id = ?', Date.now(), String(req.params.id));
    sq.run('DELETE FROM session WHERE device_id = ?', String(req.params.id));
    await repo.audit(db, ctxOf(req), 'revoke', 'device', String(req.params.id));
    res.status(204).end();
  });

  r.get('/settings', (req, res) => {
    const rows = sq.all<{ key: string; value: string }>('SELECT key, value FROM tenant_setting WHERE tenant_id = ?', req.tenant!.id);
    res.json(Object.fromEntries(rows.map((s) => [s.key, s.value])));
  });

  r.put('/settings', requirePerm('settings.manage'), async (req, res) => {
    const now = Date.now();
    for (const k of SHARED_SETTINGS) {
      const v = req.body?.[k];
      if (typeof v !== 'string') continue;
      sq.run(`INSERT INTO tenant_setting (tenant_id, key, value, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(tenant_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, req.tenant!.id, k, v, now);
      await repo.audit(db, ctxOf(req), 'update', 'settings', k, null, v);
    }
    res.status(204).end();
  });

  return r;
}
