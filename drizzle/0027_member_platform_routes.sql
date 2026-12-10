ALTER TABLE `members` ADD COLUMN `platform_kind` text;
--> statement-breakpoint
ALTER TABLE `members` ADD COLUMN `platform_url` text;
--> statement-breakpoint
UPDATE `members` SET `platform_kind` = 'gemini-web' WHERE `role` = 'tool' AND `name` = 'Gemini';
--> statement-breakpoint
UPDATE `members` SET `platform_kind` = 'deepseek-web' WHERE `role` = 'tool' AND `name` = 'DeepSeek';
--> statement-breakpoint
UPDATE `members` SET `platform_kind` = 'doubao-web' WHERE `role` = 'tool' AND `name` = '豆包';
--> statement-breakpoint
UPDATE `members` SET `platform_kind` = 'fal-web' WHERE `role` = 'tool' AND `name` = 'Fal';
--> statement-breakpoint
UPDATE `members` SET `platform_kind` = 'minimax-api' WHERE `role` = 'tool' AND `name` = 'MiniMax';
--> statement-breakpoint
UPDATE `members` SET `platform_kind` = 'codex-cli' WHERE `role` = 'tool' AND `name` = 'Codex';
