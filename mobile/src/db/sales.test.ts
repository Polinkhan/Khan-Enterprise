/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as repo from './repo.ts';
import * as sales from './sales.ts';
import { setup, hash } from './testkit.ts';
import { computeMemo } from '../domain/sale.ts';
import { memoHtml, pageSize } from '../print/memo.ts';

async function seed() {
  const env = await setup();
  const { db, ctx, loc } = env;
  // Pipe: base = length (20ft), bundle = 10 lengths. Cost 380 tk, sell 450 tk, min 420.
  const pipe = await repo.createProduct(db, ctx, {
    name: 'UPVC Pipe', brand: 'RFL', size: '1"', baseUom: 'length', salePrice: 45000, minPrice: 42000,
    reorderLevel: 5, altUnits: [{ uom: 'bundle', factorToBase: 10, salePrice: 440000 }], openingQty: 30,
    openingCost: 38000,
  }, loc);
  const tap = await repo.createProduct(db, ctx, {
    name: 'Bib Cock', brand: 'Sattar', baseUom: 'pcs', salePrice: 35000, minPrice: 30000, reorderLevel: 2,
    altUnits: [], openingQty: 10, openingCost: 25000,
  }, loc);
  const cust = await repo.createParty(db, ctx, {
    kind: 'customer', name: 'Karim', phone: '01811111111', address: 'Uttara', smsConsent: true, openingDue: 100000,
  });
  const mistri = await repo.createParty(db, ctx, {
    kind: 'mistri', name: 'Jamal Mistri', phone: '01911111111', address: '', smsConsent: false, openingDue: 0,
  });
  const salesmanId = await repo.createUser(db, ctx, { name: 'Rafiq', phone: '01911111112', role: 'salesman', pin: '11111' }, hash, 's');
  const salesCtx = { ...ctx, userId: salesmanId };
  return { ...env, pipe, tap, cust, mistri, salesCtx };
}

test('memo discount is spread across lines and adds up', () => {
  const t = computeMemo([
    { qty: 2, unitPrice: 10000, lineDiscount: 0 },
    { qty: 1, unitPrice: 5001, lineDiscount: 1 },
  ], 1000);
  assert.equal(t.subtotal, 25000);
  assert.equal(t.grandTotal, 24000);
  assert.equal(t.lines.reduce((a, l) => a + l.total, 0), 24000);
  assert.equal(t.lines.reduce((a, l) => a + l.memoShare, 0), 1000);
});

test('credit memo: stock out in two units, baki up, profit recorded, memo number', async () => {
  const { db, ctx, loc, pipe, tap, cust, mistri } = await seed();
  const id = await sales.postSale(db, ctx, 'owner', {
    customerId: cust, referrerId: mistri, locationId: loc,
    lines: [
      { productId: pipe, uom: 'bundle', qty: 1, unitPrice: 440000 },
      { productId: pipe, uom: 'length', qty: 2, unitPrice: 45000 },
      { productId: tap, uom: 'pcs', qty: 2, unitPrice: 35000, lineDiscount: 2000 },
    ],
    memoDiscount: 3000,
    payments: [{ method: 'cash', amount: 300000 }, { method: 'bkash', amount: 100000, trxId: 'BK1' }],
  });
  const s = (await sales.getSale(db, id))!;
  assert.equal(s.doc.doc_no, 'A-000001');
  assert.equal(s.doc.grand_total, 440000 + 90000 + 68000 - 3000); // 595000
  assert.equal(s.doc.paid, 400000);
  assert.equal(s.doc.due, 195000);
  assert.equal(s.doc.prev_due, 100000);
  assert.equal(s.doc.referrer_name, 'Jamal Mistri');
  assert.equal(s.doc.cost_total, 12 * 38000 + 2 * 25000);
  assert.equal((await repo.getProduct(db, pipe))!.qty_base, 18_000);
  assert.equal((await repo.getProduct(db, tap))!.qty_base, 8_000);
  assert.equal(await sales.partyBalance(db, cust), 295000);
  assert.deepEqual(await repo.checkStockIntegrity(db), []);

  const sum = await sales.salesSummary(db, s.doc.business_date);
  assert.equal(sum.count, 1);
  assert.equal(sum.total, 595000);
  assert.equal(sum.profit, 595000 - 506000);

  const id2 = await sales.postSale(db, ctx, 'owner', {
    locationId: loc, lines: [{ productId: tap, uom: 'pcs', qty: 1, unitPrice: 35000 }],
    payments: [{ method: 'cash', amount: 35000 }],
  });
  assert.equal((await sales.getSale(db, id2))!.doc.doc_no, 'A-000002');
});

