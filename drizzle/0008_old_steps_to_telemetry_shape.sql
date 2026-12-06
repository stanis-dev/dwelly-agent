UPDATE `turns` SET `steps` = (
    SELECT json_group_array(json(CASE
        WHEN json_extract(step.value, '$.kind') = 'guard' THEN json_object(
            'kind', 'model',
            'name', 'message-guard',
            'model', `turns`.`model`,
            'input', json_array(json_object('role', 'user', 'content', json_extract(step.value, '$.input.text'))),
            'output', json_object('text', step.value ->> '$.output', 'toolCalls', json('[]')),
            'finishReason', 'stop',
            'startedAt', json_extract(step.value, '$.startedAt'),
            'durationMs', json_extract(step.value, '$.durationMs'),
            'inputTokens', json_extract(step.value, '$.inputTokens'),
            'outputTokens', json_extract(step.value, '$.outputTokens'),
            'cost', json_extract(step.value, '$.cost')
        )
        WHEN json_extract(step.value, '$.kind') = 'model' AND json_type(step.value, '$.model') IS NULL
            THEN json_set(step.value, '$.model', json_extract(step.value, '$.name'), '$.name', 'repair-desk')
        ELSE step.value
    END))
    FROM json_each(`turns`.`steps`) AS step
);
