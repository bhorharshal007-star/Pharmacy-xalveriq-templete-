
import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { setup, uploadForm } from '../helpers.ts';
import { DEMO_SLUG } from '../../scripts/lib/seed-demo.ts';
import { publishDraft } from '../../worker/services/publish.ts';
import { policy } from '../../worker/services/policy.ts';
import { openSqlite } from '../../server/sqlite-adapter.ts';
import { openNow } from '../../src/lib/format.ts';

it('returns the same identities across reviewed spellings and equivalent units', async () => {
  const t = await setup();
  const find = async (q: string) => {
    const r = await t.req('/api/public/pharmacy/' + DEMO_SLUG + '/inventory?q=' + encodeURIComponent(q));
    expect(r.status).toBe(200);
    const { items } = await t.json<{items:Record<string,string>[]}>(r);
    expect(items.length).toBeGreaterThan(1);
    return items.map(i => [i.name,i.manufacturer,i.strength,i.pack].join('|')).sort();
  };
  const ids = await find('paracetamol');
  for (const word of ['para','पैरासिटामोल','पेरासिटामोल']) expect(await find(word)).toEqual(ids);
  expect(await find('  500MG ')).toEqual(await find('500 mg'));
});

it('keeps a live counter snapshot when required prices go missing or configuration changes', async () => {
  const t = await setup();
  const path = '/api/public/pharmacy/sample-hospital/inventory';
  const read = async () => t.json<{items:{manufacturer:string;disclosure:{ptr:number}}[]}>(await t.req(path));
  const before = await read();
  expect(new Set(before.items.map(i=>i.manufacturer)).size).toBe(2);
  const ph = await t.db.first<{id:string;current_publication_id:string;draft_revision:number}>("SELECT * FROM pharmacies WHERE slug='sample-hospital'");
  const publish = (id:string) => publishDraft(t.db,{pharmacyId:ph!.id, userId:null, expectedRevision:ph!.draft_revision,
    expectedPublicationId:id,at:new Date().toISOString(),note:null});
  await t.db.run('UPDATE disclosure_drafts SET ptr=0 WHERE pharmacy_id=?',[ph!.id]);
  expect(await read()).toEqual(before);
  const current = await publish(ph!.current_publication_id);
  const zero = await read();
  expect(zero.items[0].disclosure).not.toHaveProperty('ptr');
  await t.db.run('DELETE FROM disclosure_drafts WHERE pharmacy_id=?',[ph!.id]);
  await expect(publish(current)).rejects.toThrow(/PTR/);
  await t.db.run("UPDATE store_policy SET plan_id='basic' WHERE pharmacy_id=?",[ph!.id]);
  await expect(publish(current)).rejects.toThrow(/counter/);
  expect(await read()).toEqual(zero);
});

it('keeps Basic self-service, reserves mapping tools and records reviews separately', async () => {
  const t = await setup();
  const owner = await t.login();
  const staff = await t.login('staff');
  await t.db.run("UPDATE store_policy SET plan_id='basic' WHERE pharmacy_id=?",[t.seeded.storeA]);
  const post = (route:string, data:object, auth=owner) => t.req('/api/owner/'+route,{...auth, method:'POST',body:JSON.stringify(data)});
  const draft = await t.json(await t.req('/api/owner/draft',owner));
  const review = {publication:draft.currentPublicationId,revision:draft.draftRevision,confirm:true};
  const live = async () => (await t.json(await t.req('/api/public/pharmacy/'+DEMO_SLUG))).publication;
  const before = await live();
  expect((await post('review',review,staff)).status).toBe(403);
  expect((await post('review',review)).status).toBe(200);
  expect((await post('service-request',{category:'stock'})).status).toBe(403);
  expect((await post('import/mappings',{})).status).toBe(403);
  expect((await post('inventory',{name:'Self-service sample',quantity:5})).status).toBe(201);
  expect((await post('review',review)).status).toBe(409);
  expect(await live()).toEqual(before);
  const preview = (csv:string) => t.req('/api/owner/import/preview',{...owner,method:'POST',body:uploadForm('test.csv',csv)});
  expect((await preview('Name,Qty\nExample,2')).status).toBe(400);
  expect((await preview(readFileSync('public/samples/sample-inventory.csv','utf8'))).status).toBe(200);
});

it('imports supplier variants twice without merging two manufacturers', async () => {
  const t = await setup();
  const owner = await t.login();
  const row = 'Same sample,Test ingredient,100 mg,2 tablets,';
  const csv = 'Medicine Name,Generic Name,Strength,Pack Size,Manufacturer,SKU,Quantity,MRP\n'+row+'A,,1,10\n'+row+'B,,2,12';
  const preview = async () => t.json<{importId:string;counts:Record<string,number>}>(await t.req('/api/owner/import/preview',
    {...owner,method:'POST',body:uploadForm('example.csv',csv)}));
  const first = await preview();
  expect(first.counts.new).toBe(2);
  expect((await t.req('/api/owner/import/'+first.importId+'/confirm',{...owner,method:'POST',body:JSON.stringify({mode:'merge'})})).status).toBe(200);
  expect((await preview()).counts).toMatchObject({new:0,unchanged:2});
});

it('preserves old stores without assigning commercial terms on migration',async()=>{
  const {db, raw} = openSqlite(':memory:');
  try {
    for(const file of ['0001_init','0002_profile_branding','0003_template_config']) raw.exec(readFileSync('migrations/'+file+'.sql','utf8'));
    raw.exec("INSERT INTO pharmacies(id,slug,created_at,updated_at,draft_revision) VALUES ('legacy','legacy','2025','2025',17)");
    raw.exec(readFileSync('migrations/0004_store_policy.sql','utf8'));
    expect(await policy(db,'legacy')).toBeNull();
    expect(await db.first('SELECT draft_revision FROM pharmacies WHERE id=?',['legacy'])).toMatchObject({draft_revision:17});
  } finally {raw.close();}
});

it('respects IST overnight hours and date-specific closures',()=>{
  const hours = [{days:'Monday',open:'21:00',close:'03:00'}];
  const now = new Date('2026-12-14T20:00:00Z');
  expect(openNow(hours,now)).toBe(true);
  expect(openNow([...hours,{days:'2026-12-15',open:'00:00',close:'00:00'}],now)).toBe(false);
  expect(openNow([],now)).toBeNull();
});
