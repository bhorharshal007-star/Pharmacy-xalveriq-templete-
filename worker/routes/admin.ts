import { Hono } from 'hono';
import type { AppEnv } from '../types.ts';
import { ApiError } from '../lib/http.ts';
import { draftDiff } from '../services/publish.ts';

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.get('/overview', async c => {
  const s = c.get('session');
  if (!s || s.role !== 'admin') throw new ApiError(403,'forbidden','Platform administrator access required');
  const db = c.get('db');
  const assigned = await db.all<{
    id:string;slug:string;businessName:string;kind:string|null;plan:string|null;
    draftRevision:number;publicationId:string|null;publishedAt:string|null;publishedCount:number|null;
  }>(`SELECT p.id,p.slug,pr.business_name AS businessName,pol.kind,pol.plan_id AS plan,
            p.draft_revision AS draftRevision,p.current_publication_id AS publicationId,
            pub.created_at AS publishedAt,pub.item_count AS publishedCount
       FROM memberships m JOIN pharmacies p ON p.id=m.pharmacy_id
       JOIN profiles pr ON pr.pharmacy_id=p.id
       LEFT JOIN store_policy pol ON pol.pharmacy_id=p.id
       LEFT JOIN inventory_publications pub ON pub.id=p.current_publication_id
      WHERE m.user_id=? AND m.role='owner' AND p.status='active'
      ORDER BY pr.business_name`,[s.userId]);
  const stores = await Promise.all(assigned.map(async store => {
    const counts = await db.first<{total:number;available:number;lowStock:number;outOfStock:number}>(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN active=1 AND availability='in_stock' THEN 1 ELSE 0 END),0) AS available,
              COALESCE(SUM(CASE WHEN active=1 AND availability='low_stock' THEN 1 ELSE 0 END),0) AS lowStock,
              COALESCE(SUM(CASE WHEN active=1 AND availability='out_of_stock' THEN 1 ELSE 0 END),0) AS outOfStock
         FROM inventory_items WHERE pharmacy_id=? AND active=1`,[store.id]);
    const diff = await draftDiff(db,store.id,store.publicationId,0);
    return {
      slug:store.slug,businessName:store.businessName,kind:store.kind,plan:store.plan,
      counts:counts??{total:0,available:0,lowStock:0,outOfStock:0},
      pending:diff.counts,
      hasPendingChanges:diff.hasChanges,
      publication:store.publicationId?{publishedAt:store.publishedAt,itemCount:store.publishedCount}:null,
    };
  }));
  return c.json({stores,currentStore:s.slug});
});
