import type { Db, Stmt } from '../lib/db.ts';
import { chunkedInsert } from '../lib/db.ts';
import { ApiError } from '../lib/http.ts';
import { newId, sha256Hex } from '../lib/crypto.ts';
import { addMinutes, nowIso } from '../lib/time.ts';
import {
  autoMapping,
  detectFileType,
  FIELDS,
  IMPORT_LIMITS,
  parseCsv,
  parseXlsx,
  validateRows,
  type Mapping,
  type NormalisedRow,
  type ParsedSheet,
} from './import-parse.ts';
import { availabilitySql, SEARCH_TEXT_SQL } from './inventory.ts';
import { activityStmt } from './activity.ts';

import { policy } from './policy.ts';
const basicHeaders = ['Medicine Name','Generic Name','Strength','Pack Size','Manufacturer','SKU','Quantity','MRP'];
export const PREVIEW_TTL_MINUTES = 30;
export type ImportMode = 'add' | 'merge' | 'replace';

export function parseUpload(fileName: string, bytes: Uint8Array): { type: 'csv' | 'xlsx'; sheets: ParsedSheet[] } {
  const type = detectFileType(fileName);
  if (bytes.byteLength === 0) throw new ApiError(400, 'empty_file', 'The file is empty');
  if (bytes.byteLength > IMPORT_LIMITS.maxFileBytes) throw new ApiError(413, 'file_too_large', 'Files must be 5 MB or smaller');
  const sheets = type === 'csv' ? parseCsv(bytes) : parseXlsx(bytes);
  return { type, sheets };
}

type CompareField = 'name' | 'composition' | 'strength' | 'pack' | 'form' | 'manufacturer' | 'quantity' | 'mrp_paise';
const FIELD_TO_COL: Record<string, CompareField> = {
  name: 'name',
  composition: 'composition',
  strength: 'strength',
  pack: 'pack',
  form: 'form',
  manufacturer: 'manufacturer',
  quantity: 'quantity',
  mrp: 'mrp_paise',
};

