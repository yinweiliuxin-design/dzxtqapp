CREATE TABLE `library_profiles` (
 `id` text PRIMARY KEY NOT NULL,
 `draft_json` text NOT NULL,
 `published_json` text,
 `status` text DEFAULT 'draft' NOT NULL CHECK (`status` IN ('draft','published','withdrawn')),
 `revision` integer DEFAULT 0 NOT NULL CHECK (`revision` >= 0),
 `version` integer DEFAULT 1 NOT NULL CHECK (`version` >= 1),
 `updated_at` text NOT NULL,
 `mutation_token` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `library_profile_revisions` (
 `song_id` text NOT NULL,
 `revision` integer NOT NULL,
 `metadata_json` text NOT NULL,
 `created_at` text NOT NULL,
 `actor_id` text NOT NULL,
 PRIMARY KEY (`song_id`,`revision`)
);
