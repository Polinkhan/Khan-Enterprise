// What syncs between phones and the server. Shared by the app (src/sync/client.ts) and the server.
//
// - 'master' rows are upserted; the newer updated_at wins (last-write-wins, recorded in the audit log).
// - 'append' rows are insert-only; the same id arriving twice is ignored, so retries are safe.
// - 'doc' rows (sales_document) are upserted, but only the status can move from posted to cancelled.
// stock_balance is never synced: each side rebuilds it from stock_movement.

export type SyncMode = 'master' | 'append' | 'doc';

export interface SyncTable {
  name: string;
  key: string[];          // primary-key columns, joined with '|' to form row_key
  mode: SyncMode;
  localOnly?: string[];   // columns that never leave the device
}

export const SYNC_TABLES: SyncTable[] = [
  { name: 'brand', key: ['id'], mode: 'master' },
  { name: 'category', key: ['id'], mode: 'master' },
  { name: 'location', key: ['id'], mode: 'master' },
  { name: 'app_user', key: ['id'], mode: 'master', localOnly: ['failed_attempts', 'locked_until'] },
  { name: 'product', key: ['id'], mode: 'master' },
  { name: 'item_uom', key: ['product_id', 'uom_code'], mode: 'master' },
  { name: 'party', key: ['id'], mode: 'master' },
  { name: 'sales_document', key: ['id'], mode: 'doc' },
  { name: 'sales_line', key: ['id'], mode: 'append' },
  { name: 'stock_movement', key: ['id'], mode: 'append' },
  { name: 'payment', key: ['id'], mode: 'append' },
  { name: 'ledger_entry', key: ['id'], mode: 'append' },
  { name: 'audit_log', key: ['id'], mode: 'append' },
];

/** Settings shared by every phone of a shop. Device settings (prefix, device id) stay local. */
export const SHARED_SETTINGS = [
  'shop_name_bn', 'shop_name_en', 'shop_address', 'shop_phone', 'memo_footer', 'memo_extra', 'memo_paper', 'lang',
] as const;

/** Order matters when applying: parents before children so foreign keys hold. */
export const APPLY_ORDER = SYNC_TABLES.map((t) => t.name);

export function tableDef(name: string): SyncTable | undefined {
  return SYNC_TABLES.find((t) => t.name === name);
}

export interface SyncRow {
  tbl: string;           // table name, or 'setting'
  key: string;           // row key
  actor: string | null;  // user signed in on the phone when the change was made
  data: Record<string, unknown>;
}

export interface PushResult {
  accepted: number;
  rejected: { tbl: string; key: string; reason: string }[];
}

export interface PullResult {
  cursor: number;
  rows: SyncRow[];
  more: boolean;
}
