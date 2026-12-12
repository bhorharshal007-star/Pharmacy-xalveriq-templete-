# Deployment procedure (NOT executed)

Nothing in this repository has been deployed. Each step below needs **explicit written approval** from the Xalveriq owner, because it creates external accounts, resources or costs.

## Option A — Cloudflare Workers + D1 (target architecture, free tier available)
1. Approval: Cloudflare account, D1 database, domain/DNS.
2. `npx wrangler login` (owner's own account).
3. `npx wrangler d1 create pharmacy_db` → put the returned `database_id` in `wrangler.toml`.
4. `npx wrangler d1 migrations apply pharmacy_db --remote`.
5. Set vars: `APP_MODE=production`, `PUBLIC_BASE_URL=https://<domain>`, `DEFAULT_STORE_SLUG=<client slug>`, optional `ALLOWED_ORIGINS`.
6. Provision the store and owner **without demo accounts** (adapt `scripts/client-create.ts` to output SQL, or run it locally and import with `wrangler d1 execute`). Never run `db:seed` against production.
7. `npm run build` then `npx wrangler deploy`.
8. Smoke test: public profile, search, owner login, publish, rollback, response headers (HSTS present, no `noindex`).
9. Connect the domain in Cloudflare; confirm HTTPS; print a fresh QR poster with the real URL.

## Option B — any Node 22+ host
`npm ci && npm run build`, set the env vars above plus `DB_PATH` on a persistent disk, run `npm start` behind an HTTPS reverse proxy that forwards `Host`. Schedule `npm run db:backup`.

## Before first real client
Security review (`03_INDEPENDENT_QA.md`), operator password-reset procedure, backup schedule, the owner verifies every checklist item, and privacy policy text is reviewed for the client.
