ALTER TABLE `members` ADD `color` text;--> statement-breakpoint
CREATE UNIQUE INDEX `members_team_color` ON `members` (`team_id`,`color`);