UPDATE `messages`
SET `sender_id` = (
  SELECT `t`.`assignee_id` FROM `tasks` `t` WHERE `t`.`id` = `messages`.`task_id`
)
WHERE `kind` = 'assignment'
  AND `task_id` IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM `tasks` `t`
    WHERE `t`.`id` = `messages`.`task_id` AND `t`.`assignee_id` IS NOT NULL
  );
