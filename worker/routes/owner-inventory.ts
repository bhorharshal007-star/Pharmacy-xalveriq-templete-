import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types.ts';
import { ApiError, notFound, zodToApiError } from '../lib/http.ts';
import { newId } from '../lib/crypto.ts';
import { nowIso } from '../lib/time.ts';
import { requirePermission } from '../middleware/security.ts';
import {
  asciiLower,
  autoSku,
  AVAILABILITY,
  buildSearchText,
  deriveAvailability,
  itemInputSchema,
  itemPatchSchema,
  normaliseSku,
} from '../services/inventory.ts';
import { getPharmacyById } from '../services/pharmacy.ts';
import { activityStmt } from '../services/activity.ts';
import { draftDiff, publishDraft, restorePublication } from '../services/publish.ts';
import { confirmImport, createPreview } from '../services/import.ts';
import { FIELDS, IMPORT_LIMITS, type Mapping } from '../services/import-parse.ts';
import { requireMapping, policy } from '../services/policy.ts';
import { hit } from '../services/rate-limit.ts';

export const inventoryRoutes = new Hono<AppEnv>();

const ITEM_COLS =
  'id, sku, name, generic_name, category, internal_notes, purchase_paise, composition, strength, pack, form, manufacturer, quantity, availability, selling_paise, mrp_paise, active, created_at, updated_at';

const listQuery = z.object({
  q: z.string().max(80).optional(),
  availability: z.enum(AVAILABILITY).optional(),
  manufacturer:z.string().max(120).optional(),category:z.string().max(100).optional(),
  status: z.enum(['active', 'archived', 'all']).default('active'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
  sort: z.enum(['name', 'name_desc', 'quantity', 'quantity_desc', 'updated', 'mrp', 'mrp_desc']).default('name'),
});
const OWNER_SORT: Record<string, string> = {
  name: 'name COLLATE NOCASE, strength',
  name_desc: 'name COLLATE NOCASE DESC, strength',
  quantity: 'quantity IS NULL, quantity, name COLLATE NOCASE',
  quantity_desc: 'quantity IS NULL, quantity DESC, name COLLATE NOCASE',
  updated: 'updated_at DESC, name COLLATE NOCASE',
  mrp: 'mrp_paise IS NULL, mrp_paise, name COLLATE NOCASE',
  mrp_desc: 'mrp_paise IS NULL, mrp_paise DESC, name COLLATE NOCASE',
};

inventoryRoutes.get('/inventory', async (c) => {
  const s = c.get('session')!;
  const parsed = listQuery.safeParse(c.req.query());
  if (!parsed.success) throw zodToApiError(parsed.error);
  const { q, availability, status, page, pageSize, sort } = parsed.data;
  const where = ['pharmacy_id = ?'];
  const args: (string | number)[] = [s.pharmacyId];
  if (status !== 'all') {
    where.push('active = ?');
    args.push(status === 'active' ? 1 : 0);
  }
  for(const field of ['manufacturer','category'] as const) {
    const value=parsed.data[field];
    if(value){where.push('instr(lower('+field+'),lower(?))>0');args.push(value);}
  }
  if (availability) {
    where.push('availability = ?');
    args.push(availability);
  }
  for (const term of asciiLower((q ?? '').trim()).split(/\s+/).filter(Boolean).slice(0, 5)) {
    where.push('(instr(search_text, ?) > 0 OR instr(lower(generic_name), ?) > 0 OR instr(lower(sku), ?) > 0)');
    args.push(term, term, term);
  }
  const db = c.get('db');
  const w = where.join(' AND ');
  const total = (await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM inventory_items WHERE ${w}`, args))?.n ?? 0;
  const items = await db.all(`SELECT ${ITEM_COLS} FROM inventory_items WHERE ${w} ORDER BY ${OWNER_SORT[sort]} LIMIT ? OFFSET ?`, [
    ...args,
    pageSize,
    (page - 1) * pageSize,
  ]);
  return c.json({ items, total, page, pageSize });
});

inventoryRoutes.get('/inventory/:id', async (c) => {
  const s = c.get('session')!;
  const item = await c.get('db').first(`SELECT ${ITEM_COLS} FROM inventory_items WHERE id = ? AND pharmacy_id = ?`, [c.req.param('id'), s.pharmacyId]);
  if (!item) throw notFound('Item');
  return c.json({ item });
});

inventoryRoutes.post('/inventory', async (c) => {
  const s = requirePermission(c, 'inventory_edit');
  const parsed = itemInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const d = parsed.data;
  const db = c.get('db');
  const p = await getPharmacyById(db, s.pharmacyId);
  const sku = d.sku ? normaliseSku(d.sku) : await autoSku(d.name, d.strength ?? null, d.pack ?? null, d.manufacturer, d.form);
  const exists = await db.first('SELECT id FROM inventory_items WHERE pharmacy_id = ? AND sku = ?', [s.pharmacyId, sku]);
  if (exists) throw new ApiError(409, 'duplicate_sku', `An item with SKU ${sku} already exists (it may be archived)`);
  const id = newId();
  const at = nowIso(c.get('now')());
  const qty = d.quantity ?? null;
  await db.batch([
    {
      sql: `INSERT INTO inventory_items (id, pharmacy_id, sku, name, generic_name, category, internal_notes, purchase_paise, composition, strength, pack, form, manufacturer, quantity, availability, selling_paise, mrp_paise, active, search_text, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      params: [
        id,
        s.pharmacyId,
        sku,
        d.name,d.generic_name??null,d.category??null,d.internal_notes??null,d.purchase_paise??null,
        d.composition ?? null,
        d.strength ?? null,
        d.pack ?? null,
        d.form ?? null,
        d.manufacturer ?? null,
        qty,
        deriveAvailability(qty, p.low_stock_threshold, d.availability ?? null),
        d.selling_paise ?? null,
        d.mrp_paise ?? null,
        buildSearchText({ name: d.name, composition: d.composition, strength: d.strength, manufacturer: d.manufacturer }),
        at,
        at,
      ],
    },
    { sql: 'UPDATE pharmacies SET draft_revision = draft_revision + 1, updated_at = ? WHERE id = ?', params: [at, s.pharmacyId] },
    activityStmt(s.pharmacyId, s.userId, 'inventory.created', { id, sku, before: null, after: { ...d, sku, availability: deriveAvailability(qty, p.low_stock_threshold, d.availability ?? null) } }, at),
  ]);
  const item = await db.first(`SELECT ${ITEM_COLS} FROM inventory_items WHERE id = ?`, [id]);
  return c.json({ item }, 201);
});

