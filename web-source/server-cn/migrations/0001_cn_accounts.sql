-- Mainland China edition: phone accounts, sessions, rate limits and access logs.
-- community_users.id is the same opaque id as cn_accounts.id.
CREATE TABLE cn_accounts (
  id TEXT PRIMARY KEY,
  phone_hash TEXT NOT NULL UNIQUE,
  phone_enc TEXT NOT NULL,
  phone_masked TEXT NOT NULL,
  age_group TEXT CHECK (age_group IS NULL OR age_group IN ('adult','teen','child')),
  age_declared_at TEXT,
  consent_version TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  last_login_at TEXT NOT NULL,
  deletion_requested_at TEXT,
  purge_after TEXT,
  CHECK ((deletion_requested_at IS NULL) = (purge_after IS NULL))
);
CREATE INDEX cn_accounts_purge ON cn_accounts (purge_after) WHERE purge_after IS NOT NULL;

CREATE TABLE cn_sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES cn_accounts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);
CREATE INDEX cn_sessions_account ON cn_sessions (account_id);
CREATE INDEX cn_sessions_expiry ON cn_sessions (expires_at);

CREATE TABLE cn_captchas (
  id TEXT PRIMARY KEY,
  answer_hash TEXT NOT NULL,
  ip TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX cn_captchas_expiry ON cn_captchas (expires_at);

CREATE TABLE cn_sms_codes (
  phone_hash TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  sent_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- One row per counted event; old rows are swept with the logs.
CREATE TABLE cn_rate_events (
  bucket TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX cn_rate_events_bucket ON cn_rate_events (bucket, at);

-- Network access and security log. Kept at least 6 months, then swept.
CREATE TABLE cn_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  account_id TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT '',
  path TEXT NOT NULL DEFAULT '',
  status INTEGER NOT NULL DEFAULT 0,
  detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX cn_logs_time ON cn_logs (at);
CREATE INDEX cn_logs_account ON cn_logs (account_id, at);
