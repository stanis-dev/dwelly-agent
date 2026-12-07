CREATE TABLE `world_events` (
	`next_cursor` integer PRIMARY KEY NOT NULL,
	`event` text,
	`status` text NOT NULL
);
