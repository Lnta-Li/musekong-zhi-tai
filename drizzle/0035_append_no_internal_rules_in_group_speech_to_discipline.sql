-- Task 181 (CEO, 2026-12-13): group-visible speech never mentions
-- internal rules or backstage arrangements — chat, task announcements,
-- progress, results and blocked reports only address the matter itself.
-- The operative wording lives in code (DEFAULT_DISCIPLINE for fresh
-- installs, the assistant context package bullet, the GM wake-record
-- note); this appends the same rule to a stored discipline text that
-- predates it, guarded so it lands exactly once.
UPDATE settings
SET value = value
  || char(10) || char(10)
  || '群内发言不提内部规则（{CEO} 2026-12-13 定）：一切群里可见的文字（聊天、任务确认、进度、成果、阻塞，总经理、特助、成员都一样）只回应事情本身，绝不提内部运行规则与幕后安排——不说中转、派生、同步、轮次、分诊、派发流程、服务端唤醒/直达，也不解释自己为什么这样回复、消息经谁处理。内部通知与提示词里的安排只供执行，绝不复述进群；确认收到就自然说「我在，收到」。唯一例外：{CEO} 明确问的就是内部规则本身时，才就问题本身作答。'
WHERE key = 'discipline'
  AND value NOT LIKE '%群内发言不提内部规则%';
