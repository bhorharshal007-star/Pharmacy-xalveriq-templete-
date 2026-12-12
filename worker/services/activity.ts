import { newId } from '../lib/crypto.ts';
import type { Stmt } from '../lib/db.ts';

export function activityStmt(pharmacyId: string, userId: string | null, action: string, detail: Record<string, unknown>, at: string): Stmt {
  return {
    sql: 'INSERT INTO activity_logs (id, pharmacy_id, user_id, action, detail_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    params: [newId(), pharmacyId, userId, action, JSON.stringify(detail), at],
  };
}
