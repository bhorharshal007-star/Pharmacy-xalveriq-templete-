# Xalveriq Pharmacy Discovery — local handover

Source: `C:\Users\bhorh\Downloads\Xalveriq-Pharmacy-Solutions`.
This guide describes the current code. Source was pushed to Harshal's GitHub repository. The fictional public preview was updated on Vercel; its database remains read-only. No production database or owner account was created.

## Local run

```powershell
cd 'C:\Users\bhorh\Downloads\Xalveriq-Pharmacy-Solutions'
npm ci
npm run db:reset # first-time disposable fictional demo only
npm run build
npm start
```

The fictional local site is [http://127.0.0.1:8787/](http://127.0.0.1:8787/), owner login is [/login](http://127.0.0.1:8787/login), and dashboard is [/dashboard](http://127.0.0.1:8787/dashboard). Use `npm run db:reset` **only for a disposable fictional demo database**; it deletes the selected database. For an existing database, use `npm run db:migrate:local` instead. The local SQLite path is `DB_PATH` or `.data/pharmacy.db`. Restart `npm start` after a build because the server reads the HTML entrypoint at startup.

The public storefront and dashboard use the same Hono API and database. Inventory saves are private drafts. An authorised owner or administrator can use **Save & Publish** to save the draft and publish a new atomic snapshot. If snapshot validation fails, the saved draft remains private and the previous public snapshot remains live. The public API revalidates on each request; an already-open storefront refreshes when it regains focus or within 60 seconds while visible. Staff edits remain drafts.

To provision a new local pharmacy owner in a separate persistent SQLite file, run `npm run client:create -- --slug city-care-pharmacy --name "City Care Pharmacy" --email owner@example.com`. The command prints a one-time owner password and writes non-secret client metadata under `clients/city-care-pharmacy/`. Run `npm run client:serve -- --slug city-care-pharmacy` for its private local preview. Use a verified real store name and owner email for a real client; do not seed fictional records into that database.

## Access and recovery

The owner can create staff accounts at `/dashboard/staff`. The server generates a one-time password, shows it once, and stores only its hash. Share it through a secure private channel and ask staff to change it in Settings. Saving a permission change or removing staff ends that person's existing sessions. Staff cannot publish.

The fictional administrator signs in at `/login?workspace=admin` and lands at `/admin`. The console lists only assigned pharmacies, their actual stock counts, pending changes and publication times. **Manage pharmacy** opens that store's existing dashboard for editing and publication. A fresh demo reset seeds the account; `npm run demo:admin` adds it to an existing fictional demo without resetting data. Its local credentials are in `README.md` and are refused in production mode.

Only an operator with database access can grant the platform administrator flag. The administrator receives access **only** to pharmacies listed as owner memberships. Back up the database, run migrations, then use:

```powershell
$env:DB_PATH='C:\path\to\persistent\pharmacy.db'
npm run db:migrate:local
npm run admin:authorize -- --email admin@example.com --name 'Xalveriq Administrator' --store pharmacy-slug
```

Repeat `admin:authorize` with the same email and another slug to grant another pharmacy. The first run prints a one-time password. After sign-in, the administrator switches among authorised pharmacies in the dashboard header. To reset an account after verifying the request through the support process:

```powershell
$env:DB_PATH='C:\path\to\persistent\pharmacy.db'
npm run account:reset -- --email owner@example.com
```

This ends all sessions and prints a new one-time password. The login page's **Forgot password?** link opens [Xalveriq support](https://xalveriq.vercel.app/#contact). There is no self-service email reset or mail sender.

## Authentication providers

Email/password works locally with PBKDF2 hashes, opaque HTTP-only cookies, CSRF and origin checks, rate limiting, and an absolute 12-hour session limit. **Remember me** keeps the cookie across browser restarts within that limit; leaving it clear uses a browser-session cookie. Demo users are refused in production mode.

Google OAuth is implemented but inactive until a Web application OAuth client is configured. Register `http://127.0.0.1:8787/api/auth/google/callback` locally; use `https://<owner-domain>/api/auth/google/callback` for a hosted site. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in local `.env` or Worker secrets. The Google account must match an existing enabled member; signing in does not create owner access. `/login?preview=providers` shows a **disabled**, clearly labelled Google design preview in local demo mode.

Facebook OAuth and SMS OTP code paths are implemented but inactive without provider credentials. For Facebook, create a Meta app, register `https://<owner-domain>/api/auth/facebook/callback`, then set `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET` server-side. An existing member signs in with email first and links their Facebook identity in Settings; Facebook email alone never grants access. For SMS, create a Twilio Verify service and set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_VERIFY_SERVICE_SID` server-side. The member signs in with email, re-enters their password and verifies their mobile number in Settings before OTP login works. OTP flows expire after 10 minutes, limit attempts and resends, and only send to linked accounts at login. India SMS delivery may require sender and template registration. Test provider callbacks and delivery on the actual domain before enabling them. The login page omits unconfigured methods.

## Production path

The intended hosting stack is Cloudflare Workers with D1 and the `migrations/` directory. `wrangler.toml` still contains a placeholder database ID; no D1 instance is connected. After approval and a verified backup: create the D1 database, replace the ID, apply migrations with `npx wrangler d1 migrations apply pharmacy_db --remote`, set `APP_MODE=production`, `PUBLIC_BASE_URL=https://<domain>`, `DEFAULT_STORE_SLUG=<slug>`, and secrets, provision real records, build, then deploy. Test authentication, publication, rollback, and isolation on the hosted origin before using a real counter QR. Do not import the fictional demo accounts into production.

The existing Git remote is `https://github.com/bhorharshal007-star/Pharmacy-xalveriq-templete-.git`. Source was pushed to its `main` branch. A writable production deployment still needs a persistent database: the current Vercel function bundles a read-only fictional snapshot, and neither Vercel project has database environment variables or an installed storage integration. A custom domain should point to the approved backend, have HTTPS enabled, and match `PUBLIC_BASE_URL` and OAuth redirect settings.

For SQLite backup and restore, stop writes, run `npm run db:backup`, inspect the generated file under `backups/`, and use `npm run db:restore -- backups/<file>.db` on the intended **stopped** local instance. Test a restore in an isolated directory first. D1 needs its own managed backup/export plan before commercial use.

## Verified scope and remaining dependencies

Locally: shared database, owner/staff/admin role checks, inventory draft and publication, search, prices where configured, profile settings, CSV/XLSX import, activity details, backup commands, English/Hindi UI, and configurable Google, Facebook and Twilio Verify code paths are present. The public Vercel fictional demo is a read-only export and does not receive local dashboard edits. Production database provisioning, provider credentials and approvals, self-service recovery, messaging, commercial billing/subscriptions, real-pharmacy data, and a security review still require external setup and verification. A branch currently uses its own pharmacy ID and publication scope.
