-- Reusable template configuration: per-store site metadata, enabled public sections,
-- and owner-uploaded images (logo, storefront photo, pharmacist photo). Images are raster only
-- (PNG/JPEG/WebP, verified by magic bytes), stored per store and served only when referenced publicly.
CREATE TABLE media (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('logo','storefront','pharmacist')),
  mime TEXT NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/webp')),
  bytes BLOB NOT NULL,
  size INTEGER NOT NULL CHECK (size > 0 AND size <= 614400),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_media_pharmacy ON media(pharmacy_id, kind);

ALTER TABLE profiles ADD COLUMN site_title TEXT;
ALTER TABLE profiles ADD COLUMN site_description TEXT;
ALTER TABLE profiles ADD COLUMN map_url TEXT;
ALTER TABLE profiles ADD COLUMN sections_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE profiles ADD COLUMN logo_media_id TEXT REFERENCES media(id) ON DELETE SET NULL;
ALTER TABLE profiles ADD COLUMN storefront_media_id TEXT REFERENCES media(id) ON DELETE SET NULL;
ALTER TABLE pharmacists ADD COLUMN photo_media_id TEXT REFERENCES media(id) ON DELETE SET NULL;