inventoryRoutes.patch('/inventory/:id', async (c) => {
  const s = requirePermission(c, 'inventory_edit');
  const parsed = itemPatchSchema.extend({ active: z.boolean().optional(), updated_at: z.string().max(40).optional() }).strict().safeParse(
    await c.req.json().catch(() => null),
  );
  if (!parsed.success) throw zodToApiError(parsed.error);
  const db = c.get('db');
  const cur = await db.first<Record<string, unknown> & { id: string; sku: string; updated_at: string; quantity: number | null; availability: string }>(
    `SELECT ${ITEM_COLS} FROM inventory_items WHERE id = ? AND pharmacy_id = ?`,
    [c.req.param('id'), s.pharmacyId],
  );
  if (!cur) throw notFound('Item');
  const d = parsed.data;
  // Optimistic concurrency: if the client says which version it edited, refuse to overwrite a newer one.
  if (d.updated_at && d.updated_at !== cur.updated_at)
    throw new ApiError(409, 'edit_conflict', 'This item was changed by someone else. Reload it before saving.');
  const p = await getPharmacyById(db, s.pharmacyId);
  const next = { ...cur } as Record<string, unknown>;
  for (const k of ['name','generic_name','category','internal_notes','purchase_paise', 'composition', 'strength', 'pack', 'form', 'manufacturer', 'quantity', 'selling_paise', 'mrp_paise'] as const) if (k in d) next[k] = d[k] ?? null;
  if (d.sku !== undefined && d.sku !== null) {
    const sku = normaliseSku(d.sku);
    if (sku !== cur.sku) {
      const clash = await db.first('SELECT id FROM inventory_items WHERE pharmacy_id = ? AND sku = ? AND id <> ?', [s.pharmacyId, sku, cur.id]);
      if (clash) throw new ApiError(409, 'duplicate_sku', `SKU ${sku} is already used`);
      next.sku = sku;
    }
  }
  if (d.active !== undefined) next.active = d.active ? 1 : 0;
  // Unknown quantity keeps the owner-chosen status; clearing a known quantity resets it to 'unknown'.
  const manual =
    d.availability !== undefined ? d.availability : 'quantity' in d ? null : next.quantity === null ? (cur.availability as never) : null;
  next.availability = deriveAvailability(next.quantity as number | null, p.low_stock_threshold, manual);
  const at = new Date(Math.max(c.get('now')().getTime(),Date.parse(cur.updated_at)+1)).toISOString();
  await db.batch([
    {sql:'UPDATE pharmacies SET publish_guard=CASE WHEN EXISTS(SELECT 1 FROM inventory_items WHERE id=? AND pharmacy_id=? AND updated_at=?) THEN 0 ELSE 1 END WHERE id=?',params:[cur.id,s.pharmacyId,cur.updated_at,s.pharmacyId]},
    {
      sql: `UPDATE inventory_items SET sku = ?, name = ?,generic_name=?,category=?,internal_notes=?,purchase_paise=?, composition = ?, strength = ?, pack = ?, form = ?, manufacturer = ?, quantity = ?,
              availability = ?, selling_paise = ?, mrp_paise = ?, active = ?, search_text = ?, updated_at = ? WHERE id = ? AND pharmacy_id = ?`,
      params: [
        next.sku as string,
        next.name as string,next.generic_name as string|null,next.category as string|null,next.internal_notes as string|null,next.purchase_paise as number|null,
        next.composition as string | null,
        next.strength as string | null,
        next.pack as string | null,
        next.form as string | null,
        next.manufacturer as string | null,
        next.quantity as number | null,
        next.availability as string,
        next.selling_paise as number | null,
        next.mrp_paise as number | null,
        next.active as number,
        buildSearchText(next as never),
        at,
        cur.id,
        s.pharmacyId,
      ],
    },
    { sql: 'UPDATE pharmacies SET draft_revision = draft_revision + 1, updated_at = ? WHERE id = ?', params: [at, s.pharmacyId] },
    activityStmt(s.pharmacyId, s.userId, d.active === false ? 'inventory.archived' : 'inventory.updated', {
      id: cur.id, sku: next.sku,
      before: Object.fromEntries(Object.keys(d).filter(k => k !== 'updated_at').map(k => [k, cur[k]])),
      after: Object.fromEntries(Object.keys(d).filter(k => k !== 'updated_at').map(k => [k, next[k]])),
    }, at),
  ]);
  return c.json({ item: await db.first(`SELECT ${ITEM_COLS} FROM inventory_items WHERE id = ?`, [cur.id]) });
});

