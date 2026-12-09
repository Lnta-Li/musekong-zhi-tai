DROP TABLE entries;
--> statement-breakpoint
CREATE TABLE members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL,
  name TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  capabilities TEXT NOT NULL DEFAULT '',
  initials TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#8e8e93',
  status TEXT NOT NULL DEFAULT 'idle',
  credential_status TEXT NOT NULL DEFAULT 'none',
  credential_note TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE quotas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL REFERENCES members(id),
  label TEXT NOT NULL,
  kind TEXT NOT NULL,
  total REAL,
  used REAL,
  unit TEXT NOT NULL DEFAULT '',
  reset_note TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  assignee_id INTEGER REFERENCES members(id),
  status TEXT NOT NULL DEFAULT 'queued',
  progress INTEGER NOT NULL DEFAULT 0,
  result TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id INTEGER REFERENCES members(id),
  kind TEXT NOT NULL DEFAULT 'chat',
  body TEXT NOT NULL,
  task_id INTEGER REFERENCES tasks(id),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO members (role, name, department, title, capabilities, initials, color, status, credential_status, credential_note, sort_order, created_at) VALUES
  ('ceo', '我', '董事会', 'CEO', '公司最高决策者，下达指令并验收成果', '我', '#0a84ff', 'idle', 'saved', '', 0, 1796793000000),
  ('gm', 'Muse', '总经办', '总经理', '理解 CEO 指令、拆解任务、按成员能力分派、跟进进度、验收成果并向 CEO 汇报；也可直接写作、分析、检索与规划', 'M', '#ff6482', 'idle', 'saved', 'Muse 账号已登录', 1, 1796793000000),
  ('tool', 'Gemini', '智能创作部', '多模态创作总监', '图片与视频生成、多模态理解、长文本分析；《往事》项目分镜帧与视频生成', 'G', '#4796e3', 'idle', 'saved', 'Google 账号已在云浏览器登录', 2, 1796793000000),
  ('tool', 'Fal', '视频生成部', '视频生成工程师', 'AI 视频生成（HappyWan 等模型），文生视频与图生视频、带原生对白的短片生成', 'F', '#8e6fd8', 'idle', 'saved', 'fal 账号登录中（云浏览器 Google 授权）', 3, 1796793000000);
--> statement-breakpoint
INSERT INTO quotas (member_id, label, kind, total, used, unit, reset_note, sort_order) VALUES
  (2, '5 小时额度', 'window', NULL, NULL, '次', '滚动窗口，约 5 小时重置', 0),
  (2, '周额度', 'window', NULL, NULL, '次', '每周重置', 1),
  (3, '5 小时额度', 'window', NULL, NULL, '次', '滚动窗口，约 5 小时重置', 0),
  (3, '周额度', 'window', NULL, NULL, '次', '每周重置', 1),
  (4, '免费生成次数', 'credits', NULL, NULL, '次', '免费额度，用完需充值', 0),
  (4, '账户积分', 'credits', NULL, NULL, '积分', '按生成规格扣减', 1);
--> statement-breakpoint
INSERT INTO messages (sender_id, kind, body, task_id, created_at) VALUES
  (NULL, 'system', '群聊已创建 · 董事会 CEO、总经办总经理 Muse 已入群', NULL, 1796793060000),
  (NULL, 'system', 'Gemini（智能创作部 · 多模态创作总监）已加入群聊', NULL, 1796793120000),
  (NULL, 'system', 'Fal（视频生成部 · 视频生成工程师）已加入群聊', NULL, 1796793180000),
  (2, 'chat', 'CEO，我是 Muse，总经办总经理。您在群里下达的任何任务，我会先判断性质，再按每位成员的能力分派下去，全程跟进进度、验收成果，最后向您汇报。需要接入新工具时，我会先完成配置、保存好凭证，再把它拉进群并安排好部门和职位。', NULL, 1796793240000);