export async function createPreview(
  db: Db,
  opts: {
    pharmacyId: string;
    userId: string;
    fileName: string;
    bytes: Uint8Array;
    sheetName?: string | null;
    mapping?: Mapping | null;
    now: Date;
  },
) {
  const { type, sheets } = parseUpload(opts.fileName, opts.bytes);
  const usable = sheets.filter((s) => s.headers.length > 0);
  if (usable.length === 0) throw new ApiError(400, 'no_data', 'No header row or data was found in the file');
  const sheet = opts.sheetName ? usable.find((s) => s.name === opts.sheetName) : usable[0];
  if (!sheet) throw new ApiError(400, 'sheet_not_found', 'Selected worksheet was not found');
  if ((await policy(db,opts.pharmacyId))?.plan_id==='basic' &&
      (opts.mapping || JSON.stringify(sheet.headers)!==JSON.stringify(basicHeaders))) {
    throw new ApiError(400,'template_only','Use the unmodified sample template headings for this store.');
  }
  const auto = autoMapping(sheet.headers);
  const mapping: Mapping = {};
  for (const f of FIELDS) {
    const supplied = opts.mapping && f in opts.mapping ? opts.mapping[f] : undefined;
    mapping[f] = supplied === undefined ? auto[f] ?? null : supplied || null;
  }
  const mappedHeaders = Object.values(mapping).filter(Boolean);
  if (new Set(mappedHeaders).size !== mappedHeaders.length) throw new ApiError(400, 'mapping_invalid', 'Each column can be mapped to one field only');

  const base = {
    fileName: opts.fileName,
    fileType: type,
    sheets: usable.map((s) => ({ name: s.name, rows: s.rows.length })),
    sheetName: sheet.name,
    headers: sheet.headers,
    mapping,
  };
  if (!mapping.name) return { ...base, needsMapping: true as const };

  const { valid, errors, duplicateRows } = await validateRows(sheet, mapping);
  const pharmacy = await db.first<{ draft_revision: number }>('SELECT draft_revision FROM pharmacies WHERE id = ?', [opts.pharmacyId]);
  const existing = await db.all<Record<string, unknown> & { sku: string; active: number }>(
    'SELECT sku, name, composition, strength, pack, form, manufacturer, quantity, mrp_paise, active FROM inventory_items WHERE pharmacy_id = ?',
    [opts.pharmacyId],
  );
  const bySku = new Map(existing.map((e) => [e.sku, e]));
  const mappedCols = FIELDS.filter((f) => mapping[f] && FIELD_TO_COL[f]).map((f) => FIELD_TO_COL[f]);
  let added = 0,
    updated = 0,
    unchanged = 0;
  const samples: { previousQuantity:number|null;status: string; row: NormalisedRow }[] = [];
  const fileSkus = new Set<string>();
  const key = (v:unknown) => String(v??'').normalize('NFKC').trim().toLowerCase();
  const identity = (v:{name:unknown;strength:unknown;pack:unknown})=>JSON.stringify([v.name,v.strength,v.pack].map(key));
  const index = new Map<string,typeof existing>();
  for(const e of existing){
    const id=identity({name:e.name,strength:e.strength,pack:e.pack});
    const group=index.get(id) ?? [];
    group.push(e);
    index.set(id,group);
  }
  for (const r of valid) {
    if (r.sku.startsWith('AUTO-') && !bySku.has(r.sku)) {
      const candidates=index.get(identity(r)) ?? [];
      const matches=candidates.filter(e=>(!r.manufacturer || key(e.manufacturer)===key(r.manufacturer)) && (!r.form || key(e.form)===key(r.form)));
      if (matches.length>1 || (candidates.length && !r.manufacturer && !matches.length))
        throw new ApiError(409,'ambiguous_match','Provide the existing SKU for row '+r.rowNumber+' to distinguish products.');
      if (matches.length===1) r.sku=matches[0].sku;
    }
    if (fileSkus.has(r.sku)) throw new ApiError(409,'duplicate_match','More than one row matches the same SKU. Check row '+r.rowNumber);
    fileSkus.add(r.sku);
    const e = bySku.get(r.sku);
    let status: string;
    if (!e) {
      added++;
      status = 'new';
    } else if (!e.active || mappedCols.some((col) => (r as unknown as Record<string, unknown>)[col] !== e[col])) {
      updated++;
      status = 'updated';
    } else {
      unchanged++;
      status = 'unchanged';
    }
    if (samples.length < 100) samples.push({ previousQuantity:typeof e?.quantity==="number"?e.quantity:null,status, row: r });
  }
  const missing = existing.filter((e) => e.active && !fileSkus.has(e.sku));
  const counts = {
    totalRows: sheet.rows.length,
    valid: valid.length,
    new: added,
    updated,
    unchanged,
    invalidRows: new Set(errors.map((e) => e.rowNumber)).size,
    duplicateRows,
    missingFromFile: missing.length,
  };

  const importId = newId();
  const at = nowIso(opts.now);
  const stmts: Stmt[] = [
    // Expire stale previews of this store and free their staging rows.
    {
      sql: `UPDATE inventory_imports SET status = 'expired' WHERE pharmacy_id = ? AND status = 'previewed' AND expires_at <= ?`,
      params: [opts.pharmacyId, at],
    },
    {
      sql: `DELETE FROM import_rows WHERE import_id IN (SELECT id FROM inventory_imports WHERE pharmacy_id = ? AND status <> 'previewed')`,
      params: [opts.pharmacyId],
    },
    {
      sql: `INSERT INTO inventory_imports (id, pharmacy_id, user_id, file_name, file_sha256, file_type, sheet_name, mapping_json, status, base_revision, counts_json, created_at, expires_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'previewed', ?, ?, ?, ?)`,
      params: [
        importId,
        opts.pharmacyId,
        opts.userId,
        opts.fileName.slice(0, 200),
        await sha256Hex(opts.bytes),
        type,
        sheet.name,
        JSON.stringify(mapping),
        pharmacy?.draft_revision ?? 0,
        JSON.stringify(counts),
        at,
        nowIso(addMinutes(opts.now, PREVIEW_TTL_MINUTES)),
      ],
    },
    ...chunkedInsert(
      'import_rows',
      ['import_id', 'row_number', 'sku', 'name', 'composition', 'strength', 'pack', 'form', 'manufacturer', 'quantity', 'mrp_paise'],
      valid.map((r) => [importId, r.rowNumber, r.sku, r.name, r.composition, r.strength, r.pack, r.form, r.manufacturer, r.quantity, r.mrp_paise]),
    ),
    ...chunkedInsert(
      'import_errors',
      ['import_id', 'row_number', 'field', 'code', 'message'],
      errors.map((e) => [importId, e.rowNumber, e.field, e.code, e.message.slice(0, 300)]),
    ),
    activityStmt(opts.pharmacyId, opts.userId, 'import.previewed', { importId, fileName: opts.fileName, counts }, at),
  ];
  await db.batch(stmts);
  return {
    ...base,
    needsMapping: false as const,
    importId,
    expiresInMinutes: PREVIEW_TTL_MINUTES,
    counts,
    samples,
    missingSample: missing.slice(0, 50).map((m) => ({ sku: m.sku, name: m.name, strength: m.strength })),
    errors: errors.slice(0, 200),
  };
}

