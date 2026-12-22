import type { Db, Stmt } from '../lib/db.ts';

export const MEDIA_MAX_BYTES = 600 * 1024;
export const MEDIA_KINDS = ['logo', 'storefront', 'pharmacist'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp';

/**
 * Detects a raster image from its magic bytes. The declared Content-Type and file name are ignored.
 * SVG and every other format is rejected (SVG can carry scripts).
 */
export function detectImage(b: Uint8Array): ImageMime | null {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Public URL of a stored image. The id changes on every upload, so responses can be cached immutably. */
export const mediaUrl = (slug: string, id: string | null | undefined) => (id ? `/api/public/pharmacy/${slug}/media/${id}` : null);

/** Retain every previously approved asset for rollback. */
export function orphanCleanup(pharmacyId:string):Stmt {
  return {sql:`DELETE FROM media WHERE pharmacy_id=? AND object_key IS NULL
    AND NOT EXISTS (SELECT 1 FROM site_versions s WHERE s.pharmacy_id=media.pharmacy_id AND (instr(s.profile,media.id)>0 OR instr(s.pharmacists,media.id)>0))
    AND NOT EXISTS (SELECT 1 FROM profiles f WHERE f.pharmacy_id=media.pharmacy_id AND media.id IN (f.logo_media_id,f.storefront_media_id,f.cover_media_id,f.gallery1_media_id,f.gallery2_media_id))
    AND NOT EXISTS (SELECT 1 FROM pharmacists h WHERE h.pharmacy_id=media.pharmacy_id AND h.photo_media_id=media.id)`,params:[pharmacyId]};
}
export async function isPubliclyReferenced(db:Db,pharmacyId:string,mediaId:string) {
  return !!await db.first(`SELECT 1 FROM site_versions v JOIN pharmacies p ON p.current_publication_id=v.publication_id AND p.id=v.pharmacy_id
    WHERE p.id=? AND p.status='active' AND (? IN (json_extract(profile,'$.logo_media_id'),json_extract(profile,'$.storefront_media_id'),
    json_extract(profile,'$.gallery1_media_id'),json_extract(profile,'$.gallery2_media_id'),json_extract(profile,'$.cover_media_id'))
    OR EXISTS (SELECT 1 FROM json_each(v.pharmacists) WHERE json_extract(value,'$.photo_media_id')=?))`,[pharmacyId,mediaId,mediaId]);
}

/** D1 returns BLOBs as number arrays or ArrayBuffers; Node SQLite returns Uint8Array. */
export function blobToBytes(v: unknown): Uint8Array {
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (Array.isArray(v)) return Uint8Array.from(v as number[]);
  throw new Error('unexpected blob type');
}
