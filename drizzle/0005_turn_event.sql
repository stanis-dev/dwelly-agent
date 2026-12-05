DROP TABLE `turns`;--> statement-breakpoint
CREATE TABLE `turns` (
	`id` text PRIMARY KEY NOT NULL,
	`event` text NOT NULL,
	`scenario_id` text,
	`model` text NOT NULL,
	`prompt_version` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`outcome` text,
	`input_tokens` integer,
	`output_tokens` integer,
	`error` text,
	`steps` text DEFAULT '[]' NOT NULL
);
