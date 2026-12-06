CREATE TABLE `cases` (
	`id` text PRIMARY KEY NOT NULL,
	`turn_id` text NOT NULL,
	`reporter_id` text,
	`title` text NOT NULL,
	`description` text,
	`urgency` text,
	`property_id` text,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`turn_id`) REFERENCES `turns`(`id`) ON UPDATE no action ON DELETE no action
);
