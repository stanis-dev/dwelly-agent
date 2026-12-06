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
