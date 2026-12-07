// Sales memo posting and cancellation.

import { can, canGiveDiscount, type Role } from '../domain/permissions.ts';
import { computeMemo, effectiveBasePrice } from '../domain/sale.ts';
import { isWhole, toBaseMilli } from '../domain/quantity.ts';
import { docNumber } from '../domain/ids.ts';
import {
  audit, businessDate, getSetting, postMovementInTxn, setSetting, SETTING,
  type Ctx, type Db, type PayMethod,
} from './repo.ts';

export interface SaleLineInput {
  productId: string;
  uom: string;
  qty: number;
  unitPrice: number;    // poisha per `uom`
  lineDiscount?: number;
}

export interface SalePaymentInput {
  method: PayMethod;
  amount: number;
  trxId?: string;
}

export interface SaleInput {
  customerId?: string | null;
  walkin?: { name?: string; phone?: string; address?: string };
  referrerId?: string | null;
  lines: SaleLineInput[];
  memoDiscount?: number;
  payments: SalePaymentInput[];
  note?: string;
  locationId: string;
}

/** Thrown when the user's role does not allow something; the UI can offer a manager override later. */
export class NeedsApproval extends Error {}

interface ProductInfo {
  name: string; brand: string | null; size: string | null; grade: string | null; color: string | null;
  min_price: number; factor_to_base: number; uom_name: string; uom_name_en: string; must_be_whole: number;
}

function describe(p: ProductInfo): string {
  return [p.brand, p.name, p.size, p.grade, p.color].filter(Boolean).join(' ');
}

export async function partyBalance(db: Db, partyId: string): Promise<number> {
  const r = await db.getFirstAsync<{ b: number }>(
    'SELECT COALESCE(SUM(debit - credit), 0) AS b FROM ledger_entry WHERE party_id = ?', [partyId],
  );
  return r?.b ?? 0;
}

/**
 * Posts a memo. `numbering` supplies the memo number; phones use their own letter and counter
 * (A-000001), the server API passes its own (S-000001).
 */