/** Permanent delete is only allowed for archived items; archiving is the normal, reversible path. */
inventoryRoutes.delete('/inventory/:id', async (c) => {
  const s = requirePermission(c, 'inventory_edit');
  const db = c.get('db');
  const cur = await db.first<{ id: string; sku: string; active: number }>(
    'SELECT id, sku, active FROM inventory_items WHERE id = ? AND pharmacy_id = ?',
    [c.req.param('id'), s.pharmacyId],
  );
  if (!cur) throw notFound('Item');
  if (cur.active) throw new ApiError(400, 'archive_first', 'Archive the item before deleting it permanently');
  const at = nowIso(c.get('now')());
  await db.batch([
    { sql: 'DELETE FROM inventory_items WHERE id = ? AND pharmacy_id = ?', params: [cur.id, s.pharmacyId] },
    { sql: 'UPDATE pharmacies SET draft_revision = draft_revision + 1, updated_at = ? WHERE id = ?', params: [at, s.pharmacyId] },
    activityStmt(s.pharmacyId, s.userId, 'inventory.deleted', { sku: cur.sku }, at),
  ]);
  return c.json({ ok: true });
});

const bulkSchema = z
  .object({ ids: z.array(z.string().max(64)).min(1).max(200), action: z.enum(['archive', 'restore', 'mark_out_of_stock']) })
  .strict();
