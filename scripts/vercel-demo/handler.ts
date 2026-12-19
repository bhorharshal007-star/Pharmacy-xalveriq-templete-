/**
 * Vercel function for the PUBLIC DEMO only (fictional store, read-mostly).
 * Same Hono app as the Worker and the Node server, in production mode: public pages open, every demo login refused.
 * Only public reads are routed. The stripped snapshot database is opened read-only.
 */
import { join } from 'node:path';
import { createApp } from '../../worker/app.ts';
import { DatabaseSync } from 'node:sqlite';
import type { Db } from '../../worker/lib/db.ts';

declare const __PUBLIC_BASE_URL__: string;

const SRC = join(process.cwd(), 'data', 'demo.db');
const raw = new DatabaseSync(SRC,{readOnly:true});
const db:Db = {
  async all<T>(sql:string,args=[]) {return raw.prepare(sql).all(...args) as T[];},
  async first<T>(sql:string,args=[]) {return (raw.prepare(sql).get(...args) as T|undefined) ?? null;},
  async run(){throw Error('Read-only preview');},
  async batch(){throw Error('Read-only preview');}
};

const env = {
  APP_MODE: 'production',
  PUBLIC_BASE_URL: __PUBLIC_BASE_URL__,
  DEFAULT_STORE_SLUG: 'sharma-medical-store-demo',
};
const app = createApp();

async function handler(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname;
  if (!['GET','HEAD'].includes(request.method) || !(path.startsWith('/api/public/') || path==='/basic' || path.startsWith('/basic/')))
    return new Response('Public demonstration only',{status:403,headers:{'Cache-Control':'no-store'}});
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
