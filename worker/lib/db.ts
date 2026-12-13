// Minimal database port so the same SQL runs on Cloudflare D1 (production path)
// and on Node's built-in SQLite (local demo + tests). All SQL uses positional `?` binding.
export type SqlValue = string | number | null | Uint8Array;
export interface Stmt {
  sql: string;
  params?: SqlValue[];
}
export interface Db {
  all<T = Record<string, unknown>>(sql: string, params?: SqlValue[]): Promise<T[]>;
  first<T = Record<string, unknown>>(sql: string, params?: SqlValue[]): Promise<T | null>;
  run(sql: string, params?: SqlValue[]): Promise<{ changes: number }>;
  /** Executes all statements atomically: either every statement commits or none does. */
  batch(stmts: Stmt[]): Promise<void>;
}

/** D1 allows at most 100 bound parameters per statement. */
export const MAX_BOUND_PARAMS = 100;

interface D1Like {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      all<T>(): Promise<{ results: T[] }>;
      first<T>(): Promise<T | null>;
      run(): Promise<{ meta: { changes?: number } }>;
    };
  };
  batch(statements: unknown[]): Promise<unknown>;
}

export function d1Adapter(d1: D1Like): Db {
  // D1 binds BLOBs from ArrayBuffer.
  const toD1 = (v: SqlValue) => (v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : v);
  const prep = (sql: string, params: SqlValue[] = []) => d1.prepare(sql).bind(...params.map(toD1));
  return {
    async all<T>(sql: string, params?: SqlValue[]) {
      return (await prep(sql, params).all<T>()).results;
    },
    async first<T>(sql: string, params?: SqlValue[]) {
      return (await prep(sql, params).first<T>()) ?? null;
    },
    async run(sql: string, params?: SqlValue[]) {
      const r = await prep(sql, params).run();
      return { changes: r.meta.changes ?? 0 };
    },
    async batch(stmts: Stmt[]) {
      if (stmts.length === 0) return;
      // D1 batches run as a single implicit transaction and roll back on any error.
      await d1.batch(stmts.map((s) => prep(s.sql, s.params)));
    },
  };
}

/** Split rows into multi-row INSERT statements that respect the bound-parameter limit. */
export function chunkedInsert(table: string, columns: string[], rows: SqlValue[][]): Stmt[] {
  const per = Math.max(1, Math.floor(MAX_BOUND_PARAMS / columns.length));
  const out: Stmt[] = [];
  const ph = `(${columns.map(() => '?').join(',')})`;
  for (let i = 0; i < rows.length; i += per) {
    const slice = rows.slice(i, i + per);
    out.push({
      sql: `INSERT INTO ${table} (${columns.join(',')}) VALUES ${slice.map(() => ph).join(',')}`,
      params: slice.flat(),
    });
  }
  return out;
}
