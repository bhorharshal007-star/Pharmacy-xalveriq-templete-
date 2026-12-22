import { Hono } from 'hono';
import type { AppEnv } from '../types.ts';
import { getPharmacyBySlug, safeJson, currentPublication } from '../services/pharmacy.ts';
import { queryPublishedInventory } from './public.ts';
import { AVAILABILITY } from '../services/inventory.ts';

/**
 * Server-rendered, JavaScript-free page with the essentials (identity, hours, address, stock search).
 * Linked from <noscript> in the SPA so essential information works if JS fails.
 */
export const basicRoutes = new Hono<AppEnv>();

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const LABEL: Record<string, string> = { in_stock: 'Available', low_stock: 'Limited stock', out_of_stock: 'Out of stock', unknown: 'Ask at counter' };

basicRoutes.get('/', async (c) => {
  const cfg = c.get('config');
  if (cfg.mode === 'preview') return c.text('Private preview: sign in to view.', 401);
  const db = c.get('db');
  const p = await getPharmacyBySlug(db, cfg.defaultStoreSlug);
  if (!p) return c.text('Not found', 404);
  const prof=JSON.parse((await db.first<{profile:string}>('SELECT profile FROM site_versions WHERE pharmacy_id=? AND publication_id=?',[p.id,p.current_publication_id]))?.profile??'{}') as Record<string,unknown>;
  const q = (c.req.query('q') ?? '').slice(0, 80);
  const page = Math.max(1, Math.min(500, Number(c.req.query('page')) || 1));
  const availability = AVAILABILITY.includes(c.req.query('availability') as never) ? (c.req.query('availability') as (typeof AVAILABILITY)[number]) : undefined;
  const inv = await queryPublishedInventory(c, p, { q, page, pageSize: 25, availability, sort: 'name' });
  const pub = await currentPublication(db, p.id);
  const hours = safeJson<{ days: string; open: string; close: string }[]>(prof.hours_json as string, []);
  const fmt = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const pages = Math.max(1, Math.ceil(inv.total / 25));
  const qs = (n: number) => `?q=${encodeURIComponent(q)}&page=${n}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(prof.business_name)} — basic view</title>
<style>body{font-family:system-ui,sans-serif;margin:0 auto;max-width:960px;padding:16px;color:#17212B}h1{color:#14233C;font-size:1.4rem}
.demo{background:#FFF7E6;border:1px solid #E2C27A;padding:8px;margin-bottom:12px}table{border-collapse:collapse;width:100%}
td,th{border-bottom:1px solid #E2E8F0;padding:6px;text-align:left;font-size:.95rem}input,button{font-size:1rem;padding:8px;min-height:44px}
a{color:#105638}</style></head><body>
${prof.is_demo ? '<p class="demo"><strong>Demonstration only.</strong> Fictional store and sample data. Not a real pharmacy.</p>' : ''}
<h1>${esc(prof.business_name)}</h1>
<p>${esc([prof.address_line, prof.city, prof.district, prof.state, prof.pincode].filter(Boolean).join(', '))}</p>
<p>${hours.map((h) => `${esc(h.days)}: ${esc(h.open)}–${esc(h.close)}`).join(' · ')}</p>
<p>Phone: ${esc(prof.phone ?? '')}</p>
<h2>Medicine availability</h2>
<p>${pub ? `Stock list last published ${esc(fmt(pub.created_at))} (IST). Availability can change; dispensing depends on pharmacy requirements and a valid prescription where applicable.` : 'No stock list has been published yet.'}</p>
<form method="get"><label for="q">Search medicine</label> <input id="q" name="q" value="${esc(q)}"> <button>Search</button></form>
<table><thead><tr><th>Medicine</th><th>Strength</th><th>Pack</th><th>Status</th>${p.show_prices ? '<th>MRP (₹)</th>' : ''}</tr></thead><tbody>
${(inv.items as Record<string, unknown>[])
  .map(
    (i) =>
      `<tr><td>${esc(i.name)}${i.composition ? `<br><small>${esc(i.composition)}</small>` : ''}</td><td>${esc(i.strength)}</td><td>${esc(i.pack)}</td><td>${esc(LABEL[i.availability as string])}</td>${
        p.show_prices ? `<td>${i.mrp_paise === null ? '' : esc(((i.mrp_paise as number) / 100).toFixed(2))}</td>` : ''
      }</tr>`,
  )
  .join('')}
</tbody></table>
<p>${inv.total} result(s). Page ${page} of ${pages}. ${page > 1 ? `<a href="${qs(page - 1)}">Previous</a>` : ''} ${page < pages ? `<a href="${qs(page + 1)}">Next</a>` : ''}</p>
<p><a href="/">Full website</a></p></body></html>`;
  c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
  return c.html(html);
});
