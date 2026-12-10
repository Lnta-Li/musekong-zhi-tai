-- CEO, 2026-12-11: the command set gains a command — a member
-- who decides not to answer a message replies with that token only, and
-- the relay then posts nothing and ends that member's relay silently.
-- Fresh installs seed the new DEFAULT_COMMANDS from the server; this
-- migration appends the same entry to a stored `commands` settings row
-- that predates it, guarded so it lands exactly once. The token
-- stripping rule needs no stored-data change: it is rendered into the
-- relay package and the assistant context package from code.
UPDATE settings
SET value = json_insert(
value,
'$[#]',
json('{"token":"","name":"不回复","kind":"noreply","description":"不必回复每条消息：决定不回复某条消息时，只回即可，不要附带其他内容；中转子进程看到（或以开头的回复）时，不把任何内容发进群里，静默结束该成员的这次中转"}')
)
WHERE key = 'commands'
AND value NOT LIKE '%%';
