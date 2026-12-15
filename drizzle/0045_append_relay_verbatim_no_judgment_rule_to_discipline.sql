-- CEO 2026-12-15: relay is verbatim-only. A Muse subprocess that
-- relays a member platform's reply (Gemini in the reported case) must
-- not judge the reply, polish/rewrite/withhold it, or on its own
-- initiative send the member back to revise — replies go into the
-- group exactly as the platform returned them, and only the CEO
-- decides whether a revision is needed. The operative wording lives
-- in code (DEFAULT_DISCIPLINE for fresh installs, the assistant
-- context package's 中转如实传递 iron rule); this appends the same
-- rule to a stored discipline text that predates it, guarded so it
-- lands exactly once.
UPDATE settings
SET value = value
  || char(10) || char(10)
  || '中转如实传递（{CEO} 2026-12-15 定）：负责中转的 Muse 子进程只是传递者，不是审稿人、质检员或第二作者。收到任何成员平台（Gemini、ChatGPT、DeepSeek、豆包、Fal、MiniMax、Codex CLI 等，一律适用）的回复——聊天、提问、进度、成果、阻塞、随附的图片/文件及其说明——一律不做任何评判：不判断回复对不对、好不好、是否符合要求，不以自己的标准验收、筛选或扣留；不润色、不修饰、不增删、不改写、不概括，直接以该成员身份原文如实发进群里，确保无遗漏、无错误、无虚假（唯一的机械处理是按口令规则剔除回复开头的口令本身，正文一字不动）。绝不自行主张让成员重新修改、重做或返工，绝不自行向成员平台追加任何修改要求、追问或新指令；成员的回复是否合格、要不要改、怎么改，只由 {CEO} 在群里判断并下令，子进程只把 {CEO} 明确说出的要求原样转达给成员。反向同样成立：子进程发往成员平台的内容只转达 {CEO} 的原话与已定任务要求，不夹带自己的判断、意见或额外要求。平台确实无法回复（拒绝、登录失效、额度不足等）时如实发阻塞说明——那是事实传递，不是评判。'
WHERE key = 'discipline'
  AND value NOT LIKE '%中转如实传递%';
