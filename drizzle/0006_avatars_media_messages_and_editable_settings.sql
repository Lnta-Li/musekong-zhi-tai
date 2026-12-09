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
-- Seed settings rows removed (2026-12-09, CEO directive): this migration
-- originally also inserted the initial `discipline` and `commands`
-- settings rows. Those rows live in the production database, which this
-- file no longer touches; a fresh install starts with an empty settings
-- table and the server falls back to its built-in defaults.
