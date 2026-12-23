-- Mainland China edition: community switches, user blocks and machine moderation results.
CREATE TABLE cn_settings (
  id TEXT PRIMARY KEY CHECK (id = 'global'),
  video_uploads_enabled INTEGER NOT NULL DEFAULT 0 CHECK (video_uploads_enabled IN (0,1)),
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL DEFAULT ''
);
INSERT INTO cn_settings (id,video_uploads_enabled,updated_at) VALUES ('global',0,'1970-01-01T00:00:00.000Z');

-- A person hides everything from another account (posts and comments).
CREATE TABLE cn_blocks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, blocked_id),
  CHECK (user_id <> blocked_id)
);
CREATE INDEX cn_blocks_user ON cn_blocks (user_id);

-- Result of the keyword list and the content-safety service for submitted posts and comments.
CREATE TABLE cn_moderation (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target_type TEXT NOT NULL CHECK (target_type IN ('post','comment','profile')),
  target_id TEXT NOT NULL,
  source TEXT NOT NULL,
  suggestion TEXT NOT NULL CHECK (suggestion IN ('pass','review','block','error','unchecked')),
  labels TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX cn_moderation_target ON cn_moderation (target_type, target_id);
CREATE INDEX cn_moderation_time ON cn_moderation (created_at);