export async function postSale(
  db: Db, ctx: Ctx, role: Role, input: SaleInput, numbering?: () => Promise<string>,
): Promise<string> {
  if (!can(role, 'sale.create')) throw new NeedsApproval('আপনার বিক্রির অনুমতি নেই / Not allowed to sell');
  if (!input.lines.length) throw new Error('কমপক্ষে একটি পণ্য দিন / Add at least one item');

  // Load product + unit info for every line
  const infos: ProductInfo[] = [];
  for (const l of input.lines) {
    const p = await db.getFirstAsync<ProductInfo>(
      `SELECT p.name, b.name AS brand, p.size, p.grade, p.color, p.min_price, iu.factor_to_base,
              u.name_bn AS uom_name, u.name_en AS uom_name_en, u.must_be_whole
         FROM product p JOIN item_uom iu ON iu.product_id = p.id AND iu.uom_code = ?
         JOIN uom u ON u.code = iu.uom_code LEFT JOIN brand b ON b.id = p.brand_id
        WHERE p.id = ? AND p.active = 1`, [l.uom, l.productId],
    );
    if (!p) throw new Error('পণ্য বা একক পাওয়া যায়নি / Product or unit not found');
    if (!(l.qty > 0)) throw new Error(`${p.name}: পরিমাণ দিন / ${p.name}: enter a quantity`);
    if (p.must_be_whole && !isWhole(l.qty)) throw new Error(`${p.name}: ${p.uom_name} ভগ্নাংশে হয় না / ${p.name}: ${p.uom_name_en} must be a whole number`);
    if (l.unitPrice < 0 || (l.lineDiscount ?? 0) < 0) throw new Error('দাম/ছাড় ঋণাত্মক হতে পারে না / Price and discount cannot be negative');
    infos.push(p);
  }

  const totals = computeMemo(
    input.lines.map((l) => ({ qty: l.qty, unitPrice: l.unitPrice, lineDiscount: l.lineDiscount ?? 0 })),
    input.memoDiscount ?? 0,
  );
  if (totals.lines.some((l) => l.total < 0)) throw new Error('ছাড় দামের চেয়ে বেশি / Discount exceeds price');
  if (!canGiveDiscount(role, totals.totalDiscount, totals.grossTotal)) {
    throw new NeedsApproval('এত ছাড় দেওয়ার অনুমতি আপনার নেই / Discount is above your limit');
  }
  input.lines.forEach((l, i) => {
    const qtyBase = toBaseMilli(l.qty, infos[i].factor_to_base);
    if (effectiveBasePrice(totals.lines[i].total, qtyBase) < infos[i].min_price && !can(role, 'sale.below_min_price')) {
      throw new NeedsApproval(`${infos[i].name}: সর্বনিম্ন দামের নিচে / ${infos[i].name}: below the minimum price`);
    }
  });

  const payments = input.payments.filter((p) => p.amount > 0);
  for (const p of payments) {
    if (!['cash', 'cheque', 'card'].includes(p.method) && !p.trxId?.trim()) {
      throw new Error('বিকাশ/নগদ/ব্যাংকের ট্রানজেকশন আইডি দিন / TrxID required');
    }
  }
  const paid = payments.reduce((a, p) => a + p.amount, 0);
  const due = totals.grandTotal - paid;

  let prevDue = 0;
  if (input.customerId) {
    const c = await db.getFirstAsync<{ credit_limit: number | null; kind: string }>(
      'SELECT credit_limit, kind FROM party WHERE id = ?', [input.customerId],
    );
    if (!c) throw new Error('কাস্টমার পাওয়া যায়নি / Customer not found');
    prevDue = await partyBalance(db, input.customerId);
    if (due > 0 && c.credit_limit != null && prevDue + due > c.credit_limit && !can(role, 'sale.credit_over_limit')) {
      throw new NeedsApproval('বাকির সীমা পার হয়ে যাচ্ছে / Credit limit exceeded');
    }
  } else if (due !== 0) {
    throw new Error(due > 0
      ? 'বাকিতে বিক্রি করতে কাস্টমার বাছাই করুন / Pick a customer to sell on credit'
      : 'জমা মোটের চেয়ে বেশি / Paid more than the total');
  }

  const docId = ctx.newId();
  const ts = ctx.now ? ctx.now() : Date.now();
  const bd = businessDate(ts);
  let docNo = '';

  await db.withTransactionAsync(async () => {
    if (numbering) {
      docNo = await numbering();
    } else {
      const seq = Number((await getSetting(db, 'memo_seq')) ?? '0') + 1;
      await setSetting(db, 'memo_seq', String(seq));
      docNo = docNumber((await getSetting(db, SETTING.devicePrefix)) ?? 'A', seq);
    }

    await db.runAsync(
      `INSERT INTO sales_document (id, tenant_id, branch_id, doc_type, doc_no, customer_id, walkin_name, walkin_phone,
         walkin_address, salesman_id, referrer_id, status, subtotal, discount, grand_total, paid, due, prev_due,
         cost_total, note, business_date, created_at, created_by, device_id)
       VALUES (?, ?, ?, 'memo', ?, ?, ?, ?, ?, ?, ?, 'posted', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
      [docId, ctx.tenantId, ctx.branchId, docNo, input.customerId ?? null, input.walkin?.name?.trim() || null,
        input.walkin?.phone?.trim() || null, input.walkin?.address?.trim() || null, ctx.userId,
        input.referrerId ?? null, totals.grossTotal, totals.totalDiscount, totals.grandTotal, paid, due, prevDue,
        input.note?.trim() || null, bd, ts, ctx.userId, ctx.deviceId],
    );

    let costTotal = 0;
    for (let i = 0; i < input.lines.length; i++) {
      const l = input.lines[i];
      const info = infos[i];
      const mv = await postMovementInTxn(db, ctx, {
        productId: l.productId, locationId: input.locationId, type: 'sale_issue', qty: l.qty, uom: l.uom,
        factor: info.factor_to_base, sourceType: 'sales_document', sourceId: docId,
      });
      const qtyBase = toBaseMilli(l.qty, info.factor_to_base);
      costTotal += Math.round((mv.unitCost * qtyBase) / 1000);
      await db.runAsync(
        `INSERT INTO sales_line (id, doc_id, line_no, product_id, description, uom_code, uom_name, qty, factor, qty_base,
           unit_price, line_discount, memo_discount_share, line_total, unit_cost_at_sale)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [ctx.newId(), docId, i + 1, l.productId, describe(info), l.uom, info.uom_name, l.qty, info.factor_to_base, qtyBase,
          l.unitPrice, l.lineDiscount ?? 0, totals.lines[i].memoShare, totals.lines[i].total, mv.unitCost],
      );
    }
    await db.runAsync('UPDATE sales_document SET cost_total = ? WHERE id = ?', [costTotal, docId]);

    if (input.customerId) {
      await db.runAsync(
        `INSERT INTO ledger_entry (id, tenant_id, branch_id, party_id, debit, credit, entry_type, source_type, source_id,
           note, business_date, created_at, created_by, device_id)
         VALUES (?, ?, ?, ?, ?, 0, 'sale', 'sales_document', ?, ?, ?, ?, ?, ?)`,
        [ctx.newId(), ctx.tenantId, ctx.branchId, input.customerId, totals.grandTotal, docId, `মেমো ${docNo}`, bd, ts,
          ctx.userId, ctx.deviceId],
      );
    }
    for (const p of payments) {
      const payId = ctx.newId();
      await db.runAsync(
        `INSERT INTO payment (id, tenant_id, branch_id, party_id, direction, amount, method, trx_id, note, business_date,
           created_at, created_by, device_id, source_type, source_id)
         VALUES (?, ?, ?, ?, 'in', ?, ?, ?, ?, ?, ?, ?, ?, 'sales_document', ?)`,
        [payId, ctx.tenantId, ctx.branchId, input.customerId ?? null, p.amount, p.method, p.trxId?.trim() || null,
          `মেমো ${docNo}`, bd, ts, ctx.userId, ctx.deviceId, docId],
      );
      if (input.customerId) {
        await db.runAsync(
          `INSERT INTO ledger_entry (id, tenant_id, branch_id, party_id, debit, credit, entry_type, source_type, source_id,
             note, business_date, created_at, created_by, device_id)
           VALUES (?, ?, ?, ?, 0, ?, 'payment', 'payment', ?, ?, ?, ?, ?, ?)`,
          [ctx.newId(), ctx.tenantId, ctx.branchId, input.customerId, p.amount, payId, `মেমো ${docNo}`, bd, ts,
            ctx.userId, ctx.deviceId],
        );
      }
    }
    await audit(db, ctx, 'post_sale', 'sales_document', docId, null, { docNo, total: totals.grandTotal, paid, due });
  });
  return docId;
}

