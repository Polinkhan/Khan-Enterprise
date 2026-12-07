import type { SQLiteDatabase } from 'expo-sqlite';
import { SHARED_SETTINGS, SYNC_TABLES } from '../sync/tables.ts';

// Schema follows masterplan §4, trimmed to the MVP.
// - Every row has a client-generated UUIDv7 id plus tenant_id/branch_id so sync and
//   multi-branch can be added later without a migration.
// - stock_movement, ledger_entry, payment and audit_log are INSERT-only (triggers enforce it).
//   Mistakes are fixed with reversal rows, never edits.
// - Money = integer poisha. Quantity = integer milli-units of the item's base unit.

export const V1 = `
CREATE TABLE settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

CREATE TABLE app_user (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL CHECK (role IN ('owner','manager','salesman','cashier','storekeeper','delivery')),
  pin_salt TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE uom (
  code TEXT PRIMARY KEY NOT NULL,
  name_bn TEXT NOT NULL,
  name_en TEXT NOT NULL,
  must_be_whole INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE category (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  parent_id TEXT REFERENCES category(id),
  name TEXT NOT NULL
);

CREATE TABLE brand (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL
);

-- One row per stocked variant (e.g. "RFL UPVC pipe 1 inch, 20ft, Class B").
-- group_name clusters variants of the same product for search/display.
CREATE TABLE product (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  group_name TEXT,
  name TEXT NOT NULL,
  category_id TEXT REFERENCES category(id),
  brand_id TEXT REFERENCES brand(id),
  size TEXT,
  grade TEXT,
  color TEXT,
  sku TEXT,
  barcode TEXT,
  base_uom TEXT NOT NULL REFERENCES uom(code),
  sale_price INTEGER NOT NULL DEFAULT 0,      -- poisha per base unit
  min_price INTEGER NOT NULL DEFAULT 0,       -- poisha per base unit
  reorder_level INTEGER NOT NULL DEFAULT 0,   -- base milli-units
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_product_name ON product(name);

-- Alternate selling/purchase units: 1 <uom_code> = factor_to_base x base unit.
CREATE TABLE item_uom (
  product_id TEXT NOT NULL REFERENCES product(id),
  uom_code TEXT NOT NULL REFERENCES uom(code),
  factor_to_base REAL NOT NULL CHECK (factor_to_base > 0),
  sale_price INTEGER,                         -- optional own price per this unit
  PRIMARY KEY (product_id, uom_code)
);

CREATE TABLE location (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('shop','godown','damaged','in_transit'))
);

CREATE TABLE stock_movement (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES product(id),
  location_id TEXT NOT NULL REFERENCES location(id),
  qty_base INTEGER NOT NULL,                  -- signed, milli-units
  unit_cost INTEGER NOT NULL,                 -- poisha per base unit at time of movement
  movement_type TEXT NOT NULL CHECK (movement_type IN (
    'opening','purchase_receipt','purchase_return','sale_issue','sale_return',
    'transfer_in','transfer_out','adjustment_in','adjustment_out','damage_out','count_correction')),
  txn_uom TEXT,
  txn_qty REAL,
  txn_factor REAL,
  source_type TEXT,
  source_id TEXT,
  reverses_movement_id TEXT REFERENCES stock_movement(id),
  reason TEXT,
  business_date TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  device_id TEXT NOT NULL
);
CREATE INDEX idx_sm_product ON stock_movement(product_id, location_id);

-- Cache, updated in the same transaction as each movement. Rebuildable from stock_movement.
CREATE TABLE stock_balance (
  product_id TEXT NOT NULL REFERENCES product(id),
  location_id TEXT NOT NULL REFERENCES location(id),
  qty_base INTEGER NOT NULL DEFAULT 0,
  avg_cost INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, location_id)
);

CREATE TABLE party (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('customer','supplier','both','mistri')),
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  note TEXT,
  credit_limit INTEGER,                       -- poisha, null = no limit
  consent_sms_at INTEGER,                     -- PDPO 2025 consent for SMS
  owner_user_id TEXT REFERENCES app_user(id), -- salesman who brought the customer
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_party_phone ON party(tenant_id, phone) WHERE phone IS NOT NULL AND phone <> '';

-- Party ledger: debit = party owes us more (sale on credit, opening due);
-- credit = party owes us less (payment received, return). Balance = SUM(debit - credit).
CREATE TABLE ledger_entry (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  party_id TEXT NOT NULL REFERENCES party(id),
  debit INTEGER NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit INTEGER NOT NULL DEFAULT 0 CHECK (credit >= 0),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('opening','sale','payment','return','adjustment','reversal')),
  source_type TEXT,
  source_id TEXT,
  reverses_entry_id TEXT REFERENCES ledger_entry(id),
  note TEXT,
  business_date TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  device_id TEXT NOT NULL
);
CREATE INDEX idx_le_party ON ledger_entry(party_id, created_at);

CREATE TABLE payment (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  party_id TEXT REFERENCES party(id),
  direction TEXT NOT NULL CHECK (direction IN ('in','out')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('cash','bkash','nagad','rocket','upay','bank','card','cheque')),
  trx_id TEXT,
  note TEXT,
  business_date TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  device_id TEXT NOT NULL
);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  user_id TEXT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  before_json TEXT,
  after_json TEXT,
  created_at INTEGER NOT NULL,
  device_id TEXT NOT NULL
);

CREATE TRIGGER sm_no_update BEFORE UPDATE ON stock_movement BEGIN SELECT RAISE(ABORT, 'stock_movement is append-only'); END;
CREATE TRIGGER sm_no_delete BEFORE DELETE ON stock_movement BEGIN SELECT RAISE(ABORT, 'stock_movement is append-only'); END;
CREATE TRIGGER le_no_update BEFORE UPDATE ON ledger_entry BEGIN SELECT RAISE(ABORT, 'ledger_entry is append-only'); END;
CREATE TRIGGER le_no_delete BEFORE DELETE ON ledger_entry BEGIN SELECT RAISE(ABORT, 'ledger_entry is append-only'); END;
CREATE TRIGGER pay_no_update BEFORE UPDATE ON payment BEGIN SELECT RAISE(ABORT, 'payment is append-only'); END;
CREATE TRIGGER pay_no_delete BEFORE DELETE ON payment BEGIN SELECT RAISE(ABORT, 'payment is append-only'); END;
CREATE TRIGGER al_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER al_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

INSERT INTO uom (code, name_bn, name_en, must_be_whole) VALUES
  ('pcs',    'পিস',       'Piece',   1),
  ('dozen',  'ডজন',       'Dozen',   0),
  ('set',    'সেট',        'Set',     1),
  ('box',    'বক্স',       'Box',     1),
  ('bundle', 'বান্ডিল',     'Bundle',  1),
  ('length', 'লেন্থ',       'Length',  1),
  ('ft',     'ফুট',        'Feet',    0),
  ('m',      'মিটার',      'Meter',   0),
  ('sqft',   'বর্গফুট',     'Sq ft',   0),
  ('kg',     'কেজি',       'Kg',      0),
  ('bag',    'ব্যাগ',       'Bag',     1),
  ('ltr',    'লিটার',      'Litre',   0),
  ('coil',   'কয়েল',       'Coil',    1),
  ('roll',   'রোল',        'Roll',    1);
`;

