-- Provider identities are attached only to existing, authorised users.
ALTER TABLE users ADD COLUMN facebook_id TEXT;
CREATE UNIQUE INDEX users_facebook_id ON users(facebook_id) WHERE facebook_id IS NOT NULL;
ALTER TABLE users ADD COLUMN phone_e164 TEXT;
CREATE UNIQUE INDEX users_phone_e164 ON users(phone_e164) WHERE phone_e164 IS NOT NULL;

CREATE TABLE oauth_link_requests (
  state_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('facebook')),
  expires_at TEXT NOT NULL
);
CREATE INDEX oauth_link_requests_expires ON oauth_link_requests(expires_at);

CREATE TABLE phone_login_flows (
  token_hash TEXT PRIMARY KEY,
  phone_e164 TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  resend_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('login','link'))
);
CREATE INDEX phone_login_flows_expires ON phone_login_flows(expires_at);
