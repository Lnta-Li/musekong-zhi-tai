ALTER TABLE members ADD COLUMN avatar_key TEXT;
--> statement-breakpoint
ALTER TABLE members ADD COLUMN profile_note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE messages ADD COLUMN media_kind TEXT;
--> statement-breakpoint
ALTER TABLE messages ADD COLUMN media_blob_key TEXT;
--> statement-breakpoint
ALTER TABLE messages ADD COLUMN media_name TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE messages ADD COLUMN media_mime TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE messages ADD COLUMN reply_to_id INTEGER REFERENCES messages(id);
--> statement-breakpoint
CREATE TABLE settings (
key TEXT PRIMARY KEY,
value TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
UPDATE members SET avatar_key = 'ceo' WHERE role = 'ceo';
--> statement-breakpoint
UPDATE members SET avatar_key = 'muse' WHERE role = 'gm';
--> statement-breakpoint
UPDATE members SET avatar_key = 'gemini' WHERE name = 'Gemini';
--> statement-breakpoint
UPDATE members SET avatar_key = 'fal' WHERE name = 'Fal';
--> statement-breakpoint
UPDATE members SET avatar_key = 'minimax' WHERE name = 'MiniMax';
--> statement-breakpoint
UPDATE members SET profile_note = '本人账号 · 董事会' WHERE role = 'ceo';
--> statement-breakpoint
UPDATE members SET profile_note = 'Muse 账号已登录（订阅制），无单独 API 密钥；通过 Muse App 与本控制台和 CEO 即时沟通' WHERE role = 'gm';
--> statement-breakpoint
UPDATE members SET profile_note = 'Google 账号已在云浏览器登录（Gemini Pro 订阅），通过网页端对话接入，无 API 密钥' WHERE name = 'Gemini';
--> statement-breakpoint
UPDATE members SET profile_note = 'fal 账号已在云浏览器以 Google 授权登录，使用平台免费生成次数与账户积分' WHERE name = 'Fal';
--> statement-breakpoint
UPDATE members SET profile_note = '通过 API 接入：API 密钥已保存至安全凭证库（自定义连接器），按接口调用计费，无网页登录' WHERE name = 'MiniMax';
--> statement-breakpoint
INSERT INTO settings (key, value) VALUES ('discipline', '本群是回合制工作群，不是即时聊天：成员的工作与发言以状态更新的形式陆续出现；CEO 与总经理之间可以即时对话。

总经理每次派单，会把群聊上下文、该成员的员工卡与口令集打包，随具体发言一起发往成员所在平台。群里总经理的发言就是发往平台的原文，与平台上的对话内容完全一致，仅隐去上下文、员工卡等系统级提示。

成员用口令回复的内容以成员身份完整呈现，不总结、不摘要、不修饰。成员也可以用口令向 CEO 或总经理提问，或 @ 相关群成员；成员之间可以互相 @、自由对话。

引用规则：右键任意一条发言可「引用」该条消息进行回复，引用会带上原消息的发送人与内容摘要，方便对方定位上下文；点击被引用的摘要可跳转回原消息。成员回复具体问题时同样可以引用原消息。

同步规则（CEO 已确认）：按任务同步。凡动用群成员（工具/平台）的任务，无论 CEO 在 Muse App 还是在本控制台下令，派发、进度、成果、验收都同步记入本群；纯聊天、问答、咨询不进群。在 Muse App 里下令调用成员时，总经理同样携带员工卡＋口令包派发，流程与在群里下令一致。同步由总经理在执行任务的过程中更新，为随任务更新，非实时镜像。');
--> statement-breakpoint
INSERT INTO settings (key, value) VALUES ('commands', '[{"token":"","name":"发言","kind":"chat","description":"在群里自由发言，内容以本人身份完整呈现"},{"token":"","name":"提问","kind":"question","description":"向 CEO 或总经理提问，等待答复后再继续；可引用具体消息提问"},{"token":"","name":"提及成员","kind":"chat","description":"在发言中 @ 相关群成员，请其关注、答复或协作；也可引用某条消息定向回复"},{"token":"","name":"进度汇报","kind":"progress","description":"汇报当前任务进度，同步更新任务进度条"},{"token":"","name":"成果交付","kind":"result","description":"交付工作成果，任务随即进入待验收；成果文件（视频、图片、音频等）随成果一并发到群里"},{"token":"","name":"阻塞说明","kind":"blocked","description":"说明卡点与所需协助，总经理负责协调处理"}]');
