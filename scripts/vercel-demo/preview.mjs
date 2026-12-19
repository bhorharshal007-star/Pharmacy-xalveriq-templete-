
// Local parity check of the assembled static assets and the read-only serverless handler.
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
process.chdir('deploy/vercel-demo');
const { GET } = await import(pathToFileURL(resolve('api/index.mjs')).href);
const app=new Hono();
const headers=JSON.parse(readFileSync('vercel.json','utf8')).headers[0].headers;
app.use('*',async(c,next)=>{
  await next();
  for (const {key,value} of headers) c.res.headers.set(key,value);
});
app.all('/api/*',c=>GET(c.req.raw));
app.all('/basic',c=>GET(c.req.raw));
app.all('/basic/*',c=>GET(c.req.raw));
app.use('/*',serveStatic({root:'./public'}));
app.get('*',c=>c.html(readFileSync('public/index.html','utf8')));
serve({hostname:'127.0.0.1', port:8789, fetch:app.fetch});
