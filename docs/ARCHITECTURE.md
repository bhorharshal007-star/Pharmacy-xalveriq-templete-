# Architecture

```
Browser (React SPA, lazy dashboard chunk)  ──fetch──▶  Hono app (worker/app.ts)
                                                     │
                     ┌───────────────────────────────┴─────────────────────┐
           Node server (server/node-server.ts)                  Cloudflare Worker (worker/index.ts)
           node:sqlite adapter (server/sqlite-adapter.ts)       D1 adapter (worker/lib/db.ts)
           .data/pharmacy.db                                    D1 database (future, not deployed)
```

- **Frontend:** React 19 + Vite + strict TypeScript, react-router. Plain CSS (`src/styles.css`). The public site and dashboard share i18n (`src/i18n`). The dashboard and QR library are lazy-loaded.
- **API:** one Hono app (`worker/app.ts`) written against the Workers runtime APIs (WebCrypto, Fetch). Routes: `auth`, `public`, `owner-inventory`, `owner-store`, `basic`.
- **Database port:** `Db` interface (`all`, `first`, `run`, `batch`) with two adapters. `batch` is atomic in both (D1 batch / SQLite `BEGIN IMMEDIATE`).

## Justified deviation: local Node SQLite adapter
The master spec targets Cloudflare Workers + D1. To work fully offline with no accounts or costs, local runs use Node 24's built-in `node:sqlite` behind the same `Db` interface and the same SQL migrations (tracked in `d1_migrations`, the table wrangler uses). Python is not installed and no native modules are needed. The Workers entry and `wrangler.toml` are kept, and they bundle (`wrangler deploy --dry-run`). Real D1 behaviour still needs testing before production.

## Key flows
- **Import:** upload → parse (PapaParse / SheetJS with zip pre-inspection) → map columns → validate → staging rows (`import_rows`, 30-min TTL, bound to the uploader) → confirm (add/merge/replace) in one atomic batch guarded by `draft_revision`.
- **Publish:** compute the draft snapshot → insert a `inventory_publications` row and `published_inventory_items` → set `current_publication_id`. All in one batch; a guard row (`publish_guard CHECK = 0`) aborts the batch if someone else published first (409).
- **Restore:** copies an old snapshot into a new publication (action `restore`); the draft is untouched.
- **Public reads** only touch `published_inventory_items` (no quantity column) and an allowlist of profile columns.
