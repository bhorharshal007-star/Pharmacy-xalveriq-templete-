# Pharmacy Discovery • audit and implementation plan

## Findings before development

On 22 December 2026 Edge returned 200 for the main Xalveriq site, /industries/pharmacy/, the Sharma site and portal login. Both pharmacy config APIs reported demo mode on different origins. Each returned version 2 with 126 items. Matching fixtures do not establish shared storage. Both local deployment handlers under the earlier phase2/product workspace copy distinct bundled SQLite files into different temporary paths. The public GitHub main handler instead ships a read-only snapshot. Neither path synchronizes edits. Vercel lists READY deployments on all three projects, no project variable keys returned, no recent runtime log entries, and no source SHA for either pharmacy deployment. Exact deployed source provenance remains unconfirmed. Marketing lists 1f948de0. GitHub shows bhorharshal007-star/xalveriq-website and bhorharshal007-star/Pharmacy-xalveriq-templete- (main 62a5875, also local Downloads HEAD). Keep marketing unchanged.

Retain React 19, Router, Vite, bilingual Sharma pages, Hono, DB adapter, eight SQLite migrations, CSRF and opaque sessions, role checks, validated CSV/SheetJS mapping, inventory snapshots, reminders, QR and tests. Baseline 86 tests passed. Browser storage holds language, sample choice and optional login email. Demo seeding and local SQLite are development-only. Main has optional Google, Facebook and Twilio code. Provider credentials and live login have not been verified. Do not port earlier demo session shortcuts or generated ingredient descriptions. Profile edits currently bypass approval and BLOB cleanup loses old photos. Admin overview only lists assigned accounts. Cloudflare lists no D1 databases or Workers. R2 disabled (10042), workers.dev uninitialized and billing read unavailable.

## Execution plan

1. Add migrations and immutable site data alongside each catalogue. Reuse the atomic revision guard. Reject unpublished stores and remove live draft reads including /basic.
2. Preserve membership authorization, add expiring single-use access grants, audited onboarding and recovery. Keep providers disabled until separately configured.
3. Update existing inventory, review and profile editors, slug routing, public version refresh and private media. Retain existing import and confirmation workflows and check actual behavior.
4. Validate migrations, unit tests, browser paths and Worker bindings locally. Create isolated staging resources only. Use one same-origin API proxy per preview, one Worker, one D1 and a private R2 bucket. Do not deploy to production.

    Owner browser → Vercel portal ───┐
                                    ├→ Worker → session membership → D1 drafts
    Public browser → Vercel shop ───┘       ├→ current publication → D1 snapshots
                                             └→ checked media reference → private R2
    Owner approval → D1 batch [revision guard, catalogue, site, current pointer, audit]