// V2: sales memos. A posted memo's lines are never edited; cancelling a memo keeps it (status
// 'cancelled') and posts reversal stock movements, ledger entries and refund payments.
export const V2 = `
CREATE TABLE sales_document (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('memo','quotation')),
  doc_no TEXT NOT NULL,
  customer_id TEXT REFERENCES party(id),
  walkin_name TEXT,
  walkin_phone TEXT,
  walkin_address TEXT,
  salesman_id TEXT NOT NULL REFERENCES app_user(id),
  referrer_id TEXT REFERENCES party(id),         -- mistri / contractor who brought the customer
  status TEXT NOT NULL CHECK (status IN ('posted','cancelled')),
  subtotal INTEGER NOT NULL,                     -- poisha, before memo discount
  discount INTEGER NOT NULL DEFAULT 0,           -- line + memo discounts combined
  grand_total INTEGER NOT NULL,
  paid INTEGER NOT NULL DEFAULT 0,
  due INTEGER NOT NULL DEFAULT 0,                -- added to customer's baki by this memo
  prev_due INTEGER NOT NULL DEFAULT 0,           -- customer's balance before this memo (for printing)
  cost_total INTEGER NOT NULL DEFAULT 0,         -- moving-average cost of goods, for profit
  note TEXT,
  cancel_reason TEXT,
  cancelled_by TEXT REFERENCES app_user(id),
  cancelled_at INTEGER,
  business_date TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  device_id TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_sd_no ON sales_document(tenant_id, doc_type, doc_no);
CREATE INDEX idx_sd_date ON sales_document(business_date);
CREATE INDEX idx_sd_customer ON sales_document(customer_id);

CREATE TABLE sales_line (
  id TEXT PRIMARY KEY NOT NULL,
  doc_id TEXT NOT NULL REFERENCES sales_document(id),
  line_no INTEGER NOT NULL,
  product_id TEXT NOT NULL REFERENCES product(id),
  description TEXT NOT NULL,                     -- snapshot for printing
  uom_code TEXT NOT NULL,
  uom_name TEXT NOT NULL,
  qty REAL NOT NULL,                             -- in uom_code
  factor REAL NOT NULL,                          -- factor_to_base used at sale time
  qty_base INTEGER NOT NULL,                     -- milli base units
  unit_price INTEGER NOT NULL,                   -- poisha per uom_code
  line_discount INTEGER NOT NULL DEFAULT 0,
  memo_discount_share INTEGER NOT NULL DEFAULT 0,
  line_total INTEGER NOT NULL,                   -- qty*price - line_discount - share
  unit_cost_at_sale INTEGER NOT NULL DEFAULT 0   -- poisha per base unit
);
CREATE INDEX idx_sl_doc ON sales_line(doc_id);

CREATE TRIGGER sl_no_update BEFORE UPDATE ON sales_line BEGIN SELECT RAISE(ABORT, 'sales_line is append-only'); END;
CREATE TRIGGER sl_no_delete BEFORE DELETE ON sales_line BEGIN SELECT RAISE(ABORT, 'sales_line is append-only'); END;
CREATE TRIGGER sd_no_delete BEFORE DELETE ON sales_document BEGIN SELECT RAISE(ABORT, 'sales_document cannot be deleted'); END;

ALTER TABLE payment ADD COLUMN source_type TEXT;
ALTER TABLE payment ADD COLUMN source_id TEXT;

INSERT INTO settings (key, value) VALUES ('memo_seq', '0'), ('quotation_seq', '0')
  ON CONFLICT(key) DO NOTHING;
`;

