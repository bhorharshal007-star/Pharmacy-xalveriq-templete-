# Independent QA and security audit — run after the master build

Claude Code: act as an independent QA/security engineer in the **same pharmacy folder**, ideally in a fresh Local session after implementation. Do not trust previous claims. Read master, persistent rules, architecture, scripts and status tracker. Inspect actual code and run the app locally with fictional data. Do not add unrelated features or deploy/purchase anything.

## Verify working product

- Fresh migrations, seed and documented startup; actual public and dashboard URLs; restart and persistence.
- Public search/filter/pagination, empty/no-match/error states, English/Hindi, disclosures, mobile navigation and accessible keyboard controls. Test 360, 390, 768, 1024, 1440px. Check all primary links and buttons; no fake counters, hidden mock APIs, decorative QR or fabricated success messages.
- Owner login/logout, session expiry, role checks, protected endpoints; actual create/edit/archive records, invalid input, correct overview counts and profile editing.
- Upload real CSV and XLSX fixtures; multi-sheet/mapping if supported; test duplicates, malformed rows, oversized input, invalid quantity, spreadsheet formula cells and export injection. Preview counts and confirm. Test replace mode safety. Verify drafts never leak, owner publish changes public results and actual timestamp, rollback, and failed/stale publish preserves current snapshot.
- QR download and decode; printable poster, stock reminder, disclosure checklist, CSV export, import history, backup/restore test on disposable local data. Verify data scope and Unicode.
- Test two stores or isolated instances. Attempt cross-store read/write/restore/export, wrong host/slug and tampered IDs. Verify public endpoints omit private data, production rejects demo seed/reset/passwords, no secrets tracked, safe error handling and upload limits. Review SQL injection, XSS, CSRF, broken access control, cookie security, throttling, logging, dependencies and caches. Never test a real third-party target.
- Run actual lint, typecheck, unit, integration, E2E and production build scripts. Use Playwright/browser tools if available; record exact commands and failures. Measure performance using available tooling, no invented scores. Capture useful screenshots under `docs/testing/`.

Fix confirmed bugs without removing required features or disabling controls. Rerun affected tests and final checks. Write `docs/QA_REPORT.md` with test matrix (pass/fail/not run), counts, commands, evidence paths, severity-ranked findings, changes, limitations and local demo readiness vs production readiness. Update implementation tracker. Block production if authentication, data isolation, publication integrity, backup or deployment configuration is not validated. Do not claim legal compliance or perform remote actions. Return exact run commands and final Git status.
