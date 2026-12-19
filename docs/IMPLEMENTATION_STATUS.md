# Implementation status — Xalveriq Pharmacy Solutions

Source of truth for progress. Last updated: **19 Dec 2026 (IST)**.
Status values: `pending` · `in progress` · `verified` · `blocked`.
"Verified" means the check below was actually run in this repository and passed.

## Readiness summary

| Track | State |
|---|---|
| **Local demo readiness** | **Ready.** Built app runs locally with a fictional store. Latest checks: 82 unit/integration and 14 browser tests passed. See the 19 December follow-up and `LOCAL_HANDOVER.md`. |
| **Commercial production readiness** | **Not ready.** Needs a real client's verified documents, regulatory verification, approved hosting (D1/Workers), a real domain, a password-reset flow and an independent security review. See "Open items". |

## Phases

| # | Phase | Status | Key files |
|---|---|---|---|
| 0 | Read spec (`01_BUILD_MASTER.md`, revised brief `converted.md`), plan | verified | — |
| 1 | Project scaffold: Vite + React 19 + strict TS, Hono API, scripts | verified | `package.json`, `vite.config.ts`, `tsconfig*.json`, `eslint.config.js` |
| 2 | Database schema + migrations (D1-compatible SQL) | verified | `migrations/0001_init.sql`, `migrations/0002_profile_branding.sql`, `scripts/lib/migrations.ts` |
| 3 | Auth: PBKDF2 passwords, opaque DB sessions, CSRF, origin check, throttling, roles | verified | `worker/routes/auth.ts`, `worker/middleware/security.ts`, `worker/lib/crypto.ts`, `worker/services/rate-limit.ts` |
| 4 | Inventory drafts: CRUD, search, sort, filters, bulk archive/restore/mark out of stock, optimistic concurrency | verified | `worker/routes/owner-inventory.ts`, `worker/services/inventory.ts` |
| 5 | CSV/XLSX import: preview, alias + manual mapping, validation, duplicates, add/merge/replace, error CSV, mapping profiles | verified | `worker/services/import-parse.ts`, `worker/services/import.ts` |
| 6 | Publish snapshots, diff, atomic publish, stale guard, rollback (restore as new version) | verified | `worker/services/publish.ts` |
| 7 | Public API + public website (home, medicine search, licence, pharmacist, about, contact, privacy, no-JS `/basic`) | verified | `worker/routes/public.ts`, `worker/routes/basic.ts`, `src/public-site/*` |
| 8 | Owner dashboard: overview, inventory, add medicine, upload stock, publication history, business information, drug licence, pharmacist, disclosure checklist, QR poster, reports, backup and export, settings, logout | verified | `src/owner-dashboard/*` |
| 9 | Bilingual UI (English/Hindi, 375+ keys), Google Sans Flex + Noto Sans Devanagari (OFL) | verified | `src/i18n/*`, `src/styles.css` |
| 10 | Real QR codes (SVG/PNG, A4 + compact print) | verified | `src/owner-dashboard/Qr.tsx`, `tests/unit/qr.test.ts` |
| 11 | Demo seed (2 fictional stores, 124 + fixture items, 2 publications), reset, backup, restore | verified | `scripts/*.ts`, `scripts/lib/seed-demo.ts`, `scripts/lib/demo-catalog.ts` |
| 12 | Client provisioning (`npm run client:create`) | verified | `scripts/client-create.ts` |
| 13 | Cloudflare Workers/D1 path prepared (not deployed) | verified (bundle dry run only) | `worker/index.ts`, `wrangler.toml` |
| 14 | Tests: unit, integration, E2E (Playwright) | verified | `tests/**` |
| 15 | Documentation | verified | `docs/*`, `README.md` |

## Commands run and actual results (13 Dec 2026)

| Command | Result |
|---|---|
| `npx eslint .` | 0 problems |
| `npm run typecheck` (frontend + worker tsconfigs) | 0 errors |
| `npx vitest run` | **6 files, 62 tests passed**, 0 failed (full log: `docs/testing/last-run.txt`) |
| `npx playwright test` | **9 passed**, 0 failed (1.2 min). Uses locally installed Chromium build 1243 because Playwright 1.66's pinned build was not installed (no download made). |
| `npx vite build` | success; main JS 73.3 kB (20.3 kB gzip), React chunk 257.9 kB (81.9 kB gzip), dashboard lazy chunk 23.2 kB, CSS 12.7 kB |
| `npm audit --omit=dev` | 0 vulnerabilities |
| `npx wrangler deploy --dry-run --outdir <scratch>` | bundles; bindings DB (D1), ASSETS, APP_MODE, DEFAULT_STORE_SLUG; **nothing deployed** |
| `npm run db:reset` | fresh demo DB, 124 items |
| `npm run db:backup` → `npm run db:restore -- <file>` (into a scratch path) | restored 132 items / 5 publications; corrupt file refused with exit 2 |
| `APP_MODE=production npm run db:reset` / `db:seed` | refused, exit 2 |
| `npm run client:create -- --slug city-care-test ...` (scratch DB) | store created; smoke test public 200, owner login 200; invalid input rejected (then removed) |

