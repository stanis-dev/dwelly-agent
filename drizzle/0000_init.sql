CREATE TABLE `cases` (
	`id` text PRIMARY KEY NOT NULL,
	`turn_id` text NOT NULL,
	`reporter_id` text,
	`title` text NOT NULL,
	`description` text,
	`urgency` text,
	`rationale` text,
	`property_id` text,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `eval_results` (
	`turn_id` text PRIMARY KEY NOT NULL,
	`verdicts` text NOT NULL,
	`judge_cost` real DEFAULT 0 NOT NULL,
	FOREIGN KEY (`turn_id`) REFERENCES `turns`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`case_id` text,
	`turn_id` text NOT NULL,
	`from` text NOT NULL,
	`actor_id` text,
	`name` text,
	`body` text NOT NULL,
	`sent_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `turns` (
	`id` text PRIMARY KEY NOT NULL,
	`event` text NOT NULL,
	`scenario_id` text,
	`model` text NOT NULL,
	`prompt_version` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`outcome` text,
	`error` text,
	`steps` text DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `work_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`case_id` text NOT NULL,
	`contractor_id` text NOT NULL,
	`slot` text,
	`status` text NOT NULL,
	`cost_estimate_gbp` real,
	`landlord_approved` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `world_events` (
	`next_cursor` integer PRIMARY KEY NOT NULL,
	`event` text,
	`status` text NOT NULL,
	`escalation_reason` text,
	`guard_category` text,
	`turn_id` text
);
