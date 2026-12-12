import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { setup, uploadForm } from '../helpers.ts';
import { DEMO_SLUG } from '../../scripts/lib/seed-demo.ts';
import type { Db } from '../../worker/lib/db.ts';

type Preview = {
  importId: string;
  needsMapping: boolean;
  counts: Record<string, number>;
  errors: { rowNumber: number; code: string }[];
  sheets: { name: string }[];
  mapping: Record<string, string | null>;
};
type Draft = { draftRevision: number; currentPublicationId: string | null; counts: { added: number; removed: number; changed: number } };

async function preview(t: Awaited<ReturnType<typeof setup>>, s: { cookie: string; csrf: string }, file: string, name: string, extra: Record<string, string> = {}) {
  const res = await t.req('/api/owner/import/preview', { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: uploadForm(name, readFileSync(file), extra) });
  return { res, body: (await res.json()) as Preview };
}
async function publish(t: Awaited<ReturnType<typeof setup>>, s: { cookie: string; csrf: string }) {
  const d = await t.json<Draft>(await t.req('/api/owner/draft', { cookie: s.cookie }));
  return t.req('/api/owner/publications', {
    method: 'POST', cookie: s.cookie, csrf: s.csrf,
    body: JSON.stringify({ expectedRevision: d.draftRevision, expectedPublicationId: d.currentPublicationId, confirm: true, note: 'test' }),
  });
}

