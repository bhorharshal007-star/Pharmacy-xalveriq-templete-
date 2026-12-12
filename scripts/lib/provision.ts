import type { Db } from '../../worker/lib/db.ts';
import { chunkedInsert } from '../../worker/lib/db.ts';
import { hashPassword, newId } from '../../worker/lib/crypto.ts';
import { nowIso } from '../../worker/lib/time.ts';
import { buildSearchText, deriveAvailability } from '../../worker/services/inventory.ts';
import { parseMrp } from '../../worker/services/import-parse.ts';
import { DEFAULT_CHECKLIST, type DemoItem } from './demo-catalog.ts';

export interface StoreInput {
  slug: string;
  profile: Record<string, unknown> & { business_name: string; hours?: unknown[]; services?: unknown[] };
  isDemo: boolean;
  showPrices?: boolean;
  lowStockThreshold?: number;
  reminderDays?: number;
}

export async function createStore(db: Db, input: StoreInput, at = nowIso()): Promise<string> {
  if (!/^[a-z0-9-]{3,48}$/.test(input.slug)) throw new Error('slug must be 3-48 chars of a-z, 0-9 and -');
  const id = newId();
  const { hours, services, ...rest } = input.profile;
  const allowed = [
    'business_name', 'business_name_hi', 'tagline', 'tagline_hi', 'address_line', 'address_line_hi', 'city', 'district', 'state',
    'pincode', 'phone', 'whatsapp', 'email', 'directions_url', 'about', 'about_hi', 'public_url', 'accent_color', 'default_language',
  ];
  const cols = Object.keys(rest).filter((k) => allowed.includes(k));
  await db.batch([
    {
      sql: 'INSERT INTO pharmacies (id, slug, show_prices, low_stock_threshold, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      params: [id, input.slug, input.showPrices === false ? 0 : 1, input.lowStockThreshold ?? 10, at, at],
    },
    {
      sql: `INSERT INTO profiles (pharmacy_id, is_demo, hours_json, services_json, updated_at${cols.map((c) => ', ' + c).join('')})
            VALUES (?, ?, ?, ?, ?${cols.map(() => ', ?').join('')})`,
      params: [id, input.isDemo ? 1 : 0, JSON.stringify(hours ?? []), JSON.stringify(services ?? []), at, ...cols.map((c) => (rest[c] as string) ?? null)],
    },
    { sql: 'INSERT INTO reminder_settings (pharmacy_id, interval_days, updated_at) VALUES (?, ?, ?)', params: [id, input.reminderDays ?? 7, at] },
    ...chunkedInsert(
      'disclosure_items',
      ['id', 'pharmacy_id', 'item_key', 'label', 'status', 'updated_at'],
      DEFAULT_CHECKLIST.map(([key, label]) => [newId(), id, key, label, key === 'circular_verification' ? 'review' : 'missing', at]),
    ),
  ]);
  return id;
}

export async function createUser(
  db: Db,
  opts: { email: string; displayName: string; password: string; isDemo: boolean; pharmacyId: string; role: 'owner' | 'staff'; permissions?: string[] },
  at = nowIso(),
): Promise<string> {
  const id = newId();
  await db.batch([
    {
      sql: 'INSERT INTO users (id, email, display_name, password_hash, is_demo, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      params: [id, opts.email, opts.displayName, await hashPassword(opts.password), opts.isDemo ? 1 : 0, at, at],
    },
    {
      sql: 'INSERT INTO memberships (user_id, pharmacy_id, role, permissions, created_at) VALUES (?, ?, ?, ?, ?)',
      params: [id, opts.pharmacyId, opts.role, JSON.stringify(opts.permissions ?? []), at],
    },
  ]);
  return id;
}

export async function insertItems(db: Db, pharmacyId: string, items: DemoItem[], threshold = 10, at = nowIso()): Promise<void> {
  const rows = items.map((i) => {
    const mrp = parseMrp(i.mrp);
    return [
      newId(), pharmacyId, i.sku, i.name, i.composition || null, i.strength || null, i.pack || null, i.form || null, i.manufacturer || null,
      i.quantity, deriveAvailability(i.quantity, threshold), mrp.ok ? mrp.value : null, 1,
      buildSearchText({ name: i.name, composition: i.composition || null, strength: i.strength || null, manufacturer: i.manufacturer }), at, at,
    ];
  });
  await db.batch([
    ...chunkedInsert(
      'inventory_items',
      ['id', 'pharmacy_id', 'sku', 'name', 'composition', 'strength', 'pack', 'form', 'manufacturer', 'quantity', 'availability', 'mrp_paise', 'active', 'search_text', 'created_at', 'updated_at'],
      rows,
    ),
    { sql: 'UPDATE pharmacies SET draft_revision = draft_revision + 1 WHERE id = ?', params: [pharmacyId] },
  ]);
}
