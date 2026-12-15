UPDATE settings SET value = replace(value, '群里不设总经理，也没有总经理特助。', '群里不设管理层专座，也没有特助角色。')
WHERE key = 'discipline' AND value LIKE '%群里不设总经理，也没有总经理特助%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '本条与上文任何涉及总经理/特助身份的旧表述冲突时，以本条为准。', '本条与上文任何涉及旧身份称谓的表述冲突时，以本条为准。')
WHERE key = 'discipline' AND value LIKE '%涉及总经理/特助身份的旧表述%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '特助/成员开工前', '子进程/成员开工前')
WHERE key = 'discipline' AND value LIKE '%特助/成员开工前%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, 'Muse（总经办 · 总经理）', 'Muse（智能协作部 · 全能工程师）')
WHERE key = 'discipline' AND value LIKE '%Muse（总经办 · 总经理）%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '不越出总经理职责', '不越出本职职责')
WHERE key = 'discipline' AND value LIKE '%不越出总经理职责%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '由总经理中转派发与回收回复', '由群内后台服务中转派发与回收回复')
WHERE key = 'discipline' AND value LIKE '%由总经理中转派发与回收回复%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '由总经理通过终端派发任务、回收结果', '由群内后台服务通过终端派发任务、回收结果')
WHERE key = 'discipline' AND value LIKE '%由总经理通过终端派发任务%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '总经理派发代码任务时', '派发代码任务时')
WHERE key = 'discipline' AND value LIKE '%总经理派发代码任务时%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '仍由总经理维护转发、组织成员回复', '仍由群内后台服务转发、组织成员回复')
WHERE key = 'discipline' AND value LIKE '%仍由总经理维护转发%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '总经理开始把消息送往某成员的平台时', '消息开始送往某成员的平台时')
WHERE key = 'discipline' AND value LIKE '%总经理开始把消息送往某成员的平台时%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '总经理', 'Muse')
WHERE key = 'discipline' AND value LIKE '%总经理%';
--> statement-breakpoint
UPDATE settings SET value = replace(value, '总经理', 'Muse')
WHERE key = 'commands' AND value LIKE '%总经理%';
