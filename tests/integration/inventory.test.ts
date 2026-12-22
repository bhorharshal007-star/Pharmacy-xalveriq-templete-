import { describe, expect, it } from 'vitest';
import { setup } from '../helpers.ts';
import { DEMO_SLUG } from '../../scripts/lib/seed-demo.ts';

type Item = { id: string; sku: string; name: string; quantity: number | null; availability: string; active: number; updated_at: string; mrp_paise: number | null };

describe('inventory CRUD (drafts)', () => {
  it('creates, edits, archives and deletes items; changes stay private until publish', async () => {
    const t = await setup();
    const { cookie, csrf } = await t.login();
    const create = await t.req('/api/owner/inventory', {
      method: 'POST', cookie, csrf,
      body: JSON.stringify({ name: 'Zz Test Medicine', strength: '5 mg', pack: '10 tablets', quantity: 3, mrp_paise: 1250 }),
    });
    expect(create.status).toBe(201);
    const { item } = await t.json<{ item: Item }>(create);
    expect(item.sku).toMatch(/^AUTO-/);
    expect(item.availability).toBe('low_stock');
    // Not public yet
    const pub = await t.json<{ total: number }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=zz%20test`));
    expect(pub.total).toBe(0);
    // Draft shows the addition
    const draft = await t.json<{ counts: { added: number } }>(await t.req('/api/owner/draft', { cookie }));
    expect(draft.counts.added).toBe(1);
    // Edit
    const edit = await t.req(`/api/owner/inventory/${item.id}`, { method: 'PATCH', cookie, csrf, body: JSON.stringify({ quantity: 0 }) });
    expect((await t.json<{ item: Item }>(edit)).item.availability).toBe('out_of_stock');
    const audit = await t.db.first<{detail_json:string}>("SELECT detail_json FROM activity_logs WHERE action='inventory.updated' ORDER BY created_at DESC LIMIT 1");
    expect(JSON.parse(audit!.detail_json)).toMatchObject({id:item.id,before:{quantity:3},after:{quantity:0}});
    // Unknown vs zero
    const unk = await t.req(`/api/owner/inventory/${item.id}`, { method: 'PATCH', cookie, csrf, body: JSON.stringify({ quantity: null }) });
    expect((await t.json<{ item: Item }>(unk)).item.availability).toBe('unknown');
    // Delete requires archive first
    expect((await t.req(`/api/owner/inventory/${item.id}`, { method: 'DELETE', cookie, csrf })).status).toBe(400);
    await t.req(`/api/owner/inventory/${item.id}`, { method: 'PATCH', cookie, csrf, body: JSON.stringify({ active: false }) });
    expect((await t.req(`/api/owner/inventory/${item.id}`, { method: 'DELETE', cookie, csrf })).status).toBe(200);
    expect((await t.req(`/api/owner/inventory/${item.id}`, { cookie })).status).toBe(404);
  });

  it('validates input and rejects negatives, duplicates and unknown fields', async () => {
    const t = await setup();
    const { cookie, csrf } = await t.login();
    const bad = async (body: unknown) => (await t.req('/api/owner/inventory', { method: 'POST', cookie, csrf, body: JSON.stringify(body) })).status;
    expect(await bad({ name: '' })).toBe(400);
    expect(await bad({ name: 'X', quantity: -1 })).toBe(400);
    expect(await bad({ name: 'X', quantity: 1.5 })).toBe(400);
    expect(await bad({ name: 'X', mrp_paise: -100 })).toBe(400);
    expect(await bad({ name: 'X', sku: 'bad<sku>' })).toBe(400);
    expect(await bad({ name: 'X', active: 1, is_admin: true })).toBe(400);
    expect(await bad({ name: 'X', sku: 'demo-0001' })).toBe(409); // case-insensitive SKU uniqueness
  });

  it('detects concurrent edit conflicts', async () => {
    const t = await setup();
    const { cookie, csrf } = await t.login();
    const it0 = (await t.json<{ items: Item[] }>(await t.req('/api/owner/inventory', { cookie }))).items[0];
    t.env.NOW_MS = Date.now() + 5000;
    const ok = await t.req(`/api/owner/inventory/${it0.id}`, { method: 'PATCH', cookie, csrf, body: JSON.stringify({ quantity: 7, updated_at: it0.updated_at }) });
    expect(ok.status).toBe(200);
    const stale = await t.req(`/api/owner/inventory/${it0.id}`, { method: 'PATCH', cookie, csrf, body: JSON.stringify({ quantity: 8, updated_at: it0.updated_at }) });
    expect(stale.status).toBe(409);
  });

  it('searches, filters and paginates the private list; bulk archive', async () => {
    const t = await setup();
    const { cookie, csrf } = await t.login();
    const r = await t.json<{ items: Item[]; total: number }>(await t.req('/api/owner/inventory?q=metformin&pageSize=5', { cookie }));
    expect(r.total).toBeGreaterThan(0);
    const ids = r.items.map((i) => i.id);
    const bulk = await t.req('/api/owner/inventory/bulk', { method: 'POST', cookie, csrf, body: JSON.stringify({ ids, action: 'archive' }) });
    expect((await t.json<{ affected: number }>(bulk)).affected).toBe(ids.length);
    const after = await t.json<{ total: number }>(await t.req('/api/owner/inventory?q=metformin', { cookie }));
    expect(after.total).toBe(0);
    const arch = await t.json<{ total: number }>(await t.req('/api/owner/inventory?q=metformin&status=archived', { cookie }));
    expect(arch.total).toBe(ids.length);
    const some = (await t.json<{ items: Item[] }>(await t.req('/api/owner/inventory?q=paracetamol&sort=quantity_desc', { cookie }))).items;
    expect(some[0].quantity ?? 0).toBeGreaterThanOrEqual(some[some.length - 1].quantity ?? 0);
    await t.req('/api/owner/inventory/bulk', { method: 'POST', cookie, csrf, body: JSON.stringify({ ids: [some[0].id], action: 'mark_out_of_stock' }) });
    const marked = await t.json<{ item: Item }>(await t.req(`/api/owner/inventory/${some[0].id}`, { cookie }));
    expect(marked.item).toMatchObject({ quantity: 0, availability: 'out_of_stock' });
  });

  it('enforces staff permissions server-side', async () => {
    const t = await setup();
    const s = await t.login('staff');
    expect((await t.req('/api/owner/inventory', { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ name: 'Staff item' }) })).status).toBe(201);
    const draft = await t.json<{ draftRevision: number; currentPublicationId: string }>(await t.req('/api/owner/draft', { cookie: s.cookie }));
    const pub = await t.req('/api/owner/publications', {
      method: 'POST', cookie: s.cookie, csrf: s.csrf,
      body: JSON.stringify({ expectedRevision: draft.draftRevision, expectedPublicationId: draft.currentPublicationId, confirm: true }),
    });
    expect(pub.status).toBe(403);
    expect((await t.req('/api/owner/profile', { method: 'PATCH', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ tagline: 'x' }) })).status).toBe(403);
    expect((await t.req('/api/owner/settings', { method: 'PATCH', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ show_prices: false }) })).status).toBe(403);
    expect((await t.req('/api/owner/export/backup.json', { cookie: s.cookie })).status).toBe(403);
  });
});

describe('profile, disclosures, settings', () => {
  it('updates profile with allowlisted fields and validates URLs', async () => {
    const t = await setup();
    const { cookie, csrf } = await t.login();
    expect((await t.req('/api/owner/profile', { method: 'PATCH', cookie, csrf, body: JSON.stringify({ tagline: 'नया टैगलाइन — test' }) })).status).toBe(200);
    await t.publish({cookie,csrf});
    const pubProfile = await t.json<{ profile: { tagline: string } }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}`));
    expect(pubProfile.profile.tagline).toBe('नया टैगलाइन — test');
    expect((await t.req('/api/owner/profile', { method: 'PATCH', cookie, csrf, body: JSON.stringify({ directions_url: 'javascript:alert(1)' }) })).status).toBe(400);
    expect((await t.req('/api/owner/profile', { method: 'PATCH', cookie, csrf, body: JSON.stringify({ is_demo: false }) })).status).toBe(400);
    expect((await t.req('/api/owner/profile', { method: 'PATCH', cookie, csrf, body: JSON.stringify({ pincode: '12' }) })).status).toBe(400);
  });

  it('manages licences/pharmacists and hides non-public entries', async () => {
    const t = await setup();
    const { cookie, csrf } = await t.login();
    const add = await t.req('/api/owner/licences', { method: 'POST', cookie, csrf, body: JSON.stringify({ licence_number: 'HIDDEN-LIC-1', is_public: false }) });
    expect(add.status).toBe(200);
    const pub = await (await t.req(`/api/public/pharmacy/${DEMO_SLUG}/disclosures`)).text();
    expect(pub).not.toContain('HIDDEN-LIC-1');
  });

  it('updates checklist status and reminder settings and reflects due date', async () => {
    const t = await setup();
    const { cookie, csrf } = await t.login();
    const d = await t.json<{ items: { id: string; status: string }[] }>(await t.req('/api/owner/disclosures', { cookie }));
    expect(d.items.length).toBe(7);
    expect((await t.req(`/api/owner/disclosures/${d.items[0].id}`, { method: 'PATCH', cookie, csrf, body: JSON.stringify({ status: 'complete' }) })).status).toBe(200);
    expect((await t.req(`/api/owner/disclosures/${d.items[0].id}`, { method: 'PATCH', cookie, csrf, body: JSON.stringify({ status: 'certified' }) })).status).toBe(400);
    expect((await t.req('/api/owner/reminder', { method: 'PUT', cookie, csrf, body: JSON.stringify({ interval_days: 3, enabled: true }) })).status).toBe(200);
    const o = await t.json<{ reminder: { intervalDays: number; nextDueAt: string; overdue: boolean }; lastPublication: { publishedAt: string } }>(
      await t.req('/api/owner/overview', { cookie }),
    );
    expect(o.reminder.intervalDays).toBe(3);
    expect(Date.parse(o.reminder.nextDueAt) - Date.parse(o.lastPublication.publishedAt)).toBe(3 * 86_400_000);
    const ics = await t.req('/api/owner/reminder.ics', { cookie });
    expect(ics.headers.get('content-type')).toMatch(/text\/calendar/);
    expect(await ics.text()).toContain('RRULE:FREQ=DAILY;INTERVAL=3');
  });

  it('hides prices publicly when disabled', async () => {
    const t = await setup();
    const { cookie, csrf } = await t.login();
    await t.req('/api/owner/settings', { method: 'PATCH', cookie, csrf, body: JSON.stringify({ show_prices: false }) });
    await t.publish({cookie,csrf});
    const inv = await t.json<{ items: { mrp_paise: number | null }[] }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory`));
    expect(inv.items.every((i) => i.mrp_paise === null)).toBe(true);
  });

  it('overview counts match the database', async () => {
    const t = await setup();
    const { cookie } = await t.login();
    const o = await t.json<{ counts: Record<string, number> }>(await t.req('/api/owner/overview', { cookie }));
    const row = t.raw.prepare("SELECT COUNT(*) AS n FROM inventory_items i JOIN pharmacies p ON p.id = i.pharmacy_id WHERE p.slug = ? AND active = 1").get(DEMO_SLUG) as { n: number };
    expect(o.counts.active).toBe(row.n);
    expect(o.counts.inStock + o.counts.lowStock + o.counts.outOfStock + o.counts.unknown).toBe(row.n);
  });
});
