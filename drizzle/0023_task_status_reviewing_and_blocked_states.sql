-- Task status mechanism (2026-12-10): the task status mechanism gains two
-- states — 待验收 (reviewing: delivered, waiting for the CEO's
-- acceptance) and 已阻塞 (blocked: cannot proceed, reported as-is).
-- The tasks.status column is plain TEXT with no CHECK constraint, so
-- the new values need no DDL; this migration only rewrites the stored
-- settings texts that still describe the old two-state mechanism.
-- Each REPLACE is a no-op when the stored row was edited away from
-- the seeded wording, so a CEO-edited text is never clobbered beyond
-- the one stale sentence.
UPDATE settings
SET value = REPLACE(
  value,
  '任务状态只有进行中与已完成两态，由总经理单向更新，没有待验收环节。',
  '任务状态共五种：准备中、进行中、待验收、已阻塞、已完成（另有已取消）。交付完成、等待 {CEO} 验收的任务转「待验收」，{CEO} 确认通过后才转「已完成」；平台拒绝、登录卡住等无法推进的任务转「已阻塞」并如实汇报，不冒充进行中。上报总经理的任务，在总经理发布汇报后由总经理转待验收或已完成。'
)
WHERE key = 'discipline';
--> statement-breakpoint
UPDATE settings
SET value = REPLACE(
  value,
  '交付工作成果，任务随即标记为已完成',
  '交付工作成果：需 {CEO} 验收的交付先转「待验收」，{CEO} 确认通过后才标记为已完成'
)
WHERE key = 'commands';
--> statement-breakpoint
UPDATE settings
SET value = REPLACE(
  value,
  '说明卡点与所需协助，总经理负责协调处理',
  '说明卡点与所需协助，关联任务随即转「已阻塞」，总经理负责协调处理'
)
WHERE key = 'commands';
