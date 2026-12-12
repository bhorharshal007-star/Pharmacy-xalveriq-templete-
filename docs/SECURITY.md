# Security

## Controls implemented (and tested)
| Area | Control | Test |
|---|---|---|
| Passwords | PBKDF2-SHA256, 100,000 iterations, per-user salt, WebCrypto; dummy hash for unknown emails (no timing oracle) | `auth.test.ts` |
| Sessions | 32-byte random token; only its SHA-256 stored; HttpOnly, SameSite=Strict, `__Host-` + Secure outside demo; 2 h idle / 12 h absolute; password change kills other sessions | `auth.test.ts` |
| CSRF | Per-session token in `x-csrf-token` + Origin check (Origin mandatory in production) | `auth.test.ts`, E2E/manual |
| Brute force | 5 failures per IP+email per 15 min; 30 attempts per IP | `auth.test.ts` |
| Authorisation | Server-side role/permission checks on every owner route; every query scoped by session `pharmacy_id` | `inventory.test.ts`, `public-and-isolation.test.ts` |
| Store isolation | Two stores in one DB; cross-store reads/writes/restores/import confirms denied | `public-and-isolation.test.ts` |
| Public/private split | Public reads only from snapshot table (no quantity) + allowlisted profile columns; private notes/unpublished items never exposed | `public-and-isolation.test.ts` |
| SQL injection | Parameterised SQL only; ORDER BY from fixed whitelists | code review + tests |
| File uploads | 5 MB limit, 30 MB uncompressed, ≤10,000 rows, ≤40 columns; zip-bomb, macro (vbaProject) and external-link rejection; formulas rejected, never evaluated; nothing stored on disk | `import-parse.test.ts` |
| CSV export | Formula injection neutralised (`'` prefix), UTF-8 BOM | `import-publish.test.ts` |
| Headers | CSP (`script-src 'self'`), X-Frame-Options DENY, nosniff, Referrer-Policy, HSTS in production, `no-store` on owner/auth, `noindex` outside production | manual `curl` |
| XSS | React escaping; `/basic` escapes all output | `public-and-isolation.test.ts` |
| Config | Production fails closed without https `PUBLIC_BASE_URL`; demo accounts refused in production; seed/reset refuse outside demo | `auth.test.ts`, manual |
| Errors | Generic messages; no stack traces to clients; logs never contain passwords, tokens or file contents | code review |

## Known gaps before production
- No self-service password reset (operator-assisted only).
- No MFA.
- Rate limiting is per instance DB table. For Workers it should be complemented with Cloudflare rate-limiting rules.
- No independent penetration test yet. Run `03_INDEPENDENT_QA.md` with a fresh reviewer.
- ETags include internal IDs (not secrets, but could be hashed).
