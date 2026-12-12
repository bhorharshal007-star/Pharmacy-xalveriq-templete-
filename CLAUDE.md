# Persistent project rules — Xalveriq Pharmacy Solutions

- Main specification: `01_BUILD_MASTER.md`. Read relevant sections before implementation. `docs/IMPLEMENTATION_STATUS.md` is the source of truth for progress. Do not overwrite unrelated work.
- Xalveriq is the existing parent brand; this is a separate reusable pharmacy application, not a new agency. Work locally first; no paid services, public deployment, remote pushes, domain purchases or real customer data without explicit approval.
- Prioritise working public medicine search, secure owner dashboard, CSV/XLSX import, private drafts, owner-approved publish and rollback, bilingual UI and real QR. Use simple white/green/navy, fast mobile layouts; no AI decoration, fake metrics or buttons.
- Use the architecture in the master or document justified changes; secure sessions, server-side authorisation, parameterised SQL, store isolation, safe file handling and public/private data separation. No patient accounts, prescriptions, medicine sales, diagnoses or advice. No fake government approval; regulatory requirements remain configurable pending verification.
- Test each phase, preserve passing code, record commands/results/limitations. Do not report checks as passed without running them. Keep demo credentials/reset local only and reject them in production.
- Use available skills/plugins where helpful; they are optional. Do not install or enable external plugins or costs without permission. Never commit secrets or disable security to satisfy tests.
- When interrupted, record next steps in the tracker. Resume rather than rebuild. Separate local demo readiness from commercial production readiness.

## Operational notes (learned during build)
- Local runtime uses Node's built-in `node:sqlite` behind the same `Db` port as D1; keep SQL D1-compatible and parameterised.
- `npm start` reads `dist/index.html` once: restart the server after `npm run build`.
- E2E (`npm run test:e2e`) uses its own DB (`.data/e2e.db`) on port 8788; it falls back to the locally installed Chromium in `%LOCALAPPDATA%\ms-playwright\chromium-1243` (override with `PW_CHROMIUM`).
