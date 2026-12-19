/** Local operator command: create or extend a platform administrator's explicit pharmacy access. */
import { openSqlite } from '../server/sqlite-adapter.ts';
import { dbPath, loadDotEnv } from '../server/config.ts';
import { hashPassword, newId, randomToken } from '../worker/lib/crypto.ts';
import { nowIso } from '../worker/lib/time.ts';
import { activityStmt } from '../worker/services/activity.ts';

loadDotEnv();
const args = Object.fromEntries(process.argv.slice(2).map((value,index,array) => value.startsWith('--') ? [value.slice(2),array[index+1]] : null).filter((x):x is [string,string] => !!x));
const email = args.email?.trim().toLowerCase();
const name = args.name?.trim();
const slug = args.store?.trim();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !slug || !/^[a-z0-9-]{3,48}$/.test(slug) || (name && name.length > 100)) {
  console.error('Usage: npm run admin:authorize -- --email admin@example.com --name "Administrator" --store pharmacy-slug');
  process.exit(1);
}
const {db,raw} = openSqlite(dbPath());
try {
  const pharmacy = await db.first<{id:string;is_demo:number}>("SELECT p.id,pr.is_demo FROM pharmacies p JOIN profiles pr ON pr.pharmacy_id=p.id WHERE p.slug=? AND p.status='active'",[slug]);
  if (!pharmacy) throw new Error('Active pharmacy not found');
  const existing = await db.first<{id:string;platform_admin:number}>('SELECT id,platform_admin FROM users WHERE email=?',[email]);
  if (existing && !existing.platform_admin) throw new Error('Email belongs to a non-administrator account');
  if (!existing && (!name || name.length < 2)) throw new Error('A new administrator needs --name');
  const userId = existing?.id ?? newId();
  if (await db.first('SELECT 1 FROM memberships WHERE user_id=? AND pharmacy_id=?',[userId,pharmacy.id])) throw new Error('Administrator already authorised for this pharmacy');
  const at = nowIso();
  const temporaryPassword = existing ? null : randomToken(16);
  await db.batch([
    ...(temporaryPassword ? [{sql:'INSERT INTO users (id,email,display_name,password_hash,is_demo,platform_admin,created_at,updated_at) VALUES (?,?,?,?,?,1,?,?)',params:[userId,email,name!,await hashPassword(temporaryPassword),pharmacy.is_demo,at,at]}] : []),
    {sql:"INSERT INTO memberships (user_id,pharmacy_id,role,permissions,created_at) VALUES (?,?,'owner','[]',?)",params:[userId,pharmacy.id,at]},
    activityStmt(pharmacy.id,null,'admin.authorized',{userId,email},at),
  ]);
  console.log(`Authorised ${email} for ${slug}.`);
  if (temporaryPassword) console.log(`One-time temporary password: ${temporaryPassword}`);
} catch(error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode=1;
} finally {raw.close();}
