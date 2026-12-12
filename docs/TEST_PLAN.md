# Test plan

Commands: `npm run lint`, `npm run typecheck`, `npm test` (Vitest unit + integration), `npm run test:e2e` (Playwright; run `npm run build` first), `npm run build`, `npm run audit:deps`. Latest actual results: `IMPLEMENTATION_STATUS.md` and `testing/last-run.txt`.

| Matrix item | Where covered |
|---|---|
| Empty / valid / invalid search, pagination, sorting | integration `public-and-isolation`, E2E |
| Language switch | E2E, manual |
| Licence/pharmacist display, non-public hidden | integration |
| Login / logout / session expiry / tampered cookie | integration `auth`, E2E |
| Unauthenticated and unauthorised endpoints | integration `auth`, `inventory`; E2E staff test |
| CRUD and persistence after restart | integration `inventory`; manual (restarted server, data and session intact) |
| Valid CSV/XLSX, invalid file, duplicates, mapping | unit `import-parse`, integration `import-publish`, E2E, manual |
| Draft not public; publish visible immediately with real timestamp | integration, E2E |
| Rollback; failed publish preserves previous state; stale publish 409 | integration (failure injection), E2E |
| QR encode/decode | unit `qr.test.ts` (qrcode → PNG → jsQR); poster rendered in E2E |
| Export sanitisation | unit + integration |
| Profile edit, checklist, due dates, reminder | integration `inventory` |
| Wrong store access denied | integration isolation suite |
| Production: demo auth refused, fail-closed config, seed/reset refused | integration `auth`, manual commands |
| Mobile widths 360/390/768/1024/1440 (no horizontal overflow) | E2E |
| Backup / restore | manual commands (valid restore + corrupt file refused) |
| Import scale 100 / 1k / 5k / 10k rows | integration `import scale` |

Not covered yet: real D1, formal WCAG audit, cross-browser (only Chromium), load testing.
