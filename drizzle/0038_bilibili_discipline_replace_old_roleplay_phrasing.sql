UPDATE settings
SET value = replace(value, '聊视频像平台本人在说话', '只在被真正 @ 本人或被明确派给账号相关任务时才发言，发言不代表哔哩哔哩平台')
WHERE key = 'discipline'
  AND value LIKE '%聊视频像平台本人在说话%';
--> statement-breakpoint
UPDATE settings
SET value = replace(value, '无 @ 聊天群发时同样由子进程扮演参与', '无 @ 聊天群发时不参与')
WHERE key = 'discipline'
  AND value LIKE '%无 @ 聊天群发时同样由子进程扮演参与%';
--> statement-breakpoint
UPDATE settings
SET value = replace(value, '背后不是 AI 模型，而是', '其思考与发言由 Muse 内置模型实现，背后是')
WHERE key = 'discipline'
  AND value LIKE '%背后不是 AI 模型，而是%';
--> statement-breakpoint
UPDATE settings
SET value = replace(value, '直接扮演该成员本人', '以该成员身份')
WHERE key = 'discipline'
  AND value LIKE '%直接扮演该成员本人%';