/**
 * Cancels a memo. The memo keeps its number and is reprinted with a CANCELLED stamp.
 * Stock comes back, the customer's ledger is reversed, and money taken is recorded as refunded.
 * Manager: same business day only. Owner: any time.
 */
export async function cancelSale(db: Db, ctx: Ctx, role: Role, docId: string, reason: string): Promise<void> {
  if (!reason.trim()) throw new Error('বাতিলের কারণ লিখুন / A reason is required');
  if (!can(role, 'sale.void')) throw new NeedsApproval('মেমো বাতিলের অনুমতি নেই / Not allowed to cancel memos');
  const doc = await db.getFirstAsync<{ status: string; business_date: string; doc_no: string; customer_id: string | null }>(
    'SELECT status, business_date, doc_no, customer_id FROM sales_document WHERE id = ?', [docId],
  );
  if (!doc) throw new Error('মেমো পাওয়া যায়নি / Memo not found');
  if (doc.status === 'cancelled') throw new Error('মেমো আগেই বাতিল / Already cancelled');
  const ts = ctx.now ? ctx.now() : Date.now();
  const bd = businessDate(ts);
  if (role !== 'owner' && doc.business_date !== bd) {
    throw new NeedsApproval('আগের দিনের মেমো শুধু মালিক বাতিল করতে পারেন / Only the owner can cancel an older memo');
  }

  await db.withTransactionAsync(async () => {
    const moves = await db.getAllAsync<{ id: string; product_id: string; location_id: string; txn_qty: number;
      txn_uom: string; txn_factor: number }>(
      `SELECT id, product_id, location_id, txn_qty, txn_uom, txn_factor FROM stock_movement
        WHERE source_type = 'sales_document' AND source_id = ? AND movement_type = 'sale_issue'`, [docId],
    );
    for (const m of moves) {
      await postMovementInTxn(db, ctx, {
        productId: m.product_id, locationId: m.location_id, type: 'sale_return', qty: m.txn_qty, uom: m.txn_uom,
        factor: m.txn_factor, sourceType: 'sales_document', sourceId: docId, reversesMovementId: m.id,
        reason: `বাতিল ${doc.doc_no}: ${reason}`,
      });
    }

    const pays = await db.getAllAsync<{ id: string; amount: number; method: string; trx_id: string | null;
      party_id: string | null }>(
      `SELECT id, amount, method, trx_id, party_id FROM payment
        WHERE source_type = 'sales_document' AND source_id = ? AND direction = 'in'`, [docId],
    );
    for (const p of pays) {
      await db.runAsync(
        `INSERT INTO payment (id, tenant_id, branch_id, party_id, direction, amount, method, trx_id, note, business_date,
           created_at, created_by, device_id, source_type, source_id)
         VALUES (?, ?, ?, ?, 'out', ?, ?, ?, ?, ?, ?, ?, ?, 'sales_document', ?)`,
        [ctx.newId(), ctx.tenantId, ctx.branchId, p.party_id, p.amount, p.method, p.trx_id, `ফেরত — বাতিল ${doc.doc_no}`,
          bd, ts, ctx.userId, ctx.deviceId, docId],
      );
    }

    if (doc.customer_id) {
      const entries = await db.getAllAsync<{ id: string; party_id: string; debit: number; credit: number }>(
        `SELECT l.id, l.party_id, l.debit, l.credit FROM ledger_entry l
          WHERE ((l.source_type = 'sales_document' AND l.source_id = ?)
             OR (l.source_type = 'payment' AND l.source_id IN
                  (SELECT id FROM payment WHERE source_type = 'sales_document' AND source_id = ? AND direction = 'in')))
            AND NOT EXISTS (SELECT 1 FROM ledger_entry r WHERE r.reverses_entry_id = l.id)`, [docId, docId],
      );
      for (const e of entries) {
        await db.runAsync(
          `INSERT INTO ledger_entry (id, tenant_id, branch_id, party_id, debit, credit, entry_type, source_type, source_id,
             reverses_entry_id, note, business_date, created_at, created_by, device_id)
           VALUES (?, ?, ?, ?, ?, ?, 'reversal', 'sales_document', ?, ?, ?, ?, ?, ?, ?)`,
          [ctx.newId(), ctx.tenantId, ctx.branchId, e.party_id, e.credit, e.debit, docId, e.id,
            `বাতিল ${doc.doc_no}: ${reason}`, bd, ts, ctx.userId, ctx.deviceId],
        );
      }
    }

    await db.runAsync(
      `UPDATE sales_document SET status = 'cancelled', cancel_reason = ?, cancelled_by = ?, cancelled_at = ? WHERE id = ?`,
      [reason.trim(), ctx.userId, ts, docId],
    );
    await audit(db, ctx, 'cancel_sale', 'sales_document', docId, { status: 'posted' }, { status: 'cancelled', reason });
  });
}

