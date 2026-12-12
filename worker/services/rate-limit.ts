import type { Db } from '../lib/db.ts';

/** Fixed-window counter stored in SQL (works on D1 without extra services). Returns the new count. */
export async function hit(db: Db, key: string, windowSeconds: number, now: Date): Promise<number> {
  const windowStart = new Date(now.getTime() - windowSeconds * 1000).toISOString();
  const row = await db.first<{ count: number }>(
    `INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start < ? THEN 1 ELSE rate_limits.count + 1 END,
       window_start = CASE WHEN rate_limits.window_start < ? THEN excluded.window_start ELSE rate_limits.window_start END
     RETURNING count`,
    [key, now.toISOString(), windowStart, windowStart],
  );
  return row?.count ?? 1;
}
export async function peek(db: Db, key: string, windowSeconds: number, now: Date): Promise<number> {
  const windowStart = new Date(now.getTime() - windowSeconds * 1000).toISOString();
  const row = await db.first<{ count: number }>('SELECT count FROM rate_limits WHERE key = ? AND window_start >= ?', [key, windowStart]);
  return row?.count ?? 0;
}
export async function clear(db: Db, key: string): Promise<void> {
  await db.run('DELETE FROM rate_limits WHERE key = ?', [key]);
}
