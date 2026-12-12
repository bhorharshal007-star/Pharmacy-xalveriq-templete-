import { describe, expect, it } from 'vitest';
import { setup } from '../helpers.ts';
import { DEMO_SLUG, FIXTURE_B_SLUG } from '../../scripts/lib/seed-demo.ts';

type Inv = { items: Record<string, unknown>[]; total: number; forms: string[] };

describe('public API', () => {
  it('returns the public profile without private fields', async () => {
    const t = await setup();
    const r = await t.req(`/api/public/pharmacy/${FIXTURE_B_SLUG}`);
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(text).not.toContain('PRIVATE-B-NOTE');
    expect(text).not.toContain('private_notes');
    const a = await t.json<{ profile: { business_name: string; is_demo: boolean }; publication: { version: number } }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}`));
    expect(a.profile.business_name).toContain('Demo');
    expect(a.profile.is_demo).toBe(true);
    expect(a.publication.version).toBe(2);
  });

  it('searches case-insensitively by name, composition and strength with pagination', async () => {
    const t = await setup();
    const all = await t.json<Inv>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?pageSize=50`));
    expect(all.total).toBeGreaterThanOrEqual(100);
    expect(all.items).toHaveLength(50);
    for (const i of all.items) {
      expect(i).not.toHaveProperty('quantity');
      expect(i).not.toHaveProperty('sku');
      expect(i).not.toHaveProperty('id');
    }
    const para = await t.json<Inv>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=PARACETAMOL`));
    expect(para.total).toBeGreaterThan(0);
    expect(para.items.every((i) => /paracetamol/i.test(`${i.name} ${i.composition}`))).toBe(true);
    const strength = await t.json<Inv>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=amlodipine%2010%20mg`));
    expect(strength.items.every((i) => i.strength === '10 mg')).toBe(true);
    const generic = await t.json<Inv>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=cholecalciferol`));
    expect(generic.total).toBeGreaterThan(0);
    const none = await t.json<Inv>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=zzzznotamedicine`));
    expect(none.total).toBe(0);
    const wild = await t.json<Inv>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=_`));
    expect(wild.total).toBe(0); // _ is not a LIKE wildcard
    const out = await t.json<Inv>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?availability=out_of_stock`));
    expect(out.items.every((i) => i.availability === 'out_of_stock')).toBe(true);
    expect((await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?pageSize=5000`)).status).toBe(400);
    expect((await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?sort=name;DROP`)).status).toBe(400);
    const byPrice = await t.json<Inv>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?sort=mrp_desc&pageSize=10`));
    const prices = byPrice.items.map((i) => i.mrp_paise as number);
    expect([...prices].sort((a, b) => b - a)).toEqual(prices);
    const desc = await t.json<Inv>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?sort=name_desc&pageSize=5`));
    expect(String(desc.items[0].name) >= String(desc.items[4].name)).toBe(true);
  });

  it('serves ETag revalidation for public data', async () => {
    const t = await setup();
    const r1 = await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=para`);
    const etag = r1.headers.get('etag')!;
    expect(etag).toBeTruthy();
    const r2 = await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=para`, { headers: { 'if-none-match': etag } });
    expect(r2.status).toBe(304);
  });

  it('shows only publicly marked licence and pharmacist entries', async () => {
    const t = await setup();
    const d = await t.json<{ licences: Record<string, unknown>[]; pharmacists: Record<string, unknown>[] }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/disclosures`));
    expect(d.licences[0].licence_number).toMatch(/^DEMO-NOT-A-LICENCE/);
    expect(d.licences[0]).not.toHaveProperty('id');
    expect(d.pharmacists[0].name).toMatch(/fictional/);
  });

  it('returns 404 for unknown or malformed slugs', async () => {
    const t = await setup();
    expect((await t.req('/api/public/pharmacy/does-not-exist')).status).toBe(404);
    expect((await t.req("/api/public/pharmacy/x'%20OR%201=1")).status).toBe(404);
  });

  it('never exposes unpublished draft items', async () => {
    const t = await setup();
    const b = await t.json<Inv>(await t.req(`/api/public/pharmacy/${FIXTURE_B_SLUG}/inventory?q=unpublished`));
    expect(b.total).toBe(0);
    const basic = await (await t.req('/basic?q=unpublished')).text();
    expect(basic).not.toContain('UNPUBLISHED');
  });

  it('serves a no-JS basic page with escaped output', async () => {
    const t = await setup();
    const r = await t.req('/basic?q=%3Cscript%3Ealert(1)%3C/script%3E');
    expect(r.status).toBe(200);
    const html = await r.text();
    expect(html).toContain('Sharma Medical Store');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('requires sign-in for the public site in private preview mode', async () => {
    const t = await setup({ APP_MODE: 'preview', PUBLIC_BASE_URL: 'https://preview.example.in' });
    const r = await t.req(`https://preview.example.in/api/public/pharmacy/${DEMO_SLUG}`);
    expect(r.status).toBe(401);
    expect(r.headers.get('x-robots-tag')).toMatch(/noindex/);
  });
});

describe('store isolation (two stores in one database)', () => {
  it('scopes every owner read to the session store', async () => {
    const t = await setup();
    const b = await t.login('storeBOwner');
    const list = await t.json<{ items: { name: string }[]; total: number }>(await t.req('/api/owner/inventory?status=all', { cookie: b.cookie }));
    expect(list.total).toBe(3);
    expect(list.items.every((i) => /Fixture Store B|UNPUBLISHED-B/.test(i.name))).toBe(true);
    const csv = await (await t.req('/api/owner/export/inventory.csv', { cookie: b.cookie })).text();
    expect(csv).not.toContain('DEMO-0001');
  });

  it('denies cross-store item reads, writes, restores and import confirmations', async () => {
    const t = await setup();
    const a = await t.login('owner');
    const b = await t.login('storeBOwner');
    const aItem = (await t.json<{ items: { id: string }[] }>(await t.req('/api/owner/inventory', { cookie: a.cookie }))).items[0];
    expect((await t.req(`/api/owner/inventory/${aItem.id}`, { cookie: b.cookie })).status).toBe(404);
    expect((await t.req(`/api/owner/inventory/${aItem.id}`, { method: 'PATCH', cookie: b.cookie, csrf: b.csrf, body: JSON.stringify({ name: 'hijack' }) })).status).toBe(404);
    const aPubs = await t.json<{ publications: { id: string }[] }>(await t.req('/api/owner/publications', { cookie: a.cookie }));
    const bState = await t.json<{ currentPublicationId: string }>(await t.req('/api/owner/publications', { cookie: b.cookie }));
    const restore = await t.req(`/api/owner/publications/${aPubs.publications[1].id}/restore`, {
      method: 'POST', cookie: b.cookie, csrf: b.csrf, body: JSON.stringify({ expectedPublicationId: bState.currentPublicationId, confirm: true }),
    });
    expect(restore.status).toBe(404);
    // Supplying another store's id in the body is rejected by the strict schema (no mass assignment).
    const mass = await t.req('/api/owner/inventory', { method: 'POST', cookie: b.cookie, csrf: b.csrf, body: JSON.stringify({ name: 'x', pharmacy_id: 'other' }) });
    expect(mass.status).toBe(400);
    // Session store cannot be switched by the client.
    const login = await t.req('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'owner-b@demo.local', password: 'DemoOwnerB#2026', store: DEMO_SLUG }) });
    expect(login.status).toBe(401);
  });
});
