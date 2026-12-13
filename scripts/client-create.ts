/**
 * Provision a new client pharmacy LOCALLY. Never deploys, never contacts external services.
 *
 *   npm run client:create -- --slug city-care-pharmacy --name "City Care Pharmacy" --email owner@example.com
 *       [--city Pune] [--state Maharashtra] [--phone "+91 ..."] [--package starter|standard|managed]
 *       [--tagline "..."] [--accent "#0b8043"] [--language en|hi] [--services "Home delivery;Wheelchair access"]
 *       [--fictional yes] [--import stock.csv|stock.xlsx] [--publish yes] [--port 8790] [--db path]
 *
 * Each customer gets its OWN database file (default .data/clients/<slug>.db), so branding, inventory, users and
 * private data never share storage with the demo or another customer. Shared code stays in the repository.
 * Writes clients/<slug>/client.json (non-secret metadata), clients/<slug>/preview.env (local preview settings)
 * and clients/<slug>/deploy.env.example (placeholders only). The owner's one-time password is printed ONCE and
 * never written to disk. --fictional yes marks a sample store: demo banner, preview-only contact buttons.
 */
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { openSqlite } from '../server/sqlite-adapter.ts';
import { loadDotEnv } from '../server/config.ts';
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
  tagline: z.string().trim().max(160).optional(),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'accent: a colour like #0b8043').optional(),
  language: z.enum(['en', 'hi']).default('en'),
  services: z.string().max(1000).optional(),
  fictional: z.enum(['yes', 'no']).default('no'),
  import: z.string().optional(),
  publish: z.enum(['yes', 'no']).default('no'),
  port: z.coerce.number().int().min(1024).max(65535).default(8790),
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

const file = input.db ? resolve(input.db) : resolve('.data', 'clients', `${input.slug}.db`);
const demoDb = resolve('.data', 'pharmacy.db');
if (file === demoDb && !input.db) throw new Error('refusing to use the demo database');
if (input.import && !existsSync(resolve(input.import))) {
  console.error(`[client:create] import file not found: ${input.import}`);
  process.exit(1);
}
if (input.fictional === 'yes' && !/\.(invalid|test|example|local)$|@example\.(com|org)$/.test(input.email)) {
  console.error('[client:create] a fictional store must use a non-deliverable email (e.g. owner@sample.invalid).');
  process.exit(1);
}
mkdirSync(dirname(file), { recursive: true });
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
  isDemo: input.fictional === 'yes',
  profile: {
    business_name: input.name,
    tagline: input.tagline,
    city: input.city,
    state: input.state,
    phone: input.phone,
    accent_color: input.accent,
    default_language: input.language,
    hours: [],
    services: (input.services ?? '')
      .split(';')
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 30),
  },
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

// Optional initial stock, through the same import pipeline the dashboard uses (preview → confirm → publish).
let importSummary: Record<string, unknown> | null = null;
if (input.import && login.status === 200) {
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
  const { csrfToken } = (await login.json()) as { csrfToken: string };
  const h = { cookie, 'x-csrf-token': csrfToken };
  const fd = new FormData();
  fd.append('file', new Blob([readFileSync(resolve(input.import))]), basename(input.import));
  const prev = await app.request('/api/owner/import/preview', { method: 'POST', headers: h, body: fd }, env);
  const pj = (await prev.json()) as { importId?: string; counts?: Record<string, number>; error?: { message: string } };
  if (prev.status !== 200 || !pj.importId) {
    console.error('[client:create] import preview failed:', pj.error?.message ?? prev.status);
    process.exit(4);
  }
  const conf = await app.request(`/api/owner/import/${pj.importId}/confirm`, { method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'add' }) }, env);
  importSummary = { file: basename(input.import), preview: pj.counts, confirmed: conf.status === 200 };
  if (input.publish === 'yes') {
    const d = (await (await app.request('/api/owner/draft', { headers: h }, env)).json()) as { draftRevision: number; currentPublicationId: string | null };
    const pub = await app.request(
      '/api/owner/publications',
      { method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body: JSON.stringify({ expectedRevision: d.draftRevision, expectedPublicationId: d.currentPublicationId, note: 'Initial stock list', confirm: true }) },
      env,
    );
    importSummary.published = pub.status === 201;
  }
  await app.request('/api/auth/logout', { method: 'POST', headers: h }, env);
}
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
      database: relative(process.cwd(), file).replace(/\\/g, '/'),
      fictional: input.fictional === 'yes',
      branding: { accent: input.accent ?? null, language: input.language, tagline: input.tagline ?? null },
      initialStock: importSummary,
      localPreview: `npm run client:serve -- --slug ${input.slug}  →  http://127.0.0.1:${input.port}`,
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

// Local preview settings (no secrets). Demo mode is the only mode that runs on plain http://127.0.0.1.
writeFileSync(
  resolve(dir, 'preview.env'),
  [
    '# Local preview of this customer only. Generated by client:create; contains no secrets.',
    'APP_MODE=demo',
    `DEFAULT_STORE_SLUG=${input.slug}`,
    `DB_PATH=${relative(process.cwd(), file).replace(/\\/g, '/')}`,
    `PORT=${input.port}`,
    'HOST=127.0.0.1',
    '',
  ].join('\n'),
);
// Deployment template: placeholders only, filled in by the operator after written approval.
writeFileSync(
  resolve(dir, 'deploy.env.example'),
  [
    '# Copy outside the repository and fill in only after written approval. Never commit real values.',
    'APP_MODE=production   # or preview for a private https preview',
    `DEFAULT_STORE_SLUG=${input.slug}`,
    'PUBLIC_BASE_URL=https://<customer-domain-or-preview-host>',
    'ALLOWED_ORIGINS=https://<customer-domain-or-preview-host>',
    '',
  ].join('\n'),
);
console.log(`[client:create] store "${input.slug}" created in ${file}`);
if (importSummary) console.log('[client:create] initial stock:', JSON.stringify(importSummary));
console.log(`[client:create] smoke test: public profile ${pub.status}, owner login ${login.status}`);
console.log(`[client:create] owner: ${input.email}`);
console.log(`[client:create] one-time password (shown once, not saved): ${password}`);
console.log('[client:create] metadata: clients/' + input.slug + '/ (client.json, preview.env, deploy.env.example) — nothing was deployed.');
console.log(`[client:create] preview locally: npm run client:serve -- --slug ${input.slug}  →  http://127.0.0.1:${input.port}`);
if (pub.status !== 200 || login.status !== 200) process.exit(3);
