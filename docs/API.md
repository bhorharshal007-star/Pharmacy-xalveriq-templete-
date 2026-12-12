# API

JSON over HTTPS (HTTP on localhost in demo). Errors: `{ "error": { "code", "message", "fields"? } }`. Owner write requests need the session cookie, the `x-csrf-token` header (from `GET /api/auth/session`) and a same-origin `Origin` (required in production).

## Auth — `/api/auth`
| Method | Path | Notes |
|---|---|---|
| POST | `/login` | `{email, password}` → sets HttpOnly cookie; generic error; throttled |
| GET | `/session` | current user, role, permissions, store, `csrfToken` |
| POST | `/logout` | deletes the session |
| POST | `/password` | change password; invalidates other sessions |

## Public — `/api/public` (no auth; preview mode requires a member session)
| GET | Path |
|---|---|
| `/config` | mode, default store slug |
| `/pharmacy/:slug` | public profile (allowlisted fields) + public licences/pharmacists |
| `/pharmacy/:slug/publication` | current publication timestamp/version |
| `/pharmacy/:slug/disclosures` | public checklist view |
| `/pharmacy/:slug/inventory?q&availability&form&sort&page&pageSize` | published items; sort ∈ name, name_desc, availability, mrp, mrp_desc (mrp falls back to name when prices are hidden); ETag |

## Owner — `/api/owner` (session required; permission in brackets)
| Method | Path |
|---|---|
| GET/POST | `/inventory` [edit for POST] — list with q, status, availability, sort, page |
| GET/PATCH/DELETE | `/inventory/:id` [edit] — PATCH needs `expectedUpdatedAt`; DELETE only archived items |
| POST | `/inventory/bulk` [edit] — archive / restore / mark_out_of_stock |
| GET | `/draft` — diff vs current publication |
| GET/POST | `/publications` [publish] — POST publishes with `expectedPublicationId` |
| POST | `/publications/:id/restore` [publish] |
| POST | `/import/preview` [import] — multipart file + optional sheet/mapping |
| POST | `/import/:id/confirm`, `/import/:id/cancel` [import] |
| GET | `/imports`; GET/POST/DELETE `/import/mappings` [import] |
| GET | `/overview`, `/activity`, `/settings`; PATCH `/settings` (owner) |
| GET/PATCH | `/profile` [profile_edit] |
| CRUD | `/licences`, `/pharmacists` [profile_edit] |
| GET/PATCH | `/disclosures`, `/disclosures/:id` [profile_edit]; PUT `/reminder`; GET `/reminder.ics` |
| GET | `/export/inventory.csv`, `/export/publications.csv`, `/export/activity.csv` [export]; `/export/import-errors/:id` [import]; `/export/backup.json` (owner only) |

## Basic view
`GET /basic?q=` — server-rendered, escaped HTML for browsers without JavaScript.
