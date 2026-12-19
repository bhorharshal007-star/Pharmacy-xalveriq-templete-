
import type { Db } from '../lib/db.ts';
import { ApiError } from '../lib/http.ts';

export const planVersion = '2026-12-17.1';
export type Policy = {plan_id:'basic'|'professional'|'enterprise';kind:'retail'|'hospital';counter:string|null;require_prices:number;managed:number};
export const policy = (db:Db,id:string) => db.first<Policy>('SELECT * FROM store_policy WHERE pharmacy_id=?',[id]);
export async function lastReview(db:Db,id:string,pub:string|null){
  return (await db.first<{at:string|null}>('SELECT MAX(reviewed_at) at FROM stock_reviews WHERE pharmacy_id=? AND publication_id=?',[id,pub]))?.at ?? null;
}
export async function requireMapping(db:Db,id:string){
  if ((await policy(db,id))?.plan_id==='basic') throw new ApiError(403,'template_only','Use the fixed CSV or Excel template.');
}
export async function verifyPrices(db:Db,id:string,source?:string){
  const rule = await policy(db,id);
  if (!rule?.require_prices) return null;
  if (rule.plan_id!=='enterprise' || !rule.counter?.trim()) throw new ApiError(409,'review_scope','Review the disclosure tools and counter configuration before publishing.');
  const gaps = source
    ? await db.first('SELECT 1 FROM published_inventory_items i LEFT JOIN disclosure_snapshots d ON d.publication_id=i.publication_id AND d.sku=i.sku WHERE i.pharmacy_id=? AND i.publication_id=? AND (d.ptr IS NULL OR d.ptc IS NULL OR d.counter<>?) LIMIT 1',[id,source,rule.counter])
    : await db.first("SELECT 1 FROM inventory_items i LEFT JOIN disclosure_drafts d ON d.pharmacy_id=i.pharmacy_id AND d.sku=i.sku WHERE i.pharmacy_id=? AND i.active=1 AND (d.ptr IS NULL OR d.ptc IS NULL OR trim(d.effective)='' OR (d.basis='pack' AND coalesce(trim(i.pack),'')='')) LIMIT 1",[id]);
  if(gaps) throw new ApiError(409,'missing_disclosures','Review PTR, PTC, price basis, pack and effective date before publication.');
  return rule;
}
