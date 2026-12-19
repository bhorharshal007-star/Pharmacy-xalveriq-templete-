import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../types.ts';
import { ApiError, zodToApiError } from '../lib/http.ts';
import { randomToken, sha256Hex, verifyPassword } from '../lib/crypto.ts';
import { checkOrigin, requireSession } from '../middleware/security.ts';
import { hit } from '../services/rate-limit.ts';
import { issueSession } from '../services/issue-session.ts';

export const phoneRoutes = new Hono<AppEnv>();
const phoneSchema = z.string().regex(/^\+[1-9]\d{7,14}$/, 'Enter a valid mobile number with country code');
const codeSchema = z.string().regex(/^\d{4,10}$/, 'Enter the code sent to your phone');
const TTL_MS = 10 * 60_000;
const RESEND_MS = 30_000;
const MAX_ATTEMPTS = 5;

function settings(c: Context<AppEnv>) {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = c.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_VERIFY_SERVICE_SID) return null;
  return { sid: TWILIO_ACCOUNT_SID, token: TWILIO_AUTH_TOKEN, service: TWILIO_VERIFY_SERVICE_SID };
}

function flowCookie(c: Context<AppEnv>) {
  return c.get('config').secureCookies ? '__Host-phone_flow' : 'phone_flow';
}

function clearFlowCookie(c: Context<AppEnv>) {
  deleteCookie(c, flowCookie(c), { path: '/', secure: c.get('config').secureCookies });
}

