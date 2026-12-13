# Public demo (Cloudflare Workers, free plan)

A public link to the **fictional** "Sharma Medical Store — Demo" so visitors can try the pharmacy website. Nothing here is deployed until the owner approves it.

## What visitors can and can't do

| | Public demo |
|---|---|
| Home, medicine search, licence & pharmacist, contact pages | ✅ Open to everyone |
| Phone / WhatsApp buttons | Preview only (no real calls) |
| Owner dashboard | ❌ Locked: `APP_MODE=production` refuses every demo login, and every account has a random password nobody knows |
| Other stores, test data, sessions, activity logs | ❌ Not included |

Show the owner dashboard only by screen share from the local copy (`npm start`).

## How it was checked locally (13 Dec 2026)

- `npm run demo:export` → `.data/public-demo.sql`: 392 rows, one store, 124 medicines.
- Replayed into a fresh database with foreign-key checks on: 0 violations.
- Node server in production mode on the demo database: public pages, search and logo work; demo owner login refused; owner API 401; login without `Origin` refused; CSP and `X-Frame-Options: DENY` present.
- Not run: `wrangler dev --local`. On this PC, Windows Smart App Control blocks `workerd.exe`. The deploy runs on Cloudflare's servers, so it isn't affected.

## Deploy steps (run in PowerShell in this folder, after approval)

1. Sign in to Cloudflare (opens your browser; free account):
   `npx wrangler login`
2. Build the demo data:
   `npm run demo:export`
3. Create the free database, then copy the `database_id` it prints into `wrangler.toml` under `[[env.demo.d1_databases]]`:
   `npx wrangler d1 create xalveriq_pharmacy_demo`
4. Create the tables and load the demo data:
   `npx wrangler d1 migrations apply xalveriq_pharmacy_demo --env demo --remote`
   `npx wrangler d1 execute xalveriq_pharmacy_demo --env demo --remote --file .data/public-demo.sql`
5. Build and publish:
   `npm run build`
   `npx wrangler deploy --env demo`
6. Copy the `https://xalveriq-pharmacy-demo.<name>.workers.dev` address it prints into `PUBLIC_BASE_URL` in `wrangler.toml`, then run `npx wrangler deploy --env demo` again.

To refresh the demo data later: repeat step 2, then delete and reload. Ask Claude to do this.

## Before relying on it commercially

Read Cloudflare's current free-plan terms and limits. Don't assume any free plan suits business use without checking.

## Live on Vercel (13 Dec 2026)

**https://xalveriq-pharmacy-demo.vercel.app** · Vercel project `xalveriq-pharmacy-demo` (account bhorharshal007-star), separate from the Xalveriq website project.

How it works: the website files are served as static files; one Vercel function (`scripts/vercel-demo/handler.ts`) runs the same app in production mode against a read-only copy of the fictional demo data. Each server instance works on its own temporary copy, so nothing a visitor does is saved or shared.

Checked live: home, medicine search, licence pages 200; demo owner login refused; owner API 401; `/data/demo.db` and other bundle files not downloadable; `X-Robots-Tag: noindex`.

Redeploy after changes (PowerShell, in this folder):
`npm run build` → `npm run demo:export` → `npm run demo:vercel -- https://xalveriq-pharmacy-demo.vercel.app` → `cd deploy/vercel-demo` → `npx vercel deploy --prod`

Vercel's free Hobby plan is for non-commercial use. Treat this as a demo link only; client stores need a plan that allows commercial use.
