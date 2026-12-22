import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types.ts';
import type { Db } from '../lib/db.ts';
import { ApiError, notFound, zodToApiError } from '../lib/http.ts';
import { newId } from '../lib/crypto.ts';
import { addDays, nowIso } from '../lib/time.ts';
import { requirePermission } from '../middleware/security.ts';
import { currentPublication, getPharmacyById, parseSections, safeJson, SECTION_KEYS } from '../services/pharmacy.ts';
import { orphanCleanup } from '../services/media.ts';
import { activityStmt } from '../services/activity.ts';
import { lastReview, policy, planVersion } from '../services/policy.ts';
import { draftDiff } from '../services/publish.ts';
import { availabilitySql } from '../services/inventory.ts';
import { formatPaise, toCsv } from '../lib/text.ts';

const mediaUrl=(_slug:string,id:string|null|undefined)=>id?'/api/owner/image/'+id:null;
export const storeRoutes = new Hono<AppEnv>();

const DISCLOSURE_STATUSES = ['complete', 'missing', 'review', 'due', 'not_applicable'] as const;

async function missingDetails(db: Db, pharmacyId: string) {
  const prof = await db.first<Record<string, unknown>>('SELECT * FROM profiles WHERE pharmacy_id = ?', [pharmacyId]);
  const missing: string[] = [];
  for (const k of ['business_name', 'address_line', 'city', 'phone', 'public_url'] as const) if (!prof?.[k]) missing.push(`profile.${k}`);
  if (safeJson<unknown[]>(prof?.hours_json as string, []).length === 0) missing.push('profile.hours');
  const lic = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM licences WHERE pharmacy_id = ? AND is_public = 1', [pharmacyId]);
  if (!lic?.n) missing.push('licence');
  const ph = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM pharmacists WHERE pharmacy_id = ? AND is_public = 1', [pharmacyId]);
  if (!ph?.n) missing.push('pharmacist');
  return missing;
}

storeRoutes.get('/overview', async (c) => {
  const s = c.get('session')!;
  const db = c.get('db');
  const p = await getPharmacyById(db, s.pharmacyId);
  const counts = await db.first<Record<string, number>>(
    `SELECT
       SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS active,
       SUM(CASE WHEN active = 0 THEN 1 ELSE 0 END) AS archived,
       SUM(CASE WHEN active = 1 AND availability = 'in_stock' THEN 1 ELSE 0 END) AS in_stock,
       SUM(CASE WHEN active = 1 AND availability = 'low_stock' THEN 1 ELSE 0 END) AS low_stock,
       SUM(CASE WHEN active = 1 AND availability = 'out_of_stock' THEN 1 ELSE 0 END) AS out_of_stock,
       SUM(CASE WHEN active = 1 AND availability = 'unknown' THEN 1 ELSE 0 END) AS unknown
     FROM inventory_items WHERE pharmacy_id = ?`,
    [s.pharmacyId],
  );
  const pub = await currentPublication(db, s.pharmacyId);
  const lastBy = pub
    ? await db.first<{ name: string }>(
        'SELECT u.display_name AS name FROM inventory_publications x LEFT JOIN users u ON u.id = x.created_by WHERE x.id = ?',
        [pub.id],
      )
    : null;
  const rem = await db.first<{ interval_days: number; enabled: number; timezone: string }>(
    'SELECT interval_days, enabled, timezone FROM reminder_settings WHERE pharmacy_id = ?',
    [s.pharmacyId],
  );
  const interval = rem?.interval_days ?? 7;
  const now = c.get('now')();
  const reviewedAt = await lastReview(db,s.pharmacyId,pub?.id ?? null);
  const rule = await policy(db,s.pharmacyId);
  const latest = await db.first<{counts_json:string}>('SELECT counts_json FROM inventory_imports WHERE pharmacy_id=? ORDER BY created_at DESC LIMIT 1',[s.pharmacyId]);
  const nextDue = pub ? addDays(new Date(reviewedAt ?? pub.created_at), interval) : null;
  const daysRemaining = nextDue ? Math.ceil((nextDue.getTime() - now.getTime()) / 86_400_000) : null;
  const diff = await draftDiff(db, s.pharmacyId, p.current_publication_id, 5);
  const checklist = await db.all<{ status: string }>('SELECT status FROM disclosure_items WHERE pharmacy_id = ?', [s.pharmacyId]);
  const activity = await db.all(
    `SELECT a.action, a.detail_json, a.created_at, u.display_name AS user_name FROM activity_logs a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.pharmacy_id = ? ORDER BY a.created_at DESC LIMIT 10`,
    [s.pharmacyId],
  );
  return c.json({
    store: { slug: p.slug },
    services: rule?.managed && s.role!=='staff' ? await db.all('SELECT id,category,requested_at,status,decided_at FROM service_requests WHERE pharmacy_id=? ORDER BY requested_at DESC LIMIT 20',[s.pharmacyId]) : undefined,
    reviewedAt,
    invalidRows: latest ? JSON.parse(latest.counts_json).invalidRows : null,
    account: s.role!=='staff' ? { plan:rule?.plan_id ?? 'legacy', kind:rule?.kind, version:planVersion,
      managed:!!rule?.managed, remindersActive:false, analytics:rule?.plan_id==='enterprise'?'advanced':rule?.plan_id==='professional'?'basic':null } : undefined,
    counts: {
      active: counts?.active ?? 0,
      archived: counts?.archived ?? 0,
      inStock: counts?.in_stock ?? 0,
      lowStock: counts?.low_stock ?? 0,
      outOfStock: counts?.out_of_stock ?? 0,
      unknown: counts?.unknown ?? 0,
    },
    draft: { website:diff.website, revision: p.draft_revision, ...diff.counts, hasChanges: diff.hasChanges },
    lastPublication: pub ? { version: pub.version_no, publishedAt: pub.created_at, itemCount: pub.item_count, action: pub.action, by: lastBy?.name ?? null } : null,
    reminder: {
      enabled: !!(rem?.enabled ?? 1),
      intervalDays: interval,
      timezone: rem?.timezone ?? 'Asia/Kolkata',
      nextDueAt: nextDue ? nextDue.toISOString() : null,
      daysRemaining,
      overdue: rem?.enabled !== 0 && (!nextDue || nextDue <= now),
    },
    checklist: {
      total: checklist.length,
      complete: checklist.filter((x) => x.status === 'complete' || x.status === 'not_applicable').length,
      attention: checklist.filter((x) => ['missing', 'due', 'review'].includes(x.status)).length,
    },
    missingDetails: await missingDetails(c.get('db'), s.pharmacyId),
    recentActivity: activity,
  });
});