// V3: English became the default language. Earlier installs had 'bn' written automatically at
// setup (never chosen by the user), so switch them once; the owner can change it in Settings.
export const V3 = `UPDATE settings SET value = 'en' WHERE key = 'lang';`;

// V4 (shared with the server): app_user gets updated_at so user edits can sync last-write-wins.
export const V4 = `ALTER TABLE app_user ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;`;

// V4 (phone only): sync bookkeeping. Triggers copy every local change into the outbox together with
// the user signed in at that moment, so the server can check that user's role row by row. While the
// sync client applies rows pulled from the server it sets sync_state.applying = 1, which silences them.
const keyExpr = (cols: string[]) => cols.map((c) => `NEW.${c}`).join(` || '|' || `);
const SYNC_COLS: Record<string, string[] | undefined> = {
  app_user: ['name', 'phone', 'role', 'pin_salt', 'pin_hash', 'active', 'updated_at'],
};
const NOT_APPLYING = '(SELECT applying FROM sync_state WHERE id = 1) = 0';
const ACTOR = '(SELECT user_id FROM local_session WHERE id = 1)';
const NOW_MS = "CAST(strftime('%s','now') AS INTEGER) * 1000";
const sharedList = SHARED_SETTINGS.map((k) => `'${k}'`).join(', ');

