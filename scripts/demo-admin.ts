/** Add the fictional platform administrator to an existing local demo database without resetting it. */
import { openSqlite } from '../server/sqlite-adapter.ts';
import { dbPath, loadDotEnv } from '../server/config.ts';
import { DEMO_SLUG, DEMO_USERS } from './lib/seed-demo.ts';
import { hashPassword, newId } from '../worker/lib/crypto.ts';
import { nowIso } from '../worker/lib/time.ts';

loadDotEnv();
if ((process.env.APP_MODE ?? 'demo') !== 'demo') throw new Error('Demo administrator is available only in demo mode');
const {db,raw}=openSqlite(dbPath());
try {
  const stores=await db.all<{id:string;slug:string;is_demo:number}>(
    'SELECT p.id,p.slug,pr.is_demo FROM pharmacies p JOIN profiles pr ON pr.pharmacy_id=p.id WHERE p.slug IN (?,?)',
    [DEMO_SLUG,'sample-hospital']);
  if (stores.length!==2 || stores.some(store=>!store.is_demo)) throw new Error('Both fictional demo pharmacies are required');
  const existing=await db.first<{id:string;platform_admin:number;is_demo:number}>('SELECT id,platform_admin,is_demo FROM users WHERE email=?',[DEMO_USERS.admin.email]);
  if (existing && (!existing.platform_admin || !existing.is_demo)) throw new Error('Demo admin email belongs to another account');
  const id=existing?.id??newId();
  const at=nowIso();
  await db.batch([
    ...(!existing?[{sql:'INSERT INTO users (id,email,display_name,password_hash,is_demo,platform_admin,created_at,updated_at) VALUES (?,?,?,?,1,1,?,?)',params:[id,DEMO_USERS.admin.email,'Xalveriq Demo Administrator',await hashPassword(DEMO_USERS.admin.password),at,at]}]:[]),
    ...stores.map(store=>({sql:"INSERT OR IGNORE INTO memberships (user_id,pharmacy_id,role,permissions,created_at) VALUES (?,?,'owner','[]',?)",params:[id,store.id,at]})),
  ]);
  console.log('Fictional local administrator is ready for the retail and hospital demo stores.');
} finally {raw.close();}
