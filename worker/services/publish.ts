import { verifyPrices } from './policy.ts';
import type { Db, Stmt } from '../lib/db.ts';
import { ApiError } from '../lib/http.ts';
import { newId } from '../lib/crypto.ts';
import { activityStmt } from './activity.ts';

const COMPARE = ['generic_name','category','name', 'composition', 'strength', 'pack', 'form', 'manufacturer', 'availability', 'selling_paise', 'mrp_paise'] as const;

/** Difference between the private working inventory (draft) and the currently published snapshot. */
export async function draftDiff(db: Db, pharmacyId: string, publicationId: string | null, sampleLimit = 50) {
  const pub = publicationId ?? '';
  const changedCond = COMPARE.map((f) => `i.${f} IS NOT p.${f}`).join(' OR ');
  const added = await db.all<{ sku: string; name: string; strength: string | null }>(
    `SELECT i.sku, i.name, i.strength FROM inventory_items i
      WHERE i.pharmacy_id = ? AND i.active = 1
        AND NOT EXISTS (SELECT 1 FROM published_inventory_items p WHERE p.publication_id = ? AND p.sku = i.sku)
      ORDER BY i.name`,
    [pharmacyId, pub],
  );
  const removed = await db.all<{ sku: string; name: string; strength: string | null }>(
    `SELECT p.sku, p.name, p.strength FROM published_inventory_items p
      WHERE p.publication_id = ? AND p.pharmacy_id = ?
        AND NOT EXISTS (SELECT 1 FROM inventory_items i WHERE i.pharmacy_id = ? AND i.active = 1 AND i.sku = p.sku)
      ORDER BY p.name`,
    [pub, pharmacyId, pharmacyId],
  );
  const changed = await db.all<Record<string, unknown>>(
    `SELECT i.sku, i.name, i.strength, p.availability AS old_availability, i.availability AS new_availability,
            p.mrp_paise AS old_mrp_paise, i.mrp_paise AS new_mrp_paise,
            p.composition old_composition,i.composition new_composition,p.manufacturer old_manufacturer,i.manufacturer new_manufacturer,
            p.selling_paise old_price,i.selling_paise new_price
       FROM inventory_items i JOIN published_inventory_items p ON p.publication_id = ? AND p.sku = i.sku
      WHERE i.pharmacy_id = ? AND i.active = 1 AND (${changedCond})
      ORDER BY i.name`,
    [pub, pharmacyId],
  );
  const priceChanges=await db.first<{n:number}>(`SELECT count(*) n FROM disclosure_drafts d
    JOIN inventory_items i ON i.sku=d.sku AND i.pharmacy_id=d.pharmacy_id AND i.active=1
    JOIN store_policy r ON r.pharmacy_id=i.pharmacy_id AND r.require_prices=1
    LEFT JOIN disclosure_snapshots s ON s.publication_id=? AND d.sku=s.sku
    WHERE d.pharmacy_id=? AND (d.ptr IS NOT s.ptr OR d.ptc IS NOT s.ptc OR d.basis IS NOT s.basis OR d.effective IS NOT s.effective)`,[pub,pharmacyId]);
  const site = await db.first<Record<string,string>>(
    'SELECT d.*,s.profile old_profile,s.licences old_licences,s.pharmacists old_pharmacists,s.show_prices old_show_prices FROM site_drafts d LEFT JOIN site_versions s ON s.publication_id=? AND s.pharmacy_id=d.pharmacy_id WHERE d.pharmacy_id=?',[pub,pharmacyId]);
  const website:string[] = [];
  if(site){
    const before=JSON.parse(site.old_profile||'{}'), after=JSON.parse(site.profile);
    for(const key of Object.keys(after)) if(before[key]!==after[key]) website.push(key);
    for(const key of ['licences','pharmacists','show_prices']) if(site[key]!==site['old_'+key]) website.push(key);
  }
  return {
    website,
    counts: { added: added.length, removed: removed.length, changed: changed.length },
    hasChanges: website.length>0 || added.length + removed.length + changed.length + (priceChanges?.n ?? 0) > 0,
    added: added.slice(0, sampleLimit),
    removed: removed.slice(0, sampleLimit),
    changed: changed.slice(0, sampleLimit),
  };
}

/** Guard: sets publish_guard=1 (violating CHECK) when state moved on, which aborts the whole atomic batch. */
function guardStmt(pharmacyId: string, expectedRevision: number | null, expectedPublicationId: string | null): Stmt {
  return {
    sql: `UPDATE pharmacies SET publish_guard = CASE
            WHEN (? IS NULL OR draft_revision = ?) AND IFNULL(current_publication_id, '') = ? THEN 0 ELSE 1 END
          WHERE id = ?`,
    params: [expectedRevision, expectedRevision, expectedPublicationId ?? '', pharmacyId],
  };
}
function isGuardFailure(e: unknown): boolean {
  return /CHECK constraint failed/i.test(String((e as Error)?.message ?? e));
}

