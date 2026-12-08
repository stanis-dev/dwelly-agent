UPDATE `turns` SET `steps` = (
    SELECT json_group_array(json(CASE
        WHEN json_extract(step.value, '$.kind') = 'model'
            THEN json_set(step.value, '$.output.reasoning', '', '$.reasoningTokens', json('null'))
        ELSE step.value
    END))
    FROM json_each(`turns`.`steps`) AS step
);
