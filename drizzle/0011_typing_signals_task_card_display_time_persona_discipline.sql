ALTER TABLE `tasks` ADD COLUMN `card_updated_at` integer;
--> statement-breakpoint
CREATE TABLE `typing_signals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`member_id` integer NOT NULL REFERENCES `members`(`id`),
	`trigger_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
-- Seed settings edit removed (2026-12-09, CEO directive): this migration
-- originally also appended the 「成员人格与特别约定」 section to the
-- seeded `discipline` settings row. The production database already
-- carries the appended text and is untouched; a fresh install has no
-- settings row to append to (the server falls back to its built-in
-- default discipline text).