export async function publishDraft(
  db: Db,
  opts: { pharmacyId: string; userId: string | null; expectedRevision: number; expectedPublicationId: string | null; note: string | null; at: string },
): Promise<string> {
  const id = newId();
  const { pharmacyId, at } = opts;
  const scope = await verifyPrices(db, pharmacyId);
  try {
    await db.batch([
      guardStmt(pharmacyId, opts.expectedRevision, opts.expectedPublicationId),
      {
        sql: `INSERT INTO inventory_publications (id, pharmacy_id, version_no, action, draft_revision, item_count, note, created_by, created_at)
              SELECT ?, ?, COALESCE(MAX(version_no), 0) + 1, 'publish', ?,
                     (SELECT COUNT(*) FROM inventory_items WHERE pharmacy_id = ? AND active = 1), ?, ?, ?
                FROM inventory_publications WHERE pharmacy_id = ?`,
        params: [id, pharmacyId, opts.expectedRevision, pharmacyId, opts.note, opts.userId, at, pharmacyId],
      },
      {
        sql: `INSERT INTO published_inventory_items (publication_id, pharmacy_id, sku, generic_name, category, name, composition, strength, pack, form, manufacturer, availability, selling_paise, mrp_paise, search_text)
              SELECT ?, pharmacy_id, sku, generic_name, category, name, composition, strength, pack, form, manufacturer, availability, selling_paise, mrp_paise, search_text || ' ' || lower(coalesce(generic_name,''))
                FROM inventory_items WHERE pharmacy_id = ? AND active = 1`,
        params: [id, pharmacyId],
      },
      {sql:'INSERT INTO site_versions SELECT ?,d.* FROM site_drafts d WHERE pharmacy_id=?',params:[id,pharmacyId]},
      { sql: 'UPDATE pharmacies SET current_publication_id = ?, updated_at = ? WHERE id = ?', params: [id, at, pharmacyId] },
      ...(scope ? [{
        sql: 'INSERT INTO disclosure_snapshots SELECT ?,d.sku,d.ptr,d.ptc,d.basis,d.effective,? FROM disclosure_drafts d JOIN inventory_items i ON d.pharmacy_id=i.pharmacy_id AND d.sku=i.sku WHERE i.pharmacy_id=? AND i.active=1',
        params:[id,scope.counter,pharmacyId]
      }] : []),
      activityStmt(pharmacyId, opts.userId, 'inventory.published', { publicationId: id, note: opts.note }, at),
    ]);
  } catch (e) {
    if (isGuardFailure(e))
      throw new ApiError(409, 'stale_publish', 'The draft or public stock changed since you reviewed it. Review the changes again before publishing.');
    throw e;
  }
  return id;
}

export async function restorePublication(
  db: Db,
  opts: { pharmacyId: string; userId: string; sourceId: string; expectedPublicationId: string | null; at: string },
): Promise<string> {
  const src = await db.first<{ id: string; version_no: number; item_count: number }>(
    'SELECT id, version_no, item_count FROM inventory_publications WHERE id = ? AND pharmacy_id = ?',
    [opts.sourceId, opts.pharmacyId],
  );
  if (!src || !(await db.first('SELECT 1 FROM site_versions WHERE publication_id=? AND pharmacy_id=?',[src.id,opts.pharmacyId]))) throw new ApiError(404, 'not_found', 'Publication not found');
  if (src.id === opts.expectedPublicationId) throw new ApiError(400, 'already_current', 'This version is already public');
  const id = newId();
  const { pharmacyId, at } = opts;
  await verifyPrices(db, pharmacyId, src.id);
  try {
    await db.batch([
      guardStmt(pharmacyId, null, opts.expectedPublicationId),
      {
        sql: `INSERT INTO inventory_publications (id, pharmacy_id, version_no, action, restored_from_id, draft_revision, item_count, note, created_by, created_at)
              SELECT ?, ?, (SELECT COALESCE(MAX(version_no), 0) + 1 FROM inventory_publications WHERE pharmacy_id = ?), 'restore', ?,
                     draft_revision, ?, ?, ?, ? FROM pharmacies WHERE id = ?`,
        params: [id, pharmacyId, pharmacyId, src.id, src.item_count, `Restored version ${src.version_no}`, opts.userId, at, pharmacyId],
      },
      {
        sql: `INSERT INTO published_inventory_items (publication_id, pharmacy_id, sku, generic_name, category, name, composition, strength, pack, form, manufacturer, availability, selling_paise, mrp_paise, search_text)
              SELECT ?, pharmacy_id, sku, generic_name, category, name, composition, strength, pack, form, manufacturer, availability, selling_paise, mrp_paise, search_text
                FROM published_inventory_items WHERE publication_id = ? AND pharmacy_id = ?`,
        params: [id, src.id, pharmacyId],
      },
      {sql:'INSERT INTO site_versions SELECT ?,pharmacy_id,profile,licences,pharmacists,show_prices FROM site_versions WHERE publication_id=? AND pharmacy_id=?',params:[id,src.id,pharmacyId]},
      { sql: 'UPDATE pharmacies SET current_publication_id = ?, updated_at = ? WHERE id = ?', params: [id, at, pharmacyId] },
      {sql:'INSERT INTO disclosure_snapshots SELECT ?,sku,ptr,ptc,basis,effective,counter FROM disclosure_snapshots WHERE publication_id=?',params:[id,src.id]},
      activityStmt(pharmacyId, opts.userId, 'inventory.restored', { publicationId: id, restoredFrom: src.id, version: src.version_no }, at),
    ]);
  } catch (e) {
    if (isGuardFailure(e)) throw new ApiError(409, 'stale_publish', 'The public stock changed meanwhile. Reload and try again.');
    throw e;
  }
  return id;
}
