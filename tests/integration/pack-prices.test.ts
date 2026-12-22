import { expect, it } from 'vitest';
import { setup } from '../helpers.ts';
import { DEMO_SLUG } from '../../scripts/lib/seed-demo.ts';

it('publishes the approved selling price independently of MRP and respects price visibility', async () => {
  const t = await setup();
  const auth = await t.login();
  const route = '/api/public/pharmacy/' + DEMO_SLUG + '/inventory?q=ExamplePack';
  const create = await t.req('/api/owner/inventory', {...auth,method:'POST',
    body:JSON.stringify({name:'ExamplePack',composition:'Example ingredient',pack:'10 tablets',mrp_paise:2500,selling_paise:2200})});
  expect(create.status).toBe(201);
  const {item} = await t.json<{item:{id:string}}>(create);
  const read = async () => (await t.json<{items:{mrp_paise:number|null;selling_paise:number|null}[]}>(await t.req(route))).items;
  const publish = async () => {
    const draft = await t.json(await t.req('/api/owner/draft',auth));
    return t.req('/api/owner/publications',{...auth,method:'POST',body:JSON.stringify({
      expectedRevision:draft.draftRevision,expectedPublicationId:draft.currentPublicationId,confirm:true})});
  };
  expect(await read()).toHaveLength(0);
  expect((await publish()).ok).toBe(true);
  expect((await read())[0]).toMatchObject({mrp_paise:2500,selling_paise:2200});
  expect((await t.req('/api/owner/inventory/'+item.id,{...auth,method:'PATCH',
    body:JSON.stringify({selling_paise:0})})).ok).toBe(true);
  expect((await read())[0].selling_paise).toBe(2200);
  expect((await publish()).ok).toBe(true);
  expect((await read())[0].selling_paise).toBe(0);
  await t.db.run('UPDATE pharmacies SET show_prices=0 WHERE id=?',[t.seeded.storeA]);
  expect((await read())[0].mrp_paise).toBe(2500);
  expect((await publish()).ok).toBe(true);
  expect((await read())[0]).toMatchObject({mrp_paise:null,selling_paise:null});
});
