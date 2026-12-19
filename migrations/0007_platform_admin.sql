-- A platform administrator is explicitly authorised through owner memberships.
-- Only an operator with database access may set this flag; pharmacy owners cannot.
ALTER TABLE users ADD COLUMN platform_admin INTEGER NOT NULL DEFAULT 0 CHECK (platform_admin IN (0,1));
