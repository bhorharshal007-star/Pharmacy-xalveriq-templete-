# Shared Cloudflare deployment

Start with [the audit and architecture](docs/live-plan.md) and [API, security and operations](docs/operations.md). The current shared deployment is **staging only**. The older demo notes below cover separate local or frozen demonstrations. Do not follow those deployment paths for multi-tenant service.

# Xalveriq Pharmacy Solutions

A reusable pharmacy website + owner dashboard from Xalveriq. Customers check medicine availability, licence and pharmacist details. Owners upload stock files (CSV/Excel), review a **private draft**, and **publish** when ready. Every publication is kept, so they can roll back.

> This repository runs **locally only**. Nothing is deployed, no paid services are used, and all demo data is fictional ("Sharma Medical Store — Demo").

## Requirements

- Windows, macOS or Linux with **Node.js 22.13+** (tested on Node 24.14). No Python and no database server are needed: it uses Node's built-in SQLite.

## Quick start (Windows PowerShell)

```powershell
npm install
```

```powershell
npm run db:reset
```

```powershell
npm run build
```

```powershell
npm start
```

Open **http://127.0.0.1:8787** for the public site and **http://127.0.0.1:8787/login** for the owner dashboard.

For development with hot reload (API on 8787 + Vite on 5173), run this and open **http://127.0.0.1:5173**:

```powershell
npm run dev
```

## Demo logins (local demo only)

| Role | Email | Password |
|---|---|---|
| Owner | `owner@demo.local` | `DemoOwner#2026` |
| Staff (edit + import, cannot publish) | `staff@demo.local` | `DemoStaff#2026` |
| Owner of isolation fixture store B | `owner-b@demo.local` | `DemoOwnerB#2026` |
| Xalveriq administrator (fictional local demo) | `admin@demo.local` | `DemoAdmin#2026` |

Demo accounts are flagged `is_demo` and are **refused when `APP_MODE=production`**. `db:seed` and `db:reset` also refuse to run outside demo mode.

An existing fictional demo database can receive the administrator account without a reset using `npm run demo:admin`. Sign in at `/login?workspace=admin` to open `/admin`; the command refuses non-demo pharmacies.

Google, Facebook and SMS OTP are shown on the login page only when their real provider credentials are configured. Google uses `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`; register `/api/auth/google/callback` on the exact hosted origin. Facebook uses `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET`; register `/api/auth/facebook/callback`. Sign in with email first, then link Facebook in Settings. SMS uses Twilio Verify (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`); sign in with email, then verify and link the account's mobile number in Settings. No provider creates a pharmacy membership. Keep every secret in server environment variables, never in the repository or frontend bundle.

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Serves the API and the built site on 127.0.0.1:8787 (restart after `npm run build`) |
| `npm run dev` | API + Vite dev server |
| `npm run db:reset` | Deletes `.data/pharmacy.db` and reseeds the demo (demo mode only) |
| `npm run db:seed` | Seeds the demo if not present |
| `npm run db:backup` | Consistent copy to `backups/` |
| `npm run db:restore -- backups/<file>.db` | Validates, keeps a safety copy, restores (stop the server first) |
| `npm run demo:files` | Regenerates sample CSV/XLSX files in `demo-data/` and `public/samples/` |
| `npm run client:create -- --slug <slug> --name "<name>" --email <owner email>` | Provisions a new customer locally in its own database, with optional branding, stock import and publish (see `docs/CLIENT_ONBOARDING.md`) |
| `npm run client:serve -- --slug <slug>` | Runs that one customer's private local preview on its own port (default 8790) |
| `npm run lint` / `npm run typecheck` / `npm test` / `npm run test:e2e` / `npm run build` | Quality checks |
| `npm run dev:worker` | Optional: Cloudflare Workers local runtime (`wrangler dev --local`) |

## Sample files

`demo-data/sample-inventory.csv` (85 rows), `demo-data/sample-inventory.xlsx` (sheets "Stock" + "Billing export" with billing-style headers), `demo-data/invalid-inventory.csv` and `demo-data/duplicate-inventory.csv` for the error paths.

## Configuration

Copy `.env.example` to `.env` if you need overrides. `APP_MODE` is `demo` (default), `preview` or `production`. Outside demo mode the app **refuses to start serving** unless `PUBLIC_BASE_URL` is an `https://` URL.

## Documentation

`docs/IMPLEMENTATION_STATUS.md` (progress and real test results) · `docs/PRD.md` · `docs/ARCHITECTURE.md` · `docs/DATABASE.md` · `docs/API.md` · `docs/SECURITY.md` · `docs/TEST_PLAN.md` · `docs/DEPLOYMENT.md` · `docs/CLIENT_ONBOARDING.md` · `docs/REGULATORY_CHECKLIST.md` · `docs/BILLING_SOFTWARE_IMPORTS.md` · `docs/XALVERIQ_INTEGRATION.md`

For the latest local setup, staff access, platform administrator authorization, recovery, and provider status, see `docs/LOCAL_HANDOVER.md`.

## What this product does not do

No patient accounts, prescriptions, online medicine sales, diagnoses or medical advice. It does not claim government approval or official integration with any billing software.

## Google sign-in for owners and staff

Use a Google Cloud OAuth client of type **Web application**. Add the exact authorised redirect URI for the owner app. The local default is http://127.0.0.1:8787/api/auth/google/callback. For a hosted owner app, set PUBLIC_BASE_URL to its HTTPS origin and register that origin followed by /api/auth/google/callback. Configure the consent screen and add test users if the app is in testing.

Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the owner server's local .env or Worker secrets and restart. Open /login at the registered origin. A first Google sign-in links a verified Gmail or Google Workspace address to an existing enabled pharmacy member. Subsequent sign-ins use the Google subject. Other email providers can use the pharmacy password. The public sample storefront keeps its own read-only build.

## Editable local storefront

Serve the full application on port 8787. Its public catalogue, staff inventory editor and owner publication screen use the same SQLite database. To open earlier port 8789 bookmarks against this app, run `node scripts/storefront-alias.mjs` in a second terminal. Run the independent frozen demo preview on 8789 only when testing the standalone export.
