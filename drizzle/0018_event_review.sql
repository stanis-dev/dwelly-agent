ALTER TABLE `world_events` ADD `review_reason` text;--> statement-breakpoint
ALTER TABLE `world_events` ADD `guard_category` text;--> statement-breakpoint
ALTER TABLE `world_events` ADD `turn_id` text;--> statement-breakpoint
ALTER TABLE `world_events` ADD `reviewed_at` integer;--> statement-breakpoint
UPDATE world_events AS receipt
SET turn_id = (
    SELECT id FROM turns
    WHERE outcome = 'flagged' AND scenario_id IS NULL
      AND json_extract(turns.event, '$.id') = json_extract(receipt.event, '$.id')
      AND json_extract(turns.event, '$.cursor') = json_extract(receipt.event, '$.cursor')
    ORDER BY started_at DESC LIMIT 1
)
WHERE status = 'flagged';--> statement-breakpoint
UPDATE world_events AS receipt
SET (guard_category, review_reason) = (
    SELECT json_extract(step.value, '$.output.text') ->> '$.category',
           json_extract(step.value, '$.output.text') ->> '$.reason'
    FROM turns, json_each(turns.steps) AS step
    WHERE turns.id = receipt.turn_id AND json_extract(step.value, '$.name') = 'message-guard'
      AND json_valid(json_extract(step.value, '$.output.text'))
    ORDER BY step.key DESC LIMIT 1
)
WHERE status = 'flagged';
