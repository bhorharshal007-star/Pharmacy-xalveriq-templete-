import type { Db } from '../lib/db.ts';
import { mediaUrl } from './media.ts';

/** Public homepage sections an owner can switch off. Missing keys default to enabled. */
export const SECTION_KEYS = ['quick_access', 'medicines_preview', 'about', 'services', 'licence_pharmacist', 'contact'] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];
export function parseSections(json: string | null | undefined): Record<SectionKey, boolean> {
  const raw = safeJson<Record<string, unknown>>(json, {});
  const out = {} as Record<SectionKey, boolean>;
  for (const k of SECTION_KEYS) out[k] = raw[k] !== false;
  return out;
}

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
    `SELECT p.id, slug, status, current_publication_id, draft_revision, v.show_prices, low_stock_threshold
       FROM pharmacies p JOIN site_versions v ON v.publication_id=p.current_publication_id AND v.pharmacy_id=p.id WHERE slug = ? AND status = 'active'`,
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
  'social_url',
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
  'site_title',
  'site_description',
  'map_url',
  'sections_json',
  'logo_media_id',
  'storefront_media_id',
  'updated_at',
] as const;

export function shapeProfile(row: Record<string, unknown>, slug: string) {
  const out: Record<string, unknown> = {};
  for (const k of PUBLIC_PROFILE_COLUMNS) out[k] = row[k] ?? null;
  out.hours = safeJson(row.hours_json as string, []);
  out.services = safeJson(row.services_json as string, []);
  out.sections = parseSections(row.sections_json as string);
  out.logo_url = mediaUrl(slug, row.logo_media_id as string | null);
  out.storefront_url = mediaUrl(slug, row.storefront_media_id as string | null);
  for(const slot of ['cover','gallery1','gallery2']) out[slot+'_url']=mediaUrl(slug,row[slot+'_media_id'] as string|null);
  delete out.hours_json;
  delete out.services_json;
  delete out.sections_json;
  delete out.logo_media_id;
  delete out.storefront_media_id;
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
