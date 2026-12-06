PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_cases` (
	`id` text PRIMARY KEY NOT NULL,
	`turn_id` text NOT NULL,
	`reporter_id` text,
	`title` text NOT NULL,
	`description` text,
	`urgency` text,
	`property_id` text,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_cases`("id", "turn_id", "reporter_id", "title", "description", "urgency", "property_id", "status", "created_at", "updated_at") SELECT "id", "turn_id", "reporter_id", "title", "description", "urgency", "property_id", "status", "created_at", "updated_at" FROM `cases`;--> statement-breakpoint
DROP TABLE `cases`;--> statement-breakpoint
ALTER TABLE `__new_cases` RENAME TO `cases`;--> statement-breakpoint
PRAGMA foreign_keys=ON;