import { afterEach, expect, it, vi } from 'vitest';
import { setup } from '../helpers.ts';

afterEach(() => vi.unstubAllGlobals());

it('requires configured Google credentials', async () => {
  const t = await setup();
  expect(await (await t.req('/api/auth/options')).json()).toEqual({google:false,facebook:false,phone:false});
  expect((await t.req('/api/auth/google')).headers.get('location')).toBe('/login?google=unavailable');
});

it('completes an authorised code exchange and limits sign-in to existing members', async () => {
  const t = await setup({GOOGLE_CLIENT_ID:'test-client', GOOGLE_CLIENT_SECRET:'test-only'});
  await t.db.run('UPDATE users SET email=? WHERE id=?',['member@gmail.com',t.seeded.owner]);
  const start = await t.req('/api/auth/google');
  const consent = new URL(start.headers.get('location')!);
  expect(consent.origin).toBe('https://accounts.google.com');
  expect(consent.searchParams.get('code_challenge_method')).toBe('S256');
  const cookie = start.headers.get('set-cookie')!.split(';')[0];
  const callback = '/api/auth/google/callback?code=sample&state='+consent.searchParams.get('state');
  let subject = 'test-subject';
  let email = 'other@gmail.com';
  const provider = vi.fn(async (url: string) => Response.json(url.endsWith('/token')
    ? {access_token:'test-token'} : {sub:subject,email,email_verified:true}));
  vi.stubGlobal('fetch',provider);
  expect((await t.req(callback)).headers.get('location')).toBe('/login?google=retry');
  expect(provider).not.toHaveBeenCalled();
  expect((await t.req(callback,{cookie})).headers.get('location')).toBe('/login?google=access');
  email = 'member@gmail.com';
  const result = await t.req(callback,{cookie});
  expect(result.headers.get('location')).toBe('/dashboard');
  const sessionCookie = result.headers.getSetCookie().find(v=>!v.startsWith('google_flow='))!.split(';')[0];
  expect(await (await t.req('/api/auth/session',{cookie:sessionCookie})).json()).toMatchObject({authenticated:true,user:{role:'owner'}});
  subject = 'different-subject';
  expect((await t.req(callback,{cookie})).headers.get('location')).toBe('/login?google=access');
});
