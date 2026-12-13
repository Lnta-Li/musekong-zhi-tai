# Data Plan

Muse控制台的数据模型（SQLite，迁移在 `drizzle/`）。

## 核心表

- `members`：群成员。名字、部门、职位、能力说明（员工卡）、人格、头像与资料卡
  背景 blob key、接入方式 `platform_kind`（gemini-web / deepseek-web / doubao-web /
  fal-web / minimax-api / codex-cli / custom / none）、平台对话地址 `platform_url`、
  接入/凭证状态（只显状态，不存明文凭证）。
- `messages`：群消息。一条消息一种内容（文字/图片/视频/音频/文件/任务卡分开成条）；
  `assistant_no` 非空表示总经理特助发出；提及、引用、附件 blob key 结构化存储。
- `tasks`：任务卡。承接成员、标题、详情、进度、五态状态
  （queued/working/reviewing/blocked/done，另 cancelled）、派发上下文
  （context/employeeCard/commands/gmMessage）、`assistant_no`（同任务同特助）、
  `reviewing_since`（自动验收计时起点）。`getState` 只带最近 60 个任务
  （含详情与派发上下文，供聊天流与侧栏）；任务管理看板（任务 106）打开时
  走 `listTaskBoard` 拉全部任务的轻量字段（id/标题/状态/进度/承接人/时间），
  拖拽改状态走既有 `updateTaskProgress` 落库。
- `quotas`：成员额度账本。窗口型（总量/已用/重置说明）与余额型，
  显示规则见 README；数字由总经理按已验明读法维护。
- `settings`：键值设置。回车发送、同步App私聊任务（默认关）、中转上下文条数、
  自动验收时长、状态条显示开关 `show_stage_bar`（默认开，关掉后气泡下不渲染状态条）、子进程无响应判定 `stale_check_secs`（10/30/60 秒，默认 30，
  应用外无回复看守每次调度现读、改完即时生效）、无限续聊开关 `infinite_chat_enabled` 与续聊延迟 `infinite_chat_delay_secs`（5–60 秒，均普通存档设置、点保存生效；
  会话号 `infinite_chat_session` 每次真实翻转递增，关开关落库时服务端在群里发「无限续聊已关闭」系统提示）、纪律全文、口令集、特助头像、
  特助编号计数器等。
- `stage_events`：阶段状态事件，挂触发消息下方渲染状态条。
- `typing_signals`：「正在输入中」信号（成员或特助）；`message_id` 关联触发
  消息（迁移 0036），reportStage 终态时按它一并清理该消息派生的全部成员信号。
- `escalations`：特助升级记录（pending/done），应用外监听 hook 据此唤醒总经理。
  任务 103 起，群里 @ 总经理本人（@Muse，含 @所有人）时由 `sendMessage` 服务端
  直写一条 pending 记录唤醒总经理（detail 附消息原文），并点亮总经理本人 typing、
  记 escalated 阶段事件；只 @ 总经理时不派生特助，同时 @ 他人时特助只处理他人部分。
- `prompt_archives`：提示词存档（特助输入包 / 发往成员平台原文），
  供消息右键「查看输入提示词」读取。

## 种子与隐私

- 全新空库首次运行自动种子：占位 CEO 与总经理成员、默认设置、通用纪律与口令、
  特助默认头像；已有成员的库永不重种、永不覆盖。
- 仓库不含任何个人账号、对话链接、额度数字或私人数据；成员的 platform_url、
  额度、纪律微调等配置只存在使用者自己的应用数据库里。
- 凭证只存安全入口/浏览器登录态/CLI 本地认证，数据库只记状态。
