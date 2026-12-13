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

/** Removes media rows of a store that are no longer referenced by its profile or pharmacists. */
export function orphanCleanup(pharmacyId: string): Stmt {
  return {
    sql: `DELETE FROM media WHERE pharmacy_id = ?
            AND id NOT IN (SELECT logo_media_id FROM profiles WHERE pharmacy_id = ? AND logo_media_id IS NOT NULL)
            AND id NOT IN (SELECT storefront_media_id FROM profiles WHERE pharmacy_id = ? AND storefront_media_id IS NOT NULL)
            AND id NOT IN (SELECT photo_media_id FROM pharmacists WHERE pharmacy_id = ? AND photo_media_id IS NOT NULL)`,
    params: [pharmacyId, pharmacyId, pharmacyId, pharmacyId],
  };
}

/** True when the image is referenced by something that is visible on the public site of this store. */
export async function isPubliclyReferenced(db: Db, pharmacyId: string, mediaId: string): Promise<boolean> {
  const r = await db.first<{ n: number }>(
    `SELECT
       (SELECT COUNT(*) FROM profiles WHERE pharmacy_id = ? AND (logo_media_id = ? OR storefront_media_id = ?)) +
       (SELECT COUNT(*) FROM pharmacists WHERE pharmacy_id = ? AND is_public = 1 AND photo_media_id = ?) AS n`,
    [pharmacyId, mediaId, mediaId, pharmacyId, mediaId],
  );
  return (r?.n ?? 0) > 0;
}

/** D1 returns BLOBs as number arrays or ArrayBuffers; Node SQLite returns Uint8Array. */
export function blobToBytes(v: unknown): Uint8Array {
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (Array.isArray(v)) return Uint8Array.from(v as number[]);
  throw new Error('unexpected blob type');
}
