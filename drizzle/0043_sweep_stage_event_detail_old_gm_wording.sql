UPDATE stage_events SET detail = replace(detail, '已通知总经理本人：CEO 在群里 @Muse，请总经理本人回复/处理', '已通知应用外 Muse：CEO 在群里 @Muse，请其进群回复/处理')
WHERE detail LIKE '%已通知总经理本人%';
--> statement-breakpoint
UPDATE stage_events SET detail = replace(detail, '派生特助超过 3 分钟未上报任何阶段，疑似无响应', '处理进程超过 3 分钟未上报任何阶段，疑似无响应')
WHERE detail LIKE '%派生特助超过 3 分钟未上报%';
--> statement-breakpoint
UPDATE stage_events SET detail = replace(detail, '已上报总经理', '已上报应用外 Muse')
WHERE detail LIKE '%已上报总经理%';
--> statement-breakpoint
UPDATE stage_events SET detail = replace(detail, '已通知总经理', '已通知应用外 Muse')
WHERE detail LIKE '%已通知总经理%';
--> statement-breakpoint
UPDATE stage_events SET detail = replace(detail, '请总经理以总经理身份在群里回复', '请应用外 Muse 以 Muse 身份在群里回复')
WHERE detail LIKE '%请总经理以总经理身份在群里回复%';
--> statement-breakpoint
UPDATE stage_events SET detail = replace(detail, '总经理', 'Muse')
WHERE detail LIKE '%总经理%';