Import scale (Node SQLite, in-memory, from the scale tests): 100 rows preview 6 ms / confirm 3 ms; 1,000 rows 38 / 19 ms; 5,000 rows 108 / 86 ms; 10,000 rows 219 / 141 ms. D1 timings will differ and were not measured.

## Manual browser verification (built-in browser, 13 Dec 2026)

Verified by hand on http://127.0.0.1:8787: home and search (desktop + 375 px), Hindi switch (persisted across reload, Hindi weekdays), owner login (wrong password rejected, correct accepted), inventory edit (quantity 0 → "Out of stock"), XLSX upload preview (85 valid / 5 new / 78 updated / 2 unchanged) and merge, draft not public before publish, publish v3 visible publicly, restore v2 as v4 (item gone from public; draft kept), QR poster with local-address warning, staff: no publish button, backup 403, publish API 403, CSRF-less write 403, logout and redirect to sign-in. Response headers checked with `curl` (CSP, X-Frame-Options DENY, nosniff, noindex in demo).

Bugs found and fixed during verification: `.section` padding removed mobile side margins; restore message said "Saved"; checklist status select was truncated; demo MRPs were implausibly high; restore crashed (safely) on corrupt files; menu labels didn't match the brief; Hindi mode showed English weekday names.

## Open items / limitations

- **No password-reset flow** (by design for now): owner asks support; operator resets manually. Needed before production.
- **Developer administrator role** is the operator using local CLI scripts (`client:create`, backup, restore, reset), not an in-app login role.
- Hindi search only matches Hindi names that exist in the data; the demo catalogue is mostly English names (one Hindi sample row in the import file).
- The Node server reads `dist/index.html` at start-up: restart after `npm run build`.
- The SQLite `ExperimentalWarning` from Node 24's `node:sqlite` appears in test output; it is harmless.
- D1 behaviour (batch atomicity, limits) is designed for but **not tested against real D1**; only `wrangler deploy --dry-run` was run.
- Regulatory checklist items are placeholders for the owner to verify with official sources; nothing claims government approval.
- No email/SMS sending; the stock reminder is an in-dashboard due date plus an `.ics` calendar file.
- Accessibility checked informally (labels, focus, keyboard dialogs, reduced motion); no formal WCAG audit run.
- Git: local commits only, **nothing pushed**.

## Next task

1. Owner/operator review of the demo; collect feedback.
2. Before any real client: add password-reset-by-operator command, run an independent security review (`03_INDEPENDENT_QA.md`), test against a local D1 (`npm run dev:worker`) and decide hosting with explicit approval.

## Template V2 redesign (13 Dec 2026) — verified locally