// ---- Profile ----
const url = z
  .string()
  .trim()
  .max(300)
  .url()
  .refine((u) => /^https?:\/\//i.test(u), 'Only http(s) links are allowed');
const opt = (max: number) => z.string().trim().max(max).nullable().optional();
const hoursSchema = z
  .array(z.object({ days: z.string().trim().min(1).max(60), open: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/), close: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/), note: z.string().max(80).optional() }).strict())
  .max(14);
const profileSchema = z
  .object({
    expectedUpdate:z.string().max(40).optional(),
    business_name: z.string().trim().min(2).max(120),
    business_name_hi: opt(120),
    tagline: opt(160),
    tagline_hi: opt(160),
    address_line: opt(250),
    address_line_hi: opt(250),
    city: opt(80),
    district: opt(80),
    state: opt(80),
    pincode: z.string().trim().regex(/^\d{6}$/, 'PIN code must be 6 digits').nullable().optional().or(z.literal('')),
    phone: z.string().trim().regex(/^[+0-9 ()-]{6,20}$/, 'Phone number format is invalid').nullable().optional().or(z.literal('')),
    whatsapp: z.string().trim().regex(/^[+0-9 ]{8,20}$/, 'WhatsApp number format is invalid').nullable().optional().or(z.literal('')),
    email: z.string().trim().email().max(160).nullable().optional().or(z.literal('')),
    contact_links_enabled: z.boolean().optional(),
    social_url:url.nullable().optional().or(z.literal("")),
    directions_url: url.nullable().optional().or(z.literal('')),
    hours: hoursSchema.optional(),
    services: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
    about: opt(1500),
    about_hi: opt(1500),
    public_url: url.nullable().optional().or(z.literal('')),
    show_xalveriq_credit: z.boolean().optional(),
    accent_color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Use a hex colour like #1A73E8').nullable().optional().or(z.literal('')),
    default_language: z.enum(['en', 'hi']).optional(),
    private_notes: opt(2000),
    site_title: opt(80),
    site_description: opt(200),
    map_url: url.nullable().optional().or(z.literal('')),
    sections: z.partialRecord(z.enum(SECTION_KEYS), z.boolean()).optional(),
  })
  .partial()
  .strict();