test('role limits: salesman discount cap, min price, credit limit, walk-in must pay in full', async () => {
  const { db, loc, pipe, cust, salesCtx, ctx } = await seed();
  const line = { productId: pipe, uom: 'length', qty: 10, unitPrice: 45000 };
  await assert.rejects(sales.postSale(db, salesCtx, 'salesman', {
    customerId: cust, locationId: loc, lines: [line], memoDiscount: 20000, payments: [],
  }), sales.NeedsApproval); // 4.4% > 3%
  await assert.rejects(sales.postSale(db, salesCtx, 'salesman', {
    customerId: cust, locationId: loc, lines: [{ ...line, unitPrice: 41000 }], payments: [],
  }), /minimum/);
  await assert.rejects(sales.postSale(db, salesCtx, 'salesman', {
    locationId: loc, lines: [line], payments: [{ method: 'cash', amount: 100 }],
  }), /customer/);
  await assert.rejects(sales.postSale(db, salesCtx, 'salesman', {
    customerId: cust, locationId: loc, lines: [{ ...line, qty: 1.5 }], payments: [],
  }), /whole/);
  // credit limit
  const limited = await repo.createParty(db, ctx, {
    kind: 'customer', name: 'L', phone: '', address: '', smsConsent: false, openingDue: 0, creditLimit: 100000,
  });
  await assert.rejects(sales.postSale(db, salesCtx, 'salesman', {
    customerId: limited, locationId: loc, lines: [line], payments: [],
  }), /limit/);
  // within limits works
  await sales.postSale(db, salesCtx, 'salesman', {
    customerId: cust, locationId: loc, lines: [line], memoDiscount: 13500, payments: [],
  });
});

test('cancel memo restores stock and ledger, records refund, keeps the memo', async () => {
  const { db, ctx, loc, pipe, cust } = await seed();
  const id = await sales.postSale(db, ctx, 'owner', {
    customerId: cust, locationId: loc, lines: [{ productId: pipe, uom: 'bundle', qty: 1, unitPrice: 440000 }],
    payments: [{ method: 'nagad', amount: 40000, trxId: 'NG1' }],
  });
  await assert.rejects(sales.cancelSale(db, ctx, 'salesman', id, 'x'), sales.NeedsApproval);
  const saleEntry = (await repo.getParty(db, cust))!.ledger.find((l) => l.entry_type === 'sale')!;
  assert.equal(saleEntry.memo_id, id);
  await assert.rejects(repo.reverseLedgerEntry(db, ctx, saleEntry.id, 'x'), /Cancel the memo/);
  await sales.cancelSale(db, ctx, 'manager', id, 'Wrong item');
  await assert.rejects(sales.cancelSale(db, ctx, 'owner', id, 'again'), /Already/);
  const s = (await sales.getSale(db, id))!;
  assert.equal(s.doc.status, 'cancelled');
  assert.equal(s.payments.filter((p) => p.direction === 'out').length, 1);
  assert.equal((await repo.getProduct(db, pipe))!.qty_base, 30_000);
  assert.equal(await sales.partyBalance(db, cust), 100000);
  assert.deepEqual(await repo.checkStockIntegrity(db), []);
  const sum = await sales.salesSummary(db, s.doc.business_date);
  assert.equal(sum.count, 0);
  assert.equal(sum.byMethod.find((m) => m.method === 'nagad')?.total, 0);
});

test('memo HTML contains Bangla totals, escapes input, stamps cancelled', async () => {
  const { db, ctx, loc, tap } = await seed();
  const id = await sales.postSale(db, ctx, 'owner', {
    walkin: { name: '<b>Hacker</b>' }, locationId: loc,
    lines: [{ productId: tap, uom: 'pcs', qty: 2, unitPrice: 35000 }], payments: [{ method: 'cash', amount: 70000 }],
  });
  const s = (await sales.getSale(db, id))!;
  const data = {
    docNo: s.doc.doc_no, status: s.doc.status, createdAt: s.doc.created_at, salesman: s.doc.salesman_name,
    customer: { name: s.doc.walkin_name, phone: null, address: null }, referrer: null,
    lines: s.lines.map((l) => ({ description: l.description, uom: l.uom_name, qty: l.qty, unitPrice: l.unit_price,
      lineTotal: l.line_total, lineDiscount: l.line_discount, memoShare: l.memo_discount_share })),
    subtotal: s.doc.subtotal, discount: s.doc.discount, grandTotal: s.doc.grand_total,
    payments: s.payments.map((p) => ({ method: p.method, amount: p.amount, trxId: p.trx_id })), paid: s.doc.paid,
    prevDue: 0, hasCustomer: false, note: null, cancelReason: null,
  };
  const shop = { nameBn: 'খান এন্টারপ্রাইজ', nameEn: 'Khan Enterprise', address: 'ঢাকা', phone: '01700000000', footer: 'ধন্যবাদ' };
  for (const paper of ['a5', '80mm', '58mm'] as const) {
    const html = memoHtml(shop, data, paper);
    assert.match(html, /৭০০\.০০/);
    assert.match(html, /সাত শত টাকা মাত্র/);
    assert.match(html, /A-000001/);
    assert.ok(!html.includes('<b>Hacker</b>'));
    assert.ok(!html.includes('বাতিল / CANCELLED'));
  }
  assert.match(memoHtml(shop, { ...data, status: 'cancelled' }, 'a5'), /বাতিল \/ CANCELLED/);
  assert.equal(pageSize('80mm', 3).width, 227);
});
