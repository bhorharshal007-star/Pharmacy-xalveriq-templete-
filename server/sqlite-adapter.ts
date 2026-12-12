import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Db, SqlValue, Stmt } from '../worker/lib/db.ts';

/** Local Node adapter (Node >= 22.13 built-in SQLite). Same SQL as D1. */
export function openSqlite(path: string): { db: Db; raw: DatabaseSync } {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  if (path !== ':memory:') raw.exec('PRAGMA journal_mode = WAL;');
  const norm = (p: SqlValue[] = []) => p.map((v) => (v === undefined ? null : v));
  let queue: Promise<unknown> = Promise.resolve();
  const db: Db = {
    async all<T>(sql: string, params?: SqlValue[]) {
      return raw.prepare(sql).all(...norm(params)) as T[];
    },
    async first<T>(sql: string, params?: SqlValue[]) {
      return (raw.prepare(sql).get(...norm(params)) as T | undefined) ?? null;
    },
    async run(sql: string, params?: SqlValue[]) {
      const r = raw.prepare(sql).run(...norm(params));
      return { changes: Number(r.changes) };
    },
    batch(stmts: Stmt[]) {
      // Serialise transactions in this process; SQLite serialises writers across processes.
      const job = queue.then(() => {
        raw.exec('BEGIN IMMEDIATE');
        try {
          for (const s of stmts) raw.prepare(s.sql).run(...norm(s.params));
          raw.exec('COMMIT');
        } catch (e) {
          raw.exec('ROLLBACK');
          throw e;
        }
      });
      queue = job.catch(() => undefined);
      return job;
    },
  };
  return { db, raw };
}
