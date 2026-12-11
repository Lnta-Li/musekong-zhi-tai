-- Task 127 rework (CEO correction, 2026-12-11): the alias half of
-- 0032 was a misdiagnosis. The CEO @'s Bilibili by tapping his
-- avatar, which inserts the exact @Bilibili mention — recognition
-- was never broken; the assistant simply failed to let the hosted
-- member reply in person. Worse, resolving @哔哩哔哩 / @B站 in prose
-- turned messages merely DISCUSSING him into @'s of him. Mention
-- resolution is back to exact roster name / picker data only (code);
-- this fixes the stored discipline wording 0032 appended.
UPDATE settings
SET value = replace(
  value,
  '所有 @ 它的消息（用成员名或其常用别名如「哔哩哔哩」都算）',
  '只有真正 @ 它本人时（点头像选出的 @成员名；正文里提到「哔哩哔哩」等名称不算 @）'
)
WHERE key = 'discipline'
  AND value LIKE '%常用别名%';
