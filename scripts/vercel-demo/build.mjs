// Builds deploy/vercel-demo/ for the PUBLIC DEMO on Vercel (fictional store only).
// Usage: npm run demo:vercel -- https://<project>.vercel.app
// Requires: npm run build  and  npm run demo:export  first. Deploy: cd deploy/vercel-demo && vercel deploy --prod
import { build } from 'esbuild';
import { build as buildSite } from 'vite';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

const url = process.argv[2];
if (!url || !/^https:\/\/[a-z0-9.-]+$/.test(url)) {
  console.error('Give the public https address, e.g. npm run demo:vercel -- https://xalveriq-pharmacy-demo.vercel.app');
  process.exit(2);
}
for (const f of ['dist/index.html', '.data/public-demo.db']) {
  if (!existsSync(f)) { console.error(`Missing ${f}: run npm run build and npm run demo:export first.`); process.exit(2); }
}

const OUT = 'deploy/vercel-demo';
// Clear the old bundle but keep the Vercel project link (.vercel/) so redeploys go to the same project.
if (existsSync(OUT)) for (const f of ['api', 'data', 'public', 'package.json', 'vercel.json']) rmSync(`${OUT}/${f}`, { recursive: true, force: true });
mkdirSync(`${OUT}/api`, { recursive: true });
mkdirSync(`${OUT}/data`, { recursive: true });

process.env.VITE_PUBLIC_DEMO='1';
await buildSite({build:{outDir:OUT+'/public',copyPublicDir:false}});
for (const file of ['favicon.svg','robots.txt']) if(existsSync('public/'+file)) cpSync('public/'+file,OUT+'/public/'+file);
// Kept outside public/: only the function can read it.
cpSync('.data/public-demo.db', `${OUT}/data/demo.db`);

await build({
  entryPoints: ['scripts/vercel-demo/handler.ts'],
  outfile: `${OUT}/api/index.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  define: { __PUBLIC_BASE_URL__: JSON.stringify(url) },
  banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
  logLevel: 'warning',
});

const csp = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
writeFileSync(`${OUT}/package.json`, JSON.stringify({ private: true, type: 'module', engines: { node: '24.x' } }, null, 2) + '\n');
writeFileSync(`${OUT}/vercel.json`, JSON.stringify({
  $schema: 'https://openapi.vercel.sh/vercel.json',
  framework: null,
  buildCommand: '',
  installCommand: '',
  outputDirectory: 'public',
  functions: { 'api/index.mjs': { includeFiles: 'data/demo.db', memory: 1024, maxDuration: 10 } },
  rewrites: [
    { source: '/api/:path*', destination: '/api/index' },
    { source: '/basic', destination: '/api/index' },
    { source: '/basic/:path*', destination: '/api/index' },
    { source: '/(.*)', destination: '/index.html' },
  ],
  headers: [
    { source: '/(.*)', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Content-Security-Policy', value: csp },
      // Fictional demo store: keep it out of search results so nobody mistakes it for a real pharmacy.
      { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
    ] },
    { source: '/assets/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
  ],
}, null, 2) + '\n');
console.log(`[demo:vercel] ${OUT} ready for ${url}`);
