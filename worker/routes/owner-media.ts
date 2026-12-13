import { Hono, type Context } from 'hono';
import type { AppEnv } from '../types.ts';
import { ApiError, notFound } from '../lib/http.ts';
import { newId } from '../lib/crypto.ts';
import { nowIso } from '../lib/time.ts';
import { requirePermission } from '../middleware/security.ts';
import { activityStmt } from '../services/activity.ts';
import { detectImage, MEDIA_MAX_BYTES, orphanCleanup, type MediaKind } from '../services/media.ts';

export const mediaRoutes = new Hono<AppEnv>();

async function readImage(c: Context<AppEnv>): Promise<{ bytes: Uint8Array; mime: string }> {
  const len = Number(c.req.header('content-length') ?? '0');
  if (len > MEDIA_MAX_BYTES + 16 * 1024) throw new ApiError(413, 'image_too_large', 'Images must be 600 KB or smaller');
  const form = await c.req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') throw new ApiError(400, 'invalid_upload', 'Choose an image to upload');
  const bytes = new Uint8Array(await (file as File).arrayBuffer());
  if (bytes.length === 0) throw new ApiError(400, 'invalid_upload', 'The file is empty');
  if (bytes.length > MEDIA_MAX_BYTES) throw new ApiError(413, 'image_too_large', 'Images must be 600 KB or smaller');
  const mime = detectImage(bytes);
  if (!mime) throw new ApiError(400, 'invalid_image', 'Only PNG, JPEG or WebP images are accepted');
  return { bytes, mime };
}

const PROFILE_COLUMN: Record<'logo' | 'storefront', string> = { logo: 'logo_media_id', storefront: 'storefront_media_id' };

// Logo and storefront photo for the store profile.
mediaRoutes.post('/media/:kind', async (c) => {
  const s = requirePermission(c, 'profile_edit');
  const kind = c.req.param('kind') as MediaKind;
  if (kind !== 'logo' && kind !== 'storefront') throw notFound('Image type');
  const { bytes, mime } = await readImage(c);
  const id = newId();
  const at = nowIso(c.get('now')());
  await c.get('db').batch([
    {
      sql: 'INSERT INTO media (id, pharmacy_id, kind, mime, bytes, size, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      params: [id, s.pharmacyId, kind, mime, bytes, bytes.length, s.userId, at],
    },
    { sql: `UPDATE profiles SET ${PROFILE_COLUMN[kind]} = ?, updated_at = ? WHERE pharmacy_id = ?`, params: [id, at, s.pharmacyId] },
    orphanCleanup(s.pharmacyId),
    activityStmt(s.pharmacyId, s.userId, 'media.uploaded', { kind, size: bytes.length }, at),
  ]);
  return c.json({ id }, 201);
});

mediaRoutes.delete('/media/:kind', async (c) => {
  const s = requirePermission(c, 'profile_edit');
  const kind = c.req.param('kind');
  if (kind !== 'logo' && kind !== 'storefront') throw notFound('Image type');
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
  const { bytes, mime } = await readImage(c);
  const id = newId();
  const at = nowIso(c.get('now')());
  await db.batch([
    {
      sql: 'INSERT INTO media (id, pharmacy_id, kind, mime, bytes, size, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      params: [id, s.pharmacyId, 'pharmacist', mime, bytes, bytes.length, s.userId, at],
    },
    { sql: 'UPDATE pharmacists SET photo_media_id = ?, updated_at = ? WHERE id = ? AND pharmacy_id = ?', params: [id, at, c.req.param('id'), s.pharmacyId] },
    orphanCleanup(s.pharmacyId),
    activityStmt(s.pharmacyId, s.userId, 'media.uploaded', { kind: 'pharmacist', size: bytes.length }, at),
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
