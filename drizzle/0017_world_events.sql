CREATE TABLE `world_events` (
	`next_cursor` integer PRIMARY KEY NOT NULL,
	`event` text,
	`status` text NOT NULL,
	`escalation_reason` text,
	`guard_category` text,
	`turn_id` text
);
