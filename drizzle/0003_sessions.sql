CREATE TABLE `people` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `properties` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` integer NOT NULL,
	`property_id` integer NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`property_id`) REFERENCES `properties`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `people` (`name`) VALUES
	('Amelia Hughes'), ('Oliver Bennett'), ('Priya Shah'), ('Jack Thompson'), ('Sofia Rossi'),
	('Kwame Mensah'), ('Emily Clarke'), ('Liam O''Connor'), ('Chloe Martin'), ('Mohammed Iqbal'),
	('Grace Evans'), ('Tomasz Nowak'), ('Hannah Wright'), ('Daniel Okafor'), ('Isla Campbell'),
	('Ravi Patel'), ('Lucy Turner'), ('Ethan Brooks'), ('Zara Ahmed'), ('Noah Green');
--> statement-breakpoint
INSERT INTO `properties` (`name`) VALUES
	('Flat 2, 14 Mill Lane'), ('7 Cedar Close'), ('Flat 5, Harbour House'), ('22 Rowan Street'), ('3 Orchard Mews'),
	('Flat 1, 9 Station Road'), ('41 Willow Avenue'), ('Flat 8, Kings Court'), ('16 Brook Terrace'), ('5 Hazel Grove'),
	('Flat 3, 30 High Street'), ('12 Linden Way'), ('Flat 6, Riverside Lofts'), ('28 Ash Crescent'), ('9 Meadow View'),
	('Flat 4, 2 Church Walk'), ('33 Beech Drive'), ('Flat 7, Albion Works'), ('19 Thorn Lane'), ('1 Elder Yard');
--> statement-breakpoint
INSERT INTO `sessions` (`id`, `person_id`, `property_id`)
	SELECT `session_id`,
		abs(random()) % (SELECT count(*) FROM `people`) + 1,
		abs(random()) % (SELECT count(*) FROM `properties`) + 1
	FROM (SELECT DISTINCT `session_id` FROM `turns`);
