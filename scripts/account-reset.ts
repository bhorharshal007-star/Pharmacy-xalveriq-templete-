/** Support-assisted password recovery. Prints a new temporary password once; never stores it in plaintext. */
import { openSqlite } from '../server/sqlite-adapter.ts';
import { dbPath, loadDotEnv } from '../server/config.ts';
import { hashPassword, randomToken } from '../worker/lib/crypto.ts';
import { nowIso } from '../worker/lib/time.ts';
import { activityStmt } from '../worker/services/activity.ts';

loadDotEnv();
const position = process.argv.indexOf('--email');
const email = process.argv[position+1]?.trim().toLowerCase();
if (position < 0 || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Usage: npm run account:reset -- --email owner@example.com');
  process.exit(1);
}
const {db,raw}=openSqlite(dbPath());
try {
  const user=await db.first<{id:string}>('SELECT id FROM users WHERE email=? AND disabled=0',[email]);
  if(!user) throw new Error('Active account not found');
  const memberships=await db.all<{pharmacy_id:string}>('SELECT pharmacy_id FROM memberships WHERE user_id=?',[user.id]);
  const temporaryPassword=randomToken(16);
  const at=nowIso();
  await db.batch([
    {sql:'UPDATE users SET password_hash=?,updated_at=? WHERE id=?',params:[await hashPassword(temporaryPassword),at,user.id]},
    {sql:'DELETE FROM sessions WHERE user_id=?',params:[user.id]},
    ...memberships.map(m=>activityStmt(m.pharmacy_id,user.id,'auth.support_reset',{userId:user.id},at)),
  ]);
  console.log(`Password reset for ${email}. All existing sessions ended.`);
  console.log(`One-time temporary password: ${temporaryPassword}`);
} catch(error) {
  console.error(error instanceof Error?error.message:String(error));
  process.exitCode=1;
} finally {raw.close();}