export const V4_CLIENT = [
  `CREATE TABLE sync_state (
     id INTEGER PRIMARY KEY CHECK (id = 1), applying INTEGER NOT NULL DEFAULT 0, server_url TEXT, device_token TEXT,
     cursor INTEGER NOT NULL DEFAULT 0, last_sync_at INTEGER, last_error TEXT);`,
  `INSERT INTO sync_state (id) VALUES (1);`,
  `CREATE TABLE local_session (id INTEGER PRIMARY KEY CHECK (id = 1), user_id TEXT);`,
  `INSERT INTO local_session (id) VALUES (1);`,
  `CREATE TABLE outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, row_key TEXT NOT NULL,
     actor_id TEXT, created_at INTEGER NOT NULL);`,
  `CREATE TABLE sync_reject (id INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT, row_key TEXT, reason TEXT, at INTEGER);`,
  ...SYNC_TABLES.flatMap((t) => {
    const ins = `CREATE TRIGGER ob_${t.name}_i AFTER INSERT ON ${t.name} WHEN ${NOT_APPLYING} BEGIN
       INSERT INTO outbox (tbl, row_key, actor_id, created_at) VALUES ('${t.name}', ${keyExpr(t.key)}, ${ACTOR}, ${NOW_MS}); END;`;
    if (t.mode === 'append') return [ins];
    const cols = SYNC_COLS[t.name];
    return [ins, `CREATE TRIGGER ob_${t.name}_u AFTER UPDATE${cols ? ` OF ${cols.join(', ')}` : ''} ON ${t.name} WHEN ${NOT_APPLYING} BEGIN
       INSERT INTO outbox (tbl, row_key, actor_id, created_at) VALUES ('${t.name}', ${keyExpr(t.key)}, ${ACTOR}, ${NOW_MS}); END;`];
  }),
  `CREATE TRIGGER ob_setting_i AFTER INSERT ON settings WHEN NEW.key IN (${sharedList}) AND ${NOT_APPLYING} BEGIN
     INSERT INTO outbox (tbl, row_key, actor_id, created_at) VALUES ('setting', NEW.key, ${ACTOR}, ${NOW_MS}); END;`,
  `CREATE TRIGGER ob_setting_u AFTER UPDATE ON settings WHEN NEW.key IN (${sharedList}) AND ${NOT_APPLYING} BEGIN
     INSERT INTO outbox (tbl, row_key, actor_id, created_at) VALUES ('setting', NEW.key, ${ACTOR}, ${NOW_MS}); END;`,
  // Everything created before sync existed is queued once, so connecting an existing shop uploads it all.
  ...SYNC_TABLES.map((t) => `INSERT INTO outbox (tbl, row_key, actor_id, created_at)
     SELECT '${t.name}', ${t.key.join(` || '|' || `)}, NULL, ${NOW_MS} FROM ${t.name};`),
  `INSERT INTO outbox (tbl, row_key, actor_id, created_at)
     SELECT 'setting', key, NULL, ${NOW_MS} FROM settings WHERE key IN (${sharedList});`,
].join('\n');

// V5 (shared): staff sign in with their mobile number, so it must be unique in a shop.
export const V5 = `CREATE UNIQUE INDEX idx_user_phone ON app_user(tenant_id, phone) WHERE phone IS NOT NULL AND phone <> '';`;

// V6 (phone only): remember the signed-in session, so the phone asks only for the PIN until sign-out.
export const V6_CLIENT = `ALTER TABLE local_session ADD COLUMN api_token TEXT;`;

export const DATABASE_VERSION = 6;

export async function migrateDbIfNeeded(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  if (version >= DATABASE_VERSION) return;

  if (version === 0) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(V1);
    });
    version = 1;
  }
  if (version === 1) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(V2);
    });
    version = 2;
  }
  if (version === 2) {
    await db.execAsync(V3);
    version = 3;
  }
  if (version === 3) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(V4);
      await db.execAsync(V4_CLIENT);
    });
    version = 4;
  }
  if (version === 4) {
    await db.execAsync(V5);
    version = 5;
  }
  if (version === 5) {
    await db.execAsync(V6_CLIENT);
    version = 6;
  }
  // Future: if (version === 6) { ...; version = 7; }

  await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION}`);
}
