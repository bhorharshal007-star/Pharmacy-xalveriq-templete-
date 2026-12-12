import type { Db } from '../lib/db.ts';

export interface PharmacyRow {
  id: string;
  slug: string;
  status: string;
  current_publication_id: string | null;
  draft_revision: number;
  show_prices: number;
  low_stock_threshold: number;
}
export async function getPharmacyBySlug(db: Db, slug: string): Promise<PharmacyRow | null> {
  return db.first<PharmacyRow>(
    `SELECT id, slug, status, current_publication_id, draft_revision, show_prices, low_stock_threshold
       FROM pharmacies WHERE slug = ? AND status = 'active'`,
    [slug],
  );
}
export async function getPharmacyById(db: Db, id: string): Promise<PharmacyRow> {
  const p = await db.first<PharmacyRow>(
    'SELECT id, slug, status, current_publication_id, draft_revision, show_prices, low_stock_threshold FROM pharmacies WHERE id = ?',
    [id],
  );
  if (!p) throw new Error('pharmacy missing for session');
  return p;
}

/** Explicit allowlist of profile columns safe for the public site. private_notes is never selected. */
export const PUBLIC_PROFILE_COLUMNS = [
  'is_demo',
  'business_name',
  'business_name_hi',
  'tagline',
  'tagline_hi',
  'address_line',
  'address_line_hi',
  'city',
  'district',
  'state',
  'pincode',
  'phone',
  'whatsapp',
  'email',
  'contact_links_enabled',
  'directions_url',
  'hours_json',
  'services_json',
  'about',
  'about_hi',
  'public_url',
  'show_xalveriq_credit',
  'accent_color',
  'default_language',
  'updated_at',
] as const;

export function shapeProfile(row: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const k of PUBLIC_PROFILE_COLUMNS) out[k] = row[k] ?? null;
  out.hours = safeJson(row.hours_json as string, []);
  out.services = safeJson(row.services_json as string, []);
  delete out.hours_json;
  delete out.services_json;
  out.is_demo = !!row.is_demo;
  out.contact_links_enabled = !!row.contact_links_enabled;
  out.show_xalveriq_credit = !!row.show_xalveriq_credit;
  return out;
}
export function safeJson<T>(s: string | null | undefined, fallback: T): T {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function currentPublication(db: Db, pharmacyId: string) {
  return db.first<{ id: string; version_no: number; created_at: string; item_count: number; action: string }>(
    `SELECT pub.id, pub.version_no, pub.created_at, pub.item_count, pub.action
       FROM pharmacies p JOIN inventory_publications pub ON pub.id = p.current_publication_id
      WHERE p.id = ?`,
    [pharmacyId],
  );
}