storeRoutes.get('/profile', async (c) => {
  const s = c.get('session')!;
  const row = await c.get('db').first<Record<string, unknown>>('SELECT * FROM profiles WHERE pharmacy_id = ?', [s.pharmacyId]);
  if (!row) throw notFound('Profile');
  const { hours_json, services_json, sections_json, pharmacy_id: _omit, ...rest } = row;
  void _omit;
  const { slug } = await getPharmacyById(c.get('db'), s.pharmacyId);
  return c.json({
    slug,
    profile: {
      ...rest,
      sections: parseSections(sections_json as string),
      ...Object.fromEntries(['cover','gallery1','gallery2'].map(key=>[key+'_url',mediaUrl(slug,rest[key+'_media_id'] as string|null)])),
      logo_url: mediaUrl(slug, rest.logo_media_id as string | null),
      storefront_url: mediaUrl(slug, rest.storefront_media_id as string | null),
      is_demo: !!rest.is_demo,
      contact_links_enabled: !!rest.contact_links_enabled,
      show_xalveriq_credit: !!rest.show_xalveriq_credit,
      hours: safeJson(hours_json as string, []),
      services: safeJson(services_json as string, []),
    },
  });
});

storeRoutes.patch('/profile', async (c) => {
  const s = requirePermission(c, 'profile_edit');
  const parsed = profileSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const d = parsed.data;
  const cfg = c.get('config');
  if (d.public_url && cfg.mode !== 'demo' && !d.public_url.startsWith('https://'))
    throw new ApiError(400, 'validation_failed', 'Public website URL must use https://', [{ field: 'public_url', message: 'Must start with https://' }]);
  const sets: string[] = [];
  const args: (string | number | null)[] = [];
  for (const [k, v] of Object.entries(d)) {
    if(k==='expectedUpdate')continue;
    if (k === 'hours') {
      sets.push('hours_json = ?');
      args.push(JSON.stringify(v));
    } else if (k === 'services') {
      sets.push('services_json = ?');
      args.push(JSON.stringify(v));
    } else if (k === 'sections') {
      const prev = await c.get('db').first<{ sections_json: string }>('SELECT sections_json FROM profiles WHERE pharmacy_id = ?', [s.pharmacyId]);
      sets.push('sections_json = ?');
      args.push(JSON.stringify({ ...parseSections(prev?.sections_json), ...(v as object) }));
    } else if (typeof v === 'boolean') {
      sets.push(`${k} = ?`);
      args.push(v ? 1 : 0);
    } else {
      sets.push(`${k} = ?`); // k comes from the strict zod allowlist, never from raw input
      args.push(v === '' || v === undefined ? null : (v as string | null));
    }
  }
  if (sets.length === 0) throw new ApiError(400, 'no_changes', 'Nothing to update');
  const at = nowIso(c.get('now')());
  await c.get('db').batch([
    ...(d.expectedUpdate?[{sql:'UPDATE pharmacies SET publish_guard=CASE WHEN EXISTS(SELECT 1 FROM profiles WHERE pharmacy_id=? AND updated_at=?) THEN 0 ELSE 1 END WHERE id=?',params:[s.pharmacyId,d.expectedUpdate,s.pharmacyId]}]:[]),
    { sql: `UPDATE profiles SET ${sets.join(', ')}, updated_at = ? WHERE pharmacy_id = ?`, params: [...args, at, s.pharmacyId] },
    activityStmt(s.pharmacyId, s.userId, 'profile.updated', { fields: Object.keys(d) }, at),
  ]);
  return c.json({ ok: true });
});

// ---- Licences & pharmacists (owner-entered; never marked as verified) ----
const licenceSchema = z
  .object({
    licence_number: z.string().trim().min(1).max(80),
    licence_type: opt(80),
    holder_name: opt(120),
    premises: opt(250),
    authority: opt(160),
    valid_until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal('')),
    status_note: opt(200),
    is_public: z.boolean().optional(),
    sort_order: z.number().int().min(0).max(100).optional(),
  })
  .strict();
const pharmacistSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    registration_number: opt(80),
    registration_authority: opt(160),
    qualification: opt(120),
    is_public: z.boolean().optional(),
    sort_order: z.number().int().min(0).max(100).optional(),
  })
  .strict();

