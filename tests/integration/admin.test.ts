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
