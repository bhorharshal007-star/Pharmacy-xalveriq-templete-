import { afterEach, expect, it, vi } from 'vitest';
import { setup } from '../helpers.ts';
import { DEMO_USERS } from '../../scripts/lib/seed-demo.ts';

afterEach(() => vi.unstubAllGlobals());

it('links Facebook only from an existing session, then signs in by the linked subject', async () => {
  const t = await setup({ FACEBOOK_APP_ID:'app-id', FACEBOOK_APP_SECRET:'test-secret' });
  expect(await (await t.req('/api/auth/options')).json()).toMatchObject({facebook:true,google:false,phone:false});
  const login = await t.login('owner');
  const link = await t.req('/api/auth/facebook/link', {method:'POST',cookie:login.cookie,csrf:login.csrf});
  expect(link.status).toBe(200);
  const linkUrl = new URL((await link.json() as {url:string}).url);
  expect(linkUrl.origin).toBe('https://www.facebook.com');
  const linkCookie = link.headers.get('set-cookie')!.split(';')[0];
  const state = linkUrl.searchParams.get('state');
  const callback = `/api/auth/facebook/callback?code=sample&state=${state}`;
  let subject = '12345678901';
  const provider = vi.fn(async (url: URL | string) => Response.json(String(url).includes('/oauth/access_token')
    ? {access_token:'test-token'} : {id:subject}));
  vi.stubGlobal('fetch',provider);
  expect((await t.req(callback)).headers.get('location')).toBe('/login?facebook=retry');
  expect(provider).not.toHaveBeenCalled();
  const linked = await t.req(callback,{cookie:linkCookie});
  expect(linked.headers.get('location')).toBe('/dashboard/settings?facebook=linked');
  expect((await t.db.first<{facebook_id:string}>('SELECT facebook_id FROM users WHERE id=?',[t.seeded.owner]))?.facebook_id).toBe('12345678901');
  const start = await t.req('/api/auth/facebook');
  const consent = new URL(start.headers.get('location')!);
  const cookie = start.headers.get('set-cookie')!.split(';')[0];
  const signedIn = await t.req(`/api/auth/facebook/callback?code=sample&state=${consent.searchParams.get('state')}`,
    {cookie});
  expect(signedIn.headers.get('location')).toBe('/dashboard');
  const session = signedIn.headers.getSetCookie().find(v=>v.startsWith('xps_session='))!.split(';')[0];
  expect(await (await t.req('/api/auth/session',{cookie:session})).json()).toMatchObject({authenticated:true,user:{role:'owner'}});
  subject = '99999999999';
  const unknown = await t.req(`/api/auth/facebook/callback?code=sample&state=${consent.searchParams.get('state')}`,{cookie});
  expect(unknown.headers.get('location')).toBe('/login?facebook=access');
});

it('accepts an OTP only for a verified number linked to an authorised account', async () => {
  const t = await setup({ TWILIO_ACCOUNT_SID:'ACtest', TWILIO_AUTH_TOKEN:'test-only', TWILIO_VERIFY_SERVICE_SID:'VAtest' });
  const provider = vi.fn(async (_url: string, init: RequestInit) => {
    const body = new URLSearchParams(init.body as string);
    return Response.json({status: String(_url).endsWith('/Verifications') ? 'pending' : body.get('Code') === '123456' ? 'approved' : 'pending'});
  });
  vi.stubGlobal('fetch',provider);
  const owner = await t.login('owner');
  const link = await t.req('/api/auth/phone/link/start',{method:'POST',cookie:owner.cookie,csrf:owner.csrf,
    body:JSON.stringify({phone:'+919876543210',password:DEMO_USERS.owner.password})});
  expect(link.status).toBe(200);
  const flowCookie = link.headers.get('set-cookie')!.split(';')[0];
  const linkedCookies = `${owner.cookie}; ${flowCookie}`;
  const denied = await t.req('/api/auth/phone/verify',{method:'POST',cookie:linkedCookies,
    body:JSON.stringify({code:'123456'})});
  expect(denied.status).toBe(403);
  const wrong = await t.req('/api/auth/phone/verify',{method:'POST',cookie:linkedCookies,csrf:owner.csrf,
    body:JSON.stringify({code:'000000'})});
  expect(wrong.status).toBe(400);
  expect((await wrong.json() as {error:{code:string}}).error.code).toBe('invalid_otp');
  const verified = await t.req('/api/auth/phone/verify',{method:'POST',cookie:linkedCookies,csrf:owner.csrf,
    body:JSON.stringify({code:'123456'})});
  expect(verified.status).toBe(200);
  expect(await (await t.req('/api/auth/identity',{cookie:owner.cookie})).json()).toMatchObject({phone:'+••••••••3210'});
  const start = await t.req('/api/auth/phone/start',{method:'POST',body:JSON.stringify({phone:'+919876543210'})});
  expect(start.status).toBe(200);
  const signinCookie = start.headers.get('set-cookie')!.split(';')[0];
  const signin = await t.req('/api/auth/phone/verify',{method:'POST',cookie:signinCookie,body:JSON.stringify({code:'123456'})});
  expect(signin.status).toBe(200);
  const session = signin.headers.getSetCookie().find(v=>v.startsWith('xps_session='))!.split(';')[0];
  expect(await (await t.req('/api/auth/session',{cookie:session})).json()).toMatchObject({authenticated:true,user:{role:'owner'}});
});

it('does not send an SMS for an unknown number', async () => {
  const t = await setup({ TWILIO_ACCOUNT_SID:'ACtest', TWILIO_AUTH_TOKEN:'test-only', TWILIO_VERIFY_SERVICE_SID:'VAtest' });
  const provider = vi.fn();
  vi.stubGlobal('fetch',provider);
  const response = await t.req('/api/auth/phone/start',{method:'POST',body:JSON.stringify({phone:'+919999999999'})});
  expect(response.status).toBe(200);
  expect(provider).not.toHaveBeenCalled();
  expect(response.headers.get('set-cookie')).toBeNull();
});

it('rejects an expired OTP before contacting the SMS provider', async () => {
  const t = await setup({ TWILIO_ACCOUNT_SID:'ACtest', TWILIO_AUTH_TOKEN:'test-only', TWILIO_VERIFY_SERVICE_SID:'VAtest' });
  await t.db.run('UPDATE users SET phone_e164=? WHERE id=?',['+919876543210',t.seeded.owner]);
  const provider = vi.fn(async () => Response.json({status:'pending'}));
  vi.stubGlobal('fetch',provider);
  const started = await t.req('/api/auth/phone/start',{method:'POST',body:JSON.stringify({phone:'+919876543210'})});
  const cookie = started.headers.get('set-cookie')!.split(';')[0];
  t.env.NOW_MS = Date.now() + 11 * 60_000;
  const expired = await t.req('/api/auth/phone/verify',{method:'POST',cookie,body:JSON.stringify({code:'123456'})});
  expect(expired.status).toBe(400);
  expect((await expired.json() as {error:{code:string}}).error.code).toBe('otp_expired');
  expect(provider).toHaveBeenCalledTimes(1);
});
