-- Task 95 follow-up (2026-12-10): the stored discipline text no longer
-- contains the old two-state sentence (the CEO's later settings edits
-- rewrote that paragraph), so migration 0023's REPLACE cannot carry
-- the new status rule into it. Append the rule as its own section
-- instead, guarded so it lands exactly once: if 0023's replacement
-- already put the five-state wording in (a database still carrying
-- the seeded sentence), this append is skipped.
UPDATE settings
SET value = value
  || char(10) || char(10)
  || '——任务状态（CEO 2026-12-10 定）——'
  || char(10)
  || '任务状态共五种：准备中、进行中、待验收、已阻塞、已完成（另有已取消）。交付完成、等待 {CEO} 验收的任务转「待验收」，{CEO} 确认通过后才转「已完成」；平台拒绝、登录卡住等无法推进的任务转「已阻塞」并如实汇报，不冒充进行中。上报总经理的任务，在总经理发布汇报后由总经理转待验收或已完成。'
WHERE key = 'discipline'
  AND value NOT LIKE '%任务状态共五种%';