describe('CSV/XLSX import → draft → publish → restore', () => {
  it('full CSV flow: preview counts, merge into draft, publish makes it public with a real timestamp', async () => {
    const t = await setup();
    const s = await t.login();
    const { res, body } = await preview(t, s, 'demo-data/sample-inventory.csv', 'sample-inventory.csv');
    expect(res.status).toBe(200);
    expect(body.counts).toMatchObject({ totalRows: 85, valid: 85, new: 5, invalidRows: 0, duplicateRows: 0 });
    expect(body.counts.updated + body.counts.unchanged).toBe(80);
    expect(body.counts.missingFromFile).toBeGreaterThan(0);
    // Not visible publicly before confirm or publish
    const before = await t.json<{ total: number }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=cefixime`));
    expect(before.total).toBe(0);
    const conf = await t.req(`/api/owner/import/${body.importId}/confirm`, { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ mode: 'merge' }) });
    expect(conf.status).toBe(200);
    // Draft only: still not public
    expect((await t.json<{ total: number }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=cefixime`))).total).toBe(0);
    const d = await t.json<Draft>(await t.req('/api/owner/draft', { cookie: s.cookie }));
    expect(d.counts.added).toBe(5);
    expect(d.counts.changed).toBeGreaterThan(0);
    // Confirming twice is refused
    expect((await t.req(`/api/owner/import/${body.importId}/confirm`, { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ mode: 'merge' }) })).status).toBe(409);
    const t0 = Date.now();
    const pub = await publish(t, s);
    expect(pub.status).toBe(201);
    const after = await t.json<{ total: number }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=cefixime`));
    expect(after.total).toBe(1);
    const hindi = await t.json<{ items: { name: string }[] }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=${encodeURIComponent('पैरासिटामोल')}`));
    expect(hindi.items[0].name).toContain('पैरासिटामोल');
    const info = await t.json<{ publication: { version: number; publishedAt: string } }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}`));
    expect(info.publication.version).toBe(3);
    expect(Date.parse(info.publication.publishedAt)).toBeGreaterThanOrEqual(t0 - 1000);
    const hist = await t.json<{ imports: { status: string; mode: string }[] }>(await t.req('/api/owner/imports', { cookie: s.cookie }));
    expect(hist.imports[0]).toMatchObject({ status: 'confirmed', mode: 'merge' });
  });

  it('XLSX with worksheet selection and alias headers', async () => {
    const t = await setup();
    const s = await t.login();
    const first = await preview(t, s, 'demo-data/sample-inventory.xlsx', 'sample-inventory.xlsx');
    expect(first.body.sheets.map((x) => x.name)).toEqual(['Stock', 'Billing export']);
    const second = await preview(t, s, 'demo-data/sample-inventory.xlsx', 'sample-inventory.xlsx', { sheet: 'Billing export' });
    expect(second.res.status).toBe(200);
    expect(second.body.mapping).toMatchObject({ name: 'Item Description', quantity: 'Closing Stock', mrp: 'Retail Price', sku: 'Item Code' });
    expect(second.body.counts.valid).toBe(20);
  });

  it('manual mapping overrides aliases and mapping profiles can be saved', async () => {
    const t = await setup();
    const s = await t.login();
    const csv = 'Naam,Matra\nTest Dawa,7\n';
    const fd = uploadForm('custom.csv', csv);
    const r1 = await t.json<Preview>(await t.req('/api/owner/import/preview', { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: fd }));
    expect(r1.needsMapping).toBe(true);
    const fd2 = uploadForm('custom.csv', csv, { mapping: JSON.stringify({ name: 'Naam', quantity: 'Matra' }) });
    const r2 = await t.json<Preview>(await t.req('/api/owner/import/preview', { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: fd2 }));
    expect(r2.counts).toMatchObject({ valid: 1, new: 1 });
    const save = await t.req('/api/owner/import/mappings', { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ name: 'Hindi headers', mapping: { name: 'Naam', quantity: 'Matra' } }) });
    expect(save.status).toBe(201);
    const list = await t.json<{ mappings: { name: string }[] }>(await t.req('/api/owner/import/mappings', { cookie: s.cookie }));
    expect(list.mappings[0].name).toBe('Hindi headers');
  });

  it('reports invalid and duplicate rows with row numbers and an error CSV', async () => {
    const t = await setup();
    const s = await t.login();
    const inv = await preview(t, s, 'demo-data/invalid-inventory.csv', 'invalid-inventory.csv');
    expect(inv.body.counts).toMatchObject({ valid: 1, invalidRows: 6 });
    const errCsv = await (await t.req(`/api/owner/export/import-errors/${inv.body.importId}`, { cookie: s.cookie })).text();
    expect(errCsv).toContain('formula_not_allowed');
    expect(errCsv).not.toMatch(/\n=HYPERLINK/);
    const dup = await preview(t, s, 'demo-data/duplicate-inventory.csv', 'duplicate-inventory.csv');
    expect(dup.body.counts).toMatchObject({ duplicateRows: 4, valid: 2 });
  });

  it('rejects unsupported, empty and oversized uploads', async () => {
    const t = await setup();
    const s = await t.login();
    const up = async (name: string, content: Uint8Array | string) =>
      (await t.req('/api/owner/import/preview', { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: uploadForm(name, content) })).status;
    expect(await up('x.exe', 'MZ')).toBe(400);
    expect(await up('x.xls', 'abc')).toBe(400);
    expect(await up('x.csv', '')).toBe(400);
    expect(await up('fake.xlsx', 'not a zip')).toBe(400);
    expect(await up('big.csv', 'Medicine Name\n' + 'a'.repeat(6 * 1024 * 1024))).toBe(413);
  });

  it('replace mode requires explicit confirmation and archives (never deletes) missing items', async () => {
    const t = await setup();
    const s = await t.login();
    const { body } = await preview(t, s, 'demo-data/sample-inventory.csv', 'sample-inventory.csv');
    const missing = body.counts.missingFromFile;
    const noConfirm = await t.req(`/api/owner/import/${body.importId}/confirm`, { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ mode: 'replace' }) });
    expect(noConfirm.status).toBe(400);
    const ok = await t.req(`/api/owner/import/${body.importId}/confirm`, { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ mode: 'replace', confirmReplace: true }) });
    expect(ok.status).toBe(200);
    const archived = await t.json<{ total: number }>(await t.req('/api/owner/inventory?status=archived', { cookie: s.cookie }));
    expect(archived.total).toBe(missing);
  });

  it('add mode inserts only new items and leaves existing ones unchanged', async () => {
    const t = await setup();
    const s = await t.login();
    const before = t.raw.prepare("SELECT quantity FROM inventory_items WHERE sku = 'DEMO-0002'").get() as { quantity: number };
    const { body } = await preview(t, s, 'demo-data/sample-inventory.csv', 'sample-inventory.csv');
    await t.req(`/api/owner/import/${body.importId}/confirm`, { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ mode: 'add' }) });
    const after = t.raw.prepare("SELECT quantity FROM inventory_items WHERE sku = 'DEMO-0002'").get() as { quantity: number };
    expect(after.quantity).toBe(before.quantity);
    expect((t.raw.prepare("SELECT COUNT(*) AS n FROM inventory_items WHERE sku LIKE 'DEMO-NEW-%'").get() as { n: number }).n).toBe(5);
  });

  it('refuses stale import confirmation, other users and expired previews', async () => {
    const t = await setup();
    const s = await t.login();
    const { body } = await preview(t, s, 'demo-data/sample-inventory.csv', 'sample-inventory.csv');
    // Another edit after preview makes it stale
    await t.req('/api/owner/inventory', { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ name: 'Concurrent edit' }) });
    const stale = await t.req(`/api/owner/import/${body.importId}/confirm`, { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ mode: 'merge' }) });
    expect(stale.status).toBe(409);
    expect((t.raw.prepare("SELECT COUNT(*) AS n FROM inventory_items WHERE sku = 'DEMO-NEW-01'").get() as { n: number }).n).toBe(0);
    // Staff of the same store cannot confirm the owner's preview
    const p2 = await preview(t, s, 'demo-data/sample-inventory.csv', 'sample-inventory.csv');
    const staff = await t.login('staff');
    expect((await t.req(`/api/owner/import/${p2.body.importId}/confirm`, { method: 'POST', cookie: staff.cookie, csrf: staff.csrf, body: JSON.stringify({ mode: 'merge' }) })).status).toBe(403);
    // Expiry
    t.env.NOW_MS = Date.now() + 31 * 60_000;
    const s2 = await t.login();
    expect((await t.req(`/api/owner/import/${p2.body.importId}/confirm`, { method: 'POST', cookie: s2.cookie, csrf: s2.csrf, body: JSON.stringify({ mode: 'merge' }) })).status).toBe(410);
  });

  it('prevents stale publish and preserves the public snapshot', async () => {
    const t = await setup();
    const s = await t.login();
    const d = await t.json<Draft>(await t.req('/api/owner/draft', { cookie: s.cookie }));
    await t.req('/api/owner/inventory', { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ name: 'Added after review' }) });
    const res = await t.req('/api/owner/publications', {
      method: 'POST', cookie: s.cookie, csrf: s.csrf,
      body: JSON.stringify({ expectedRevision: d.draftRevision, expectedPublicationId: d.currentPublicationId, confirm: true }),
    });
    expect(res.status).toBe(409);
    const info = await t.json<{ publication: { version: number } }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}`));
    expect(info.publication.version).toBe(2);
    expect((await t.req('/api/owner/publications', { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ expectedRevision: 0, expectedPublicationId: null }) })).status).toBe(400);
  });

  it('a failure in the middle of publishing rolls back completely', async () => {
    const t = await setup();
    const s = await t.login();
    await t.req('/api/owner/inventory', { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ name: 'Will not publish' }) });
    const realBatch = t.db.batch.bind(t.db);
    // Inject a failure into the 4th statement of the publish batch (after snapshot rows were inserted).
    (t.env.db as Db).batch = async (stmts) => {
      if (stmts.some((x) => x.sql.includes('INSERT INTO published_inventory_items'))) {
        const broken = stmts.map((x, i) => (i === 3 ? { sql: 'UPDATE no_such_table SET x = 1' } : x));
        return realBatch(broken);
      }
      return realBatch(stmts);
    };
    const res = await publish(t, s);
    expect(res.status).toBe(500);
    (t.env.db as Db).batch = realBatch;
    const pubs = t.raw.prepare("SELECT COUNT(*) AS n FROM inventory_publications p JOIN pharmacies x ON x.id = p.pharmacy_id WHERE x.slug = ?").get(DEMO_SLUG) as { n: number };
    expect(pubs.n).toBe(2);
    const info = await t.json<{ publication: { version: number } }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}`));
    expect(info.publication.version).toBe(2);
    expect((await t.json<{ total: number }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=will%20not`))).total).toBe(0);
  });

  it('restores an older snapshot as a new, audited publication', async () => {
    const t = await setup();
    const s = await t.login();
    const list = await t.json<{ currentPublicationId: string; publications: { id: string; version_no: number }[] }>(await t.req('/api/owner/publications', { cookie: s.cookie }));
    const v1 = list.publications.find((p) => p.version_no === 1)!;
    // v1 had DEMO-0003 in stock; v2 marked it out of stock.
    const name = (t.raw.prepare("SELECT name, strength FROM inventory_items WHERE sku='DEMO-0003'").get() as { name: string; strength: string });
    const q = `/api/public/pharmacy/${DEMO_SLUG}/inventory?q=${encodeURIComponent(name.name + ' ' + name.strength)}&availability=out_of_stock`;
    const outBefore = (await t.json<{ total: number }>(await t.req(q))).total;
    expect(outBefore).toBeGreaterThan(0);
    const noConfirm = await t.req(`/api/owner/publications/${v1.id}/restore`, { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ expectedPublicationId: list.currentPublicationId }) });
    expect(noConfirm.status).toBe(400);
    const r = await t.req(`/api/owner/publications/${v1.id}/restore`, { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ expectedPublicationId: list.currentPublicationId, confirm: true }) });
    expect(r.status).toBe(201);
    const info = await t.json<{ publication: { version: number } }>(await t.req(`/api/public/pharmacy/${DEMO_SLUG}`));
    expect(info.publication.version).toBe(3);
    expect((await t.json<{ total: number }>(await t.req(q))).total).toBe(outBefore - 1);
    const act = await t.json<{ activity: { action: string }[] }>(await t.req('/api/owner/activity', { cookie: s.cookie }));
    expect(act.activity[0].action).toBe('inventory.restored');
    // Stale restore refused
    const again = await t.req(`/api/owner/publications/${v1.id}/restore`, { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ expectedPublicationId: list.currentPublicationId, confirm: true }) });
    expect(again.status).toBe(409);
  });

  it('exports CSV with formula injection neutralised', async () => {
    const t = await setup();
    const s = await t.login();
    await t.req('/api/owner/inventory', { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ name: '=HYPERLINK("http://x","y")', sku: 'INJ-1' }) });
    const csv = await (await t.req('/api/owner/export/inventory.csv', { cookie: s.cookie })).text();
    expect(csv).toContain(`"'=HYPERLINK(""http://x"",""y"")"`);
    const pubCsv = await t.req('/api/owner/export/publications.csv', { cookie: s.cookie });
    expect(pubCsv.headers.get('content-disposition')).toMatch(/attachment/);
    const backup = await t.json<{ format: string; inventory: unknown[] }>(await t.req('/api/owner/export/backup.json', { cookie: s.cookie }));
    expect(backup.format).toBe('xalveriq-pharmacy-backup/1');
    expect(JSON.stringify(backup)).not.toContain('password_hash');
    expect(JSON.stringify(backup)).not.toContain('Fixture Store B');
  });
});

