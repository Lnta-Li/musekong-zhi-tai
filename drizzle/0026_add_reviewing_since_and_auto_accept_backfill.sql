-- Auto-acceptance for 待验收 tasks (2026-12-11).
-- reviewing_since stamps when a task entered 待验收; the deadline is
-- reviewing_since + the 自动验收时长 setting (default 1 day), computed
-- at read time, never stored. Existing reviewing cards
-- start their countdown at this migration's run moment — the deploy
-- moment — so each gets the full configured duration.
ALTER TABLE `tasks` ADD COLUMN `reviewing_since` integer;
--> statement-breakpoint
UPDATE `tasks` SET `reviewing_since` = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE `status` = 'reviewing' AND `reviewing_since` IS NULL;
