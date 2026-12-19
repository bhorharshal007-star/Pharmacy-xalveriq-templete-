import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { d1Adapter } from '../lib/db.ts';
import { ConfigError, loadConfig } from '../env.ts';
import { ApiError, forbidden, unauthorized } from '../lib/http.ts';
import { sha256Hex } from '../lib/crypto.ts';
import type { AppEnv, Permission, SessionInfo } from '../types.ts';
import { nowIso } from '../lib/time.ts';

export const SESSION_IDLE_MINUTES = 120;
export const SESSION_ABSOLUTE_HOURS = 12;

export const cookieName = (secure: boolean) => (secure ? '__Host-xps_session' : 'xps_session');

/** Resolves configuration and database. Fails closed (503) on invalid production configuration. */
export const contextMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  try {
    c.set('config', loadConfig(c.env));
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error('[config]', e.message);
      return c.json({ error: { code: 'misconfigured', message: 'Service is not configured' } }, 503);
    }
    throw e;
  }
  const db = c.env.db ?? (c.env.DB ? d1Adapter(c.env.DB as Parameters<typeof d1Adapter>[0]) : null);
  if (!db) return c.json({ error: { code: 'misconfigured', message: 'Database binding missing' } }, 503);
  c.set('db', db);
  const fixed = c.get('config').mode !== 'production' ? c.env.NOW_MS : undefined;
  c.set('now', () => (fixed ? new Date(fixed) : new Date()));
  c.set('clientIp', c.req.header('cf-connecting-ip') ?? c.env.clientIp ?? 'unknown');
  c.set('session', null);
  await next();
};

export const securityHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  const h = c.res.headers;
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('X-Frame-Options', 'DENY');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  if (!h.has('Content-Security-Policy')) h.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  const cfg = c.get('config');
  if (cfg?.mode === 'production') h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (cfg && cfg.mode !== 'production') h.set('X-Robots-Tag', 'noindex, nofollow');
  if (c.req.path.startsWith('/api/owner') || c.req.path.startsWith('/api/admin') || c.req.path.startsWith('/api/auth')) h.set('Cache-Control', 'no-store');
};

/** Loads the session from the opaque cookie. Never trusts client-supplied store identifiers. */
export const sessionMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const cfg = c.get('config');
  const token = getCookie(c, cookieName(cfg.secureCookies));
  if (token && /^[0-9a-f]{64}$/.test(token)) {
    const db = c.get('db');
    const now = c.get('now')();
    const id = await sha256Hex(token);
    const row = await db.first<{
      id: string;
      user_id: string;
      pharmacy_id: string;
      csrf_token: string;
      last_seen_at: string;
      expires_at: string;
      email: string;
      display_name: string;
      is_demo: number;
      platform_admin: number;
      disabled: number;
      role: 'owner' | 'staff' | null;
      permissions: string | null;
      slug: string;
      status: string;
    }>(
      `SELECT s.id, s.user_id, s.pharmacy_id, s.csrf_token, s.last_seen_at, s.expires_at,
              u.email, u.display_name, u.is_demo, u.platform_admin, u.disabled, m.role, m.permissions, p.slug, p.status
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         JOIN pharmacies p ON p.id = s.pharmacy_id
         LEFT JOIN memberships m ON m.user_id = s.user_id AND m.pharmacy_id = s.pharmacy_id
        WHERE s.id = ?`,
      [id],
    );
    const idleLimit = new Date(now.getTime() - SESSION_IDLE_MINUTES * 60_000).toISOString();
    const valid =
      row &&
      row.role &&
      !row.disabled &&
      row.status === 'active' &&
      row.expires_at > nowIso(now) &&
      row.last_seen_at > idleLimit &&
      !(cfg.mode === 'production' && row.is_demo);
    if (row && !valid) {
      await db.run('DELETE FROM sessions WHERE id = ?', [row.id]);
    } else if (row && valid) {
      if (now.getTime() - Date.parse(row.last_seen_at) > 60_000)
        await db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', [nowIso(now), row.id]);
      const perms: Permission[] =
        row.role === 'owner' ? ['inventory_edit', 'import', 'publish', 'profile_edit', 'export'] : safeJsonArray(row.permissions).filter(p=>p !== 'publish');
      const info: SessionInfo = {
        sessionId: row.id,
        userId: row.user_id,
        email: row.email,
        displayName: row.display_name,
        isDemo: !!row.is_demo,
        pharmacyId: row.pharmacy_id,
        slug: row.slug,
        role: row.platform_admin && row.role === 'owner' ? 'admin' : row.role!,
        permissions: perms,
        csrfToken: row.csrf_token,
        expiresAt: row.expires_at,
      };
      c.set('session', info);
    }
  }
  await next();
};

function safeJsonArray(s: string | null): Permission[] {
  try {
    const v = JSON.parse(s ?? '[]');
    return Array.isArray(v) ? (v.filter((x) => typeof x === 'string') as Permission[]) : [];
  } catch {
    return [];
  }
}

/** Origin check for every state-changing request (defence in depth with SameSite=Strict + CSRF token). */
export function checkOrigin(c: Context<AppEnv>): void {
  const origin = c.req.header('origin');
  if (!origin) {
    // Non-browser clients (tests, curl) omit Origin. Browsers always send it on cross-site POSTs.
    if (c.get('config').mode === 'production') throw new ApiError(403, 'origin_required', 'Origin header required');
    return;
  }
  const self = new URL(c.req.url).origin;
  const allowed = [self, ...c.get('config').allowedOrigins];
  if (!allowed.includes(origin)) throw new ApiError(403, 'bad_origin', 'Cross-site request blocked');
}

export const requireSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const s = c.get('session');
  if (!s) throw unauthorized();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    checkOrigin(c);
    const header = c.req.header('x-csrf-token') ?? '';
    if (header.length !== s.csrfToken.length || header !== s.csrfToken)
      throw new ApiError(403, 'csrf_failed', 'Security token missing or expired. Reload the page and try again.');
  }
  await next();
};

export function requirePermission(c: Context<AppEnv>, p: Permission): SessionInfo {
  const s = c.get('session');
  if (!s) throw unauthorized();
  if (!s.permissions.includes(p)) throw forbidden();
  return s;
}
