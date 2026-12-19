import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Context } from 'hono';
import type { AppEnv } from '../types.ts';
import { randomToken, sha256Hex } from '../lib/crypto.ts';
import { ApiError } from '../lib/http.ts';
import { requireSession } from '../middleware/security.ts';
import { hit } from '../services/rate-limit.ts';
import { issueSession } from '../services/issue-session.ts';

export const facebookRoutes = new Hono<AppEnv>();
const graphVersion = 'v27.0';
const callbackPath = '/api/auth/facebook/callback';

function settings(c: Context<AppEnv>) {
  const { FACEBOOK_APP_ID, FACEBOOK_APP_SECRET } = c.env;
  if (!FACEBOOK_APP_ID || !FACEBOOK_APP_SECRET) return null;
  const origin = c.get('config').publicBaseUrl || 'http://127.0.0.1:8787';
  return { appId: FACEBOOK_APP_ID, appSecret: FACEBOOK_APP_SECRET,
    redirectUri: new URL(callbackPath, origin).href };
}

function flowCookie(c: Context<AppEnv>) {
  return c.get('config').secureCookies ? '__Host-facebook_flow' : 'facebook_flow';
}

async function start(c: Context<AppEnv>, intent: 'login' | 'link', userId?: string) {
  const cfg = settings(c);
  if (!cfg) throw new ApiError(503, 'provider_unavailable', 'Facebook sign-in is unavailable');
  const now = c.get('now')();
  if (await hit(c.get('db'), 'facebook-start:' + c.get('clientIp'), 900, now) > 30)
    throw new ApiError(429, 'too_many_attempts', 'Please wait and try again');
  const state = randomToken();
  if (intent === 'link' && userId) {
    await c.get('db').run('DELETE FROM oauth_link_requests WHERE expires_at<=?', [now.toISOString()]);
    await c.get('db').run(
      'INSERT INTO oauth_link_requests (state_hash,user_id,provider,expires_at) VALUES (?,?,?,?)',
      [await sha256Hex(state), userId, 'facebook', new Date(now.getTime() + 600_000).toISOString()],
    );
  }
  setCookie(c, flowCookie(c), `${state}.${intent}`, {
    path: '/', httpOnly: true, sameSite: 'Lax', secure: c.get('config').secureCookies, maxAge: 600,
  });
  const query = new URLSearchParams({ client_id: cfg.appId, redirect_uri: cfg.redirectUri,
    response_type: 'code', scope: 'public_profile', state });
  return `https://www.facebook.com/${graphVersion}/dialog/oauth?${query}`;
}

facebookRoutes.get('/facebook', async c => {
  if (!settings(c)) return c.redirect('/login?facebook=unavailable');
  try { return c.redirect(await start(c, 'login')); }
  catch { return c.redirect('/login?facebook=retry'); }
});

facebookRoutes.post('/facebook/link', requireSession, async c => {
  const url = await start(c, 'link', c.get('session')!.userId);
  return c.json({ url });
});

facebookRoutes.get('/facebook/callback', async c => {
  const cfg = settings(c);
  const cookie = flowCookie(c);
  const [state, intent] = (getCookie(c, cookie) || '').split('.');
  deleteCookie(c, cookie, { path: '/', secure: c.get('config').secureCookies });
  c.header('Referrer-Policy', 'no-referrer');
  const code = c.req.query('code');
  const failure = intent === 'link' ? '/dashboard/settings?facebook=error' : '/login?facebook=retry';
  if (!cfg || !state || !['link', 'login'].includes(intent) || state !== c.req.query('state') || !code)
    return c.redirect(failure);
  try {
    const tokenUrl = new URL(`https://graph.facebook.com/${graphVersion}/oauth/access_token`);
    tokenUrl.search = new URLSearchParams({ client_id: cfg.appId, client_secret: cfg.appSecret,
      redirect_uri: cfg.redirectUri, code }).toString();
    const tokenResponse = await fetch(tokenUrl, { signal: AbortSignal.timeout(10000) });
    if (!tokenResponse.ok) return c.redirect(failure);
    const token = await tokenResponse.json() as { access_token?: string };
    if (!token.access_token) return c.redirect(failure);
    const identityResponse = await fetch(`https://graph.facebook.com/${graphVersion}/me?fields=id`, {
      headers: { Authorization: `Bearer ${token.access_token}` }, signal: AbortSignal.timeout(10000),
    });
    if (!identityResponse.ok) return c.redirect(failure);
    const identity = await identityResponse.json() as { id?: string };
    if (!identity.id || !/^\d{5,30}$/.test(identity.id)) return c.redirect(failure);
    const db = c.get('db');
    if (intent === 'link') {
      const request = await db.first<{ user_id: string }>(
        `SELECT user_id FROM oauth_link_requests WHERE state_hash=? AND provider='facebook' AND expires_at>?`,
        [await sha256Hex(state), c.get('now')().toISOString()],
      );
      await db.run('DELETE FROM oauth_link_requests WHERE state_hash=?', [await sha256Hex(state)]);
      if (!request) return c.redirect(failure);
      const member = await db.first<{ id: string }>(
        `SELECT u.id FROM users u JOIN memberships m ON m.user_id=u.id JOIN pharmacies p ON p.id=m.pharmacy_id
          WHERE u.id=? AND u.disabled=0 AND p.status='active' AND (u.is_demo=0 OR ?!='production') LIMIT 1`,
        [request.user_id, c.get('config').mode],
      );
      if (!member) return c.redirect(failure);
      const result = await db.run('UPDATE users SET facebook_id=? WHERE id=? AND (facebook_id IS NULL OR facebook_id=?)',
        [identity.id, member.id, identity.id]);
      return c.redirect(result.changes ? '/dashboard/settings?facebook=linked' : failure);
    }
    const member = await db.first<{ id: string; pharmacy_id: string; platform_admin: number }>(
      `SELECT u.id,m.pharmacy_id,u.platform_admin FROM users u JOIN memberships m ON m.user_id=u.id
        JOIN pharmacies p ON p.id=m.pharmacy_id WHERE u.facebook_id=? AND u.disabled=0 AND p.status='active'
        AND (u.is_demo=0 OR ?!='production') ORDER BY p.slug LIMIT 1`,
      [identity.id, c.get('config').mode],
    );
    if (!member) return c.redirect('/login?facebook=access');
    await issueSession(c, member.id, member.pharmacy_id);
    return c.redirect(member.platform_admin ? '/admin' : '/dashboard');
  } catch {
    return c.redirect(failure);
  }
});
