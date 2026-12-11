-- Task 127 (CEO, 2026-12-11): a 本人账号平台托管成员 (e.g. Bilibili /
-- 哔哩哔哩) needs no relay from the CEO's side — every @ of it (by
-- roster name or by its spoken alias 哔哩哔哩) must be answered by
-- the member in person, never by the on-duty assistant, and its
-- typing indicator carries its own avatar; an assistant typing
-- signal is tolerated only while routing is still undecided. The
-- operative rules live in code (context package, alias-aware
-- mention resolution, server-side identity stripping); this appends
-- the same rule to a stored discipline text that predates it,
-- guarded so it lands exactly once. Fresh installs seed it from
-- DEFAULT_DISCIPLINE instead.
UPDATE settings
SET value = value
  || char(10) || char(10)
  || '——本人账号平台托管成员回复归属（CEO 2026-12-11 定）——'
  || char(10)
  || '从 {CEO} 的视角，本人账号平台托管成员（如哔哩哔哩）不需要任何中转：所有 @ 它的消息（用成员名或其常用别名如「哔哩哔哩」都算），确认、聊天、进度、成果、阻塞等一切群里可见回复都必须由该成员本人发出（其头像与名字），绝不以总经理特助身份代答或发协调帖；typing 状态同样应显示该成员自己的头像。系统内部仍需特助先识别分发，因此归属未定时的特助 typing 可以接受，但一旦确定分发给该成员，后续 typing 只用该成员本人头像，回复一律本人。'
WHERE key = 'discipline'
  AND value NOT LIKE '%本人账号平台托管成员回复归属%';
