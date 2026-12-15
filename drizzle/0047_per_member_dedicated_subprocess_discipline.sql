-- CEO 2026-12-15: one subprocess must never speak for two members.
-- After a handbag-design task was @'d to Muse, Gemini and ChatGPT,
-- the single on-duty subprocess created all three task cards and
-- wrote all three acknowledgements itself — Gemini's and ChatGPT's
-- came out byte-identical. sendMessage now fans a multi-mention
-- message out to one dedicated subprocess per mentioned member
-- (own assistant number, own scoped context package, own binding
-- recorded on its prompt archive), and the server guards refuse a
-- bound handler's post / task card / media delivery / typing that
-- reaches for another member. The operative wording lives in code
-- (DEFAULT_DISCIPLINE for fresh installs, the scoped context
-- package); this appends the same rule to a stored discipline text
-- that predates it, guarded so it lands exactly once.
UPDATE settings
SET value = value
  || char(10) || char(10)
  || '成员专属子进程（{CEO} 2026-12-15 定）：一条消息同时 @ 多位成员时，服务端为每一位被 @ 的成员各派生一个独立子进程专属负责——各自上下文独立、回复独立生成，只以自己负责的那一位成员的身份确认、建卡、回复与中转，绝不代任何其他成员发言、接活或点亮 typing。不同成员的确认与回复必须出自不同子进程、各自结合该成员负责的具体内容独立成文，绝不允许同一个子进程套同一套话术替多位成员批量代写（此前单个值班子进程同时替 Muse、Gemini、ChatGPT 三人写确认、话术雷同甚至逐字相同，正是此条要杜绝的）。服务端按子进程编号绑定其负责成员：带编号的发帖、建卡、媒体交付与 typing 指向其他成员时一律拦截拒绝。只 @ 一位成员或无 @ 的消息仍按原有方式处理。'
WHERE key = 'discipline'
  AND value NOT LIKE '%成员专属子进程%';
