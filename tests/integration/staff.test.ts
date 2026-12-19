import { describe, expect, it } from 'vitest';
import { setup } from '../helpers.ts';

describe('owner-managed staff accounts', () => {
  it('creates an individual account, enforces permissions and revokes existing sessions', async () => {
    const t = await setup();
    const owner = await t.login();
    const b = await t.login('storeBOwner');
    const created = await t.req('/api/owner/staff', { method:'POST',cookie:owner.cookie,csrf:owner.csrf,
      body:JSON.stringify({email:'new-staff@example.test',displayName:'Sample Staff',permissions:['inventory_edit']}) });
    expect(created.status).toBe(201);
    const {member,temporaryPassword}=await t.json<{member:{id:string};temporaryPassword:string}>(created);
    expect(temporaryPassword.length).toBeGreaterThan(20);
    const login = await t.req('/api/auth/login',{method:'POST',body:JSON.stringify({email:'new-staff@example.test',password:temporaryPassword})});
    expect(login.status).toBe(200);
    const cookie=login.headers.get('set-cookie')!.split(';')[0];
    const csrf=(await t.json<{csrfToken:string}>(login)).csrfToken;
    expect((await t.req('/api/owner/inventory',{method:'POST',cookie,csrf,body:JSON.stringify({name:'Staff draft'})})).status).toBe(201);
    expect((await t.req('/api/owner/publications',{method:'POST',cookie,csrf,body:JSON.stringify({confirm:true,expectedRevision:0,expectedPublicationId:null})})).status).toBe(403);
    expect((await t.req('/api/owner/staff',{cookie})).status).toBe(403);
    expect((await t.req('/api/owner/staff',{cookie:b.cookie})).status).toBe(200);
    expect((await t.req(`/api/owner/staff/${member.id}`,{method:'PATCH',cookie:b.cookie,csrf:b.csrf,body:JSON.stringify({permissions:[]})})).status).toBe(404);
    expect((await t.req(`/api/owner/staff/${member.id}`,{method:'PATCH',cookie:owner.cookie,csrf:owner.csrf,body:JSON.stringify({permissions:['import']})})).status).toBe(200);
    expect((await t.req('/api/auth/session',{cookie})).status).toBe(200);
    expect((await t.json<{authenticated:boolean}>(await t.req('/api/auth/session',{cookie}))).authenticated).toBe(false);
    expect((await t.req(`/api/owner/staff/${member.id}`,{method:'DELETE',cookie:owner.cookie,csrf:owner.csrf})).status).toBe(200);
    expect((await t.req('/api/auth/login',{method:'POST',body:JSON.stringify({email:'new-staff@example.test',password:temporaryPassword})})).status).toBe(401);
  });
});
