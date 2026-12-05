ALTER TABLE `runs` RENAME TO `turns`;
--> statement-breakpoint
ALTER TABLE `turns` ADD `steps` text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
UPDATE `turns` SET `steps` = (
	SELECT json_group_array(json_object(
		'kind', `kind`,
		'name', `name`,
		'input', json(`input`),
		'output', json(`output`),
		'error', `error`,
		'finishReason', `finish_reason`,
		'startedAt', strftime('%Y-%m-%dT%H:%M:%fZ', `started_at` / 1000.0, 'unixepoch'),
		'durationMs', `duration_ms`,
		'inputTokens', `input_tokens`,
		'outputTokens', `output_tokens`
	))
	FROM (SELECT * FROM `steps` WHERE `steps`.`run_id` = `turns`.`id` ORDER BY `started_at`, `id`)
);
--> statement-breakpoint
DROP TABLE `steps`;
