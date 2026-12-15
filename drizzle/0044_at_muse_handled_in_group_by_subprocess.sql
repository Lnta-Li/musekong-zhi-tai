UPDATE settings
SET value = value || char(10) || char(10) || '@Muse 群内处理（{CEO} 2026-12-14 补正）：群里 @Muse（只 @ 他也一样）由群内 Muse 子进程当场以 Muse 身份回复处理——子进程每次派生都带齐群聊上下文、纪律全文、Muse 员工卡与和应用外 Muse 共享的记忆/项目文件指针，等效常驻、上下文连续。服务端不为普通 @ 写升级记录、不通知应用外 Muse 代回，状态条只显示处理进度（分析/派发/回复/完成），不显示「已通知应用外 Muse」；只有子进程在处理中碰到权限墙时，才按 Muse 身份条的话术留言唤醒应用外 Muse。无 @ 但需要 Muse 参与的聊天同理，由子进程以 Muse 身份直接参与，不通知应用外 Muse。'
WHERE key = 'discipline'
  AND value NOT LIKE '%@Muse 群内处理（{CEO} 2026-12-14 补正）%';
