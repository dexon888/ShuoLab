CREATE TABLE `character_components` (
	`character` text PRIMARY KEY NOT NULL,
	`pinyin_json` text NOT NULL,
	`decomposition` text NOT NULL,
	`components_json` text NOT NULL,
	`radical` text NOT NULL,
	`etymology_type` text,
	`hint` text,
	`phonetic` text,
	`semantic` text,
	`source_sha256` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `character_components_phonetic_idx` ON `character_components` (`phonetic`);