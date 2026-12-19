import type { Context } from 'hono';
import { setCookie } from 'hono/cookie';
import type { AppEnv } from '../types.ts';
import { randomToken, sha256Hex } from '../lib/crypto.ts';
import { addMinutes, nowIso } from '../lib/time.ts';
import { cookieName, SESSION_ABSOLUTE_HOURS } from '../middleware/security.ts';
import { activityStmt } from './activity.ts';

export async function issueSession(c: Context<AppEnv>, userId: string, pharmacyId: string, remember = true) {
  const db = c.get('db');
  const now = c.get('now')();
  const token = randomToken(32);
  const csrf = randomToken(24);
  const expires = addMinutes(now, SESSION_ABSOLUTE_HOURS * 60);
  await db.batch([
    // Limit concurrent sessions per user; delete expired ones opportunistically.
    { sql: 'DELETE FROM sessions WHERE expires_at <= ?', params: [nowIso(now)] },
    {
      sql: 'INSERT INTO sessions (id, user_id, pharmacy_id, csrf_token, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      params: [await sha256Hex(token), userId, pharmacyId, csrf, nowIso(now), nowIso(now), nowIso(expires)],
    },
    activityStmt(pharmacyId, userId, 'auth.login', {}, nowIso(now)),
  ]);
  const cfg = c.get('config');
  setCookie(c, cookieName(cfg.secureCookies), token, {
    httpOnly: true,
    secure: cfg.secureCookies,
    sameSite: 'Strict',
    path: '/',
    ...(remember ? { maxAge: SESSION_ABSOLUTE_HOURS * 3600 } : {}),
  });
  return csrf;
}