export interface SaleDoc {
  id: string; doc_no: string; status: 'posted' | 'cancelled'; customer_id: string | null;
  customer_name: string | null; customer_phone: string | null; customer_address: string | null;
  walkin_name: string | null; walkin_phone: string | null; walkin_address: string | null;
  salesman_name: string; referrer_name: string | null;
  subtotal: number; discount: number; grand_total: number; paid: number; due: number; prev_due: number;
  cost_total: number; note: string | null; cancel_reason: string | null; business_date: string; created_at: number;
}

export interface SaleLine {
  line_no: number; description: string; uom_name: string; uom_en: string; qty: number; unit_price: number; line_discount: number;
  memo_discount_share: number; line_total: number;
}

export interface SalePayment { method: PayMethod; amount: number; trx_id: string | null; direction: 'in' | 'out' }

export async function getSale(db: Db, id: string) {
  const doc = await db.getFirstAsync<SaleDoc>(
    `SELECT sd.*, c.name AS customer_name, c.phone AS customer_phone, c.address AS customer_address,
            u.name AS salesman_name, r.name AS referrer_name
       FROM sales_document sd
       JOIN app_user u ON u.id = sd.salesman_id
       LEFT JOIN party c ON c.id = sd.customer_id
       LEFT JOIN party r ON r.id = sd.referrer_id
      WHERE sd.id = ?`, [id],
  );
  if (!doc) return null;
  const lines = await db.getAllAsync<SaleLine>(
    `SELECT sl.*, u.name_en AS uom_en FROM sales_line sl JOIN uom u ON u.code = sl.uom_code
      WHERE sl.doc_id = ? ORDER BY sl.line_no`, [id],
  );
  const payments = await db.getAllAsync<SalePayment>(
    `SELECT method, amount, trx_id, direction FROM payment WHERE source_type = 'sales_document' AND source_id = ?
      ORDER BY created_at`, [id],
  );
  return { doc, lines, payments };
}

