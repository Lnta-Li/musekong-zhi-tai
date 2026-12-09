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
--> statement-breakpoint
UPDATE settings SET value = REPLACE(value, '任务随即进入待验收', '任务随即标记为已完成') WHERE key = 'commands';
--> statement-breakpoint
UPDATE settings SET value = REPLACE(value, '派发、进度、成果、验收都同步记入本群', '派发、进度、成果都同步记入本群') WHERE key = 'discipline';