function crud(table: 'licences' | 'pharmacists', schema: z.ZodObject<z.ZodRawShape>, label: string) {
  storeRoutes.get(`/${table}`, async (c) => {
    const s = c.get('session')!;
    const rows = await c.get('db').all(`SELECT * FROM ${table} WHERE pharmacy_id = ? ORDER BY sort_order, updated_at`, [s.pharmacyId]);
    const { slug } = await getPharmacyById(c.get('db'), s.pharmacyId);
    return c.json({
      items: rows.map((r) => ({
        ...r,
        is_public: !!(r as { is_public: number }).is_public,
        ...(table === 'pharmacists' ? { photo_url: mediaUrl(slug, (r as { photo_media_id?: string | null }).photo_media_id) } : {}),
      })),
    });
  });
  const write = async (c: Context<AppEnv>, id: string | null) => {
    const s = requirePermission(c, 'profile_edit');
    const parsed = (id ? schema.partial() : schema).safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) throw zodToApiError(parsed.error);
    const d = parsed.data as Record<string, unknown>;
    const cols = Object.keys(d);
    const vals = cols.map((k) => (typeof d[k] === 'boolean' ? (d[k] ? 1 : 0) : d[k] === '' ? null : (d[k] as string | number | null)));
    const at = nowIso(c.get('now')());
    const db = c.get('db');
    if (id) {
      if (!cols.length) throw new ApiError(400, 'no_changes', 'Nothing to update');
      const r = await db.run(`UPDATE ${table} SET ${cols.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ? AND pharmacy_id = ?`, [
        ...vals,
        at,
        id,
        s.pharmacyId,
      ]);
      if (!r.changes) throw notFound(label);
    } else {
      id = newId();
      await db.run(`INSERT INTO ${table} (id, pharmacy_id, ${cols.join(', ')}, updated_at) VALUES (?, ?, ${cols.map(() => '?').join(', ')}, ?)`, [
        id,
        s.pharmacyId,
        ...vals,
        at,
      ]);
    }
    await db.batch([activityStmt(s.pharmacyId, s.userId, `${table}.saved`, { id }, at)]);
    return c.json({ id }, 200);
  };
  storeRoutes.post(`/${table}`, (c) => write(c, null));
  storeRoutes.patch(`/${table}/:id`, (c) => write(c, c.req.param('id')));
  storeRoutes.delete(`/${table}/:id`, async (c) => {
    const s = requirePermission(c, 'profile_edit');
    const r = await c.get('db').run(`DELETE FROM ${table} WHERE id = ? AND pharmacy_id = ?`, [c.req.param('id'), s.pharmacyId]);
    if (!r.changes) throw notFound(label);
    await c.get('db').batch([orphanCleanup(s.pharmacyId), activityStmt(s.pharmacyId, s.userId, `${table}.deleted`, { id: c.req.param('id') }, nowIso(c.get('now')()))]);
    return c.json({ ok: true });
  });
}
crud('licences', licenceSchema, 'Licence');
crud('pharmacists', pharmacistSchema, 'Pharmacist');

// ---- Disclosure checklist & reminders ----
storeRoutes.get('/disclosures', async (c) => {
  const s = c.get('session')!;
  const db = c.get('db');
  const items = await db.all('SELECT id, item_key, label, status, notes, due_at, updated_at FROM disclosure_items WHERE pharmacy_id = ? ORDER BY rowid', [
    s.pharmacyId,
  ]);
  const reminder = await db.first('SELECT interval_days, timezone, enabled, updated_at FROM reminder_settings WHERE pharmacy_id = ?', [s.pharmacyId]);
  return c.json({ items, reminder, missingDetails: await missingDetails(c.get('db'), s.pharmacyId) });
});
const disclosurePatch = z
  .object({
    status: z.enum(DISCLOSURE_STATUSES).optional(),
    notes: opt(500),
    due_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal('')),
  })
  .strict();