describe('import scale', () => {
  it.each([100, 1000, 5000, 10000])('previews and confirms %i rows', async (n) => {
    const t = await setup();
    const s = await t.login();
    const rows = Array.from({ length: n }, (_, i) => `Scale Medicine ${i},Generic ${i},${(i % 50) + 1} mg,10 tablets,Demo Pharma Labs,SC-${i},${i % 300},${(i % 500) + 1}.50`);
    const csv = 'Medicine Name,Generic Name,Strength,Pack Size,Manufacturer,SKU,Quantity,MRP\n' + rows.join('\n');
    const start = performance.now();
    const p = await t.json<Preview>(await t.req('/api/owner/import/preview', { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: uploadForm('scale.csv', csv) }));
    const mid = performance.now();
    expect(p.counts.valid).toBe(n);
    const c = await t.req(`/api/owner/import/${p.importId}/confirm`, { method: 'POST', cookie: s.cookie, csrf: s.csrf, body: JSON.stringify({ mode: 'merge' }) });
    expect(c.status).toBe(200);
    const end = performance.now();
    console.log(`[scale] ${n} rows: preview ${(mid - start).toFixed(0)} ms, confirm ${(end - mid).toFixed(0)} ms (Node SQLite, in-memory)`);
  }, 120_000);
});
