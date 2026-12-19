// Local Node runtime: same Hono app as the Worker, backed by Node's built-in SQLite file.
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from '../worker/app.ts';
import { openSqlite } from './sqlite-adapter.ts';
import { dbPath, loadDotEnv } from './config.ts';
import { migrate } from '../scripts/lib/migrations.ts';
import { loadConfig } from '../worker/env.ts';

loadDotEnv();
const env = {
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
  FACEBOOK_APP_ID: process.env.FACEBOOK_APP_ID,
  FACEBOOK_APP_SECRET: process.env.FACEBOOK_APP_SECRET,
  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
  TWILIO_VERIFY_SERVICE_SID: process.env.TWILIO_VERIFY_SERVICE_SID,
  APP_MODE: process.env.APP_MODE,
  PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL,
  DEFAULT_STORE_SLUG: process.env.DEFAULT_STORE_SLUG,
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
};
const cfg = loadConfig(env); // throws (fail closed) on unsafe production/preview config
const { db, raw } = openSqlite(dbPath());
const applied = migrate(raw);
if (applied.length) console.log(`[db] applied migrations: ${applied.join(', ')}`);

const api = createApp();
const root = new Hono();
const dist = resolve(process.cwd(), 'dist');
const serveDist = existsSync(resolve(dist, 'index.html'));

root.all('*', async (c, next) => {
  const p = c.req.path;
  if (p.startsWith('/api/') || p === '/basic' || p.startsWith('/basic/')) {
    const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } }).incoming;
    return api.fetch(c.req.raw, { ...env, db, clientIp: incoming?.socket?.remoteAddress ?? 'unknown' });
  }
  return next();
});
if (serveDist) {
  const indexHtml = readFileSync(resolve(dist, 'index.html'), 'utf8');
  root.use('*', async (c, next) => {
    await next();
    c.res.headers.set('X-Content-Type-Options', 'nosniff');
    c.res.headers.set('X-Frame-Options', 'DENY');
    c.res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (cfg.mode !== 'production') c.res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    if ((c.res.headers.get('content-type') ?? '').includes('text/html'))
      c.res.headers.set(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
      );
    if (c.req.path.startsWith('/assets/')) c.res.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    else if ((c.res.headers.get('content-type') ?? '').includes('text/html')) c.res.headers.set('Cache-Control', 'no-cache');
  });
  root.use('/*', serveStatic({ root: './dist' }));
  root.get('*', (c) => c.html(indexHtml)); // SPA fallback
}

const port = Number(process.env.PORT ?? 8787);
const hostname = process.env.HOST ?? '127.0.0.1';
serve({ fetch: root.fetch, port, hostname }, () => {
  console.log(`[server] mode=${cfg.mode} listening on http://${hostname}:${port}${serveDist ? ' (serving dist/)' : ' (API only; run vite for UI)'}`);
});
