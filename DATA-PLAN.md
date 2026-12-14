# Data Plan

Muse控制台的数据模型（SQLite，迁移在 `drizzle/`）。

## 核心表

- `members`：群成员。名字、部门、职位、能力说明（员工卡）、人格、头像与资料卡
  背景 blob key、接入方式 `platform_kind`（gemini-web / deepseek-web / doubao-web /
  fal-web / minimax-api / codex-cli / custom / none）、平台对话地址 `platform_url`、
  接入/凭证状态（只显状态，不存明文凭证）。
- `messages`：群消息。一条消息一种内容（文字/图片/视频/音频/文件/任务卡分开成条）；
  `assistant_no` 非空表示总经理特助发出；提及、引用、附件 blob key 结构化存储。
  `batch_key`（迁移 0039）：一次发送的全部行共享——大批次附件按单请求约 12MiB
  平台上限在应用内自动拆成多个顺序请求上传，仍凭此键在群里按同一批多图分组
  显示。2026-12-14 起 2 个以上附件的发送一律带键（单请求装得下也带、final
  立即）；客户端在批次在途时凭此键整批保留本地预览（已分批落库的行暂不入
  流），全部落库后按此键同序一次性对账替换，不再逐批换图。图片在选图时
  压缩（短边 ≤2048、WebP 质量 0.80；PNG/GIF 原样不压），单文件上限只按
  压缩后的线上体积检测，压后仍超只如实提示、不再续压；待发区不显示
  附件计数/合计文字行。编码器回退（2026-12-14 修复）：iOS Safari 的
  canvas 编不出 WebP，原实现据此静默回退原图（缩略图带 HDR、单文件
  上限按原图 9.1MB 触发）——现 WebP 不可用时改走 JPEG 质量 0.80、同
  规格缩放（先白底压平），压缩在 iPhone 路径真正生效，待发缩略图与
  上限检测都用压缩后的文件。底部毛玻璃 toast 圆角固定 18px（单行
  总高 36px 的半高）：单行呈胶囊、多行呈同圆角的圆角矩形。文本类
  文件预览（2026-12-14 修复）：blob 响应不带 charset，旧实现把
  原始地址直塞 iframe 由浏览器猜编码（中文环境猜成 GBK，UTF-8 的
  .md 打开即乱码）——现文本类（text/*、json 及 txt/md/csv/log 等
  扩展名）在客户端取回字节后显式解码渲染：UTF-8 BOM 优先，其次
  严格 UTF-8（fatal），解不通回退 GB18030；打开时现解码，故历史
  旧文件同样正常、无需重传；PDF 仍走 iframe。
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
- `stage_events`：阶段状态事件，挂触发消息下方渲染状态条。派发锚点与
  `sendMessage` 同口径：一次发送（含同 `batch_key` 的全部分批行）只派生
  一次、阶段只报在锚点行（有文字行取文字行，否则取批首行）；无响应看守
  （`sweepUnresponsiveAssistants`，3 分钟零阶段事件写 `no_response`）与
  应用外 30 秒看守脚本都按同一锚点口径判定，非锚批行永不单独判（迁移
  0040 已清掉旧 ±5 秒启发式误判写下的假 `no_response`）。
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
