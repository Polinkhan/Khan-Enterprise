import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../src/app.ts';
import { openDatabase } from '../src/db.ts';
import { createShop } from '../src/shop.ts';

let server: Server;
let base = '';
const serverDb = openDatabase(':memory:');
before(async () => {
  server = createApp(serverDb).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); });

interface Res { status: number; body: any } // eslint-disable-line @typescript-eslint/no-explicit-any
async function api(path: string, opts: { token?: string; device?: string; body?: unknown; method?: string } = {}): Promise<Res> {
  const res = await fetch(base + path, {
    method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
    headers: {
      'content-type': 'application/json',
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : opts.device ? { authorization: `Device ${opts.device}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const OWNER_PHONE = '01700000001';
const SALES_PHONE = '01911111111';
const OWNER_PW = 'owner-pass-1';
const SALES_PW = 'rafiq-pass-1';
let owner = '';
let rafiq = '';
let ownerDevice = '';
let salesmanId = '';
let ownerId = '';
let pipeId = '';
let customerId = '';

/** First sign-in: 00000 only gives a change token; setting a password and PIN finishes signing in. */
async function firstSignIn(phone: string, password: string, pin: string, deviceName: string) {
  const first = await api('/api/auth/login', { body: { phone, password: '00000', device: { name: deviceName } } });
  assert.equal(first.body.mustChange, true);
  const done = await api('/api/auth/change-credentials', { body: { changeToken: first.body.changeToken, password, pin, device: { name: deviceName } } });
  assert.equal(done.status, 201, JSON.stringify(done.body));
  return done.body;
}

test('only the server creates the shop; the owner must replace password and PIN 00000 at first sign-in', async () => {
  await createShop(serverDb, { ownerName: 'Owner', ownerPhone: '+8801700000001', shopNameEn: 'Khan Enterprise', address: 'Mirpur' });
  await assert.rejects(createShop(serverDb, { ownerName: 'X', ownerPhone: '01800000000' }), /already has a shop/);
  assert.ok([401, 404].includes((await api('/api/auth/register', { body: {} })).status), 'nobody can register from the app');

  assert.equal((await api('/api/auth/login', { body: { phone: OWNER_PHONE, password: '11111' } })).status, 401);
  const first = await api('/api/auth/login', { body: { phone: OWNER_PHONE, password: '00000' } });
  assert.equal(first.body.mustChange, true);
  assert.equal((await api('/api/products', { token: first.body.changeToken })).status, 401, 'change token opens nothing else');

  const change = (password: string, pin: string) =>
    api('/api/auth/change-credentials', { body: { changeToken: first.body.changeToken, password, pin, device: { name: 'Owner phone' } } });
  assert.match((await change('short', '13579')).body.error, /at least 6/);
  assert.match((await change(OWNER_PW, '00000')).body.error, /too easy/);
  assert.match((await change(OWNER_PW, '1357')).body.error, /5 digits/);
  const r = await change(OWNER_PW, '13579');
  assert.equal(r.status, 201);
  assert.equal(r.body.user.role, 'owner');
  assert.equal(r.body.user.phone, OWNER_PHONE);
  owner = r.body.session.token;
  ownerId = r.body.user.id;
  ownerDevice = r.body.device.token;
  assert.equal((await change(OWNER_PW, '13579')).status, 401, 'a change token works once');

  const shop = await api('/api/shop', { token: owner });
  assert.equal(shop.body.nameEn, 'Khan Enterprise');
  assert.equal(shop.body.memoPaper, '80mm');
  const patched = await api('/api/shop', { token: owner, method: 'PATCH', body: { address: 'Mirpur 10', memoPaper: 'a5', lang: 'bn' } });
  assert.equal(patched.body.address, 'Mirpur 10');
  assert.equal((await api('/api/shop', { token: owner, method: 'PATCH', body: { memoPaper: 'A4' } })).status, 400);
});

test('the owner adds staff (name, mobile, role); staff set their own password and PIN at first sign-in', async () => {
  assert.equal((await api('/api/users', { token: owner, body: { name: 'M', phone: '', role: 'manager' } })).status, 400);
  assert.equal((await api('/api/users', { token: owner, body: { name: 'M', phone: '01611111111', role: 'owner' } })).status, 400);
  const added = await api('/api/users', { token: owner, body: { name: 'Rafiq', phone: SALES_PHONE, role: 'salesman' } });
  assert.equal(added.status, 201);
  salesmanId = added.body.id;
  assert.equal((await api('/api/users', { token: owner, body: { name: 'Dup', phone: SALES_PHONE, role: 'salesman' } })).status, 400);

  const r = await firstSignIn('01911-111111', SALES_PW, '24680', 'Counter');
  assert.equal(r.user.role, 'salesman');
  assert.equal(r.user.name, 'Rafiq');
  assert.equal(r.device.prefix, 'B', 'a new phone is registered');
  rafiq = r.session.token;
  assert.equal((await api('/api/auth/login', { body: { phone: SALES_PHONE, password: '00000' } })).status, 401, '00000 no longer works');
});

test('everything is read and written through the API, trimmed by role', async () => {
  const p = await api('/api/products', { token: owner, body: {
    name: 'UPVC Pipe', brand: 'RFL', baseUom: 'length', salePrice: 45000, minPrice: 42000, reorderLevel: 5,
    altUnits: [{ uom: 'bundle', factorToBase: 10 }], openingQty: 50, openingCost: 38000 } });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  pipeId = p.body.id;
  const c = await api('/api/parties', { token: owner, body: { kind: 'customer', name: 'Karim', phone: '01811111111', openingDue: 100000 } });
  customerId = c.body.id;

  const units = await api(`/api/products/${pipeId}/units`, { token: rafiq });
  assert.deepEqual(units.body.map((u: { uom_code: string }) => u.uom_code), ['length', 'bundle']);
  assert.ok((await api('/api/uoms', { token: rafiq })).body.length > 3);

  assert.equal((await api(`/api/products/${pipeId}`, { token: owner })).body.avg_cost, 38000);
  assert.equal((await api(`/api/products/${pipeId}`, { token: rafiq })).body.avg_cost, undefined, 'salesman must not see cost');
  assert.equal((await api('/api/products', { token: rafiq, body: { name: 'X', baseUom: 'pcs' } })).status, 403);
  assert.equal((await api(`/api/products/${pipeId}/prices`, { token: rafiq, method: 'PATCH', body: { salePrice: 30000 } })).status, 403);
  assert.equal((await api('/api/users', { token: rafiq })).status, 403);
  assert.equal((await api('/api/shop', { token: rafiq, method: 'PATCH', body: { address: 'x' } })).status, 403);
  assert.equal((await api(`/api/parties/${customerId}`, { token: rafiq })).status, 404, 'not his customer');

  // owner sells on credit
  const s1 = await api('/api/sales', { token: owner, body: {
    customerId, lines: [{ productId: pipeId, uom: 'length', qty: 5, unitPrice: 45000 }], payments: [] } });
  assert.equal(s1.status, 201);
  assert.equal((await api(`/api/sales/${s1.body.id}`, { token: owner })).body.doc.doc_no, 'M-000001');
  assert.equal((await api(`/api/parties/${customerId}`, { token: owner })).body.party.balance, 325000);

  // salesman: discount cap, then a cash sale of a bundle
  const tooMuch = await api('/api/sales', { token: rafiq, body: {
    lines: [{ productId: pipeId, uom: 'length', qty: 1, unitPrice: 45000 }], memoDiscount: 3000, payments: [{ method: 'cash', amount: 42000 }] } });
  assert.equal(tooMuch.status, 403);
  assert.equal(tooMuch.body.code, 'needs_approval');
  const s2 = await api('/api/sales', { token: rafiq, body: {
    walkin: { name: 'Walk-in' }, lines: [{ productId: pipeId, uom: 'bundle', qty: 1, unitPrice: 440000 }],
    payments: [{ method: 'bkash', amount: 440000, trxId: 'TX1' }] } });
  assert.equal(s2.status, 201);
  assert.equal((await api(`/api/sales/${s2.body.id}`, { token: rafiq })).body.doc.doc_no, 'M-000002');
  assert.equal((await api(`/api/sales/${s1.body.id}`, { token: rafiq })).status, 404, 'not his memo');
  assert.equal((await api(`/api/products/${pipeId}`, { token: owner })).body.qty_base, 35_000);

  // lists and summaries are scoped
  const today = (await api(`/api/sales/${s2.body.id}`, { token: owner })).body.doc.business_date;
  assert.equal((await api(`/api/sales?date=${today}`, { token: owner })).body.length, 2);
  assert.equal((await api(`/api/sales?date=${today}&mine=1`, { token: owner })).body.length, 1);
  assert.equal((await api(`/api/sales?date=${today}`, { token: rafiq })).body.length, 1);
  const sumOwner = (await api(`/api/sales/summary?date=${today}`, { token: owner })).body;
  assert.equal(sumOwner.count, 2);
  assert.ok(sumOwner.profit > 0);
  const sumRafiq = (await api(`/api/sales/summary?date=${today}`, { token: rafiq })).body;
  assert.equal(sumRafiq.count, 1);
  assert.equal(sumRafiq.profit, 0, 'no profit for salesman');
  const dashOwner = (await api(`/api/dashboard?date=${today}`, { token: owner })).body;
  assert.equal(dashOwner.duesTotal, 325000);
  assert.ok(dashOwner.stockValue > 0);
  const dashRafiq = (await api(`/api/dashboard?date=${today}`, { token: rafiq })).body;
  assert.equal(dashRafiq.duesTotal, 0);
  assert.equal(dashRafiq.stockValue, 0);

  // payment, cancel
  assert.equal((await api(`/api/parties/${customerId}/payments`, { token: owner, body: { amount: 25000, method: 'cash' } })).status, 201);
  assert.equal((await api(`/api/parties/${customerId}`, { token: owner })).body.party.balance, 300000);
  assert.equal((await api(`/api/sales/${s2.body.id}/cancel`, { token: rafiq, body: { reason: 'x' } })).status, 403);
  assert.equal((await api(`/api/sales/${s2.body.id}/cancel`, { token: owner, body: { reason: 'Wrong item' } })).status, 204);
  assert.equal((await api(`/api/products/${pipeId}`, { token: owner })).body.qty_base, 45_000);
});

test('the owner sets up categories once; items are picked into them and listed by them', async () => {
  assert.equal((await api('/api/categories', { token: rafiq, body: { name: 'Pipe' } })).status, 403, 'only the owner sets up categories');
  const sanitary = (await api('/api/categories', { token: owner, body: { name: 'Sanitary' } })).body.id;
  const pipe = (await api('/api/categories', { token: owner, body: { name: 'Pipe', parentId: sanitary } })).body.id;
  const fittings = (await api('/api/categories', { token: owner, body: { name: 'Fittings', parentId: sanitary } })).body.id;
  assert.match((await api('/api/categories', { token: owner, body: { name: 'pipe', parentId: sanitary } })).body.error, /already exists/);
  assert.match((await api('/api/categories', { token: owner, body: { name: 'PVC', parentId: pipe } })).body.error, /two levels/);

  const mk = (name: string, categoryId: string) => api('/api/products', { token: owner, body: { name, brand: 'RFL', baseUom: 'pcs', salePrice: 1000, categoryId } });
  const elbow = (await mk('Elbow 1 inch', fittings)).body.id;
  await mk('Pipe 1 inch', pipe);
  assert.equal((await mk('Ghost', 'no-such-category')).status, 400);

  const names = async (q: string) => (await api(`/api/products${q}`, { token: rafiq })).body.map((x: { name: string }) => x.name).sort();
  assert.deepEqual(await names(`?category=${fittings}`), ['Elbow 1 inch']);
  assert.deepEqual(await names(`?category=${sanitary}`), ['Elbow 1 inch', 'Pipe 1 inch'], 'a parent shows the items under it');
  assert.deepEqual(await names('?search=fitt'), ['Elbow 1 inch'], 'search matches the category name');
  assert.equal((await api(`/api/products/${elbow}`, { token: rafiq })).body.category, 'Fittings');

  const cats = (await api('/api/categories', { token: rafiq })).body as { id: string; product_count: number }[];
  assert.equal(cats.find((c) => c.id === fittings)?.product_count, 1);
  assert.equal((await api(`/api/categories/${fittings}`, { token: owner, method: 'PATCH', body: { name: 'Fitting' } })).status, 204);
  assert.match((await api(`/api/categories/${fittings}`, { token: owner, method: 'DELETE' })).body.error, /still has items/);
  const empty = (await api('/api/categories', { token: owner, body: { name: 'Tiles' } })).body.id;
  assert.equal((await api(`/api/categories/${empty}`, { token: owner, method: 'DELETE' })).status, 204);
});

test('an item photo is stored on the server and served to signed-in users only', async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);
  assert.equal((await api(`/api/products/${pipeId}/photo`, { token: rafiq, method: 'PUT', body: { mime: 'image/jpeg', base64: jpeg.toString('base64') } })).status, 403);
  assert.equal((await api(`/api/products/${pipeId}/photo`, { token: owner, method: 'PUT', body: { mime: 'text/html', base64: 'AA==' } })).status, 400);
  const put = await api(`/api/products/${pipeId}/photo`, { token: owner, method: 'PUT', body: { mime: 'image/jpeg', base64: jpeg.toString('base64') } });
  assert.equal(put.status, 200);
  assert.equal((await api(`/api/products/${pipeId}`, { token: rafiq })).body.photo_at, put.body.photo_at);
  assert.equal((await api('/api/products?search=UPVC', { token: rafiq })).body[0].photo_at, put.body.photo_at);

  const get = (token?: string) => fetch(`${base}/api/products/${pipeId}/photo`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  assert.equal((await get()).status, 401);
  const res = await get(rafiq);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), jpeg);

  assert.equal((await api(`/api/products/${pipeId}/photo`, { token: owner, method: 'DELETE' })).status, 204);
  assert.equal((await get(owner)).status, 404);
  assert.equal((await api(`/api/products/${pipeId}`, { token: owner })).body.photo_at, null);
});

test('the owner keeps lists of brands and units; items pick from them', async () => {
  assert.equal((await api('/api/brands', { token: rafiq, body: { name: 'Bengal' } })).status, 403, 'only the owner sets up brands');
  const bengal = (await api('/api/brands', { token: owner, body: { name: 'Bengal' } })).body.id;
  assert.match((await api('/api/brands', { token: owner, body: { name: 'bengal' } })).body.error, /already exists/);

  assert.equal((await api('/api/uoms', { token: rafiq, body: { nameBn: 'গজ' } })).status, 403);
  const gaj = await api('/api/uoms', { token: owner, body: { nameBn: 'গজ', nameEn: 'Yard', mustBeWhole: false } });
  assert.equal(gaj.status, 201, JSON.stringify(gaj.body));
  assert.match((await api('/api/uoms', { token: owner, body: { nameEn: 'yard' } })).body.error, /already exists/);
  assert.match((await api('/api/uoms', { token: owner, body: {} })).body.error, /unit name/);

  const item = await api('/api/products', { token: owner, body: { name: 'Hose', brandId: bengal, baseUom: gaj.body.code, salePrice: 5000 } });
  assert.equal(item.status, 201, JSON.stringify(item.body));
  const got = (await api(`/api/products/${item.body.id}`, { token: rafiq })).body;
  assert.equal(got.brand, 'Bengal');
  assert.equal(got.base_uom, gaj.body.code);

  const uoms = (await api('/api/uoms', { token: rafiq })).body as { code: string; name_bn: string; product_count: number }[];
  assert.equal(uoms.find((u) => u.code === gaj.body.code)?.product_count, 1);
  assert.equal((await api('/api/brands', { token: rafiq })).body.find((b: { id: string }) => b.id === bengal).product_count, 1);

  assert.equal((await api(`/api/uoms/${gaj.body.code}`, { token: owner, method: 'PATCH', body: { nameBn: 'গজ', nameEn: 'Yard', mustBeWhole: true } })).status, 204);
  assert.match((await api(`/api/uoms/${gaj.body.code}`, { token: owner, method: 'DELETE' })).body.error, /still use/);
  assert.match((await api(`/api/brands/${bengal}`, { token: owner, method: 'DELETE' })).body.error, /still use/);
  assert.equal((await api(`/api/brands/${bengal}`, { token: owner, method: 'PATCH', body: { name: 'Bengal Plastic' } })).status, 204);
  const spare = (await api('/api/brands', { token: owner, body: { name: 'Spare' } })).body.id;
  assert.equal((await api(`/api/brands/${spare}`, { token: owner, method: 'DELETE' })).status, 204);
  const spareUnit = (await api('/api/uoms', { token: owner, body: { nameEn: 'Drum', mustBeWhole: true } })).body.code;
  assert.equal((await api(`/api/uoms/${spareUnit}`, { token: owner, method: 'DELETE' })).status, 204);
});

test('the PIN is optional: chosen later in the app, and an account without one cannot be unlocked', async () => {
  const added = await api('/api/users', { token: owner, body: { name: 'Alamin', phone: '01622222222', role: 'manager' } });
  assert.equal(added.status, 201);
  const first = await api('/api/auth/login', { body: { phone: '01622222222', password: '00000', device: { name: 'Alamin phone' } } });
  const done = await api('/api/auth/change-credentials', { body: { changeToken: first.body.changeToken, password: 'alamin-pass', device: { name: 'Alamin phone' } } });
  assert.equal(done.status, 201, 'first sign-in needs only a password');
  const alamin = done.body.session.token;

  assert.equal((await api('/api/auth/pin', { token: alamin })).body.hasPin, false);
  const noPin = await api('/api/auth/unlock', { token: alamin, body: { pin: '00000' } });
  assert.equal(noPin.body.code, 'no_pin', 'the default 00000 never unlocks');

  assert.match((await api('/api/auth/pin', { token: alamin, body: { pin: '11111' } })).body.error, /too easy/);
  assert.equal((await api('/api/auth/pin', { token: alamin, body: { pin: '30571' } })).status, 200);
  assert.equal((await api('/api/auth/pin', { token: alamin })).body.hasPin, true);
  assert.equal((await api('/api/auth/unlock', { token: alamin, body: { pin: '30571' } })).status, 200);

  const wrong = await api('/api/auth/pin', { token: alamin, body: { pin: '48261', currentPin: '99999' } });
  assert.equal(wrong.body.code, 'wrong_pin', 'changing a PIN needs the current one');
  assert.equal((await api('/api/auth/pin', { token: alamin, body: { pin: '48261', currentPin: '30571' } })).status, 200);
  assert.equal((await api('/api/auth/unlock', { token: alamin, body: { pin: '48261' } })).status, 200);
});

test('PIN unlock is checked by the server, with lockout; password change; reset; turning off', async () => {
  const unlock = (token: string, pin: string) => api('/api/auth/unlock', { token, body: { pin } });
  assert.equal((await unlock(rafiq, '24680')).body.user.role, 'salesman');
  const wrong = await unlock(rafiq, '11111');
  assert.equal(wrong.body.code, 'wrong_pin');
  assert.equal(wrong.body.attemptsLeft, 4);
  for (let i = 0; i < 4; i++) await unlock(rafiq, '11111');
  assert.equal((await unlock(rafiq, '24680')).status, 429, 'locked even with the right PIN');
  serverDb.exec('DELETE FROM login_attempt');

  const login = (phone: string, password: string) => api('/api/auth/login', { device: ownerDevice, body: { phone, password } });
  assert.equal((await login('8801700000001', OWNER_PW)).status, 200, 'known phone: no new device');
  for (let i = 0; i < 5; i++) assert.equal((await login(SALES_PHONE, 'nope-nope')).status, 401);
  assert.equal((await login(SALES_PHONE, SALES_PW)).status, 429);
  serverDb.exec('DELETE FROM login_attempt');

  // change password later: needs the current one
  const chg = (currentPassword: string) => api('/api/auth/change-credentials', { token: rafiq, body: { currentPassword, password: 'new-pass-2', pin: '86420' } });
  assert.equal((await chg('x')).status, 401);
  assert.equal((await chg(SALES_PW)).status, 200);
  assert.equal((await unlock(rafiq, '86420')).status, 200);

  // reset: back to 00000, signed out, must change again
  assert.equal((await api(`/api/users/${salesmanId}/reset`, { token: rafiq, body: {} })).status, 403);
  assert.equal((await api(`/api/users/${ownerId}/reset`, { token: owner, body: {} })).status, 400);
  assert.equal((await api(`/api/users/${salesmanId}/reset`, { token: owner, body: {} })).status, 204);
  assert.equal((await api('/api/products', { token: rafiq })).status, 401);
  rafiq = (await firstSignIn(SALES_PHONE, SALES_PW, '24680', 'Counter')).session.token;

  // turning a user off ends their sessions and blocks sign-in
  assert.equal((await api(`/api/users/${salesmanId}`, { token: owner, method: 'PATCH', body: { active: false } })).status, 204);
  assert.equal((await api('/api/products', { token: rafiq })).status, 401);
  assert.equal((await login(SALES_PHONE, SALES_PW)).status, 403);
  assert.equal((await api(`/api/users/${salesmanId}`, { token: owner, method: 'PATCH', body: { active: true } })).status, 204);
});

test('a disconnected phone is signed out and cannot sign in with its old token', async () => {
  const r = await api('/api/auth/login', { body: { phone: SALES_PHONE, password: SALES_PW, device: { name: 'Lost phone' } } });
  const devices = (await api('/api/devices', { token: owner })).body as { id: string; name: string }[];
  const lost = devices.find((d) => d.name === 'Lost phone')!;
  assert.equal((await api(`/api/devices/${lost.id}/revoke`, { token: owner, body: {} })).status, 204);
  assert.equal((await api('/api/products', { token: r.body.session.token })).status, 401);
  assert.equal((await api('/api/auth/login', { device: r.body.device.token, body: { phone: SALES_PHONE, password: SALES_PW } })).status, 401);
});