async function twilio(c: Context<AppEnv>, operation: 'Verifications' | 'VerificationCheck', values: Record<string, string>) {
  const config = settings(c);
  if (!config) throw new ApiError(503, 'provider_unavailable', 'Mobile sign-in is unavailable');
  const response = await fetch(`https://verify.twilio.com/v2/Services/${encodeURIComponent(config.service)}/${operation}`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${config.sid}:${config.token}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(values), signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new ApiError(502, 'sms_unavailable', 'SMS service is unavailable. Please try again later.');
  return response.json() as Promise<{ status?: string }>;
}

type Flow = { token_hash: string; phone_e164: string; user_id: string; purpose: 'login' | 'link';
  expires_at: string; resend_at: string; attempts: number };

async function getFlow(c: Context<AppEnv>): Promise<Flow | null> {
  const token = getCookie(c, flowCookie(c));
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  return c.get('db').first<Flow>('SELECT * FROM phone_login_flows WHERE token_hash=?', [await sha256Hex(token)]);
}

function requireLinkSession(c: Context<AppEnv>, flow: Flow) {
  if (flow.purpose !== 'link') return;
  const session = c.get('session');
  if (!session || session.userId !== flow.user_id) throw new ApiError(401, 'unauthorized', 'Sign in again to link this number');
  if (c.req.header('x-csrf-token') !== session.csrfToken)
    throw new ApiError(403, 'csrf_failed', 'Security token missing or expired. Reload the page and try again.');
}

async function createFlow(c: Context<AppEnv>, phone: string, userId: string, purpose: Flow['purpose']) {
  const db = c.get('db');
  const now = c.get('now')();
  const token = randomToken();
  await db.run('DELETE FROM phone_login_flows WHERE expires_at<=? OR (user_id=? AND purpose=?)',
    [now.toISOString(), userId, purpose]);
  await db.run(`INSERT INTO phone_login_flows (token_hash,phone_e164,created_at,expires_at,resend_at,attempts,user_id,purpose)
    VALUES (?,?,?,?,?,0,?,?)`, [await sha256Hex(token), phone, now.toISOString(),
      new Date(now.getTime() + TTL_MS).toISOString(), new Date(now.getTime() + RESEND_MS).toISOString(), userId, purpose]);
  try {
    const result = await twilio(c, 'Verifications', { To: phone, Channel: 'sms' });
    if (result.status !== 'pending') throw new Error('SMS was not accepted');
  } catch (error) {
    await db.run('DELETE FROM phone_login_flows WHERE token_hash=?', [await sha256Hex(token)]);
    if (error instanceof ApiError) throw error;
    throw new ApiError(502, 'sms_unavailable', 'SMS service is unavailable. Please try again later.');
  }
  setCookie(c, flowCookie(c), token, { path: '/', httpOnly: true, sameSite: 'Strict',
    secure: c.get('config').secureCookies, maxAge: TTL_MS / 1000 });
  return { ok: true, resendAfter: RESEND_MS / 1000, expiresAfter: TTL_MS / 1000 };
}

phoneRoutes.post('/phone/start', async c => {
  checkOrigin(c);
  if (!settings(c)) throw new ApiError(503, 'provider_unavailable', 'Mobile sign-in is unavailable');
  const parsed = z.object({ phone: phoneSchema }).strict().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const now = c.get('now')();
  const phoneHash = await sha256Hex(parsed.data.phone);
  if (await hit(c.get('db'), `phone-start:${c.get('clientIp')}`, 900, now) > 15 ||
      await hit(c.get('db'), `phone-number:${phoneHash}`, 900, now) > 5)
    throw new ApiError(429, 'too_many_attempts', 'Please wait 15 minutes before requesting another code');
  const member = await c.get('db').first<{ id: string }>(
    `SELECT u.id FROM users u JOIN memberships m ON m.user_id=u.id JOIN pharmacies p ON p.id=m.pharmacy_id
      WHERE u.phone_e164=? AND u.disabled=0 AND p.status='active' AND (u.is_demo=0 OR ?!='production') LIMIT 1`,
    [parsed.data.phone, c.get('config').mode],
  );
  if (!member) return c.json({ ok: true, resendAfter: RESEND_MS / 1000, expiresAfter: TTL_MS / 1000 });
  return c.json(await createFlow(c, parsed.data.phone, member.id, 'login'));
});

phoneRoutes.post('/phone/link/start', requireSession, async c => {
  if (!settings(c)) throw new ApiError(503, 'provider_unavailable', 'Mobile sign-in is unavailable');
  const parsed = z.object({ phone: phoneSchema, password: z.string().min(1).max(200) }).strict()
    .safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const user = await c.get('db').first<{ password_hash: string }>('SELECT password_hash FROM users WHERE id=?', [c.get('session')!.userId]);
  if (!user || !await verifyPassword(parsed.data.password, user.password_hash))
    throw new ApiError(401, 'invalid_credentials', 'Password is incorrect');
  const now = c.get('now')();
  if (await hit(c.get('db'), `phone-link:${c.get('session')!.userId}`, 900, now) > 5)
    throw new ApiError(429, 'too_many_attempts', 'Please wait 15 minutes before requesting another code');
  const other = await c.get('db').first<{ id: string }>('SELECT id FROM users WHERE phone_e164=? AND id<>?',
    [parsed.data.phone, c.get('session')!.userId]);
  if (other) throw new ApiError(409, 'phone_in_use', 'This number is linked to another account');
  return c.json(await createFlow(c, parsed.data.phone, c.get('session')!.userId, 'link'));
});

phoneRoutes.post('/phone/resend', async c => {
  checkOrigin(c);
  const flow = await getFlow(c);
  const now = c.get('now')();
  if (!flow || flow.expires_at <= now.toISOString() || flow.attempts >= MAX_ATTEMPTS)
    throw new ApiError(400, 'otp_expired', 'Code expired. Start again.');
  requireLinkSession(c, flow);
  if (flow.resend_at > now.toISOString())
    throw new ApiError(429, 'resend_wait', 'Wait before requesting another code');
  if (await hit(c.get('db'), `phone-resend:${flow.token_hash}`, 900, now) > 3)
    throw new ApiError(429, 'too_many_attempts', 'Too many code requests. Start again later.');
  const result = await twilio(c, 'Verifications', { To: flow.phone_e164, Channel: 'sms' });
  if (result.status !== 'pending') throw new ApiError(502, 'sms_unavailable', 'SMS service is unavailable. Please try again later.');
  await c.get('db').run('UPDATE phone_login_flows SET resend_at=? WHERE token_hash=?',
    [new Date(now.getTime() + RESEND_MS).toISOString(), flow.token_hash]);
  return c.json({ ok: true, resendAfter: RESEND_MS / 1000 });
});

phoneRoutes.post('/phone/verify', async c => {
  checkOrigin(c);
  const parsed = z.object({ code: codeSchema }).strict().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const flow = await getFlow(c);
  const now = c.get('now')();
  if (!flow || flow.expires_at <= now.toISOString()) {
    clearFlowCookie(c);
    throw new ApiError(400, 'otp_expired', 'Code expired. Start again.');
  }
  if (flow.attempts >= MAX_ATTEMPTS) {
    await c.get('db').run('DELETE FROM phone_login_flows WHERE token_hash=?', [flow.token_hash]);
    clearFlowCookie(c);
    throw new ApiError(429, 'too_many_attempts', 'Too many attempts. Start again.');
  }
  requireLinkSession(c, flow);
  const result = await twilio(c, 'VerificationCheck', { To: flow.phone_e164, Code: parsed.data.code });
  if (result.status !== 'approved') {
    await c.get('db').run('UPDATE phone_login_flows SET attempts=attempts+1 WHERE token_hash=?', [flow.token_hash]);
    throw new ApiError(400, 'invalid_otp', result.status === 'expired' ? 'Code expired. Start again.' : 'Incorrect code. Try again.');
  }
  await c.get('db').run('DELETE FROM phone_login_flows WHERE token_hash=?', [flow.token_hash]);
  clearFlowCookie(c);
  if (flow.purpose === 'link') {
    try {
      await c.get('db').run('UPDATE users SET phone_e164=?,updated_at=? WHERE id=?',
        [flow.phone_e164, now.toISOString(), flow.user_id]);
    } catch {
      throw new ApiError(409, 'phone_in_use', 'This number is linked to another account');
    }
    return c.json({ ok: true, linked: true });
  }
  const member = await c.get('db').first<{ pharmacy_id: string; platform_admin: number }>(
    `SELECT m.pharmacy_id,u.platform_admin FROM users u JOIN memberships m ON m.user_id=u.id
      JOIN pharmacies p ON p.id=m.pharmacy_id WHERE u.id=? AND u.phone_e164=? AND u.disabled=0
      AND p.status='active' AND (u.is_demo=0 OR ?!='production') ORDER BY p.slug LIMIT 1`,
    [flow.user_id, flow.phone_e164, c.get('config').mode],
  );
  if (!member) throw new ApiError(401, 'invalid_credentials', 'This number is not linked to an active account');
  const csrfToken = await issueSession(c, flow.user_id, member.pharmacy_id);
  return c.json({ ok: true, csrfToken, role: member.platform_admin ? 'admin' : 'owner' });
});

phoneRoutes.post('/phone/cancel', async c => {
  checkOrigin(c);
  const flow = await getFlow(c);
  if (flow) requireLinkSession(c, flow);
  if (flow) await c.get('db').run('DELETE FROM phone_login_flows WHERE token_hash=?', [flow.token_hash]);
  clearFlowCookie(c);
  return c.json({ ok: true });
});
