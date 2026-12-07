/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as repo from './repo.ts';
import { setup, hash } from './testkit.ts';

test('first setup creates owner and device prefix', async () => {
  const { db } = await setup();
  assert.equal(await repo.isSetupDone(db), true);
  assert.equal(await repo.getSetting(db, repo.SETTING.devicePrefix), 'A');
  const users = await repo.listUsers(db);
  assert.equal(users.length, 1);
  assert.equal(users[0].role, 'owner');
});

test('PIN check locks after 5 wrong attempts', async () => {
  const { db, ownerId } = await setup();
  const t = 1_000_000;
  for (let i = 0; i < 4; i++) {
    const r = await repo.verifyPin(db, ownerId, '00000', hash, t);
    assert.equal(r.ok, false);
  }
  const fifth = await repo.verifyPin(db, ownerId, '00000', hash, t);
  assert.equal(fifth.ok === false && fifth.reason, 'locked');
  const blocked = await repo.verifyPin(db, ownerId, '12345', hash, t + 1000);
  assert.equal(blocked.ok, false);
  const later = await repo.verifyPin(db, ownerId, '12345', hash, t + 61_000);
  assert.equal(later.ok, true);
});

test('product with alternate units, opening stock and moving average', async () => {
  const { db, ctx, loc } = await setup();
  const id = await repo.createProduct(db, ctx, {
    name: 'UPVC Pipe 1"', brand: 'RFL', size: '1 inch', baseUom: 'length', salePrice: 45000, minPrice: 42000,
    reorderLevel: 10, altUnits: [{ uom: 'bundle', factorToBase: 10 }], openingQty: 20, openingCost: 38000,
  }, loc);
  // Receive 2 bundles (= 20 lengths) at 400 tk per length
  await repo.postStockMovement(db, ctx, {
    productId: id, locationId: loc, type: 'purchase_receipt', qty: 2, uom: 'bundle', factor: 10, unitCost: 40000,
  });
  const p = (await repo.getProduct(db, id))!;
  assert.equal(p.qty_base, 40_000); // 40 lengths in milli
  assert.equal(p.avg_cost, 39000);
  assert.equal(p.units.length, 2);
  assert.equal(p.brand, 'RFL');

  await repo.postStockMovement(db, ctx, {
    productId: id, locationId: loc, type: 'damage_out', qty: 3, uom: 'length', factor: 1, reason: 'Cracked',
  });
  const after = (await repo.getProduct(db, id))!;
  assert.equal(after.qty_base, 37_000);
  assert.equal(after.avg_cost, 39000);
  assert.deepEqual(await repo.checkStockIntegrity(db), []);

  await assert.rejects(repo.postStockMovement(db, ctx, {
    productId: id, locationId: loc, type: 'adjustment_out', qty: 1, uom: 'length', factor: 1,
  }), /reason/);
});

test('stock movements and ledger entries are append-only', async () => {
  const { db, ctx, loc } = await setup();
  const pid = await repo.createProduct(db, ctx, {
    name: 'Tap', baseUom: 'pcs', salePrice: 100, minPrice: 0, reorderLevel: 0, altUnits: [], openingQty: 5,
    openingCost: 50,
  }, loc);
  const party = await repo.createParty(db, ctx, {
    kind: 'customer', name: 'A', phone: '', address: '', smsConsent: false, openingDue: 1000,
  });
  await assert.rejects(db.runAsync('UPDATE stock_movement SET qty_base = 0 WHERE product_id = ?', [pid]), /append-only/);
  await assert.rejects(db.runAsync('DELETE FROM stock_movement', []), /append-only/);
  await assert.rejects(db.runAsync('UPDATE ledger_entry SET debit = 0 WHERE party_id = ?', [party]), /append-only/);
  await assert.rejects(db.runAsync('DELETE FROM audit_log', []), /append-only/);
});

test('baki: opening due, payment, reversal, balances', async () => {
  const { db, ctx } = await setup();
  const id = await repo.createParty(db, ctx, {
    kind: 'customer', name: 'Rahim Mistri', phone: '01711-111111', address: 'Mirpur', smsConsent: true,
    openingDue: 500000,
  });
  await assert.rejects(repo.createParty(db, ctx, {
    kind: 'customer', name: 'Dup', phone: '01711111111', address: '', smsConsent: false, openingDue: 0,
  }), /already belongs/);
  await assert.rejects(repo.receivePayment(db, ctx, { partyId: id, amount: 100000, method: 'bkash' }), /Transaction ID/);
  await repo.receivePayment(db, ctx, { partyId: id, amount: 200000, method: 'bkash', trxId: 'ABC123' });
  await repo.addDue(db, ctx, id, 50000, 'Old memo #12');
  let { party, ledger } = (await repo.getParty(db, id))!;
  assert.equal(party.balance, 350000);
  assert.equal(ledger[0].running, 350000);

  const paymentEntry = ledger.find((l) => l.entry_type === 'payment')!;
  assert.equal(paymentEntry.trx_id, 'ABC123');
  await repo.reverseLedgerEntry(db, ctx, paymentEntry.id, 'Wrong customer');
  await assert.rejects(repo.reverseLedgerEntry(db, ctx, paymentEntry.id, 'again'), /already reversed/);
  ({ party } = (await repo.getParty(db, id))!);
  assert.equal(party.balance, 550000);

  const dues = await repo.listParties(db, { onlyDue: true });
  assert.equal(dues.length, 1);
  const sum = await repo.dashboardSummary(db, repo.businessDate(Date.now()));
  assert.equal(sum.duesTotal, 550000);
  assert.equal(sum.collectedToday, 200000);
});

test('staff user creation and owner-only rule', async () => {
  const { db, ctx } = await setup();
  await repo.createUser(db, ctx, { name: 'Karim', phone: '+880 1712-345678', role: 'salesman', pin: '55555' }, hash, 'salt2');
  await assert.rejects(repo.createUser(db, ctx, { name: 'X', phone: '01812345678', role: 'owner', pin: '11111' }, hash, 's'));
  await assert.rejects(repo.createUser(db, ctx, { name: 'Y', phone: '01812345678', role: 'salesman', pin: '1234' }, hash, 's'), /5 digits/);
  await assert.rejects(repo.createUser(db, ctx, { name: 'Z', phone: '', role: 'salesman', pin: '12345' }, hash, 's'), /mobile/);
  await assert.rejects(repo.createUser(db, ctx, { name: 'Dup', phone: '01712345678', role: 'manager', pin: '12345' }, hash, 's'), /already belongs/);
  assert.equal((await repo.findUserByPhone(db, '8801712345678'))?.name, 'Karim');
  assert.equal((await repo.listUsers(db)).length, 2);
});
