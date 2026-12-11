-- Manual same-column order on the task management board (task 121
-- rework, 2026-12-11): dragging a card up/down within its own status
-- column used to snap back on release because only cross-column
-- drops were saved. board_order is the card's fractional rank inside
-- its column (1024-spaced; a drop between two neighbours stores
-- their midpoint, so only the dragged row is ever written).
-- Backfill preserves exactly the order the board showed before this
-- column existed: per status column, most recently updated first.
ALTER TABLE `tasks` ADD COLUMN `board_order` real;
--> statement-breakpoint
WITH ranked AS (
  SELECT `id`,
         ROW_NUMBER() OVER (
           PARTITION BY CASE WHEN `status` = 'review' THEN 'done' ELSE `status` END
           ORDER BY `updated_at` DESC, `id` DESC
         ) AS rn
  FROM `tasks`
)
UPDATE `tasks`
SET `board_order` = (SELECT rn * 1024 FROM ranked WHERE ranked.`id` = `tasks`.`id`);
