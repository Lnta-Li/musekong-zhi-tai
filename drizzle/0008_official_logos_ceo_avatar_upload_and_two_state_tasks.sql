ALTER TABLE members ADD COLUMN avatar_blob_key TEXT;
--> statement-breakpoint
UPDATE members SET avatar_key = 'logo-muse' WHERE role = 'gm';
--> statement-breakpoint
UPDATE members SET avatar_key = 'logo-gemini' WHERE name = 'Gemini';
--> statement-breakpoint
UPDATE members SET avatar_key = 'logo-fal' WHERE name = 'Fal';
--> statement-breakpoint
UPDATE members SET avatar_key = 'logo-minimax' WHERE name = 'MiniMax';
--> statement-breakpoint
UPDATE members SET avatar_key = NULL WHERE role = 'ceo';
--> statement-breakpoint
UPDATE tasks SET status = 'done', progress = 100 WHERE status = 'review';
-- Seed settings edits removed (2026-12-09, CEO directive): this migration
-- originally also rewrote wording inside the seeded `commands` and
-- `discipline` settings rows. The production database already carries
-- the rewritten values and is untouched; a fresh install has no settings
-- rows to rewrite (the server falls back to its built-in defaults, which
-- already carry the two-state wording).
