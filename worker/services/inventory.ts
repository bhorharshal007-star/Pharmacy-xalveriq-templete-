import { z } from 'zod';
import { sha256Hex } from '../lib/crypto.ts';

export const AVAILABILITY = ['in_stock', 'low_stock', 'out_of_stock', 'unknown'] as const;
export type Availability = (typeof AVAILABILITY)[number];

export const MAX_QUANTITY = 10_000_000;
export const MAX_MRP_PAISE = 1_000_000_000; // ₹1 crore

/** ASCII-only lower-casing, identical to SQLite lower(), so JS- and SQL-built search text match. */
export function asciiLower(s: string): string {
  return s.replace(/[A-Z]/g, (c) => c.toLowerCase());
}
export function buildSearchText(i: {
  name: string;
  composition?: string | null;
  strength?: string | null;
  manufacturer?: string | null;
}): string {
  return asciiLower([i.name, i.composition ?? '', i.strength ?? '', i.manufacturer ?? ''].join(' ').trim());
}
/** SQL expression equivalent of buildSearchText (column names of inventory_items). */
export const SEARCH_TEXT_SQL =
  "lower(trim(name || ' ' || coalesce(composition,'') || ' ' || coalesce(strength,'') || ' ' || coalesce(manufacturer,'')))";

/**
 * Availability rule (documented in docs/DATABASE.md):
 * quantity known → derived (0 = out_of_stock, <= threshold = low_stock, otherwise in_stock);
 * quantity unknown (NULL) → owner-selected status, default 'unknown'. Unknown is never shown as zero.
 */
export function deriveAvailability(quantity: number | null, threshold: number, manual?: Availability | null): Availability {
  if (quantity === null || quantity === undefined) return manual ?? 'unknown';
  if (quantity <= 0) return 'out_of_stock';
  if (quantity <= threshold) return 'low_stock';
  return 'in_stock';
}
export const availabilitySql = (thresholdParam = '?') =>
  `CASE WHEN quantity IS NULL THEN 'unknown' WHEN quantity = 0 THEN 'out_of_stock' WHEN quantity <= ${thresholdParam} THEN 'low_stock' ELSE 'in_stock' END`;

export function normaliseSku(s: string): string {
  return s.trim().replace(/\s+/g, '-').toUpperCase();
}
/** Stable identity when no SKU is supplied: name + strength + pack + manufacturer + form (different strengths/packs never collapse). */
export async function autoSku(name: string, strength: string | null, pack: string | null, manufacturer?: string | null, form?: string | null): Promise<string> {
  const key = [name, strength ?? '', pack ?? '', ...(manufacturer || form ? [manufacturer ?? '', form ?? ''] : [])].map((p) => asciiLower(p).replace(/\s+/g, ' ').trim()).join('|');
  return 'AUTO-' + (await sha256Hex(key)).slice(0, 12).toUpperCase();
}

export const SKU_RE = /^[A-Za-z0-9._\-/ ]{1,64}$/;
const optText = (max: number) =>
  z
    .string()
    .max(max)
    .transform((s) => s.replace(/\s+/g, ' ').trim())
    .transform((s) => (s === '' ? null : s))
    .nullable()
    .optional();

export const itemInputSchema = z
  .object({
    sku: z.string().trim().regex(SKU_RE, 'SKU may contain letters, numbers, space . _ - / (max 64)').optional().nullable(),
    name: z.string().trim().min(1, 'Name is required').max(200),
    generic_name: optText(160), category: optText(100), internal_notes: optText(500),
    purchase_paise:z.number().int().min(0).max(MAX_MRP_PAISE).nullable().optional(),
    composition: optText(300),
    strength: optText(80),
    pack: optText(80),
    form: optText(60),
    manufacturer: optText(120),
    quantity: z.number().int('Quantity must be a whole number').min(0, 'Quantity cannot be negative').max(MAX_QUANTITY).nullable().optional(),
    availability: z.enum(AVAILABILITY).optional().nullable(),
    selling_paise: z.number().int().min(0).max(MAX_MRP_PAISE).nullable().optional(),
    mrp_paise: z.number().int().min(0, 'Price cannot be negative').max(MAX_MRP_PAISE).nullable().optional(),
  })
  .strict();
export type ItemInput = z.infer<typeof itemInputSchema>;
export const itemPatchSchema = itemInputSchema.partial().strict();

export const PUBLIC_ITEM_COLUMNS = 'sku, name, composition, strength, pack, form, manufacturer, availability, mrp_paise';
