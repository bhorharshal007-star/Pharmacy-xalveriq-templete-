# Implementation status — Xalveriq Pharmacy Solutions

Source of truth for progress. Last updated: **13 Dec 2026 (IST)**.
Status values: `pending` · `in progress` · `verified` · `blocked`.
"Verified" means the check below was actually run in this repository and passed.

## Readiness summary

| Track | State |
|---|---|
| **Local demo readiness** | **Ready.** Built app runs at http://127.0.0.1:8787 with the fictional demo store; all automated checks below pass. |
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
- Git: repository initialised, **no commits made, nothing pushed**.

## Next task

1. Owner/operator review of the demo; collect feedback.
2. Before any real client: add password-reset-by-operator command, run an independent security review (`03_INDEPENDENT_QA.md`), test against a local D1 (`npm run dev:worker`) and decide hosting with explicit approval.