| # | Item | Status | Key files |
|---|---|---|---|
| T1 | Safe checkpoint before work (local commit `5131e2a`, nothing pushed) | verified | — |
| T2 | Template config: site title/description, map link, six homepage section toggles, logo/storefront/pharmacist photo (migration 0003, applied without reset) | verified | `migrations/0003_template_config.sql`, `worker/services/media.ts`, `worker/routes/owner-media.ts` |
| T3 | Public site redesign per `PHARMACY_WEBSITE_LAYOUT.md`: utility bar (today's hours, open/closed from configured hours, phone, language), header with logo + call action, hero with search and last update, storefront/info panel, quick access (6 working links), live availability preview, about/services, licence & pharmacist, contact & hours, 3-column footer; breadcrumbed inner pages; combined `/licence` page (`/pharmacist` redirects) | verified | `src/public-site/*`, `src/styles.css`, `src/ui/icons.tsx` |
| T4 | Demo-safe contact actions: fictional stores show an explanatory dialog instead of tel:/WhatsApp/map links | verified (E2E) | `src/public-site/contact.tsx` |
| T5 | Dashboard: white sidebar with grouped icons and blue active state, logout in sidebar, restyled login; Business information gains website settings, section toggles and image uploads; pharmacist photo upload | verified (browser + E2E) | `src/owner-dashboard/DashboardApp.tsx`, `Profile.tsx` |
| T6 | Reusable provisioning: `client:create` branding/import/publish options, isolated DB per customer, `preview.env`/`deploy.env.example`; `client:serve` | verified | `scripts/client-create.ts`, `scripts/client-serve.ts`, `docs/CLIENT_ONBOARDING.md` |
| T7 | Second fictional pharmacy "Green Cross Chemists (Sample)" on port 8790, isolation proven | verified | `clients/green-cross-chemists-sample/` |

Font: Google Sans Flex (OFL, via @fontsource — the openly licensed release of Google Sans) with Noto Sans Devanagari for Hindi. No paid fonts or services.

### Commands run after the redesign and actual results (13 Dec 2026)
| Command | Result |
|---|---|
| `npm run lint` | 0 problems |
| `npm run typecheck` | 0 errors |
| `npx vitest run` | **7 files, 69 tests passed** (7 new in `template.test.ts`) |
| `npx playwright test` | **12 passed** (3 new: homepage sections + demo contact preview + licence page; mobile menu at 390 px; branding settings + logo on public site). Overflow checked at 360/390/768/1024/1440 px on 6 pages. First runs failed on two outdated selectors (logo found in header *and* footer; first `svg` is now a menu icon) — selectors narrowed, no behaviour weakened. |
| `npx vite build` | success |
| `npm run db:backup` then `npm run db:migrate:local` | backup written; 0003 applied; demo data intact (127 items, 3 publications) |
| `client:create` second store with `--import --publish` | 12/12 rows valid, published; public 200, login 200 |
| `curl` isolation checks between 8787 and 8790 | cross-store slugs, images and searches return 404 / 0 results |

Screenshots (`docs/testing/screenshots/`): `public-home-{360,390,768,1024,1440}.png`, `public-licence-pharmacist.png`, `public-medicines-360.png`, `public-search-desktop.png`, `dashboard-profile-branding.png`, `dashboard-history.png`, `dashboard-qr.png`, `second-store-home-{1440,390}.png`.

### Limitations from this phase
- The JSON backup export does not include image bytes (the SQLite backup does).
- `client:serve` previews run in demo mode only (plain http on 127.0.0.1); an https private preview needs approved hosting.
- The second store's owner password was printed once by the script and not kept; reset via a new `client:create` run if a dashboard demo of that store is needed.
- The security notes for this phase are a self-review, not an independent audit.

### How to run / restart
```powershell
npm run build
npm start                     # demo store: http://127.0.0.1:8787  (restart after every build)
npm run client:serve -- --slug green-cross-chemists-sample   # second store: http://127.0.0.1:8790
```

## Phase 4 — Xalveriq website integration (13 Dec 2026)

Website repo: `OneDrive/Documents/Claude Code website` (static Vercel site, remote `bhorharshal007-star/xalveriq-website`). Projects stay separate: no pharmacy source or database copied.

- Local commit `d0e1a2e` on `main` (checkpoint tag `pre-pharmacy-integration` = `1535a16`). **Not pushed, not deployed.**
- Added: 8th industry tab "Pharmacies and medical stores" (from ₹1,999) linking to `/industries/pharmacy/`; new page with verified features, 6 genuine demo screenshots (QR screenshot excluded: it shows a local address), Starter/Standard/Managed packages, limits, FSDA research note; contact form options plus pre-selection via `?industry=pharmacy&need=demo|quote`.
- Fonts: page links the same Google Fonts and an exact copy of the homepage CSS (`assets/pharmacy-solutions/xalveriq-shared.css`); computed fonts match (Bricolage Grotesque headings, Inter body, JetBrains Mono labels).
- Checks run: site `npm test` 37/37; browser checks of fonts, keyboard tabs, form pre-selection, no overflow at 360/390/768/1024/1440 on both pages. ESLint has no HTML config, so it doesn't lint these files.
- Demo: the app runs only locally, so "View demo" is a Google Meet demo request. No localhost links or demo logins are on the site.
- Next: user approval to push (Vercel auto-deploys from GitHub). Confirm Vercel plan suits commercial use (Hobby is for non-commercial use). If `xalveriq-shared.css` drifts from `index.html`, the test fails; re-copy the `<style>` block.

## Phase 5 — Pharmacy Discovery as a Xalveriq product (13 Dec 2026)

- Website commit on `main` (local, **not pushed**): service card, hero product switch, Our Work showcase, pharmacy pricing row and Free Pharmacy Website Audit, five pharmacy form options, shorter visual `/industries/pharmacy/` page.
- Checks: site `npm test` 38/38; browser checks: fonts are the site's own (Bricolage Grotesque / Inter / JetBrains Mono), switch works by keyboard, form pre-selection and WhatsApp message, gallery, no overflow at 360–1440 px.
- Internal prospect workflow: `docs/PROSPECT_RESEARCH.md` + `prospects/TEMPLATE.csv`; real prospect files are git-ignored.
- QR screenshot: demo store `public_url` was set to the public pharmacy page only for the capture, then restored to the local value.

## Phase 6 — GitHub and public demo preparation (13 Dec 2026)

- `npm run demo:export` builds `.data/public-demo.sql` (fictional store only, random unusable passwords, no sessions/logs). `wrangler.toml` has a separate `[env.demo]` (production mode). Steps: `docs/PUBLIC_DEMO.md`.
- Checks: lint 0, typecheck 0, vitest 69/69; SQL replay 0 FK violations; production-mode server: public pages OK, demo login refused, owner API 401.
- Blocked here: `wrangler dev --local` (Windows Smart App Control blocks workerd.exe); GitHub CLI not installed; Cloudflare not signed in.
- Next: owner creates an empty private GitHub repo → push; owner runs `npx wrangler login` and approves the deploy.
- Update: demo deployed to Vercel instead (https://xalveriq-pharmacy-demo.vercel.app, project `xalveriq-pharmacy-demo`). GitHub remote still waiting for the correct repo URL.

## Phase 7 — Glass redesign of the public demo site (14 Dec 2026)

- Public site only (`.site` scope; owner dashboard unchanged): frosted-glass theme on a mint wash, Plus Jakarta Sans (self-hosted via `@fontsource-variable`), glossy green buttons, green table headers, new hero headline, trust strip (licence, pharmacist, location, hours), "Check a medicine in three steps" section.
- Motion (CSS transform/opacity, off with prefers-reduced-motion): staged hero entrance, moving headline gradient, typed search examples, floating photo with orbit curves, scroll reveal, pulsing status dots.
- Hero photo: Pexels free-licence photo (`src/assets/CREDITS.md`), shown only on demo stores; real stores use their storefront photo.
- Not included on purpose: "Govt. verified" badge, prescription upload, "real-time" claims.
- Build: fonts are never inlined as data: URLs (CSP font-src is 'self'). ESLint ignores generated `deploy/`.
- Checks: lint 0, typecheck 0, vitest 69/69, e2e 12/12; no overflow at 390/1440 on all public pages; Hindi heading checked.
- Website (pushed, live 14 Dec 2026): xalveriq.vercel.app now leads with Pharmacy Discovery (default hero demo tab, first service card, first Our Work showcase); pharmacy screenshots refreshed to the glass design; animated How-it-works connectors on `/industries/pharmacy/`. Website commits e080407, 56b5270.
- GitHub: source pushed 14 Dec 2026 to https://github.com/bhorharshal007-star/Pharmacy-xalveriq-templete- (public, branch `main`). Commit author emails use the GitHub no-reply address; the Vercel demo still deploys from the generated `deploy/vercel-demo` bundle via the CLI, not from Git.
- 14 Dec 2026: owner dashboard, login and QR poster moved onto the glass theme (commit a73e459; lint/typecheck clean, vitest 69/69, e2e 12/12); demo redeployed to Vercel. Website pharmacy page: new dashboard/upload/history/QR screenshots, animated feature tiles and auto-advancing gallery (reduced-motion safe).

## 18 December 2026 · local review
- Store policy v2026-12-17.1 is per pharmacy ID. The demo has separate retail and hospital snapshots. Plan terms stay out of public catalogues. The generated public bundle contains a restricted read-only handler. Start its local preview with node scripts/vercel-demo/preview.mjs after assembling it in a disposable workspace.
- Migration 0004 adds policy, stock reviews, draft and published counter prices in paise, and service requests. Legacy accounts retain their existing workflow. Map stores after explicit review. No change to existing customer terms. A branch or counter currently requires its own store ID.
- Verified locally in Chrome and SQLite. 75 tests and 12 browser cases passed. D1, platform deployment, monitoring, managed backups, real owner messaging, independent security review and commercial operation remain unverified. Sales feeds are disconnected. The twenty ideas in docs/disabled-capabilities.json are planning entries only.
- Before migration, stop writes and make a consistent whole-database backup with the SQLite backup API. Test the backup in an isolated directory with the previous code and confirm publication IDs. On failure, keep the new database separately, revert code and point DB_PATH to the verified previous copy. Reconcile intervening changes before allowing writes. Do not run demo reset scripts on a customer database.

## 19 December 2026 · local login and shared backend follow-up

- `/login` has a white 45/55 split layout, a single pharmacy photograph on desktop, and a compact form on mobile. The configured store mark/name and English/Hindi switch come from existing components. A disabled Google design preview is available only on `/login?preview=providers` in local demo mode; live Google appears only when credentials are configured. Facebook and OTP are not enabled.
- The existing owner, staff, public API, SQLite/D1 schema, draft, publication and import flow were reused. Owners now have Save Draft and Save & Publish in the medicine editor. The public storefront refreshes on focus and at 60-second intervals. Inventory create/edit activity records before/after details. Staff creation, permission changes and removal use owner-scoped endpoints; permission changes end existing staff sessions. Migration 0007 adds a platform-administrator flag; explicit owner memberships bound its pharmacy access.
- Operator commands `admin:authorize` and `account:reset` work on a disposable local SQLite database. They print one-time passwords only to the operator and were not run on a production database.
- Source checks: lint and typecheck passed; 82 unit/integration tests passed, including a SQLite close/reopen publication check. Production build passed. Built-app browser suite: 14 passed, including the owner one-click publication flow. Login checked at 360, 390, 768, and 1440 px with no overflow; local Google preview stayed disabled; Hindi toggle passed. Staff management checked at 390 px.
- The full setup and remaining dependencies are in `docs/LOCAL_HANDOVER.md`. No push or deployment in this follow-up.

## 19 December 2026 · local admin workspace

- Added a dedicated `/admin` console and an admin sign-in entry at `/login?workspace=admin`. Email sign-in and configured Google sign-in route admins to the console; pharmacy owners and staff remain in their existing dashboard.
- The console reads real draft, review and publication counts from an authenticated admin-only endpoint. It lists only pharmacies with an explicit active owner membership. Switching to a pharmacy issues a scoped session and opens the existing working dashboard, where the admin can edit stock, publish medicines and manage staff.
- Added a fictional local demo administrator to seed data and a `demo:admin` command for non-destructive setup in an existing demo database. Demo credentials are in the local README, never on customer-facing pages, and demo accounts remain refused in production mode.
- Checked the local preview at 390 and 1440 px with no horizontal overflow. Screenshots are in the task workspace under `outputs/admin-redesign/`. Typecheck, lint, build and 82 unit/integration tests passed. Built-app browser suite: 15 passed, including admin sign-in, pharmacy switching and public publication. `git diff --check` passed. No push or deployment.

## 19 December 2026 · GitHub and Vercel release follow-up

- Pushed the tested pharmacy, login and admin source to Harshal's `bhorharshal007-star/Pharmacy-xalveriq-templete-` repository (`main`). Updated the existing `xalveriq-pharmacy-demo` Vercel production alias with a fresh fictional retail and hospital snapshot. The export contains no users, sessions, private drafts or editable inventory.
- Added configurable Meta Facebook OAuth and Twilio Verify SMS sign-in code. Facebook identity is linked only after a member signs in; an email address supplied by Meta never grants access. A phone must be verified while signed in before OTP login is available. Provider controls are hidden until real server-side credentials are configured. Google OAuth remains configurable. No provider credentials are present yet.
- Source checks after these additions: lint, typecheck, build, 86 unit/integration tests and 16 built-app browser tests passed. The browser suite covers hidden unconfigured methods and admin publication. Live provider approval/delivery cannot be tested without credentials.
- Inspected both Xalveriq Vercel projects and their environment variables and integrations. Neither has a hosted writable database connection. The deployed public demo is read-only by design, and Vercel functions cannot persist the local SQLite file. A writable Vercel admin plus owner dashboard requires the user's existing hosted database to be identified and integrated, or a new backend to be provisioned. No real owner account or commercial data was moved.
- Live check caught a 500 on public pharmacy reads because the bundled SQLite snapshot retained WAL mode on Vercel's read-only filesystem. The export now checkpoints and switches to DELETE journal mode before packaging. Redeployed and verified HTTP 200 for both pharmacy profiles and both inventory endpoints, the homepage and admin login page.
