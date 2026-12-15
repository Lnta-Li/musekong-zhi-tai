UPDATE members
SET department = '智能协作部',
    title = '全能工程师',
    capabilities = '能力面最广的执行型成员：编写代码、生成图片与视频、写作分析、检索调研、规划整理都能直接上手；也能调度自己的子进程并行处理多线任务，进度与成果都由本人汇报'
WHERE role = 'gm';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '总经理特助', 'Muse')
WHERE key = 'discipline' AND value LIKE '%总经理特助%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '仍需特助先识别分发', '仍需后台服务先识别分发')
WHERE key = 'discipline' AND value LIKE '%仍需特助先识别分发%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '归属未定时的特助 typing 可以接受', '归属未定时以 Muse 名义出现的 typing 可以接受')
WHERE key = 'discipline' AND value LIKE '%归属未定时的特助 typing%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '（不带特助编号）；特助绝不以自己身份发任务说明/确认文字', '）；任务派发与成员中转由群内后台服务完成，不以任何成员身份发任务说明/确认文字')
WHERE key = 'discipline' AND value LIKE '%特助绝不以自己身份发任务说明%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '总经理、特助、成员都一样', 'Muse、成员都一样')
WHERE key = 'discipline' AND value LIKE '%总经理、特助、成员都一样%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '引用内容随消息一起进入特助上下文、成员中转包与总经理唤醒记录', '引用内容随消息一起进入处理上下文、成员中转包与应用外 Muse 的唤醒记录')
WHERE key = 'discipline' AND value LIKE '%进入特助上下文%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '总经理每次派单，会把群聊上下文', '每次派单，群内后台服务会把群聊上下文')
WHERE key = 'discipline' AND value LIKE '%总经理每次派单%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '群里总经理的发言就是发往平台的原文', '群里派发给成员的发言就是发往平台的原文')
WHERE key = 'discipline' AND value LIKE '%群里总经理的发言就是发往平台的原文%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, 'CEO 与总经理之间可以即时对话', 'CEO 与 Muse 之间可以即时对话')
WHERE key = 'discipline' AND value LIKE '%CEO 与总经理之间可以即时对话%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '向 CEO 或总经理提问', '向 CEO 或 Muse 提问')
WHERE key = 'discipline' AND value LIKE '%向 CEO 或总经理提问%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '总经理同样携带员工卡＋口令包派发', '同样按员工卡＋口令包派发')
WHERE key = 'discipline' AND value LIKE '%总经理同样携带员工卡%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '同步由总经理在执行任务的过程中更新', '同步在执行任务的过程中更新')
WHERE key = 'discipline' AND value LIKE '%同步由总经理在执行任务的过程中更新%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '上报总经理的任务，在总经理发布汇报后由总经理转待验收或已完成', '上报应用外 Muse 的任务，在其处理并汇报后转待验收或已完成')
WHERE key = 'discipline' AND value LIKE '%上报总经理的任务%';
--> statement-breakpoint
UPDATE settings
SET value = value || char(10) || char(10) || 'Muse 身份（{CEO} 2026-12-14 定）：群里不设管理层专座，也没有特助角色。Muse 是智能协作部的普通成员（全能工程师），与其它成员一样接活、干活、汇报。Muse 的子进程都是 Muse 的分身：子进程执行的工作一律以 Muse 本人身份在群里呈现——发言、正在输入、任务进度与成果汇报都记在 Muse 名下，不出现特助、编号或子进程身份。任务派发与成员中转是群内后台服务，不归任何成员名下，群里不提、也不归功于 Muse。子进程在群内没有权限的事（构建发布、git 提交与推送等只有应用外 Muse 能做的事），以 Muse 本人身份如实回复：说明自己已完成的部分、已留言通知应用外 Muse 尽快执行、群内没有此权限，想立刻生效可回 Muse App 聊天界面发送请求立即执行；有权限能做的事（包括删除有权限删除的文件）直接做，不用规则自我设限。本条与上文任何涉及旧身份称谓的表述冲突时，以本条为准。'
WHERE key = 'discipline'
  AND value NOT LIKE '%Muse 身份（{CEO} 2026-12-14 定）%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '向 CEO 或总经理提问', '向 CEO 或 Muse 提问')
WHERE key = 'commands' AND value LIKE '%向 CEO 或总经理提问%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '总经理负责协调处理', 'Muse 负责协调处理')
WHERE key = 'commands' AND value LIKE '%总经理负责协调处理%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '中转子进程看到', '中转服务看到')
WHERE key = 'commands' AND value LIKE '%中转子进程看到%';
