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
