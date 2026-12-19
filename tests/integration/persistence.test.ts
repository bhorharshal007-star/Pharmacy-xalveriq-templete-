import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { openSqlite } from '../../server/sqlite-adapter.ts';
import { migrate } from '../../scripts/lib/migrations.ts';
import { seedDemo, DEMO_USERS, DEMO_SLUG } from '../../scripts/lib/seed-demo.ts';
import { createApp } from '../../worker/app.ts';
import type { Bindings } from '../../worker/env.ts';

describe('shared persistent publication', () => {
  it('keeps an owner publication visible after closing and reopening SQLite', async () => {
    const folder=mkdtempSync(join(tmpdir(),'xalveriq-persistence-'));
    const file=join(folder,'pharmacy.db');
    const first=openSqlite(file);
    try {
      migrate(first.raw,resolve(process.cwd(),'migrations'));
      await seedDemo(first.db);
      const app=createApp();
      const env:Bindings={db:first.db,APP_MODE:'demo',clientIp:'test'};
      const request=(path:string,method:string,body?:unknown,cookie?:string,csrf?:string) => app.request(path,{method,headers:{'content-type':'application/json',...(cookie?{cookie}:{}),...(csrf?{'x-csrf-token':csrf}:{})},...(body?{body:JSON.stringify(body)}:{})},env);
      const login=await request('/api/auth/login','POST',DEMO_USERS.owner);
      expect(login.status).toBe(200);
      const cookie=login.headers.get('set-cookie')!.split(';')[0];
      const csrf=(await login.json() as {csrfToken:string}).csrfToken;
      expect((await request('/api/owner/inventory','POST',{name:'Persistent publication sample',composition:'Test ingredient',quantity:5},cookie,csrf)).status).toBe(201);
      const draft=await request('/api/owner/draft','GET',undefined,cookie);
      const d=await draft.json() as {draftRevision:number;currentPublicationId:string|null};
      expect((await request('/api/owner/publications','POST',{expectedRevision:d.draftRevision,expectedPublicationId:d.currentPublicationId,confirm:true},cookie,csrf)).status).toBe(201);
      first.raw.close();
      const second=openSqlite(file);
      try {
        const live=createApp();
        const response=await live.request(`/api/public/pharmacy/${DEMO_SLUG}/inventory?q=persistent+publication+sample`,undefined,{db:second.db,APP_MODE:'demo'});
        expect(response.status).toBe(200);
        const result=await response.json() as {total:number;items:{composition:string}[]};
        expect(result.total).toBe(1);
        expect(result.items[0].composition).toBe('Test ingredient');
      } finally {second.raw.close();}
    } finally {
      try {first.raw.close();} catch { /* already closed */ }
      const safeRoot=resolve(tmpdir())+sep;
      if (resolve(folder).startsWith(safeRoot) && basename(folder).startsWith('xalveriq-persistence-')) rmSync(folder,{recursive:true,force:true});
    }
  });
});
