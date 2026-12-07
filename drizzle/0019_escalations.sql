ALTER TABLE `world_events` RENAME COLUMN "review_reason" TO "escalation_reason";--> statement-breakpoint
UPDATE world_events SET status = 'escalated' WHERE status = 'deferred';
