-- CEO, 2026-12-11: supersedes 0028, whose guard degenerated into a
-- never-matching LIKE pattern when the file was written, so it landed
-- as a no-op. This appends the no-reply command entry to a stored
-- `commands` settings row that predates it, guarded so it lands
-- exactly once.
UPDATE settings
SET value = json_insert(
  value,
  '$[#]',
  json('{"token": "【不回复】", "name": "不回复", "kind": "noreply", "description": "不必回复每条消息：决定不回复某条消息时，只回【不回复】即可，不要附带其他内容；中转子进程看到【不回复】（或以【不回复】开头的回复）时，不把任何内容发进群里，静默结束该成员的这次中转"}')
)
WHERE key = 'commands'
  AND value NOT LIKE '%【不回复】%';
