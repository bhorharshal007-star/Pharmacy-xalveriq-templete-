
-- A branch/counter uses its own store ID, membership list, drafts and publications.
-- Missing policy preserves legacy behaviour, with new capabilities off.
CREATE TABLE store_policy (
 pharmacy_id TEXT PRIMARY KEY REFERENCES pharmacies(id) ON DELETE CASCADE,
 plan_id TEXT NOT NULL CHECK(plan_id IN ('basic','professional','enterprise')),
 kind TEXT NOT NULL CHECK(kind IN ('retail','hospital')),
 counter TEXT, require_prices INTEGER NOT NULL DEFAULT 0 CHECK(require_prices IN (0,1)),
 managed INTEGER NOT NULL DEFAULT 0 CHECK(managed IN (0,1))
);
CREATE TABLE stock_reviews (
 pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
 publication_id TEXT NOT NULL REFERENCES inventory_publications(id) ON DELETE CASCADE,
 reviewed_at TEXT NOT NULL, reviewer TEXT REFERENCES users(id) ON DELETE SET NULL,
 PRIMARY KEY(pharmacy_id, publication_id, reviewed_at)
);
CREATE TABLE disclosure_drafts (
 pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
 sku TEXT NOT NULL, ptr INTEGER NOT NULL CHECK(ptr>=0), ptc INTEGER NOT NULL CHECK(ptc>=0),
 basis TEXT NOT NULL CHECK(basis IN ('pack','unit')), effective TEXT NOT NULL,
 PRIMARY KEY(pharmacy_id,sku)
);
CREATE TABLE disclosure_snapshots (
 publication_id TEXT NOT NULL REFERENCES inventory_publications(id) ON DELETE CASCADE,
 sku TEXT NOT NULL, ptr INTEGER NOT NULL, ptc INTEGER NOT NULL, basis TEXT NOT NULL, effective TEXT NOT NULL,
 counter TEXT NOT NULL, PRIMARY KEY(publication_id,sku)
);
CREATE TABLE service_requests (
 id TEXT PRIMARY KEY, pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
 category TEXT NOT NULL CHECK(category IN ('stock','details')), requested_at TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('requested','approved','cancelled')), decided_at TEXT, approved_by TEXT REFERENCES users(id) ON DELETE SET NULL
);