export interface SaleListRow {
  id: string; doc_no: string; status: string; grand_total: number; paid: number; due: number;
  party_name: string | null; salesman_name: string; created_at: number; business_date: string;
}

export async function listSales(
  db: Db, opts: { date?: string; search?: string; salesmanId?: string; customerId?: string } = {},
): Promise<SaleListRow[]> {
  const where: string[] = ["sd.doc_type = 'memo'"];
  const params: (string | number)[] = [];
  if (opts.date) { where.push('sd.business_date = ?'); params.push(opts.date); }
  if (opts.salesmanId) { where.push('sd.salesman_id = ?'); params.push(opts.salesmanId); }
  if (opts.customerId) { where.push('sd.customer_id = ?'); params.push(opts.customerId); }
  if (opts.search?.trim()) {
    const q = `%${opts.search.trim()}%`;
    where.push("(sd.doc_no LIKE ? OR IFNULL(c.name, sd.walkin_name) LIKE ? OR IFNULL(c.phone, sd.walkin_phone) LIKE ?)");
    params.push(q, q, q);
  }
  return db.getAllAsync<SaleListRow>(
    `SELECT sd.id, sd.doc_no, sd.status, sd.grand_total, sd.paid, sd.due, sd.created_at, sd.business_date,
            COALESCE(c.name, sd.walkin_name) AS party_name, u.name AS salesman_name
       FROM sales_document sd JOIN app_user u ON u.id = sd.salesman_id LEFT JOIN party c ON c.id = sd.customer_id
      WHERE ${where.join(' AND ')} ORDER BY sd.created_at DESC LIMIT 200`, params,
  );
}

export async function salesSummary(db: Db, date: string, salesmanId?: string) {
  const extra = salesmanId ? ' AND salesman_id = ?' : '';
  const p: string[] = salesmanId ? [date, salesmanId] : [date];
  const r = await db.getFirstAsync<{ count: number; total: number; due: number; cost: number }>(
    `SELECT COUNT(*) AS count, COALESCE(SUM(grand_total), 0) AS total, COALESCE(SUM(due), 0) AS due,
            COALESCE(SUM(cost_total), 0) AS cost
       FROM sales_document WHERE doc_type = 'memo' AND status = 'posted' AND business_date = ?${extra}`, p,
  );
  const byMethod = await db.getAllAsync<{ method: string; total: number }>(
    `SELECT method, SUM(CASE direction WHEN 'in' THEN amount ELSE -amount END) AS total FROM payment
      WHERE business_date = ?${salesmanId ? ' AND created_by = ?' : ''} GROUP BY method`, p,
  );
  const total = r?.total ?? 0;
  return { count: r?.count ?? 0, total, due: r?.due ?? 0, profit: total - (r?.cost ?? 0), byMethod };
}

/** Price per unit for a product line: the unit's own price, else base price x factor. */
export async function productUnits(db: Db, productId: string) {
  return db.getAllAsync<{ uom_code: string; name_bn: string; name_en: string; factor_to_base: number; price: number; must_be_whole: number }>(
    `SELECT iu.uom_code, u.name_bn, u.name_en, iu.factor_to_base, u.must_be_whole,
            COALESCE(iu.sale_price, CAST(ROUND(p.sale_price * iu.factor_to_base) AS INTEGER)) AS price
       FROM item_uom iu JOIN uom u ON u.code = iu.uom_code JOIN product p ON p.id = iu.product_id
      WHERE iu.product_id = ? ORDER BY iu.factor_to_base`, [productId],
  );
}
