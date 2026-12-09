INSERT INTO members (role, name, department, title, capabilities, initials, color, status, credential_status, credential_note, sort_order, created_at) VALUES
  ('tool', 'MiniMax', '智能语音部', '语音合成工程师', '语音合成（TTS）与音频生成、多模态 API；《往事》项目曾用其预置音色测试配音方案', 'M', '#f08c00', 'idle', 'saved', 'API 已连接（自定义连接器）', 4, 1796793300000);
--> statement-breakpoint
INSERT INTO quotas (member_id, label, kind, total, used, unit, reset_note, sort_order)
  SELECT id, '接口调用额度', 'credits', NULL, NULL, '次', '按 API 调用计费', 0 FROM members WHERE name = 'MiniMax';
--> statement-breakpoint
INSERT INTO messages (sender_id, kind, body, task_id, created_at) VALUES
  (NULL, 'system', 'MiniMax（智能语音部 · 语音合成工程师）已加入群聊', NULL, 1796793360000);
--> statement-breakpoint
UPDATE quotas SET total = 4, used = 2, reset_note = '免费额度：共 4 次，已用 2 次（12-09 试制核对）' WHERE label = '免费生成次数' AND member_id = (SELECT id FROM members WHERE name = 'Fal');
--> statement-breakpoint
INSERT INTO tasks (title, detail, assignee_id, status, progress, result, created_at, updated_at) VALUES
  ('《往事》SC01 分手戏 10 秒视频试制（HappyWan）',
   '用 fal 的 HappyWan 按导演修订版剧本生成两条 10 秒测试片段：第一条验证长镜调度与情绪克制，第二条按正常语速收紧台词（31 字）验证语速、音色与口型。',
   (SELECT id FROM members WHERE name = 'Fal'),
   'done', 100,
   '两条 10 秒 / 480p 试制片段已交付：固定机位守住、长椅老人与背景全程稳定、女主全程没掉泪（克制达标）；免费额度上限即 10 秒 / 480p，45 秒正片需充值后生成。',
   1796793420000, 1796794200000);
--> statement-breakpoint
INSERT INTO messages (sender_id, kind, body, task_id, created_at) VALUES
  ((SELECT id FROM members WHERE role = 'gm'), 'assignment', '补录今日试制任务：用 Fal 的 HappyWan 生成《往事》SC01 分手戏 10 秒测试片段，验证机位调度、哭戏克制和原生中文对白。已分派给 Fal 执行，我负责抽帧验收。', (SELECT id FROM tasks WHERE title LIKE '《往事》SC01%'), 1796793420000),
  ((SELECT id FROM members WHERE name = 'Fal'), 'result', '两条试制片段已生成并下载到云电脑项目文件夹。第一条：一条长镜未切，轴线正确，他从低头、笑谈到收笑，她垂目眼红，全程没掉一滴泪。第二条：固定中景，首尾构图几乎一致，结尾落在他说完「走吧」她垂下目光的一拍。限制：免费额度上限 10 秒 / 480p，45 秒装不下；免费次数已用 2 次，还剩 2 次。', (SELECT id FROM tasks WHERE title LIKE '《往事》SC01%'), 1796794080000),
  ((SELECT id FROM members WHERE role = 'gm'), 'result', '验收完成，向您汇报：试制任务已交付并通过我抽帧验收——机位、轴线、情绪克制都达标，片子已发您试听。下一步等您定：按 10 秒收紧剧本再试一条，或充值后验证真正的 45 秒长镜（五折期约 2.25 美元）。', (SELECT id FROM tasks WHERE title LIKE '《往事》SC01%'), 1796794200000);
