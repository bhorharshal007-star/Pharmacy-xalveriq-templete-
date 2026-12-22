import { describe, expect, it } from 'vitest';
import { setup } from '../helpers.ts';
import { DEMO_SLUG } from '../../scripts/lib/seed-demo.ts';

describe('explicit platform administrator access', () => {
  it('switches only between authorised pharmacies and revokes the previous session', async () => {
    const t=await setup();
    const login=await t.login('admin',{store:DEMO_SLUG});
    const initial=await t.json<{user:{role:string};store:{slug:string}}>(await t.req('/api/auth/session',{cookie:login.cookie}));
    expect(initial.user.role).toBe('admin');
    const stores=await t.json<{stores:{slug:string}[]}>(await t.req('/api/auth/stores',{cookie:login.cookie}));
    expect(stores.stores).toHaveLength(2);
    expect(stores.stores.map(s=>s.slug)).not.toContain('isolation-fixture-store');
    const overview=await t.json<{stores:{slug:string;counts:{total:number}}[]}>(await t.req('/api/admin/overview',{cookie:login.cookie}));
    expect(overview.stores).toHaveLength(2);
    expect(overview.stores.find(s=>s.slug===DEMO_SLUG)?.counts.total).toBeGreaterThan(0);
    const owner=await t.login('owner');
    expect((await t.req('/api/admin/overview',{cookie:owner.cookie})).status).toBe(403);
    const staff=await t.login('staff');
    expect((await t.req('/api/admin/overview',{cookie:staff.cookie})).status).toBe(403);
    const switched=await t.req('/api/auth/switch',{method:'POST',cookie:login.cookie,csrf:login.csrf,body:JSON.stringify({store:'sample-hospital'})});
    expect(switched.status).toBe(200);
    const newCookie=switched.headers.get('set-cookie')!.split(';')[0];
    expect((await t.json<{authenticated:boolean}>(await t.req('/api/auth/session',{cookie:login.cookie}))).authenticated).toBe(false);
    expect((await t.json<{store:{slug:string}}>(await t.req('/api/auth/session',{cookie:newCookie}))).store.slug).toBe('sample-hospital');
    const denied=await t.req('/api/auth/switch',{method:'POST',cookie:newCookie,csrf:(await t.json<{csrfToken:string}>(switched)).csrfToken,body:JSON.stringify({store:'some-unknown-pharmacy'})});
    expect(denied.status).toBe(404);
  });
});

it('creates an isolated draft, redeems one invitation and rejects replay and owner escalation',async()=>{
  const t=await setup(), admin=await t.login('admin',{store:DEMO_SLUG}),owner=await t.login('owner');
  const post=(path:string,a:typeof admin,json:object)=>t.req('/api/'+path,{method:'POST',...a,body:JSON.stringify(json)});
  const input={name:'North test',slug:'north-test',address:'North road',kind:'retail'};
  expect((await post('admin/pharmacies',owner,input)).status).toBe(403);
  expect((await post('admin/pharmacies',admin,input)).status).toBe(201);
  expect((await t.req('/api/public/pharmacy/north-test')).status).toBe(404);
  const a=await t.login('admin',{store:'north-test'});
  const email='north@example.invalid';
  const grant=await t.json(await post('admin/access',a,{action:'invite',email,name:'North Owner'}));
  const body={token:grant.token,password:crypto.randomUUID()};
  expect((await post('auth/activate',a,body)).status).toBe(200);
  expect((await post('auth/activate',a,body)).status).toBe(400);
  expect((await post('auth/login',a,{email,password:body.password,store:DEMO_SLUG})).ok).toBe(false);
  expect((await post('auth/login',a,{email,password:body.password})).status).toBe(200);
  expect((await post('admin/access',admin,{action:'recover',email,name:''})).status).toBe(403);
});
