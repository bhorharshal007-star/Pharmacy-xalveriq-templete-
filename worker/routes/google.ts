import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Context } from 'hono';
import type { AppEnv } from '../types.ts';
import { randomToken } from '../lib/crypto.ts';
import { hit } from '../services/rate-limit.ts';
import { issueSession } from '../services/issue-session.ts';

export const googleRoutes = new Hono<AppEnv>();
const callbackPath = '/api/auth/google/callback';

function settings(c: Context<AppEnv>) {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = c.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return null;
  const origin = c.get('config').publicBaseUrl || 'http://127.0.0.1:8787';
  return { client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_CLIENT_SECRET,
    redirect_uri: new URL(callbackPath, origin).href };
}

googleRoutes.get('/options', c => c.json({
  google: !!settings(c),
  facebook: !!(c.env.FACEBOOK_APP_ID && c.env.FACEBOOK_APP_SECRET),
  phone: !!(c.env.TWILIO_ACCOUNT_SID && c.env.TWILIO_AUTH_TOKEN && c.env.TWILIO_VERIFY_SERVICE_SID),
}));

googleRoutes.get('/google', async c => {
  const config = settings(c);
  if (!config) return c.redirect('/login?google=unavailable');
  const now = c.get('now')();
  if (await hit(c.get('db'), 'google-start:' + c.get('clientIp'), 900, now) > 30)
    return c.redirect('/login?google=retry');
  const state = randomToken();
  const verifier = randomToken();
  const secure = c.get('config').secureCookies;
  const cookie = secure ? '__Host-google_flow' : 'google_flow';
  setCookie(c, cookie, state + '.' + verifier, {path:'/', httpOnly:true, sameSite:'Lax', secure, maxAge:600});
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
  const params = new URLSearchParams({client_id:config.client_id, redirect_uri:config.redirect_uri,
    response_type:'code',scope:'openid email',prompt:'select_account',state,code_challenge:challenge,code_challenge_method:'S256'});
  return c.redirect('https://accounts.google.com/o/oauth2/v2/auth?' + params);
});

googleRoutes.get('/google/callback', async c => {
  const config = settings(c);
  const secure = c.get('config').secureCookies;
  const cookie = secure ? '__Host-google_flow' : 'google_flow';
  const [state, verifier] = (getCookie(c,cookie) || '').split('.');
  deleteCookie(c,cookie,{path:'/', secure});
  c.header('Referrer-Policy','no-referrer');
  const code = c.req.query('code');
  if (!config || !state || !verifier || state !== c.req.query('state') || !code)
    return c.redirect('/login?google=retry');
  try {
    const response = await fetch('https://oauth2.googleapis.com/token',{method:'POST',
      body:new URLSearchParams({...config, code, code_verifier:verifier, grant_type:'authorization_code'}),
      signal:AbortSignal.timeout(10000)});
    if (!response.ok) return c.redirect('/login?google=retry');
    const token = await response.json() as {access_token?:string};
    if (!token.access_token) return c.redirect('/login?google=retry');
    const profileResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo',{
      headers:{Authorization:'Bearer ' + token.access_token}, signal:AbortSignal.timeout(10000)});
    if (!profileResponse.ok) return c.redirect('/login?google=retry');
    const profile = await profileResponse.json() as {sub?:string;email?:string;email_verified?:boolean;hd?:string};
    if (!profile.sub || !profile.email || profile.email_verified !== true) return c.redirect('/login?google=access');
    const db = c.get('db');
    const user = await db.first<{id:string;google_sub:string|null;pharmacy_id:string;platform_admin:number}>(
      `SELECT u.id,u.google_sub,u.platform_admin,m.pharmacy_id FROM users u JOIN memberships m ON m.user_id=u.id
       JOIN pharmacies p ON p.id=m.pharmacy_id WHERE p.status='active' AND u.disabled=0
       AND (u.is_demo=0 OR ?!='production') AND (u.google_sub=? OR
       (u.google_sub IS NULL AND lower(u.email)=? AND ?=1)) ORDER BY p.slug LIMIT 1`,
      [c.get('config').mode,profile.sub,profile.email.toLowerCase(),Number(profile.email.toLowerCase().endsWith('@gmail.com') || !!profile.hd)]);
    if (!user) return c.redirect('/login?google=access');
    if (!user.google_sub) {
      const linked = await db.run('UPDATE users SET google_sub=? WHERE id=? AND google_sub IS NULL',[profile.sub,user.id]);
      if (!linked.changes) return c.redirect('/login?google=retry');
    }
    await issueSession(c,user.id,user.pharmacy_id);
    return c.redirect(user.platform_admin ? '/admin' : '/dashboard');
  } catch {
    return c.redirect('/login?google=retry');
  }
});