export async function confirmImport(
  db: Db,
  opts: { pharmacyId: string; userId: string; importId: string; mode: ImportMode; confirmReplace: boolean; threshold: number; now: Date },
) {
  const at = nowIso(opts.now);
  const imp = await db.first<{
    id: string;
    user_id: string;
    status: string;
    base_revision: number;
    expires_at: string;
    mapping_json: string;
    counts_json: string;
    file_name: string;
  }>(
    'SELECT id, user_id, status, base_revision, expires_at, mapping_json, counts_json, file_name FROM inventory_imports WHERE id = ? AND pharmacy_id = ?',
    [opts.importId, opts.pharmacyId],
  );
  // Same 404 for other stores' imports: no cross-store existence oracle.
  if (!imp) throw new ApiError(404, 'not_found', 'Import preview not found');
  if (imp.user_id !== opts.userId) throw new ApiError(403, 'forbidden', 'Only the person who uploaded this file can confirm it');
  if (imp.status !== 'previewed') throw new ApiError(409, 'import_not_pending', `This import is already ${imp.status}`);
  if (imp.expires_at <= at) {
    await db.run(`UPDATE inventory_imports SET status = 'expired' WHERE id = ?`, [imp.id]);
    throw new ApiError(410, 'preview_expired', 'This preview expired. Upload the file again.');
  }
  const counts=JSON.parse(imp.counts_json);
  if(!counts.valid || counts.invalidRows || counts.duplicateRows)throw new ApiError(400,'invalid_rows','Correct all invalid and duplicate rows and upload the file again.');
  if (opts.mode === 'replace' && !opts.confirmReplace)
    throw new ApiError(400, 'replace_confirmation_required', 'Replace mode archives items missing from the file; confirm explicitly.');

  const mapping = JSON.parse(imp.mapping_json) as Mapping;
  const setCols = FIELDS.filter((f) => mapping[f] && f !== 'sku').map((f) => FIELD_TO_COL[f]);
  const qtyMapped = !!mapping.quantity;
  const P = opts.pharmacyId;
  const stmts: Stmt[] = [
    // Stale guard: the draft must not have changed since the preview was computed.
    { sql: 'UPDATE pharmacies SET publish_guard = CASE WHEN draft_revision = ? THEN 0 ELSE 1 END WHERE id = ?', params: [imp.base_revision, P] },
    {
      sql: `INSERT INTO inventory_items (id, pharmacy_id, sku, name, composition, strength, pack, form, manufacturer, quantity, availability, mrp_paise, active, search_text, created_at, updated_at)
            SELECT lower(hex(randomblob(16))), ?, r.sku, r.name, r.composition, r.strength, r.pack, r.form, r.manufacturer, r.quantity, 'unknown', r.mrp_paise, 1, '', ?, ?
              FROM import_rows r
             WHERE r.import_id = ? AND NOT EXISTS (SELECT 1 FROM inventory_items i WHERE i.pharmacy_id = ? AND i.sku = r.sku)`,
      params: [P, at, at, imp.id, P],
    },
  ];
  if (opts.mode !== 'add') {
    const sets = setCols.map((c) => `${c} = r.${c}`).concat(['active = 1', 'updated_at = ?']).join(', ');
    stmts.push({
      sql: `UPDATE inventory_items SET ${sets}
              FROM import_rows r
             WHERE r.import_id = ? AND inventory_items.pharmacy_id = ? AND inventory_items.sku = r.sku`,
      params: [at, imp.id, P],
    });
  }
  if (opts.mode === 'replace') {
    stmts.push({
      sql: `UPDATE inventory_items SET active = 0, updated_at = ?
             WHERE pharmacy_id = ? AND active = 1 AND sku NOT IN (SELECT sku FROM import_rows WHERE import_id = ?)`,
      params: [at, P, imp.id],
    });
  }
  // Recompute derived fields for affected rows with the same rules as manual edits.
  stmts.push({
    sql: `UPDATE inventory_items SET search_text = ${SEARCH_TEXT_SQL},
            availability = ${qtyMapped ? availabilitySql() : `CASE WHEN quantity IS NULL THEN availability ELSE ${availabilitySql()} END`}
          WHERE pharmacy_id = ? AND sku IN (SELECT sku FROM import_rows WHERE import_id = ?)`,
    params: qtyMapped ? [opts.threshold, P, imp.id] : [opts.threshold, P, imp.id],
  });
  stmts.push(
    { sql: 'UPDATE pharmacies SET draft_revision = draft_revision + 1, updated_at = ? WHERE id = ?', params: [at, P] },
    {
      sql: `UPDATE inventory_imports SET status = 'confirmed', mode = ?, confirmed_at = ? WHERE id = ?`,
      params: [opts.mode, at, imp.id],
    },
    { sql: 'DELETE FROM import_rows WHERE import_id = ?', params: [imp.id] },
    activityStmt(P, opts.userId, 'import.confirmed', { importId: imp.id, fileName: imp.file_name, mode: opts.mode, counts: JSON.parse(imp.counts_json) }, at),
  );
  try {
    await db.batch(stmts);
  } catch (e) {
    if (/CHECK constraint failed/i.test(String((e as Error).message))) {
      await db.run(`UPDATE inventory_imports SET status = 'failed', failure_reason = 'stale' WHERE id = ?`, [imp.id]);
      throw new ApiError(409, 'stale_import', 'Inventory changed after this preview. Upload the file again to get a fresh preview.');
    }
    await db.run(`UPDATE inventory_imports SET status = 'failed', failure_reason = 'error' WHERE id = ?`, [imp.id]).catch(() => undefined);
    throw e;
  }
  return { ok: true, mode: opts.mode, counts: JSON.parse(imp.counts_json) };
}
