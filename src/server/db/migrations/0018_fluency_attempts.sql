CREATE TABLE `fluency_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`task_id` text NOT NULL,
	`round` integer,
	`source` text NOT NULL,
	`limit_seconds` integer NOT NULL,
	`transcript` text NOT NULL,
	`words_json` text NOT NULL,
	`characters` integer NOT NULL,
	`speaking_seconds` real NOT NULL,
	`chars_per_minute` real NOT NULL,
	`mean_length_of_run` real NOT NULL,
	`pauses_per_minute` real NOT NULL,
	`long_pauses` integer NOT NULL,
	`first_try` integer NOT NULL,
	`audio_seconds` real NOT NULL,
	`attempted_at` text NOT NULL,
	CONSTRAINT "fluency_attempts_kind_check" CHECK("fluency_attempts"."kind" IN ('retell','narration'))
);
--> statement-breakpoint
CREATE INDEX `fluency_attempts_at_idx` ON `fluency_attempts` (`attempted_at`);--> statement-breakpoint
CREATE INDEX `fluency_attempts_task_idx` ON `fluency_attempts` (`task_id`);