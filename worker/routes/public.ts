import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types.ts';
import { ApiError, notFound, zodToApiError } from '../lib/http.ts';
import { getPharmacyBySlug, shapeProfile, type PharmacyRow } from '../services/pharmacy.ts';
import { lastReview, policy } from '../services/policy.ts';
import { asciiLower, AVAILABILITY } from '../services/inventory.ts';
import { blobToBytes, isPubliclyReferenced, mediaUrl } from '../services/media.ts';

export const publicRoutes = new Hono<AppEnv>();

const slugRe = /^[a-z0-9-]{3,48}$/;
const RESPONSE_VERSION = 'r5';

/** Resolves a public store. In preview mode only signed-in members of that store may view it (noindex is not access control). */
async function resolveStore(c: Context<AppEnv>): Promise<PharmacyRow> {
  const slug = c.req.param('slug') ?? '';
  if (!slugRe.test(slug)) throw notFound('Pharmacy');
  const p = await getPharmacyBySlug(c.get('db'), slug);
  if (!p) throw notFound('Pharmacy');
  if (c.get('config').mode === 'preview') {
    const s = c.get('session');
    if (!s || s.pharmacyId !== p.id) throw new ApiError(401, 'preview_login_required', 'This private preview requires sign-in');
  }
  return p;
}
/** Public data may be revalidated cheaply; the ETag changes with every publication/profile change. */
function cacheable(c: Context<AppEnv>, etag: string): boolean {
  // Bump RESPONSE_VERSION whenever a public response shape changes, so old cached bodies are not reused.
  const tag = `W/"${RESPONSE_VERSION}:${etag}"`;
  c.header('ETag', tag);
  c.header('Cache-Control', c.get('config').mode === 'preview' ? 'private, no-store' : 'public, max-age=0, must-revalidate');
  return c.req.header('if-none-match') === tag;
}

publicRoutes.get('/config', (c) => {
  const cfg = c.get('config');
  return c.json({ mode: cfg.mode, defaultStoreSlug: cfg.defaultStoreSlug, publicBaseUrl: cfg.publicBaseUrl });
});

publicRoutes.get('/pharmacy/:slug', async (c) => {
  const p = await resolveStore(c);
  const db = c.get('db');
  const pub=await db.first<{profile:string;id:string;version_no:number;created_at:string;item_count:number}>(
    'SELECT v.profile,b.id,b.version_no,b.created_at,b.item_count FROM site_versions v JOIN inventory_publications b ON b.id=v.publication_id WHERE v.pharmacy_id=? AND v.publication_id=?',[p.id,p.current_publication_id]);
  if(!pub) throw notFound('Publication');
  const profile=JSON.parse(pub.profile);
  profile.updated_at=pub.created_at;
  const rule = await policy(db,p.id);
  const reviewedAt = await lastReview(db,p.id,pub?.id ?? null);
  const interval = await db.first<{interval_days:number}>('SELECT interval_days FROM reminder_settings WHERE pharmacy_id=?',[p.id]);
  const reviewDue = pub && interval ? new Date(Date.parse(reviewedAt ?? pub.created_at)+interval.interval_days*86400000).toISOString() : null;
  const counter = pub ? (await db.first<{counter:string}>('SELECT counter FROM disclosure_snapshots WHERE publication_id=? LIMIT 1',[pub.id]))?.counter ?? null : null;
  if (cacheable(c, [reviewDue,rule?.plan_id !== 'basic',p.id].join('-') + `:${profile.updated_at}:${pub?.id ?? 'none'}:${p.show_prices}`)) return c.body(null, 304);
  return c.json({
    reviewedAt, reviewDue, counter, bilingual: rule?.plan_id !== 'basic',
    sampleTypes: !!profile.is_demo && ['sample-hospital','sharma-medical-store-demo'].includes(p.slug) && !!(await getPharmacyBySlug(db,'sample-hospital')),
    ownerOrigin: c.get('config').mode==='production'?c.get('config').allowedOrigins[0]:null,
    slug: p.slug,
    profile: shapeProfile(profile, p.slug),
    showPrices: !!p.show_prices,
    publication: pub ? { version: pub.version_no, publishedAt: pub.created_at, itemCount: pub.item_count } : null,
  });
});

