/**
 * Run the local server for ONE provisioned customer, using clients/<slug>/preview.env (its own database and port).
 *   npm run client:serve -- --slug green-cross-chemists-sample
 * The demo store on 8787 keeps running separately and is never touched.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const i = process.argv.indexOf('--slug');
const slug = i > -1 ? process.argv[i + 1] : undefined;
if (!slug || !/^[a-z0-9-]{3,48}$/.test(slug)) {
  console.error('usage: npm run client:serve -- --slug <customer-slug>');
  process.exit(1);
}
const envFile = resolve('clients', slug, 'preview.env');
if (!existsSync(envFile)) {
  console.error(`[client:serve] ${envFile} not found. Run client:create first.`);
  process.exit(1);
}
for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const m = /^\s*([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && !line.trim().startsWith('#')) process.env[m[1]] = m[2].trim();
}
if (process.env.APP_MODE !== 'demo') {
  console.error('[client:serve] local previews run in demo mode only (plain http on 127.0.0.1).');
  process.exit(1);
}
await import('../server/node-server.ts');
