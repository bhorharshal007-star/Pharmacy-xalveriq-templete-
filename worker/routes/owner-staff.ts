import { grant } from './access.ts';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { AppEnv, Permission } from '../types.ts';
import { ApiError, zodToApiError } from '../lib/http.ts';
import { hashPassword, newId, randomToken } from '../lib/crypto.ts';
import { nowIso } from '../lib/time.ts';
import { activityStmt } from '../services/activity.ts';

export const staffRoutes = new Hono<AppEnv>();
const allowed = ['inventory_edit', 'import', 'profile_edit'] as const;
const permissionsSchema = z.array(z.enum(allowed)).max(3).transform(values => [...new Set(values)] as Permission[]);
const memberSchema = z.object({
  email: z.email().max(200).transform(value => value.trim().toLowerCase()),
  displayName: z.string().trim().min(2).max(100),
  permissions: permissionsSchema,
}).strict();

function owner(c: Context<AppEnv>) {
  const s = c.get('session');
  if (!s || s.role === 'staff') throw new ApiError(403, 'forbidden', 'Only the pharmacy owner or authorised administrator can manage staff');
  return s;
}

staffRoutes.get('/staff', async c => {
  const s = owner(c);
  const members = await c.get('db').all<{id:string;email:string;displayName:string;permissions:string}>(
    `SELECT u.id,u.email,u.display_name AS displayName,m.permissions
       FROM memberships m JOIN users u ON u.id=m.user_id
      WHERE m.pharmacy_id=? AND m.role='staff' ORDER BY u.display_name`, [s.pharmacyId]);
  return c.json({ members: members.map(m => ({...m, permissions: JSON.parse(m.permissions) as Permission[]})) });
});

staffRoutes.post('/staff', async c => {
  const s = owner(c);
  const parsed = memberSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const {email,displayName,permissions} = parsed.data;
  const db = c.get('db');
  if (await db.first('SELECT id FROM users WHERE email=?',[email]))
    throw new ApiError(409,'account_exists','This email already has an account. Contact Xalveriq to add an existing account.');
  const id = newId();
  const temporaryPassword = randomToken(16);
  const at = nowIso(c.get('now')());
  const link=await grant(s.userId,s.pharmacyId,id,at);
  const demo = s.isDemo ? 1 : 0;
  try {
    await db.batch([
      {sql:'INSERT INTO users (id,email,display_name,password_hash,is_demo,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',params:[id,email,displayName,await hashPassword(temporaryPassword),demo,at,at]},
      {sql:"INSERT INTO memberships (user_id,pharmacy_id,role,permissions,created_at) VALUES (?,?,'staff',?,?)",params:[id,s.pharmacyId,JSON.stringify(permissions),at]},
      link.stmt,
      activityStmt(s.pharmacyId,s.userId,'staff.created',{userId:id,email,permissions},at),
    ]);
  } catch (error) {
    if (/UNIQUE constraint/i.test(String(error))) throw new ApiError(409,'account_exists','This email already has an account.');
    throw error;
  }
  return c.json({member:{id,email,displayName,permissions},token:link.token,...(c.get("config").mode==="demo"?{temporaryPassword}:{})},201);
});

staffRoutes.patch('/staff/:id', async c => {
  const s = owner(c);
  const parsed = z.object({permissions:permissionsSchema}).strict().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const db = c.get('db');
  const id = c.req.param('id');
  const prior = await db.first<{permissions:string}>('SELECT permissions FROM memberships WHERE user_id=? AND pharmacy_id=? AND role=\'staff\'',[id,s.pharmacyId]);
  if (!prior) throw new ApiError(404,'not_found','Staff member not found');
  const at = nowIso(c.get('now')());
  await db.batch([
    {sql:"UPDATE memberships SET permissions=? WHERE user_id=? AND pharmacy_id=? AND role='staff'",params:[JSON.stringify(parsed.data.permissions),id,s.pharmacyId]},
    {sql:'DELETE FROM sessions WHERE user_id=? AND pharmacy_id=?',params:[id,s.pharmacyId]},
    activityStmt(s.pharmacyId,s.userId,'staff.permissions',{userId:id,before:JSON.parse(prior.permissions),after:parsed.data.permissions},at),
  ]);
  return c.json({ok:true});
});

staffRoutes.delete('/staff/:id', async c => {
  const s = owner(c);
  const db = c.get('db');
  const id = c.req.param('id');
  const prior = await db.first<{email:string}>('SELECT u.email FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.user_id=? AND m.pharmacy_id=? AND m.role=\'staff\'',[id,s.pharmacyId]);
  if (!prior) throw new ApiError(404,'not_found','Staff member not found');
  const at = nowIso(c.get('now')());
  await db.batch([
    {sql:'DELETE FROM sessions WHERE user_id=? AND pharmacy_id=?',params:[id,s.pharmacyId]},
    {sql:"DELETE FROM memberships WHERE user_id=? AND pharmacy_id=? AND role='staff'",params:[id,s.pharmacyId]},
    activityStmt(s.pharmacyId,s.userId,'staff.removed',{userId:id,email:prior.email},at),
  ]);
  return c.json({ok:true});
});