publicRoutes.get('/pharmacy/:slug/publication', async (c) => {
  if(c.get('config').mode==='preview') await resolveStore(c);
  const pub=await c.get('db').first<{version_no:number;created_at:string;item_count:number;reviewed:string|null;days:number}>(
    `SELECT b.version_no,b.created_at,b.item_count,
       (SELECT MAX(reviewed_at) FROM stock_reviews WHERE pharmacy_id=p.id AND publication_id=b.id) reviewed,
       r.interval_days days FROM pharmacies p JOIN inventory_publications b ON b.id=p.current_publication_id AND b.pharmacy_id=p.id
       LEFT JOIN reminder_settings r ON r.pharmacy_id=p.id WHERE p.slug=? AND p.status='active'`,[c.req.param('slug')]);
  if(!pub) throw notFound('Publication');
  c.header('Cache-Control','no-store');
  return c.json({publication:{version:pub.version_no,publishedAt:pub.created_at,itemCount:pub.item_count},reviewedAt:pub.reviewed,days:pub.days});
});

/** Owner-uploaded images, served only while referenced by public profile data. */
publicRoutes.get('/pharmacy/:slug/media/:id', async (c) => {
  const p = await resolveStore(c);
  const id = c.req.param('id');
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) throw notFound('Image');
  const db = c.get('db');
  if (!(await isPubliclyReferenced(db, p.id, id))) throw notFound('Image');
  const m = await db.first<{ mime: string; bytes: unknown; object_key:string|null;size:number }>('SELECT mime, bytes, object_key,size FROM media WHERE id = ? AND pharmacy_id = ?', [id, p.id]);
  if (!m) throw notFound('Image');
  const body=m.object_key?await (await c.env.MEDIA?.get(m.object_key))?.arrayBuffer():blobToBytes(m.bytes).slice().buffer;
  if(!body)throw notFound('Image');
  return new Response(body, {
    headers: {
      'Content-Type': m.mime,
      'Content-Length': String(m.size),
      'Content-Disposition': 'inline',
      'Cache-Control': c.get('config').mode === 'preview' ? 'private, no-store' : 'public, max-age=0, must-revalidate',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

publicRoutes.get('/pharmacy/:slug/disclosures', async (c) => {
  const p = await resolveStore(c);
  const db = c.get('db');
  const site=await db.first<{licences:string;pharmacists:string}>('SELECT licences,pharmacists FROM site_versions WHERE publication_id=? AND pharmacy_id=?',[p.current_publication_id,p.id]);
  if(!site) throw notFound('Publication');
  const pharmacists:Record<string,unknown>[]=JSON.parse(site.pharmacists);
  c.header('Cache-Control','no-store');
  return c.json({
    licences: JSON.parse(site.licences),
    pharmacists: pharmacists.map(({ photo_media_id, ...rest }) => ({ ...rest, photo_url: mediaUrl(p.slug, photo_media_id as string | null) })),
  });
});

const invQuery = z.object({
  q: z.string().max(80).optional(),
  availability: z.enum(AVAILABILITY).optional(),
  form: z.string().max(60).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(5).max(50).default(20),
  sort: z.enum(['name', 'name_desc', 'availability', 'mrp', 'mrp_desc']).default('name'),
});

// Sort keys map to fixed SQL fragments (never interpolate user input into ORDER BY).
const PUBLIC_SORT: Record<string, string> = {
  name: 'name COLLATE NOCASE, strength, pack',
  name_desc: 'name COLLATE NOCASE DESC, strength, pack',
  availability: "CASE availability WHEN 'in_stock' THEN 0 WHEN 'low_stock' THEN 1 WHEN 'unknown' THEN 2 ELSE 3 END, name COLLATE NOCASE",
  mrp: 'mrp_paise IS NULL, mrp_paise, name COLLATE NOCASE',
  mrp_desc: 'mrp_paise IS NULL, mrp_paise DESC, name COLLATE NOCASE',
};

export async function queryPublishedInventory(
  c: Context<AppEnv>,
  p: PharmacyRow,
  params: z.infer<typeof invQuery>,
) {
  const db = c.get('db');
  if (!p.current_publication_id) return { items: [], total: 0, page: 1, pageSize: params.pageSize, forms: [] as string[] };
  const where = ['pharmacy_id = ?', 'publication_id = ?'];
  const args: (string | number)[] = [p.id, p.current_publication_id];
  const raw = asciiLower((params.q ?? '').normalize('NFKC').trim());
  const q = raw.replace(/पैरासिटामोल|पेरासिटामोल/gu,'paracetamol')
    .replace(/(\d)(mcg|mg|ml|g|kg|iu)\b/g,'$1 $2').replace(/[\s,;:()/+\u2010-\u2015-]+/gu,' ').trim();
  if (raw && !q) where.push('0');
  if (q) {
    for (const term of new Set(q.split(' '))) {
      if (term === 'paracetamol' || term === 'para') {
        where.push("(instr(search_text, ?) > 0 OR instr(search_text,'पैरासिटामोल') > 0 OR instr(search_text,'पेरासिटामोल') > 0)");
      } else where.push('instr(search_text, ?) > 0');
      args.push(term);
    }
  }
  if (params.availability) {
    where.push('availability = ?');
    args.push(params.availability);
  }
  if (params.form) {
    where.push('form = ?');
    args.push(params.form);
  }
  const w = where.join(' AND ');
  const total = (await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM published_inventory_items WHERE ${w}`, args))?.n ?? 0;
  const priceCol = p.show_prices ? 'selling_paise, mrp_paise' : 'NULL AS selling_paise, NULL AS mrp_paise';
  const firstHindi = /[ऀ-ॿ]/u.test(raw) && params.sort === 'name' ? "CASE WHEN name GLOB '*[ऀ-ॿ]*' THEN 0 ELSE 1 END, " : '';
  const items = await db.all(
    `SELECT sku,generic_name,category,name, composition, strength, pack, form, manufacturer, availability, ${priceCol}
       FROM published_inventory_items WHERE ${w}
      ORDER BY ${firstHindi}${PUBLIC_SORT[p.show_prices ? params.sort : params.sort.startsWith('mrp') ? 'name' : params.sort]} LIMIT ? OFFSET ?`,
    [...args, params.pageSize, (params.page - 1) * params.pageSize],
  );
  const forms = (
    await db.all<{ form: string }>(
      `SELECT DISTINCT form FROM published_inventory_items WHERE pharmacy_id = ? AND publication_id = ? AND form IS NOT NULL ORDER BY form`,
      [p.id, p.current_publication_id],
    )
  ).map((r) => r.form);
  const markers=items.map(()=>'?').join(',');
  const prices=p.show_prices && items.length ? await db.all<{sku:string;ptc:number;basis:string;effective:string}>(
    'SELECT sku,ptc,basis,effective FROM disclosure_snapshots WHERE publication_id=? AND sku IN ('+markers+')',
    [p.current_publication_id,...items.map(i=>String(i.sku))]) : [];
  const lookup=new Map(prices.map(({sku,...price})=>[sku,price]));
  return { items:items.map(({sku,...item})=>({...item,...(lookup.has(String(sku))?{disclosure:lookup.get(String(sku))}:{})})), total, page: params.page, pageSize: params.pageSize, forms };
}

publicRoutes.get('/pharmacy/:slug/inventory', async (c) => {
  const p = await resolveStore(c);
  const parsed = invQuery.safeParse(c.req.query());
  if (!parsed.success) throw zodToApiError(parsed.error);
  if (cacheable(c, `${p.current_publication_id ?? 'none'}:${p.show_prices}:${new URL(c.req.url).search}`)) return c.body(null, 304);
  return c.json(await queryPublishedInventory(c, p, parsed.data));
});