inventoryRoutes.post('/inventory/bulk', async (c) => {
  const s = requirePermission(c, 'inventory_edit');
  const parsed = bulkSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const { ids, action } = parsed.data;
  const at = nowIso(c.get('now')());
  const db = c.get('db');
  const idList=JSON.stringify(ids);
  const before = await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM inventory_items WHERE pharmacy_id = ? AND id IN (SELECT value FROM json_each(?))`, [s.pharmacyId, idList]);
  await db.batch([
    action === 'mark_out_of_stock'
      ? {
          sql: `UPDATE inventory_items SET quantity = 0, availability = 'out_of_stock', updated_at = ? WHERE pharmacy_id = ? AND id IN (SELECT value FROM json_each(?))`,
          params: [at, s.pharmacyId, idList],
        }
      : {
          sql: `UPDATE inventory_items SET active = ?, updated_at = ? WHERE pharmacy_id = ? AND id IN (SELECT value FROM json_each(?))`,
          params: [action === 'archive' ? 0 : 1, at, s.pharmacyId, idList],
        },
    { sql: 'UPDATE pharmacies SET draft_revision = draft_revision + 1, updated_at = ? WHERE id = ?', params: [at, s.pharmacyId] },
    activityStmt(s.pharmacyId, s.userId, `inventory.bulk_${action}`, { count: before?.n ?? 0 }, at),
  ]);
  return c.json({ ok: true, affected: before?.n ?? 0 });
});

// ---- Draft & publication ----
inventoryRoutes.get('/draft', async (c) => {
  const s = c.get('session')!;
  const db = c.get('db');
  const p = await getPharmacyById(db, s.pharmacyId);
  const diff = await draftDiff(db, s.pharmacyId, p.current_publication_id);
  const activeCount = (await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM inventory_items WHERE pharmacy_id = ? AND active = 1', [s.pharmacyId]))?.n ?? 0;
  const rule=await policy(db,s.pharmacyId);
  const disclosureTools = s.role!=='staff' && rule?.require_prices && rule.plan_id==='enterprise';
  const prices = disclosureTools ? await db.all(
    'SELECT i.sku,i.name,i.pack,i.strength,i.manufacturer,d.ptr,d.ptc,d.basis,d.effective,old.ptr oldPtr,old.ptc oldPtc FROM inventory_items i LEFT JOIN disclosure_drafts d ON d.pharmacy_id=i.pharmacy_id AND d.sku=i.sku LEFT JOIN disclosure_snapshots old ON old.publication_id=? AND old.sku=i.sku WHERE i.pharmacy_id=? AND i.active=1 ORDER BY i.name',
    [p.current_publication_id,s.pharmacyId]) : undefined;
  const websitePreview=s.role==='staff'?null:await db.first<{profile:string;licences:string;pharmacists:string}>('SELECT profile,licences,pharmacists FROM site_drafts WHERE pharmacy_id=?',[s.pharmacyId]);
  return c.json({ websitePreview:websitePreview?{
    profile:JSON.parse(websitePreview.profile),licences:JSON.parse(websitePreview.licences),pharmacists:JSON.parse(websitePreview.pharmacists)
  }:null, prices, draftRevision: p.draft_revision, currentPublicationId: p.current_publication_id, activeCount, ...diff });
});

const publishSchema = z
  .object({
    expectedRevision: z.number().int().min(0),
    expectedPublicationId: z.string().max(64).nullable(),
    note: z.string().trim().max(200).optional().nullable(),
    confirm: z.literal(true),
    allowEmpty: z.boolean().optional(),
  })
  .strict();
inventoryRoutes.post('/publications', async (c) => {
  const s = requirePermission(c, 'publish');
  const parsed = publishSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const db = c.get('db');
  const count = (await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM inventory_items WHERE pharmacy_id = ? AND active = 1', [s.pharmacyId]))?.n ?? 0;
  if (count === 0 && !parsed.data.allowEmpty)
    throw new ApiError(400, 'empty_publication', 'The draft has no active items. Publishing would show an empty stock list.');
  const id = await publishDraft(db, {
    pharmacyId: s.pharmacyId,
    userId: s.userId,
    expectedRevision: parsed.data.expectedRevision,
    expectedPublicationId: parsed.data.expectedPublicationId,
    note: parsed.data.note || null,
    at: nowIso(c.get('now')()),
  });
  const pub = await db.first('SELECT id, version_no, action, item_count, created_at FROM inventory_publications WHERE id = ?', [id]);
  return c.json({ publication: pub }, 201);
});

inventoryRoutes.get('/publications', async (c) => {
  const s = c.get('session')!;
  const db = c.get('db');
  const p = await getPharmacyById(db, s.pharmacyId);
  const rows = await db.all(
    `SELECT pub.id, pub.version_no, pub.action, pub.restored_from_id, pub.item_count, pub.note, pub.created_at,
            u.display_name AS created_by_name
       FROM inventory_publications pub LEFT JOIN users u ON u.id = pub.created_by
      WHERE pub.pharmacy_id = ? ORDER BY pub.version_no DESC LIMIT 100`,
    [s.pharmacyId],
  );
  return c.json({ currentPublicationId: p.current_publication_id, publications: rows });
});

const restoreSchema = z.object({ expectedPublicationId: z.string().max(64).nullable(), confirm: z.literal(true) }).strict();
inventoryRoutes.post('/publications/:id/restore', async (c) => {
  const s = requirePermission(c, 'publish');
  const parsed = restoreSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const id = await restorePublication(c.get('db'), {
    pharmacyId: s.pharmacyId,
    userId: s.userId,
    sourceId: c.req.param('id'),
    expectedPublicationId: parsed.data.expectedPublicationId,
    at: nowIso(c.get('now')()),
  });
  return c.json({ publicationId: id }, 201);
});

// ---- Import ----
inventoryRoutes.post('/import/preview', async (c) => {
  const s = requirePermission(c, 'import');
  const db = c.get('db');
  const now = c.get('now')();
  if ((await hit(db, `import:${s.pharmacyId}`, 3600, now)) > 60)
    throw new ApiError(429, 'too_many_imports', 'Too many uploads this hour. Try again later.');
  const len = Number(c.req.header('content-length') ?? '0');
  if (len > IMPORT_LIMITS.maxFileBytes + 64 * 1024) throw new ApiError(413, 'file_too_large', 'Files must be 5 MB or smaller');
  const form = await c.req.formData().catch(() => null);
  if (!form) throw new ApiError(400, 'invalid_upload', 'Expected a file upload');
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new ApiError(400, 'invalid_upload', 'Choose a file to upload');
  const sheetName = (form.get('sheet') as string | null) || null;
  let mapping: Mapping | null = null;
  const rawMapping = form.get('mapping');
  if (typeof rawMapping === 'string' && rawMapping) {
    const m = z
      .partialRecord(z.enum(FIELDS), z.string().max(200).nullable())
      .safeParse(JSON.parse(rawMapping.length < 5000 ? rawMapping : '{}'));
    if (!m.success) throw zodToApiError(m.error);
    mapping = m.data;
  }
  const fileName = (file as File).name.replace(/[\\/]/g, '_').slice(0, 200) || 'upload';
  const bytes = new Uint8Array(await (file as File).arrayBuffer());
  const result = await createPreview(db, { pharmacyId: s.pharmacyId, userId: s.userId, fileName, bytes, sheetName, mapping, now });
  return c.json(result);
});

const confirmSchema = z.object({ mode: z.enum(['add', 'merge', 'replace']), confirmReplace: z.boolean().optional() }).strict();
inventoryRoutes.post('/import/:id/confirm', async (c) => {
  const s = requirePermission(c, 'import');
  const parsed = confirmSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const db = c.get('db');
  const p = await getPharmacyById(db, s.pharmacyId);
  const result = await confirmImport(db, {
    pharmacyId: s.pharmacyId,
    userId: s.userId,
    importId: c.req.param('id'),
    mode: parsed.data.mode,
    confirmReplace: !!parsed.data.confirmReplace,
    threshold: p.low_stock_threshold,
    now: c.get('now')(),
  });
  return c.json(result);
});

inventoryRoutes.post('/import/:id/cancel', async (c) => {
  const s = requirePermission(c, 'import');
  const db = c.get('db');
  const r = await db.run(`UPDATE inventory_imports SET status = 'cancelled' WHERE id = ? AND pharmacy_id = ? AND status = 'previewed'`, [
    c.req.param('id'),
    s.pharmacyId,
  ]);
  if (!r.changes) throw notFound('Import preview');
  await db.run('DELETE FROM import_rows WHERE import_id = ?', [c.req.param('id')]);
  return c.json({ ok: true });
});

inventoryRoutes.get('/imports', async (c) => {
  const s = c.get('session')!;
  const rows = await c.get('db').all<Record<string, unknown> & { counts_json: string }>(
    `SELECT i.id, i.file_name, i.file_type, i.sheet_name, i.mode, i.status, i.counts_json, i.created_at, i.confirmed_at, i.failure_reason,
            u.display_name AS user_name
       FROM inventory_imports i LEFT JOIN users u ON u.id = i.user_id
      WHERE i.pharmacy_id = ? ORDER BY i.created_at DESC LIMIT 100`,
    [s.pharmacyId],
  );
  return c.json({ imports: rows.map(({ counts_json, ...r }) => ({ ...r, counts: JSON.parse(counts_json || '{}') })) });
});

// Saved column mappings for repeated uploads from the same billing software.
const mappingSchema = z.object({ name: z.string().trim().min(1).max(60), mapping: z.partialRecord(z.enum(FIELDS), z.string().max(200).nullable()) }).strict();
inventoryRoutes.get('/import/mappings', async (c) => {
  const s = c.get('session')!;
  if ((await policy(c.get('db'),s.pharmacyId))?.plan_id==='basic') return c.json({mappings:[],fixed:true});
  const rows = await c.get('db').all<{ id: string; name: string; mapping_json: string }>(
    'SELECT id, name, mapping_json FROM mapping_profiles WHERE pharmacy_id = ? ORDER BY name',
    [s.pharmacyId],
  );
  return c.json({ mappings: rows.map((r) => ({ id: r.id, name: r.name, mapping: JSON.parse(r.mapping_json) })) });
});
inventoryRoutes.post('/import/mappings', async (c) => {
  const s = requirePermission(c, 'import');
  await requireMapping(c.get('db'),s.pharmacyId);
  const parsed = mappingSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const at = nowIso(c.get('now')());
  await c.get('db').run(
    `INSERT INTO mapping_profiles (id, pharmacy_id, name, mapping_json, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(pharmacy_id, name) DO UPDATE SET mapping_json = excluded.mapping_json`,
    [newId(), s.pharmacyId, parsed.data.name, JSON.stringify(parsed.data.mapping), at],
  );
  return c.json({ ok: true }, 201);
});
inventoryRoutes.delete('/import/mappings/:id', async (c) => {
  const s = requirePermission(c, 'import');
  await requireMapping(c.get('db'),s.pharmacyId);
  const r = await c.get('db').run('DELETE FROM mapping_profiles WHERE id = ? AND pharmacy_id = ?', [c.req.param('id'), s.pharmacyId]);
  if (!r.changes) throw notFound('Mapping');
  return c.json({ ok: true });
});

// Prices belong to one store/counter, independently of MRP and private sales data.
inventoryRoutes.put('/disclosure-price',async c=>{
  const s=requirePermission(c,'publish');
  const db=c.get('db');
  const rule=await policy(db,s.pharmacyId);
  if(s.role==='staff'||!rule?.require_prices||rule.plan_id!=='enterprise') throw new ApiError(403,'forbidden','Disclosure tools unavailable');
  const input=z.object({sku:z.string().min(1).max(64),ptr:z.int().min(0).max(1000000000),ptc:z.int().min(0).max(1000000000),
    basis:z.enum(['unit','pack']),effective:z.iso.date(),revision:z.int().nonnegative()}).strict().safeParse(await c.req.json().catch(()=>null));
  if(!input.success) throw zodToApiError(input.error);
  const v=input.data;
  const item=await db.first<{pack:string|null}>('SELECT pack FROM inventory_items WHERE pharmacy_id=? AND sku=? AND active=1',[s.pharmacyId,v.sku]);
  if(!item) throw notFound('Item');
  if(v.basis==='pack'&&!item.pack) throw new ApiError(400,'pack_required','Enter pack size first');
  try {
    await db.batch([
      {sql:'UPDATE pharmacies SET draft_revision=draft_revision+1,publish_guard=CASE WHEN draft_revision=? THEN 0 ELSE 1 END WHERE id=?',params:[v.revision,s.pharmacyId]},
      {sql:'INSERT OR REPLACE INTO disclosure_drafts VALUES (?,?,?,?,?,?)',params:[s.pharmacyId,v.sku,v.ptr,v.ptc,v.basis,v.effective]},
      activityStmt(s.pharmacyId,s.userId,'disclosure.draft',{sku:v.sku},nowIso(c.get('now')()))
    ]);
  }catch(e){if(String(e).includes('CHECK constraint'))throw new ApiError(409,'stale','Refresh the draft');throw e;}
  return c.json({ok:true});
});

inventoryRoutes.post('/review',async c=>{
  const s=requirePermission(c,'publish');
  const db=c.get('db');
  const p=await getPharmacyById(db,s.pharmacyId);
  const body=z.object({publication:z.string(),revision:z.int(),confirm:z.literal(true)}).strict().safeParse(await c.req.json().catch(()=>null));
  if(!body.success || !p.current_publication_id || body.data.publication!==p.current_publication_id || body.data.revision!==p.draft_revision ||
     (await draftDiff(db,s.pharmacyId,p.current_publication_id)).hasChanges)
    throw new ApiError(409,'review_conflict','Refresh and review your changes before confirming.');
  const at=nowIso(c.get('now')());
  const result=await db.run('INSERT INTO stock_reviews SELECT id,current_publication_id,?,? FROM pharmacies WHERE id=? AND current_publication_id=? AND draft_revision=?',
    [at,s.userId,s.pharmacyId,p.current_publication_id,p.draft_revision]);
  if(!result.changes) throw new ApiError(409,'stale','Refresh this page.');
  return c.json({reviewedAt:at});
});
