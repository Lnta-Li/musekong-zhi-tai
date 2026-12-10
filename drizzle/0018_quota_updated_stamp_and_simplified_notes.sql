ALTER TABLE `quotas` ADD COLUMN `updated_at` integer;
--> statement-breakpoint
UPDATE `quotas` SET `updated_at` = 1796861700000 WHERE `updated_at` IS NULL;
--> statement-breakpoint
UPDATE `quotas` SET `reset_note` = '约 5 小时重置' WHERE `id` = 1;
--> statement-breakpoint
UPDATE `quotas` SET `reset_note` = '每周重置' WHERE `id` = 2;
--> statement-breakpoint
UPDATE `quotas` SET `label` = 'HappyWan 专属免费额度', `total` = 100, `used` = 100, `unit` = '%', `reset_note` = '' WHERE `id` = 3;
--> statement-breakpoint
UPDATE `quotas` SET `reset_note` = '每周重置' WHERE `id` = 4;
--> statement-breakpoint
UPDATE `quotas` SET `label` = '免费视频', `reset_note` = '' WHERE `id` = 5;
--> statement-breakpoint
INSERT INTO `quotas` (`member_id`, `label`, `kind`, `total`, `used`, `unit`, `reset_note`, `updated_at`, `sort_order`)
SELECT 4, '免费图片', 'credits', 17, 0, '次', '', 1796861700000, 3
WHERE NOT EXISTS (SELECT 1 FROM `quotas` WHERE `member_id` = 4 AND `label` = '免费图片');
--> statement-breakpoint
UPDATE `quotas` SET `reset_note` = '' WHERE `id` = 6;
--> statement-breakpoint
UPDATE `quotas` SET `reset_note` = '' WHERE `id` = 7;
--> statement-breakpoint
UPDATE `quotas` SET `reset_note` = '13:15 重置' WHERE `id` = 8;
--> statement-breakpoint
UPDATE `quotas` SET `reset_note` = '' WHERE `id` = 9;
--> statement-breakpoint
UPDATE `quotas` SET `reset_note` = '' WHERE `id` = 10;
--> statement-breakpoint
UPDATE `quotas` SET `reset_note` = '12 月 14 日 20:12 重置' WHERE `id` = 11;
--> statement-breakpoint
UPDATE `quotas` SET `reset_note` = '最早 12 月 20 日到期' WHERE `id` = 12;
