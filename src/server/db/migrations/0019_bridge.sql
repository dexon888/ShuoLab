CREATE TABLE `input_log` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`minutes` integer NOT NULL,
	`source` text NOT NULL,
	`day` text NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT "input_log_kind_check" CHECK("input_log"."kind" IN ('listening','reading'))
);
--> statement-breakpoint
CREATE INDEX `input_log_day_idx` ON `input_log` (`day`);--> statement-breakpoint
CREATE TABLE `mined_sentences` (
	`id` text PRIMARY KEY NOT NULL,
	`curriculum_item_id` text NOT NULL,
	`sentence` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`curriculum_item_id`) REFERENCES `curriculum_items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `mined_sentences_item_idx` ON `mined_sentences` (`curriculum_item_id`,`created_at`);