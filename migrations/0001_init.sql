-- Xalveriq Pharmacy Solutions — initial schema (D1 / SQLite compatible)

CREATE TABLE pharmacies (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 3 AND 48),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  current_publication_id TEXT,
  draft_revision INTEGER NOT NULL DEFAULT 0 CHECK (draft_revision >= 0),
  show_prices INTEGER NOT NULL DEFAULT 1 CHECK (show_prices IN (0,1)),
  low_stock_threshold INTEGER NOT NULL DEFAULT 10 CHECK (low_stock_threshold >= 0),
  -- publish_guard is only ever 0; a conditional UPDATE that sets 1 aborts the whole batch (stale publish protection)
  publish_guard INTEGER NOT NULL DEFAULT 0 CHECK (publish_guard = 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0,1)),
  disabled INTEGER NOT NULL DEFAULT 0 CHECK (disabled IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE memberships (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner','staff')),
  permissions TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, pharmacy_id)
);
CREATE INDEX idx_memberships_pharmacy ON memberships(pharmacy_id);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,               -- SHA-256 of the opaque cookie token
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start TEXT NOT NULL
);

CREATE TABLE profiles (
  pharmacy_id TEXT PRIMARY KEY REFERENCES pharmacies(id) ON DELETE CASCADE,
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0,1)),
  business_name TEXT NOT NULL,
  business_name_hi TEXT,
  tagline TEXT,
  tagline_hi TEXT,
  address_line TEXT,
  address_line_hi TEXT,
  city TEXT,
  district TEXT,
  state TEXT,
  pincode TEXT,
  phone TEXT,
  whatsapp TEXT,
  email TEXT,
  contact_links_enabled INTEGER NOT NULL DEFAULT 0 CHECK (contact_links_enabled IN (0,1)),
  directions_url TEXT,
  hours_json TEXT NOT NULL DEFAULT '[]',
  services_json TEXT NOT NULL DEFAULT '[]',
  about TEXT,
  about_hi TEXT,
  public_url TEXT,
  show_xalveriq_credit INTEGER NOT NULL DEFAULT 0 CHECK (show_xalveriq_credit IN (0,1)),
  private_notes TEXT,                 -- never returned by public API
  updated_at TEXT NOT NULL
);

CREATE TABLE licences (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  licence_number TEXT NOT NULL,
  licence_type TEXT,
  holder_name TEXT,
  premises TEXT,
  authority TEXT,
  valid_until TEXT,
  status_note TEXT,
  is_public INTEGER NOT NULL DEFAULT 1 CHECK (is_public IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_licences_pharmacy ON licences(pharmacy_id);

CREATE TABLE pharmacists (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  registration_number TEXT,
  registration_authority TEXT,
  qualification TEXT,
  is_public INTEGER NOT NULL DEFAULT 1 CHECK (is_public IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_pharmacists_pharmacy ON pharmacists(pharmacy_id);

-- Private working copy (the "draft"). Never read by public endpoints.
CREATE TABLE inventory_items (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  sku TEXT NOT NULL CHECK (length(sku) BETWEEN 1 AND 64),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  composition TEXT,
  strength TEXT,
  pack TEXT,
  form TEXT,
  manufacturer TEXT,
  quantity INTEGER CHECK (quantity IS NULL OR quantity >= 0),   -- NULL = unknown
  availability TEXT NOT NULL CHECK (availability IN ('in_stock','low_stock','out_of_stock','unknown')),
  mrp_paise INTEGER CHECK (mrp_paise IS NULL OR mrp_paise >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  search_text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (pharmacy_id, sku)
);
CREATE INDEX idx_inventory_pharmacy_active ON inventory_items(pharmacy_id, active, name);

CREATE TABLE inventory_publications (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  version_no INTEGER NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('publish','restore')),
  restored_from_id TEXT,
  draft_revision INTEGER NOT NULL,
  item_count INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  UNIQUE (pharmacy_id, version_no)
);
CREATE INDEX idx_publications_pharmacy ON inventory_publications(pharmacy_id, created_at);

-- Immutable public snapshot rows. Quantity and private fields are intentionally absent.
CREATE TABLE published_inventory_items (
  publication_id TEXT NOT NULL REFERENCES inventory_publications(id) ON DELETE CASCADE,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  composition TEXT,
  strength TEXT,
  pack TEXT,
  form TEXT,
  manufacturer TEXT,
  availability TEXT NOT NULL,
  mrp_paise INTEGER,
  search_text TEXT NOT NULL,
  PRIMARY KEY (publication_id, sku)
);
CREATE INDEX idx_published_lookup ON published_inventory_items(pharmacy_id, publication_id, name);

CREATE TABLE inventory_imports (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL,
  file_sha256 TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('csv','xlsx')),
  sheet_name TEXT,
  mapping_json TEXT NOT NULL,
  mode TEXT CHECK (mode IN ('add','merge','replace')),
  status TEXT NOT NULL CHECK (status IN ('previewed','confirmed','failed','expired','cancelled')),
  base_revision INTEGER NOT NULL,
  counts_json TEXT NOT NULL DEFAULT '{}',
  failure_reason TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  confirmed_at TEXT
);
CREATE INDEX idx_imports_pharmacy ON inventory_imports(pharmacy_id, created_at);

-- Validated, normalised staging rows for a preview (private, deleted after confirm/expiry)
CREATE TABLE import_rows (
  import_id TEXT NOT NULL REFERENCES inventory_imports(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  composition TEXT,
  strength TEXT,
  pack TEXT,
  form TEXT,
  manufacturer TEXT,
  quantity INTEGER,
  mrp_paise INTEGER,
  PRIMARY KEY (import_id, sku)
);

CREATE TABLE import_errors (
  import_id TEXT NOT NULL REFERENCES inventory_imports(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  field TEXT,
  code TEXT NOT NULL,
  message TEXT NOT NULL
);
CREATE INDEX idx_import_errors ON import_errors(import_id, row_number);

CREATE TABLE mapping_profiles (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mapping_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (pharmacy_id, name)
);

CREATE TABLE disclosure_items (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  label TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('complete','missing','review','due','not_applicable')),
  notes TEXT,
  due_at TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (pharmacy_id, item_key)
);

CREATE TABLE reminder_settings (
  pharmacy_id TEXT PRIMARY KEY REFERENCES pharmacies(id) ON DELETE CASCADE,
  interval_days INTEGER NOT NULL DEFAULT 7 CHECK (interval_days BETWEEN 1 AND 90),
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  updated_at TEXT NOT NULL
);

CREATE TABLE activity_logs (
  id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_activity_pharmacy ON activity_logs(pharmacy_id, created_at);
