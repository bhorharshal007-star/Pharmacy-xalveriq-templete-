import { Hono } from 'hono';
import { setCookie, deleteCookie } from 'hono/cookie';
import { z } from 'zod';
import type { AppEnv } from '../types.ts';
import { ApiError, unauthorized, zodToApiError } from '../lib/http.ts';
import { DUMMY_HASH, hashPassword, randomToken, sha256Hex, verifyPassword } from '../lib/crypto.ts';
import { addMinutes, nowIso } from '../lib/time.ts';
import { checkOrigin, cookieName, requireSession, SESSION_ABSOLUTE_HOURS } from '../middleware/security.ts';
import { clear, hit, peek } from '../services/rate-limit.ts';
import { activityStmt } from '../services/activity.ts';

const loginSchema = z
  .object({
    email: z.string().trim().email().max(200),
    password: z.string().min(1).max(200),
    store: z.string().regex(/^[a-z0-9-]{3,48}$/).optional(),
  })
  .strict();

export const MAX_FAILED_LOGINS = 5;
export const LOGIN_WINDOW_SECONDS = 15 * 60;
export const MAX_LOGIN_ATTEMPTS_PER_IP = 30;

export const authRoutes = new Hono<AppEnv>();

authRoutes.post('/login', async (c) => {
  checkOrigin(c);
  if (!(c.req.header('content-type') ?? '').includes('application/json'))
    throw new ApiError(415, 'unsupported_media_type', 'JSON body required');
  const parsed = loginSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const { email, password, store } = parsed.data;
  const db = c.get('db');
  const now = c.get('now')();
  const ip = c.get('clientIp');
  const failKey = `login-fail:${ip}:${email.toLowerCase()}`;
  const ipKey = `login-ip:${ip}`;
  if (
    (await peek(db, failKey, LOGIN_WINDOW_SECONDS, now)) >= MAX_FAILED_LOGINS ||
    (await hit(db, ipKey, LOGIN_WINDOW_SECONDS, now)) > MAX_LOGIN_ATTEMPTS_PER_IP
  ) {
    throw new ApiError(429, 'too_many_attempts', 'Too many sign-in attempts. Wait 15 minutes and try again.');
  }
  const user = await db.first<{ id: string; password_hash: string; is_demo: number; disabled: number }>(
    'SELECT id, password_hash, is_demo, disabled FROM users WHERE email = ?',
    [email],
  );
  const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
  const blockedDemo = !!user?.is_demo && c.get('config').mode === 'production';
  if (!user || !ok || user.disabled || blockedDemo) {
    await hit(db, failKey, LOGIN_WINDOW_SECONDS, now);
    throw new ApiError(401, 'invalid_credentials', 'Email or password is incorrect');
  }
  const memberships = await db.all<{ pharmacy_id: string; slug: string }>(
    `SELECT m.pharmacy_id, p.slug FROM memberships m JOIN pharmacies p ON p.id = m.pharmacy_id
      WHERE m.user_id = ? AND p.status = 'active' ORDER BY p.slug`,
    [user.id],
  );
  const membership = store ? memberships.find((m) => m.slug === store) : memberships[0];
  if (!membership) {
    await hit(db, failKey, LOGIN_WINDOW_SECONDS, now);
    throw new ApiError(401, 'invalid_credentials', 'Email or password is incorrect');
  }
  await clear(db, failKey);
  const token = randomToken(32);
  const csrf = randomToken(24);
  const expires = addMinutes(now, SESSION_ABSOLUTE_HOURS * 60);
  await db.batch([
    // Limit concurrent sessions per user; delete expired ones opportunistically.
    { sql: 'DELETE FROM sessions WHERE expires_at <= ?', params: [nowIso(now)] },
    {
      sql: 'INSERT INTO sessions (id, user_id, pharmacy_id, csrf_token, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      params: [await sha256Hex(token), user.id, membership.pharmacy_id, csrf, nowIso(now), nowIso(now), nowIso(expires)],
    },
    activityStmt(membership.pharmacy_id, user.id, 'auth.login', {}, nowIso(now)),
  ]);
  const cfg = c.get('config');
  setCookie(c, cookieName(cfg.secureCookies), token, {
    httpOnly: true,
    secure: cfg.secureCookies,
    sameSite: 'Strict',
    path: '/',
    maxAge: SESSION_ABSOLUTE_HOURS * 3600,
  });
  return c.json({ ok: true, csrfToken: csrf });
});

authRoutes.get('/session', async (c) => {
  const s = c.get('session');
  if (!s) return c.json({ authenticated: false });
  return c.json({
    authenticated: true,
    user: { email: s.email, displayName: s.displayName, role: s.role, permissions: s.permissions, isDemo: s.isDemo },
    store: { slug: s.slug },
    csrfToken: s.csrfToken,
    expiresAt: s.expiresAt,
  });
});

authRoutes.post('/logout', requireSession, async (c) => {
  const s = c.get('session')!;
  await c.get('db').run('DELETE FROM sessions WHERE id = ?', [s.sessionId]);
  const cfg = c.get('config');
  deleteCookie(c, cookieName(cfg.secureCookies), { path: '/', secure: cfg.secureCookies });
  return c.json({ ok: true });
});

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1).max(200),
    newPassword: z.string().min(10, 'Use at least 10 characters').max(200),
  })
  .strict();

authRoutes.post('/password', requireSession, async (c) => {
  const s = c.get('session')!;
  if (!s) throw unauthorized();
  const parsed = passwordSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw zodToApiError(parsed.error);
  const db = c.get('db');
  const user = await db.first<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [s.userId]);
  if (!user || !(await verifyPassword(parsed.data.currentPassword, user.password_hash)))
    throw new ApiError(400, 'wrong_password', 'Current password is incorrect');
  const now = nowIso(c.get('now')());
  await db.batch([
    { sql: 'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', params: [await hashPassword(parsed.data.newPassword), now, s.userId] },
    // Invalidate every other session of this user.
    { sql: 'DELETE FROM sessions WHERE user_id = ? AND id <> ?', params: [s.userId, s.sessionId] },
    activityStmt(s.pharmacyId, s.userId, 'auth.password_changed', {}, now),
  ]);
  return c.json({ ok: true });
});
