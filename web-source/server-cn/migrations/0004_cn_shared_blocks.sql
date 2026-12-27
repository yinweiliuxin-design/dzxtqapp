-- The block list moves into the shared community tables (drizzle/0007_community_social.sql), so both editions
-- hide blocked people by the same rule.
INSERT OR IGNORE INTO community_blocks (blocker_id,blocked_id,created_at)
SELECT user_id,blocked_id,created_at FROM cn_blocks
WHERE user_id IN (SELECT id FROM community_users) AND blocked_id IN (SELECT id FROM community_users);
DROP TABLE cn_blocks;