storeRoutes.patch('/disclosures/:id', async (c) => {
  const s = requirePermission(c, 'profile_edit');
  const parsed = disclosurePatch.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const d = parsed.data;
  const at = nowIso(c.get('now')());
  const db = c.get('db');
  const cur = await db.first<{ status: string; notes: string | null; due_at: string | null }>(
    'SELECT status, notes, due_at FROM disclosure_items WHERE id = ? AND pharmacy_id = ?',
    [c.req.param('id'), s.pharmacyId],
  );
  if (!cur) throw notFound('Checklist item');
  await db.batch([
    {
      sql: 'UPDATE disclosure_items SET status = ?, notes = ?, due_at = ?, updated_at = ? WHERE id = ? AND pharmacy_id = ?',
      params: [
        d.status ?? cur.status,
        d.notes !== undefined ? d.notes || null : cur.notes,
        d.due_at !== undefined ? d.due_at || null : cur.due_at,
        at,
        c.req.param('id'),
        s.pharmacyId,
      ],
    },
    activityStmt(s.pharmacyId, s.userId, 'disclosure.updated', { id: c.req.param('id'), status: d.status }, at),
  ]);
  return c.json({ ok: true });
});
const reminderSchema = z.object({ interval_days: z.number().int().min(1).max(90), enabled: z.boolean() }).strict();
storeRoutes.put('/reminder', async (c) => {
  const s = requirePermission(c, 'profile_edit');
  const parsed = reminderSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const at = nowIso(c.get('now')());
  await c.get('db').batch([
    {
      sql: `INSERT INTO reminder_settings (pharmacy_id, interval_days, enabled, updated_at) VALUES (?, ?, ?, ?)
            ON CONFLICT(pharmacy_id) DO UPDATE SET interval_days = excluded.interval_days, enabled = excluded.enabled, updated_at = excluded.updated_at`,
      params: [s.pharmacyId, parsed.data.interval_days, parsed.data.enabled ? 1 : 0, at],
    },
    activityStmt(s.pharmacyId, s.userId, 'reminder.updated', parsed.data, at),
  ]);
  return c.json({ ok: true });
});

