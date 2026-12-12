// SQLite access for the server. Uses Node's built-in node:sqlite (no native build step).
// The shop tables come from the app's own migrations, so phone and server share one schema and
// one set of business rules (mobile/src/db/repo.ts and sales.ts run unchanged on both).

import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { V1, V2, V3, V4, V5 } from '../../mobile/src/db/schema.ts';
import type { Db } from '../../mobile/src/db/repo.ts';
import { uuidv7 } from '../../mobile/src/domain/ids.ts';
import { SERVER_V1, SERVER_V2, SERVER_V3 } from './schema.ts';

export const newId = () => uuidv7((n) => new Uint8Array(randomBytes(n)));

// Append only: a server database's user_version is its position in this list.
const MIGRATIONS = [V1, V2, V3, V4, SERVER_V1, V5, SERVER_V2, SERVER_V3];

export function openDatabase(file: string): DatabaseSync {
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') raw.exec('PRAGMA journal_mode = WAL;');
  const row = raw.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let v = row.user_version; v < MIGRATIONS.length; v++) {
    raw.exec('BEGIN');
    try {
      raw.exec(MIGRATIONS[v]);
      raw.exec(`PRAGMA user_version = ${v + 1}`);
      raw.exec('COMMIT');
    } catch (e) {
      raw.exec('ROLLBACK');
      throw e;
    }
  }
  return raw;
}

type Bind = (string | number | null | Uint8Array)[];

/** Async adapter matching the app's Db interface, so repo/sales functions run here unchanged. */
export function asDb(raw: DatabaseSync): Db {
  let depth = 0;
  return {
    async execAsync(sql) { raw.exec(sql); },
    async runAsync(sql, p) { return raw.prepare(sql).run(...(p as Bind)); },
    async getAllAsync<T>(sql: string, p: Bind) { return raw.prepare(sql).all(...p) as T[]; },
    async getFirstAsync<T>(sql: string, p: Bind) { return (raw.prepare(sql).get(...p) ?? null) as T | null; },
    async withTransactionAsync(task) {
      // Nested calls join the outer transaction (requests are serialized, see app.ts).
      if (depth > 0) { depth++; try { await task(); } finally { depth--; } return; }
      depth = 1;
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      } finally {
        depth = 0;
      }
    },
  };
}

/** Synchronous helpers for server-only tables. */
export function q(raw: DatabaseSync) {
  return {
    get: <T>(sql: string, ...p: Bind) => (raw.prepare(sql).get(...p) ?? null) as T | null,
    all: <T>(sql: string, ...p: Bind) => raw.prepare(sql).all(...p) as T[],
    run: (sql: string, ...p: Bind) => raw.prepare(sql).run(...p),
  };
}

const columnCache = new Map<string, string[]>();
export function columnsOf(raw: DatabaseSync, table: string): string[] {
  let cols = columnCache.get(table);
  if (!cols) {
    cols = (raw.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
    columnCache.set(table, cols);
  }
  return cols;
}
