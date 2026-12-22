CREATE TABLE access_grants (
 user_id TEXT PRIMARY KEY REFERENCES users(id),
 pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id),
 digest TEXT NOT NULL UNIQUE,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL,
 created_by TEXT NOT NULL REFERENCES users(id)
);
CREATE INDEX grant_expiry ON access_grants(expires_at);
CREATE TRIGGER cancel_grant AFTER DELETE ON memberships
BEGIN DELETE FROM access_grants WHERE user_id=OLD.user_id AND pharmacy_id=OLD.pharmacy_id; END;
CREATE TRIGGER cancel_on_reset AFTER UPDATE OF password_hash ON users
BEGIN DELETE FROM access_grants WHERE user_id=NEW.id; END;
CREATE TRIGGER log_review AFTER INSERT ON stock_reviews
BEGIN
 INSERT INTO activity_logs VALUES(lower(hex(randomblob(16))),NEW.pharmacy_id,NEW.reviewer,'stock.confirmed',json_object('publication',NEW.publication_id),NEW.reviewed_at);
END;
