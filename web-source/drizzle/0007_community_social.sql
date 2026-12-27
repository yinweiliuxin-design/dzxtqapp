-- S2 social relations stay inside this deployment's own database.
-- Public profile keys are independent random IDs, never identity-provider user IDs.
CREATE TABLE community_social_profiles (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES community_users(id),
  public_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
INSERT INTO community_social_profiles (user_id,public_key,created_at)
SELECT id,lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-'||hex(randomblob(2))||'-'||hex(randomblob(2))||'-'||hex(randomblob(6))),created_at FROM community_users;
--> statement-breakpoint
CREATE TABLE community_follows (
  follower_id TEXT NOT NULL REFERENCES community_users(id),
  followed_id TEXT NOT NULL REFERENCES community_users(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY(follower_id,followed_id),
  CHECK(follower_id<>followed_id)
);
--> statement-breakpoint
CREATE INDEX community_follows_target ON community_follows(followed_id,created_at);
--> statement-breakpoint
CREATE TABLE community_bookmarks (
  user_id TEXT NOT NULL REFERENCES community_users(id),
  post_id TEXT NOT NULL REFERENCES community_posts(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_id,post_id)
);
--> statement-breakpoint
CREATE TABLE community_blocks (
  blocker_id TEXT NOT NULL REFERENCES community_users(id),
  blocked_id TEXT NOT NULL REFERENCES community_users(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY(blocker_id,blocked_id),
  CHECK(blocker_id<>blocked_id)
);
--> statement-breakpoint
CREATE INDEX community_blocks_target ON community_blocks(blocked_id,blocker_id);
--> statement-breakpoint
CREATE TABLE community_post_quotes (
  post_id TEXT PRIMARY KEY NOT NULL REFERENCES community_posts(id),
  source_post_id TEXT NOT NULL REFERENCES community_posts(id),
  CHECK(post_id<>source_post_id)
);
--> statement-breakpoint
CREATE INDEX community_quotes_source ON community_post_quotes(source_post_id,post_id);
--> statement-breakpoint
CREATE TABLE community_comment_replies (
  comment_id TEXT PRIMARY KEY NOT NULL REFERENCES community_comments(id),
  parent_comment_id TEXT NOT NULL REFERENCES community_comments(id),
  CHECK(comment_id<>parent_comment_id)
);
--> statement-breakpoint
CREATE INDEX community_replies_parent ON community_comment_replies(parent_comment_id,comment_id);
--> statement-breakpoint
CREATE TABLE community_notifications (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES community_users(id),
  actor_id TEXT NOT NULL REFERENCES community_users(id),
  kind TEXT NOT NULL CHECK(kind IN ('follow','like','comment','reply','quote')),
  event_key TEXT NOT NULL,
  post_id TEXT REFERENCES community_posts(id),
  comment_id TEXT REFERENCES community_comments(id),
  read_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(user_id,event_key)
);
--> statement-breakpoint
CREATE INDEX community_notifications_owner ON community_notifications(user_id,created_at,id);
