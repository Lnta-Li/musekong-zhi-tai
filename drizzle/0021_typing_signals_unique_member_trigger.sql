-- One typing signal per member per triggering message.
-- sendMessage lights the first signal synchronously and the inotify
-- watcher backstops it; the two raced (the watcher saw the stored
-- message before the action's signal landed) and both inserted,
-- leaving duplicate "正在输入中" indicators. Dedupe existing rows
-- (keep the earliest per member + trigger), then enforce uniqueness
-- so every insert path can onConflictDoNothing.
DELETE FROM `typing_signals`
WHERE `id` NOT IN (
  SELECT MIN(`id`) FROM `typing_signals` GROUP BY `member_id`, `trigger_at`
);
--> statement-breakpoint
CREATE UNIQUE INDEX `typing_signals_member_trigger_unique`
  ON `typing_signals` (`member_id`, `trigger_at`);
