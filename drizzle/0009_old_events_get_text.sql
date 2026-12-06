UPDATE `turns` SET `event` = json_set(`event`, '$.text', coalesce(`event` ->> '$.payload.body', json_extract(`event`, '$.payload')))
WHERE `event` ->> '$.text' IS NULL;
