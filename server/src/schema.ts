// Server-only tables. One server database holds one shop (tenant); run another instance with its
// own database file for another shop. That keeps every query simple and tenants fully separate.

import { SYNC_TABLES } from '../../mobile/src/sync/tables.ts';

const NOW_MS = "CAST(strftime('%s','now') AS INTEGER) * 1000";
const DEVICE = '(SELECT device_id FROM req_ctx WHERE id = 1)';
const keyExpr = (cols: string[]) => cols.map((c) => `NEW.${c}`).join(` || '|' || `);
const TENANT_OF: Record<string, string> = {
  sales_line: '(SELECT tenant_id FROM sales_document WHERE id = NEW.doc_id)',
  item_uom: '(SELECT tenant_id FROM product WHERE id = NEW.product_id)',
};
const UPDATE_COLS: Record<string, string> = {
  app_user: ' OF name, phone, role, pin_salt, pin_hash, active, updated_at',
};

// Every change to a synced row is logged with a sequence number; phones pull "everything after N".
// req_ctx.device_id is set while a phone's push is applied, so that phone does not pull its own rows back.
const changeTriggers = SYNC_TABLES.flatMap((t) => {
  const tenant = TENANT_OF[t.name] ?? 'NEW.tenant_id';
  const body = `INSERT INTO change_log (tenant_id, tbl, row_key, device_id, at)
     VALUES (${tenant}, '${t.name}', ${keyExpr(t.key)}, ${DEVICE}, ${NOW_MS});`;
  const out = [`CREATE TRIGGER cl_${t.name}_i AFTER INSERT ON ${t.name} BEGIN ${body} END;`];
  if (t.mode !== 'append') {
    out.push(`CREATE TRIGGER cl_${t.name}_u AFTER UPDATE${UPDATE_COLS[t.name] ?? ''} ON ${t.name} BEGIN ${body} END;`);
  }
  return out;
});

export const SERVER_V1 = [
  `CREATE TABLE tenant (
     id TEXT PRIMARY KEY NOT NULL, branch_id TEXT NOT NULL, location_id TEXT NOT NULL,
     owner_id TEXT NOT NULL, created_at INTEGER NOT NULL);`,
  `CREATE TABLE tenant_setting (
     tenant_id TEXT NOT NULL REFERENCES tenant(id), key TEXT NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL,
     PRIMARY KEY (tenant_id, key));`,
  `CREATE TABLE device (
     id TEXT PRIMARY KEY NOT NULL, tenant_id TEXT NOT NULL REFERENCES tenant(id), name TEXT NOT NULL,
     prefix TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, registered_by TEXT NOT NULL,
     created_at INTEGER NOT NULL, last_seen_at INTEGER, revoked_at INTEGER);`,
  `CREATE UNIQUE INDEX idx_device_prefix ON device(tenant_id, prefix) WHERE revoked_at IS NULL;`,
  `CREATE TABLE session (
     token_hash TEXT PRIMARY KEY NOT NULL, tenant_id TEXT NOT NULL, user_id TEXT NOT NULL, device_id TEXT NOT NULL,
     created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);`,
  `CREATE TABLE join_code (
     code_hash TEXT PRIMARY KEY NOT NULL, tenant_id TEXT NOT NULL, created_by TEXT NOT NULL,
     expires_at INTEGER NOT NULL, used_at INTEGER);`,
  `CREATE TABLE login_attempt (user_id TEXT PRIMARY KEY NOT NULL, failed INTEGER NOT NULL, locked_until INTEGER);`,
  `CREATE TABLE doc_counter (tenant_id TEXT NOT NULL, doc_type TEXT NOT NULL, seq INTEGER NOT NULL,
     PRIMARY KEY (tenant_id, doc_type));`,
  `CREATE TABLE change_log (
     seq INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT NOT NULL, tbl TEXT NOT NULL, row_key TEXT NOT NULL,
     device_id TEXT, at INTEGER NOT NULL);`,
  `CREATE INDEX idx_change_log ON change_log(tenant_id, seq);`,
  `CREATE TABLE req_ctx (id INTEGER PRIMARY KEY CHECK (id = 1), device_id TEXT);`,
  `INSERT INTO req_ctx (id, device_id) VALUES (1, NULL);`,
  ...changeTriggers,
  `CREATE TRIGGER cl_setting_i AFTER INSERT ON tenant_setting BEGIN
     INSERT INTO change_log (tenant_id, tbl, row_key, device_id, at) VALUES (NEW.tenant_id, 'setting', NEW.key, ${DEVICE}, ${NOW_MS}); END;`,
  `CREATE TRIGGER cl_setting_u AFTER UPDATE ON tenant_setting BEGIN
     INSERT INTO change_log (tenant_id, tbl, row_key, device_id, at) VALUES (NEW.tenant_id, 'setting', NEW.key, ${DEVICE}, ${NOW_MS}); END;`,
].join('\n');

// V2: passwords live only on the server (phones never get them). No row means the account still has
// the default password and must change it. 'change' sessions may only set the new password and PIN.
export const SERVER_V2 = [
  `CREATE TABLE user_secret (
     user_id TEXT PRIMARY KEY NOT NULL REFERENCES app_user(id), pw_salt TEXT NOT NULL, pw_hash TEXT NOT NULL,
     changed_at INTEGER NOT NULL);`,
  `ALTER TABLE session ADD COLUMN purpose TEXT NOT NULL DEFAULT 'full';`,
  `DROP TABLE join_code;`,
].join('\n');

// V3: one photo per item, kept on the server only (phones load it on demand, so they don't fill up).
export const SERVER_V3 = `CREATE TABLE product_photo (
  product_id TEXT PRIMARY KEY NOT NULL REFERENCES product(id), mime TEXT NOT NULL, data BLOB NOT NULL,
  updated_at INTEGER NOT NULL);`;
