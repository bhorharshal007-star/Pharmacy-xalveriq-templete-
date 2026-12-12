/**
 * Provision a new client pharmacy LOCALLY. Never deploys, never contacts external services.
 *
 *   npm run client:create -- --slug city-care-pharmacy --name "City Care Pharmacy" --email owner@example.com
 *       [--city Pune] [--state Maharashtra] [--phone "+91 ..."] [--package starter|standard|managed] [--db path]
 *
 * Writes clients/<slug>/client.json (non-secret metadata only), creates the store, its disclosure checklist and
 * an owner account with a generated one-time password that is printed ONCE and never written to disk.
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { openSqlite } from '../server/sqlite-adapter.ts';
import { dbPath, loadDotEnv } from '../server/config.ts';
import { migrate } from './lib/migrations.ts';
import { createStore, createUser } from './lib/provision.ts';
import { createApp } from '../worker/app.ts';

loadDotEnv();

function args(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Error(`Missing value for ${a}`);
    out[a.slice(2)] = v;
    i++;
  }
  return out;
}

const schema = z.strictObject({
  slug: z.string().regex(/^[a-z0-9-]{3,48}$/, 'slug: 3-48 chars of a-z, 0-9, -'),
  name: z.string().trim().min(2).max(120),
  email: z.email().max(254),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(30).optional(),
  package: z.enum(['starter', 'standard', 'managed']).default('standard'),
  db: z.string().optional(),
});

const parsed = schema.safeParse(args(process.argv.slice(2)));
if (!parsed.success) {
  console.error('[client:create] invalid input:');
  for (const i of parsed.error.issues) console.error(`  - ${i.path.join('.') || '(args)'}: ${i.message}`);
  process.exit(1);
}
const input = parsed.data;
if (/demo/.test(input.slug)) {
  console.error('[client:create] slugs containing "demo" are reserved for the demo store.');
  process.exit(1);
}

const file = input.db ? resolve(input.db) : dbPath();
const { db, raw } = openSqlite(file);
migrate(raw);
if (raw.prepare('SELECT 1 FROM pharmacies WHERE slug = ?').get(input.slug)) {
  console.error(`[client:create] a store with slug "${input.slug}" already exists in ${file}.`);
  process.exit(1);
}
if (raw.prepare('SELECT 1 FROM users WHERE email = ? COLLATE NOCASE').get(input.email)) {
  console.error('[client:create] that owner email already has an account.');
  process.exit(1);
}

const password = randomBytes(12).toString('base64url') + '#9a';
const pharmacyId = await createStore(db, {
  slug: input.slug,
  isDemo: false,
  profile: { business_name: input.name, city: input.city, state: input.state, phone: input.phone, hours: [], services: [] },
});
await createUser(db, { email: input.email, displayName: `${input.name} owner`, password, isDemo: false, pharmacyId, role: 'owner' });

// Smoke test against the in-process app (demo mode, local only): public profile + owner login.
const app = createApp();
const env = { db, APP_MODE: 'demo', DEFAULT_STORE_SLUG: input.slug, clientIp: '127.0.0.1' };
const pub = await app.request(`/api/public/pharmacy/${input.slug}`, {}, env);
const login = await app.request(
  '/api/auth/login',
  { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: input.email, password }) },
  env,
);
raw.close();

const dir = resolve('clients', input.slug);
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
writeFileSync(
  resolve(dir, 'client.json'),
  JSON.stringify(
    {
      slug: input.slug,
      businessName: input.name,
      ownerEmail: input.email,
      package: input.package,
      createdAt: new Date().toISOString(),
      database: file,
      status: 'provisioned-locally',
      nextSteps: [
        'Owner signs in and changes the one-time password',
        'Fill Business Information, Drug Licence and Pharmacist pages from documents the owner provides',
        'Verify every disclosure checklist item with the owner; nothing is assumed approved',
        'Import stock, review the draft, publish',
        'Deployment only after written approval (see docs/DEPLOYMENT.md)',
      ],
    },
    null,
    2,
  ) + '\n',
);

console.log(`[client:create] store "${input.slug}" created in ${file}`);
console.log(`[client:create] smoke test: public profile ${pub.status}, owner login ${login.status}`);
console.log(`[client:create] owner: ${input.email}`);
console.log(`[client:create] one-time password (shown once, not saved): ${password}`);
console.log('[client:create] metadata: clients/' + input.slug + '/client.json — nothing was deployed.');
if (pub.status !== 200 || login.status !== 200) process.exit(3);
