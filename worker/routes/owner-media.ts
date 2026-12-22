import { Hono, type Context } from 'hono';
import type { AppEnv } from '../types.ts';
import { ApiError, notFound } from '../lib/http.ts';
import { newId } from '../lib/crypto.ts';
import { nowIso } from '../lib/time.ts';
import { requirePermission } from '../middleware/security.ts';
import { activityStmt } from '../services/activity.ts';
import { encode } from 'fast-png';
import { hit } from '../services/rate-limit.ts';
import { MEDIA_MAX_BYTES, orphanCleanup, blobToBytes } from '../services/media.ts';

export const mediaRoutes = new Hono<AppEnv>();

async function readImage(c: Context<AppEnv>): Promise<{ bytes: Uint8Array; mime: string }> {
  const s=c.get('session')!;
  if(await hit(c.get('db'),'upload:'+s.pharmacyId,3600,c.get('now')())>80)throw new ApiError(429,'limit','Upload limit reached.');
  const len = Number(c.req.header('content-length') ?? '0');
  if (len > MEDIA_MAX_BYTES + 16 * 1024) throw new ApiError(413, 'image_too_large', 'Images must be 600 KB or smaller');
  const form = await c.req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') throw new ApiError(400, 'invalid_upload', 'Choose an image to upload');
  const bytes = new Uint8Array(await (file as File).arrayBuffer());
  if (bytes.length === 0) throw new ApiError(400, 'invalid_upload', 'The file is empty');
  if (bytes.length > MEDIA_MAX_BYTES) throw new ApiError(413, 'image_too_large', 'Images must be 600 KB or smaller');
  const view=new DataView(bytes.buffer);
  const width=bytes.length>=8?view.getUint32(0):0,height=bytes.length>=8?view.getUint32(4):0;
  if(file.type!=='application/x-xalveriq-rgba'||!width||!height||width>380||height>380||bytes.length!==8+width*height*4)
    throw new ApiError(400,'invalid_image','Choose a valid photograph.');
  return {bytes:encode({width,height,channels:4,depth:8,data:bytes.slice(8)}),mime:'image/png'};
}

const PROFILE_COLUMN:Record<string,string>={logo:'logo_media_id',storefront:'storefront_media_id',cover:'cover_media_id',gallery1:'gallery1_media_id',gallery2:'gallery2_media_id'};
async function storeImage(c:Context<AppEnv>,kind:string,id:string,at:string){
  const s=c.get('session')!;
  const {bytes,mime}=await readImage(c);
  const key=s.pharmacyId+'/'+id+'.png';
  const bucket=c.env.MEDIA;
  if(!bucket && c.get('config').mode!=='demo' && c.env.STAGING_D1_MEDIA!=='1') throw new ApiError(503,'storage','Private photo storage is not configured.');
  if(bucket)await bucket.put(key,bytes,{httpMetadata:{contentType:mime}});
  return {sql:'INSERT INTO media (id,pharmacy_id,kind,mime,bytes,size,created_by,created_at,object_key) VALUES(?,?,?,?,?,?,?,?,?)',
    params:[id,s.pharmacyId,['logo','pharmacist'].includes(kind)?kind:'storefront',mime,bucket?new Uint8Array([0]):bytes,bytes.length,s.userId,at,bucket?key:null]};
}

mediaRoutes.get('/image/:id',async c=>{
  const s=c.get('session')!;
  const row=await c.get('db').first<{object_key:string|null;mime:string;bytes:unknown}>('SELECT mime,bytes,object_key FROM media WHERE id=? AND pharmacy_id=?',[c.req.param('id'),s.pharmacyId]);
  if(!row)throw notFound('Image');
  const body=row.object_key?await (await c.env.MEDIA?.get(row.object_key))?.arrayBuffer():blobToBytes(row.bytes).slice().buffer;
  if(!body)throw notFound('Image');
  return new Response(body,{headers:{'Content-Type':row.mime,'Cache-Control':'private, no-store'}});
});

// Logo and storefront photo for the store profile.
mediaRoutes.post('/media/:kind', async (c) => {
  const s = requirePermission(c, 'profile_edit');
  const kind = c.req.param('kind');
  if (!Object.hasOwn(PROFILE_COLUMN,kind)) throw notFound('Image type');
  const id = newId();
  const at = nowIso(c.get('now')());
  await c.get('db').batch([
    await storeImage(c,kind,id,at),
    { sql: `UPDATE profiles SET ${PROFILE_COLUMN[kind]} = ?, updated_at = ? WHERE pharmacy_id = ?`, params: [id, at, s.pharmacyId] },
    orphanCleanup(s.pharmacyId),
    activityStmt(s.pharmacyId, s.userId, 'media.uploaded', { kind, id }, at),
  ]);
  return c.json({ id }, 201);
});

mediaRoutes.delete('/media/:kind', async (c) => {
  const s = requirePermission(c, 'profile_edit');
  const kind = c.req.param('kind');
  if (!Object.hasOwn(PROFILE_COLUMN,kind)) throw notFound('Image type');
  const at = nowIso(c.get('now')());
  await c.get('db').batch([
    { sql: `UPDATE profiles SET ${PROFILE_COLUMN[kind]} = NULL, updated_at = ? WHERE pharmacy_id = ?`, params: [at, s.pharmacyId] },
    orphanCleanup(s.pharmacyId),
    activityStmt(s.pharmacyId, s.userId, 'media.removed', { kind }, at),
  ]);
  return c.json({ ok: true });
});

// Authorised pharmacist photograph.
mediaRoutes.post('/pharmacists/:id/photo', async (c) => {
  const s = requirePermission(c, 'profile_edit');
  const db = c.get('db');
  const ph = await db.first('SELECT id FROM pharmacists WHERE id = ? AND pharmacy_id = ?', [c.req.param('id'), s.pharmacyId]);
  if (!ph) throw notFound('Pharmacist');
  const id = newId();
  const at = nowIso(c.get('now')());
  await db.batch([
    await storeImage(c,'pharmacist',id,at),
    { sql: 'UPDATE pharmacists SET photo_media_id = ?, updated_at = ? WHERE id = ? AND pharmacy_id = ?', params: [id, at, c.req.param('id'), s.pharmacyId] },
    orphanCleanup(s.pharmacyId),
    activityStmt(s.pharmacyId, s.userId, 'media.uploaded', { kind: 'pharmacist', id }, at),
  ]);
  return c.json({ id }, 201);
});

mediaRoutes.delete('/pharmacists/:id/photo', async (c) => {
  const s = requirePermission(c, 'profile_edit');
  const at = nowIso(c.get('now')());
  const r = await c.get('db').run('UPDATE pharmacists SET photo_media_id = NULL, updated_at = ? WHERE id = ? AND pharmacy_id = ?', [at, c.req.param('id'), s.pharmacyId]);
  if (!r.changes) throw notFound('Pharmacist');
  await c.get('db').batch([orphanCleanup(s.pharmacyId), activityStmt(s.pharmacyId, s.userId, 'media.removed', { kind: 'pharmacist' }, at)]);
  return c.json({ ok: true });
});
