ALTER TABLE `messages` ADD COLUMN `assistant_no` integer;
--> statement-breakpoint
ALTER TABLE `tasks` ADD COLUMN `assistant_no` integer;
--> statement-breakpoint
ALTER TABLE `typing_signals` ADD COLUMN `assistant_no` integer;
--> statement-breakpoint
ALTER TABLE `stage_events` ADD COLUMN `assistant_no` integer;
--> statement-breakpoint
CREATE TABLE `escalations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer,
	`message_id` integer NOT NULL,
	`assistant_no` integer NOT NULL,
	`detail` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action
);
