CREATE TABLE `trace_acknowledgments` (
	`turn_id` text PRIMARY KEY NOT NULL,
	`reviewed_at` integer NOT NULL,
	FOREIGN KEY (`turn_id`) REFERENCES `turns`(`id`) ON UPDATE no action ON DELETE no action
);
