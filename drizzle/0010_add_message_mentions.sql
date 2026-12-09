ALTER TABLE `messages` ADD COLUMN `mentions` text DEFAULT '{"all":false,"ids":[]}' NOT NULL;
