UPDATE settings
SET value = value
  || char(10) || char(10)
  || '——Bilibili 托管成员发言规则（CEO 2026-12-13 定）——'
  || char(10)
  || 'Bilibili 是本人账号平台托管成员：他的思考与发言由 Muse 内置模型实现，发言只代表该托管账号在群内的回应，不代表哔哩哔哩平台。他平时保持安静，只处理哔哩哔哩账号/平台相关内容；只有真正 @ 他本人（点头像选出的 @Bilibili；正文提到哔哩哔哩、@所有人都不算），或明确派给他哔哩哔哩账号相关任务时，才回复或执行。无 @ 群发、@所有人、无限续聊续轮都不派发给他、不点亮他的 typing；与哔哩哔哩账号/平台无关的话题不参与。本条优先于此前纪律中关于托管成员无 @ 参与、扮演平台本人或参加续聊的表述。'
WHERE key = 'discipline'
  AND value NOT LIKE '%Bilibili 托管成员发言规则%';
--> statement-breakpoint
UPDATE members
SET capabilities = '哔哩哔哩本人账号运营：查看账号数据与后台重点指标，浏览、查看和管理本人发布的内容，处理账号与平台相关任务。只承接哔哩哔哩账号/平台相关事项；发布、删除、修改已发布内容等不可逆操作先确认。',
    profile_note = '由 Muse 内置模型实现思考与发言，发言不代表哔哩哔哩平台。平时保持安静，不参与无关讨论；只有被真正 @ 本人，或被明确派给哔哩哔哩账号相关任务时才回复/执行。无 @ 群发与无限续聊续轮不参与。'
WHERE platform_kind = 'bilibili-web'
   OR name = 'Bilibili';
