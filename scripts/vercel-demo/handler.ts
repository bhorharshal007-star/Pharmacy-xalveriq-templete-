/**
 * Vercel function for the PUBLIC DEMO only (fictional store, read-mostly).
 * Same Hono app as the Worker and the Node server, in production mode: public pages open, every demo login refused.
 * The bundled demo database is copied to the temp folder (/tmp) per instance, so writes (rate limits) are temporary and never shared.
 */
import { copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createApp } from '../../worker/app.ts';
import { openSqlite } from '../../server/sqlite-adapter.ts';

declare const __PUBLIC_BASE_URL__: string;

const SRC = join(process.cwd(), 'data', 'demo.db');
const DB = join(tmpdir(), 'xalveriq-pharmacy-demo.db');
if (!existsSync(DB)) copyFileSync(SRC, DB);
const { db } = openSqlite(DB);

const env = {
  APP_MODE: 'production',
  PUBLIC_BASE_URL: __PUBLIC_BASE_URL__,
  DEFAULT_STORE_SLUG: 'sharma-medical-store-demo',
};
const app = createApp();

async function handler(request: Request): Promise<Response> {
  const ip = (request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown').trim();
  return app.fetch(request, { ...env, db, clientIp: ip });
}

export const GET = handler;
export const HEAD = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
