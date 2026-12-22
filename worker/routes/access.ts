import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types.ts';
import { activityStmt } from '../services/activity.ts';
import { checkOrigin } from '../middleware/security.ts';
import { hashPassword,newId,randomToken,sha256Hex } from '../lib/crypto.ts';
import { ApiError,forbidden,zodToApiError } from '../lib/http.ts';
import { hit } from '../services/rate-limit.ts';

export async function grant(actor:string,store:string,user:string,at:string) {
  const token=randomToken(32);
  const expires=new Date(Date.parse(at)+3600000).toISOString();
  return {token,stmt:{sql:'INSERT OR REPLACE INTO access_grants (user_id,pharmacy_id,digest,expires_at,created_at,created_by) VALUES (?,?,?,?,?,?)',
    params:[user,store,await sha256Hex(token),expires,at,actor]}};
}
export const access=new Hono<AppEnv>();
access.post('/auth/activate',async c=>{
  checkOrigin(c);
  const db=c.get('db'),now=c.get('now')(),at=now.toISOString();
  if(await hit(db,'activate:'+c.get('clientIp'),900,now)>15) throw new ApiError(429,'limit','Try again later.');
  const parsed=z.object({token:z.string().regex(/^[a-f0-9]{64}$/),password:z.string().min(14).max(160)}).strict().safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success) throw zodToApiError(parsed.error);
  const digest=await sha256Hex(parsed.data.token);
  const row=await db.first<{user_id:string;pharmacy_id:string}>(`
    SELECT g.user_id,g.pharmacy_id FROM access_grants g
    JOIN users u ON u.id=g.user_id AND u.disabled=0 AND u.platform_admin=0
    JOIN memberships m ON m.user_id=u.id AND m.pharmacy_id=g.pharmacy_id
    JOIN pharmacies p ON p.id=g.pharmacy_id AND p.status='active'
    WHERE g.digest=? AND g.expires_at>? AND (SELECT count(*) FROM memberships WHERE user_id=u.id)=1`,[digest,at]);
  if(!row) throw new ApiError(400,'expired','The link is invalid or expired.');
  const {user_id:user,pharmacy_id:store}=row;
  await db.batch([
    {sql:'UPDATE pharmacies SET publish_guard=CASE WHEN EXISTS(SELECT 1 FROM access_grants WHERE user_id=? AND digest=? AND expires_at>?) THEN 0 ELSE 1 END WHERE id=?',params:[user,digest,at,store]},
    {sql:'UPDATE users SET password_hash=?,updated_at=? WHERE id=?',params:[await hashPassword(parsed.data.password),at,user]},
    {sql:'DELETE FROM sessions WHERE user_id=?',params:[user]},
    activityStmt(store,user,'access.activated',{},at)
  ]);
  return c.json({ok:true});
});
access.post('/admin/pharmacies',async c=>{
  const s=c.get('session');
  if(s?.role!=='admin') throw forbidden();
  const parsed=z.object({name:z.string().trim().min(2).max(120),slug:z.string().regex(/^[a-z0-9-]{3,48}$/),
    kind:z.enum(['retail','hospital']),address:z.string().trim().min(3).max(250)}).strict().safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success) throw zodToApiError(parsed.error);
  const p=parsed.data,db=c.get('db'),id=newId(),at=c.get('now')().toISOString();
  if(await db.first('SELECT 1 FROM pharmacies WHERE slug=?',[p.slug])) throw new ApiError(409,'duplicate','Choose another website address.');
  const url=(c.get('config').publicBaseUrl||new URL(c.req.url).origin)+'/p/'+p.slug;
  await db.batch([
    {sql:'INSERT INTO pharmacies(id,slug,template,created_at,updated_at) VALUES(?,?,?,?,?)',params:[id,p.slug,p.kind==='hospital'?'hospital':'sharma',at,at]},
    {sql:'INSERT INTO profiles(pharmacy_id,business_name,address_line,public_url,updated_at) VALUES(?,?,?,?,?)',params:[id,p.name,p.address,url,at]},
    {sql:"INSERT INTO memberships(user_id,pharmacy_id,role,created_at) VALUES(?,?,'owner',?)",params:[s.userId,id,at]},
    {sql:"INSERT INTO store_policy(pharmacy_id,kind,plan_id) VALUES(?,?,'professional')",params:[id,p.kind]},
    {sql:'INSERT INTO reminder_settings(pharmacy_id,updated_at) VALUES(?,?)',params:[id,at]},
    activityStmt(id,s.userId,'pharmacy.created',{slug:p.slug,kind:p.kind},at)
  ]);
  return c.json({url},201);
});
access.post('/admin/access',async c=>{
  const s=c.get('session');
  if(s?.role!=='admin')throw forbidden();
  const parsed=z.object({email:z.email().max(200),name:z.string().trim().max(100),action:z.enum(['invite','recover','suspend','restore'])}).strict().safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success) throw zodToApiError(parsed.error);
  const {email,name,action}=parsed.data,db=c.get('db'),at=c.get('now')().toISOString(),store=s.pharmacyId;
  const row=await db.first<{id:string}>(`SELECT u.id FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.pharmacy_id=? AND u.email=? AND u.platform_admin=0 AND (SELECT count(*) FROM memberships WHERE user_id=u.id)=1`,[store,email]);
  const id=row?.id??newId(),stmts=[];
  if(action==='invite'){
    if(!name||await db.first('SELECT 1 FROM users WHERE email=?',[email])) throw new ApiError(409,'conflict','Use a new email address and enter the owner name.');
    stmts.push({sql:"INSERT INTO users(id,email,display_name,password_hash,created_at,updated_at) VALUES(?,?,?,'pending',?,?)",params:[id,email,name,at,at]},
    {sql:"INSERT INTO memberships(user_id,pharmacy_id,role,created_at) VALUES(?,?,'owner',?)",params:[id,store,at]});
  }else if(!row)throw forbidden();
  let token;
  if(action==='invite'||action==='recover'){
    const link=await grant(s.userId,store,id,at);
    token=link.token;
    stmts.push(link.stmt);
  }else{
    stmts.push({sql:'UPDATE users SET disabled=?,updated_at=? WHERE id=?',params:[action==='suspend'?1:0,at,id]},
    {sql:'DELETE FROM sessions WHERE user_id=?',params:[id]},{sql:'DELETE FROM access_grants WHERE user_id=?',params:[id]});
  }
  await db.batch([...stmts,activityStmt(store,s.userId,'access.'+action,{user:id},at)]);
  return c.json({ok:true,token});
});
