CREATE TABLE `eval_results` (
	`turn_id` text PRIMARY KEY NOT NULL,
	`verdicts` text NOT NULL,
	FOREIGN KEY (`turn_id`) REFERENCES `turns`(`id`) ON UPDATE no action ON DELETE no action
);
