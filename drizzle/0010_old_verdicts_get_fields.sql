UPDATE `eval_results` SET `verdicts` = (
	SELECT json_group_array(json_set(verdict.value, '$.fields', json('[]')))
	FROM json_each(`eval_results`.`verdicts`) AS verdict
);