/** Calendar file for the next stock-update reminder (no SMS/WhatsApp automation). */
storeRoutes.get('/reminder.ics', async (c) => {
  const s = c.get('session')!;
  const db = c.get('db');
  const pub = await currentPublication(db, s.pharmacyId);
  const rem = await db.first<{ interval_days: number }>('SELECT interval_days FROM reminder_settings WHERE pharmacy_id = ?', [s.pharmacyId]);
  const now = c.get('now')();
  const due = pub ? addDays(new Date(await lastReview(db,s.pharmacyId,pub.id) ?? pub.created_at), rem?.interval_days ?? 7) : now;
  const start = due < now ? now : due;
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Xalveriq Pharmacy Solutions//Stock reminder//EN',
    'BEGIN:VEVENT',
    `UID:${newId()}@xalveriq-pharmacy`,
    `DTSTAMP:${fmt(now)}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(new Date(start.getTime() + 30 * 60_000))}`,
    'SUMMARY:Review and publish medicine stock list',
    `DESCRIPTION:Upload the latest stock file in the owner dashboard\\, review the draft and publish. Repeats every ${rem?.interval_days ?? 7} days.`,
    `RRULE:FREQ=DAILY;INTERVAL=${rem?.interval_days ?? 7}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
  c.header('Content-Type', 'text/calendar; charset=utf-8');
  c.header('Content-Disposition', 'attachment; filename="stock-update-reminder.ics"');
  return c.body(ics);
});

// ---- Settings ----
const settingsSchema = z.object({ show_prices: z.boolean().optional(), low_stock_threshold: z.number().int().min(0).max(100_000).optional() }).strict();
storeRoutes.get('/settings', async (c) => {
  const s = c.get('session')!;
  const p = await getPharmacyById(c.get('db'), s.pharmacyId);
  const members = await c
    .get('db')
    .all(
      'SELECT u.display_name, u.email, m.role, m.permissions FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.pharmacy_id = ? ORDER BY m.role, u.email',
      [s.pharmacyId],
    );
  return c.json({
    settings: { show_prices: !!p.show_prices, low_stock_threshold: p.low_stock_threshold, slug: p.slug },
    members: s.role !== 'staff' ? members : [],
    mode: c.get('config').mode,
  });
});
storeRoutes.patch('/settings', async (c) => {
  const s = c.get('session')!;
  if (s.role === 'staff') throw new ApiError(403, 'forbidden', 'Only the owner or authorised administrator can change settings');
  const parsed = settingsSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const d = parsed.data;
  const at = nowIso(c.get('now')());
  const stmts = [];
  if (d.show_prices !== undefined) stmts.push({ sql: 'UPDATE pharmacies SET show_prices = ?, updated_at = ? WHERE id = ?', params: [d.show_prices ? 1 : 0, at, s.pharmacyId] });
  if (d.low_stock_threshold !== undefined) {
    stmts.push(
      { sql: 'UPDATE pharmacies SET low_stock_threshold = ?, draft_revision = draft_revision + 1, updated_at = ? WHERE id = ?', params: [d.low_stock_threshold, at, s.pharmacyId] },
      // Re-derive availability of items with known quantity (goes into the draft; public list changes only after publish).
      { sql: `UPDATE inventory_items SET availability = ${availabilitySql()} WHERE pharmacy_id = ? AND quantity IS NOT NULL`, params: [d.low_stock_threshold, s.pharmacyId] },
    );
  }
  stmts.push(activityStmt(s.pharmacyId, s.userId, 'settings.updated', d, at));
  await c.get('db').batch(stmts);
  return c.json({ ok: true });
});

// ---- Activity & exports ----
storeRoutes.get('/activity', async (c) => {
  const s = c.get('session')!;
  const page = Math.max(1, Math.min(1000, Number(c.req.query('page') ?? 1) || 1));
  const rows = await c.get('db').all(
    `SELECT a.id, a.action, a.detail_json, a.created_at, u.display_name AS user_name
       FROM activity_logs a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.pharmacy_id = ? ORDER BY a.created_at DESC LIMIT 50 OFFSET ?`,
    [s.pharmacyId, (page - 1) * 50],
  );
  return c.json({ activity: rows, page });
});

function csvResponse(c: Context<AppEnv>, filename: string, body: string) {
  c.header('Content-Type', 'text/csv; charset=utf-8');
  c.header('Content-Disposition', `attachment; filename="${filename}"`);
  return c.body(body);
}

storeRoutes.get('/export/inventory.csv', async (c) => {
  const s = requirePermission(c, 'export');
  const rows = await c.get('db').all<Record<string, string | number | null>>(
    `SELECT sku, name, composition, strength, pack, form, manufacturer, quantity, availability, mrp_paise, active, updated_at
       FROM inventory_items WHERE pharmacy_id = ? ORDER BY name COLLATE NOCASE`,
    [s.pharmacyId],
  );
  const body = toCsv(
    ['SKU', 'Medicine Name', 'Generic Name', 'Strength', 'Pack Size', 'Dosage Form', 'Manufacturer', 'Quantity', 'Availability', 'MRP', 'Active', 'Updated (UTC)'],
    rows.map((r) => [r.sku, r.name, r.composition, r.strength, r.pack, r.form, r.manufacturer, r.quantity, r.availability, formatPaise(r.mrp_paise as number | null), r.active ? 'yes' : 'archived', r.updated_at]),
  );
  return csvResponse(c, `inventory-${s.slug}.csv`, body);
});
storeRoutes.get('/export/publications.csv', async (c) => {
  const s = requirePermission(c, 'export');
  const rows = await c.get('db').all<Record<string, string | number | null>>(
    `SELECT pub.version_no, pub.action, pub.item_count, pub.note, pub.created_at, u.display_name AS by_name, src.version_no AS restored_version
       FROM inventory_publications pub LEFT JOIN users u ON u.id = pub.created_by
       LEFT JOIN inventory_publications src ON src.id = pub.restored_from_id
      WHERE pub.pharmacy_id = ? ORDER BY pub.version_no`,
    [s.pharmacyId],
  );
  const body = toCsv(
    ['Version', 'Action', 'Items', 'Restored from version', 'Note', 'By', 'Published at (UTC)'],
    rows.map((r) => [r.version_no, r.action, r.item_count, r.restored_version, r.note, r.by_name, r.created_at]),
  );
  return csvResponse(c, `publication-history-${s.slug}.csv`, body);
});
storeRoutes.get('/export/activity.csv', async (c) => {
  const s = requirePermission(c, 'export');
  const rows = await c.get('db').all<Record<string, string | null>>(
    `SELECT a.created_at, a.action, a.detail_json, u.display_name AS user_name FROM activity_logs a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.pharmacy_id = ? ORDER BY a.created_at`,
    [s.pharmacyId],
  );
  return csvResponse(c, `activity-${s.slug}.csv`, toCsv(['Time (UTC)', 'Action', 'By', 'Detail'], rows.map((r) => [r.created_at, r.action, r.user_name, r.detail_json])));
});
storeRoutes.get('/export/import-errors/:id', async (c) => {
  const s = requirePermission(c, 'import');
  const db = c.get('db');
  const imp = await db.first<{ file_name: string }>('SELECT file_name FROM inventory_imports WHERE id = ? AND pharmacy_id = ?', [c.req.param('id'), s.pharmacyId]);
  if (!imp) throw notFound('Import');
  const rows = await db.all<Record<string, string | number | null>>(
    'SELECT row_number, field, code, message FROM import_errors WHERE import_id = ? ORDER BY row_number',
    [c.req.param('id')],
  );
  return csvResponse(c, 'import-errors.csv', toCsv(['Row', 'Field', 'Code', 'Message'], rows.map((r) => [r.row_number, r.field, r.code, r.message])));
});
/** Owner data backup (JSON) for this store only. Excludes password hashes and sessions. */
storeRoutes.get('/export/backup.json', async (c) => {
  const s = c.get('session')!;
  if (s.role === 'staff') throw new ApiError(403, 'forbidden', 'Only the owner or authorised administrator can download a full backup');
  const db = c.get('db');
  const P = [s.pharmacyId];
  const data = {
    format: 'xalveriq-pharmacy-backup/1',
    exportedAt: nowIso(c.get('now')()),
    store: await db.first('SELECT slug, show_prices, low_stock_threshold, current_publication_id, draft_revision FROM pharmacies WHERE id = ?', P),
    profile: await db.first('SELECT * FROM profiles WHERE pharmacy_id = ?', P),
    licences: await db.all('SELECT * FROM licences WHERE pharmacy_id = ?', P),
    pharmacists: await db.all('SELECT * FROM pharmacists WHERE pharmacy_id = ?', P),
    inventory: await db.all('SELECT * FROM inventory_items WHERE pharmacy_id = ?', P),
    publications: await db.all('SELECT * FROM inventory_publications WHERE pharmacy_id = ?', P),
    siteVersions:await db.all('SELECT * FROM site_versions WHERE pharmacy_id=?',P),
    media:await db.all('SELECT id,object_key,mime,size,created_at FROM media WHERE pharmacy_id=?',P),
    reviews:await db.all('SELECT * FROM stock_reviews WHERE pharmacy_id=?',P),
    publishedItems: await db.all('SELECT * FROM published_inventory_items WHERE pharmacy_id = ?', P),
    disclosures: await db.all('SELECT * FROM disclosure_items WHERE pharmacy_id = ?', P),
    reminder: await db.first('SELECT * FROM reminder_settings WHERE pharmacy_id = ?', P),
    imports: await db.all('SELECT id, file_name, file_type, mode, status, counts_json, created_at, confirmed_at FROM inventory_imports WHERE pharmacy_id = ?', P),
  };
  await db.batch([activityStmt(s.pharmacyId, s.userId, 'backup.downloaded', {}, data.exportedAt)]);
  c.header('Content-Disposition', `attachment; filename="backup-${s.slug}.json"`);
  return c.json(data);
});

// Fixed category only. Support cannot upload a patient document, change a plan or publish.
storeRoutes.post('/service-request', async c=>{
  const s=requirePermission(c,'publish');
  const db=c.get('db');
  if(s.role==='staff'||!(await policy(db,s.pharmacyId))?.managed) throw new ApiError(403,'forbidden','Service is not configured');
  const v=z.union([z.object({category:z.enum(['stock','details'])}).strict(),z.object({id:z.string(),status:z.enum(['approved','cancelled'])}).strict()]).safeParse(await c.req.json().catch(()=>null));
  if(!v.success) throw zodToApiError(v.error);
  const at=nowIso(c.get('now')());
  if('category' in v.data) await db.run("INSERT INTO service_requests(id,pharmacy_id,category,requested_at,status) VALUES(?,?,?,?,'requested')",[newId(),s.pharmacyId,v.data.category,at]);
  else {
    const result=await db.run("UPDATE service_requests SET status=?,decided_at=?,approved_by=? WHERE id=? AND pharmacy_id=? AND status='requested'",[v.data.status,at,s.userId,v.data.id,s.pharmacyId]);
    if(!result.changes) throw notFound('Request');
  }
  return c.json({ok:true});
});

