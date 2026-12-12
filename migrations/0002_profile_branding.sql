-- Per-store branding/configuration kept in data, not code.
ALTER TABLE profiles ADD COLUMN accent_color TEXT CHECK (accent_color IS NULL OR (length(accent_color) = 7 AND substr(accent_color, 1, 1) = '#'));
ALTER TABLE profiles ADD COLUMN default_language TEXT NOT NULL DEFAULT 'en' CHECK (default_language IN ('en','hi'));
