import { resolve } from 'node:path';
import { openSqlite } from '../server/sqlite-adapter.ts';
import { migrate } from '../scripts/lib/migrations.ts';
import { seedDemo, DEMO_USERS } from '../scripts/lib/seed-demo.ts';
import { createApp } from '../worker/app.ts';
import type { Bindings } from '../worker/env.ts';

export async function setup(envOverrides: Partial<Bindings> = {}) {
  const { db, raw } = openSqlite(':memory:');
  migrate(raw, resolve(process.cwd(), 'migrations'));
  const seeded = await seedDemo(db);
  const app = createApp();
  const env: Bindings = { db, APP_MODE: 'demo', clientIp: '10.0.0.1', ...envOverrides };
  const req = (path: string, init: RequestInit & { cookie?: string; csrf?: string } = {}) => {
    const headers = new Headers(init.headers);
    if (init.cookie) headers.set('cookie', init.cookie);
    if (init.csrf) headers.set('x-csrf-token', init.csrf);
    if (init.body && typeof init.body === 'string' && !headers.has('content-type')) headers.set('content-type', 'application/json');
    return app.request(path, { ...init, headers }, env);
  };
  const login = async (who: keyof typeof DEMO_USERS = 'owner', extra: Record<string, unknown> = {}) => {
    const res = await req('/api/auth/login', { method: 'POST', body: JSON.stringify({ ...DEMO_USERS[who], ...extra }) });
    if (res.status !== 200) throw new Error(`login failed ${res.status} ${await res.text()}`);
    const setCookie = res.headers.get('set-cookie') ?? '';
    const cookie = setCookie.split(';')[0];
    const { csrfToken } = (await res.json()) as { csrfToken: string };
    return { cookie, csrf: csrfToken };
  };
  const json = async <T = Record<string, unknown>>(res: Response) => (await res.json()) as T;
  const publish = async (a:Awaited<ReturnType<typeof login>>)=>{
    const draft=await json(await req('/api/owner/draft',a));
    const r=await req('/api/owner/publications',{...a,method:'POST',body:JSON.stringify({expectedRevision:draft.draftRevision,expectedPublicationId:draft.currentPublicationId,confirm:true})});
    if(r.status!==201)throw Error(await r.text());
  };
  return { db, raw, app, env, req, login, json, seeded, publish };
}

export function uploadForm(name: string, content: Uint8Array | string, extra: Record<string, string> = {}) {
  const fd = new FormData();
  fd.append('file', new Blob([content as BlobPart]), name);
  for (const [k, v] of Object.entries(extra)) fd.append(k, v);
  return fd;
}
