/// <reference types="node" />
// Test helpers: runs the real schema on Node's built-in SQLite. Not imported by the app.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { V1, V2, V3, V4, V4_CLIENT, V5, V6_CLIENT } from './schema.ts';
import * as repo from './repo.ts';
import { uuidv7 } from '../domain/ids.ts';

export function makeDb(): repo.Db {
  const d = new DatabaseSync(':memory:');
  d.exec('PRAGMA foreign_keys = ON;');
  d.exec(V1);
  d.exec(V2);
  d.exec(V3);
  d.exec(V4);
  d.exec(V4_CLIENT);
  d.exec(V5);
  d.exec(V6_CLIENT);
  return {
    async execAsync(sql) { d.exec(sql); },
    async runAsync(sql, p) { return d.prepare(sql).run(...(p as never[])); },
    async getAllAsync<T>(sql: string, p: unknown[]) { return d.prepare(sql).all(...(p as never[])) as T[]; },
    async getFirstAsync<T>(sql: string, p: unknown[]) { return (d.prepare(sql).get(...(p as never[])) ?? null) as T | null; },
    async withTransactionAsync(task) {
      d.exec('BEGIN');
      try { await task(); d.exec('COMMIT'); } catch (e) { d.exec('ROLLBACK'); throw e; }
    },
  };
}

export const newId = () => uuidv7((n) => new Uint8Array(randomBytes(n)));
export const hash: repo.HashFn = async (s) => createHash('sha256').update(s).digest('hex');

export async function setup() {
  const db = makeDb();
  const ownerId = await repo.runFirstSetup(db, {
    shopNameBn: 'খান এন্টারপ্রাইজ', shopNameEn: 'Khan Enterprise', address: 'Dhaka', phone: '01700000000',
    ownerName: 'Owner', ownerPin: '12345', devicePrefix: 'a',
  }, newId, hash, 'salt1');
  const s = (k: string) => repo.getSetting(db, k).then((v) => v!);
  const ctx: repo.Ctx = {
    tenantId: await s(repo.SETTING.tenantId), branchId: await s(repo.SETTING.branchId),
    deviceId: await s(repo.SETTING.deviceId), userId: ownerId, newId,
  };
  return { db, ctx, ownerId, loc: await s(repo.SETTING.shopLocationId) };
}
