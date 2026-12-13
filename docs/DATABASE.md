# Database

SQLite dialect, compatible with Cloudflare D1. Migrations live in `migrations/` and are applied by `npm run db:migrate:local` (Node) or `npm run db:migrate:d1` (wrangler, local). They are tracked in `d1_migrations`.

| Table | Purpose |
|---|---|
| `pharmacies` | Store: slug, `current_publication_id`, `draft_revision`, `show_prices`, `low_stock_threshold`, `publish_guard` |
| `users` | Email (case-insensitive unique), display name, PBKDF2 hash, `is_demo`, `disabled` |
| `memberships` | user ↔ pharmacy, role `owner`/`staff`, permissions JSON |
| `sessions` | SHA-256 of session token, CSRF token, idle/absolute expiry |
| `rate_limits` | Login throttling buckets |
| `profiles` | Public business fields (EN/HI), hours/services JSON, accent colour, default language, flags, `private_notes` (never public) |
| `licences`, `pharmacists` | Entries with `is_public` flag |
| `inventory_items` | **Private draft**: sku (unique per store), name, composition, strength, pack, form, manufacturer, quantity (NULL = unknown), availability, `mrp_paise`, active, `search_text` |
| `inventory_publications` | Immutable publication records (version, action publish/restore, note, counts, who/when) |
| `published_inventory_items` | Snapshot rows per publication, **no quantity column** |
| `inventory_imports`, `import_rows`, `import_errors` | Upload previews, staged rows and row-level errors |
| `mapping_profiles` | Saved column mappings |
| `disclosure_items` | Checklist entries (complete/missing/review/due/not_applicable), due dates, notes |
| `reminder_settings` | Stock-update interval (default 7 days), timezone Asia/Kolkata |
| `activity_logs` | Audit trail (no secrets, no file contents) |

| `media` | Logo / storefront / pharmacist images (BLOB, PNG/JPEG/WebP, ≤ 600 KB), scoped by `pharmacy_id` — migration 0003 |

Migration `0003_template_config.sql` also adds `profiles.site_title`, `site_description`, `map_url`, `sections_json`, `logo_media_id`, `storefront_media_id` and `pharmacists.photo_media_id`. It was applied to the existing demo DB with `npm run db:migrate:local` (no reset; backup taken first).

Money is stored as integer paise. Times are ISO-8601 UTC and displayed in IST. Every owner query is scoped by the session's `pharmacy_id`.

Backups: `npm run db:backup` (VACUUM INTO `backups/`). Restore: `npm run db:restore -- <file>` (integrity check, then a safety copy of the current DB).
