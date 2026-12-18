import { Database} from "bun:sqlite";
import { test, expect} from "bun:test";
import { readdirSync} from "node:fs";
import { drizzle} from "drizzle-orm/bun-sqlite";
import { eq} from "drizzle-orm";
import type { Ctx} from "@hatch/space-sdk";
import { Actions} from "../../server/src/actions";
import * as schema from "../../server/src/schema";

// Regression (CEO, 2026-12-15): a message @'ing Muse, Gemini and
// ChatGPT for the handbag-design task produced three task
// acknowledgements written by ONE on-duty subprocess — Gemini's and
// ChatGPT's were byte-identical (evidence: tasks 206/207/208 all
// carried assistant_no 223, messages 1636/1638 identical bodies).
// The fix: sendMessage fans a multi-mention message out to ONE
// dedicated subprocess per mentioned member (own assistant number,
// own scoped context package, binding recorded on its prompt
// archive), and the server guards refuse a bound handler that
// posts / creates tasks / delivers media / lights typing for any
// other member. reportStage finishes only the reporter's own
// member share; the message-level done is aggregated server-side.
test("multi-mention fan-out: one bound subprocess per member, cross-member calls refused", async () => {
const memory = new Database(":memory:");
try {
const migrations = new URL("../../drizzle/", import.meta.url);
for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
memory.exec(await Bun.file(new URL(name, migrations)).text());
}
const db = drizzle(memory, { schema});
await db.insert(schema.members).values([
{ id: 1, role: "ceo", name: "用户"},
{
id: 2, role: "gm", name: "Muse", department: "智能协作部", title: "全能工程师",
capabilities: "编写代码、生成图片与视频、写作分析都能上手",
},
{
id: 3, role: "tool", name: "Gemini", department: "智能创作部", title: "多模态创作总监",
capabilities: "图片生成", platformKind: "gemini-web",
},
{
id: 10, role: "tool", name: "ChatGPT", department: "智能创作部", title: "通用对话与生图工程师",
capabilities: "对话与图片生成", platformKind: "chatgpt-web",
},
]);
const prompts: string[] = [];
const spawns: string[] = [];
const ctx = {
db: () => db,
blobs: { getUrl: async () => "http://muse.test/asset"},
agent: {
spawnTask: async (prompt: string, options: { dedupeKey: string}) => {
prompts.push(prompt);
spawns.push(options.dedupeKey);
return { ok: true};
},
},
} as unknown as Ctx;
const throws = async (fn: () => Promise<unknown>): Promise<boolean> => {
try {
await fn();
return false;
} catch {
return true;
}
};

// Stored discipline carries the dedicated-subprocess rule plus the
// 2026-12-18 代回边界 / 登录验证原地等待 rules (migrated in by
// loadSettings when the stored text predates them).
const settings = await Actions.getConsoleSettings.handler(ctx, {});
expect(settings.discipline).toContain("成员专属子进程");
expect(settings.discipline).toContain("代回边界（");
expect(settings.discipline).toContain("登录验证原地等待（");
expect(settings.discipline).toContain("任务只进侧边栏（");
expect(settings.discipline).not.toContain("独立成文");
expect(settings.discipline.length).toBeLessThanOrEqual(8000);

// 1) The reported shape: one message @'ing three members.
const [mid] = (await Actions.sendMessage.handler(ctx, {
body: "@Muse @Gemini @ChatGPT 各自参考主KV做一版手提袋设计",
})).messageIds;
// Three dedicated spawns, one per member — not one handler.
expect([...spawns].sort()).toEqual(
[`msg-${mid}-m10`, `msg-${mid}-m2`, `msg-${mid}-m3`].sort(),
);
// Three bindings: distinct assistant numbers, one member each.
const archives = await db
.select()
.from(schema.promptArchives)
.where(eq(schema.promptArchives.triggerMessageId, mid!));
expect(archives).toHaveLength(3);
expect(new Set(archives.map((a) => a.assistantNo)).size).toBe(3);
expect(new Set(archives.map((a) => a.memberId))).toEqual(new Set([2, 3, 10]));
const noFor = (memberId: number) =>
archives.find((a) => a.memberId === memberId)!.assistantNo;
const noGemini = noFor(3);
const noChatGPT = noFor(10);

// Each package is scoped: only its own member's card and route.
const pkgFor = (memberId: number) =>
prompts[spawns.indexOf(`msg-${mid}-m${memberId}`)]!;
const geminiPkg = pkgFor(3);
expect(geminiPkg).toContain("专门负责成员「Gemini」");
expect(geminiPkg).toContain("");
expect(geminiPkg).toContain("Gemini 平台首页");
expect(geminiPkg).toContain("代回边界");
expect(geminiPkg).toContain("任务只进侧边栏");
expect(geminiPkg).not.toContain("建任务卡");
expect(geminiPkg).toContain("保住当前同一浏览器会话原地等待");
expect(geminiPkg).not.toContain("独立成文");
expect(geminiPkg).not.toContain("结束等待");
expect(geminiPkg).not.toContain("chatgpt.com");
const chatgptPkg = pkgFor(10);
expect(chatgptPkg).toContain("专门负责成员「ChatGPT」");
expect(chatgptPkg).toContain("chatgpt.com");
expect(chatgptPkg).not.toContain("Gemini 平台首页");
const musePkg = pkgFor(2);
expect(musePkg).toContain("专门负责成员「Muse」");
expect(musePkg).not.toContain("专门负责成员「Gemini」");

// 2) The binding guard: Gemini's handler cannot create a task
// for ChatGPT, cannot hide behind an unassigned card (posts as
// the GM), and cannot post as ChatGPT. Its own member works.
expect(await throws(async () => {
await Actions.createTask.handler(ctx, {
title: "手提袋设计（ChatGPT版）", detail: "", assigneeId: 10, assistantNo: noGemini,
});
})).toBe(true);
expect(await throws(async () => {
await Actions.createTask.handler(ctx, {
title: "无主任务", detail: "", assistantNo: noGemini,
});
})).toBe(true);
const ownTask = await Actions.createTask.handler(ctx, {
title: "手提袋设计（Gemini版）", detail: "", assigneeId: 3,
announcement: "用户总，收到，我来做我这一版：参考主KV出纸袋的平面展开图和样机效果图，两张分开生成。",
assistantNo: noGemini,
});
expect(ownTask.id).toBeGreaterThan(0);
// 代回边界 + sidebar-only tasks (2026-12-18): Gemini is a language
// member, so the subprocess-authored announcement is dropped
// server-side, and creating the task posts NO card into the stream
// — the task exists in the sidebar list only.
const ownTaskMsgs = await db
.select()
.from(schema.messages)
.where(eq(schema.messages.taskId, ownTask.id));
expect(ownTaskMsgs.some((m) => m.body.includes("收到，我来做"))).toBe(false);
expect(ownTaskMsgs.some((m) => m.kind === "assignment")).toBe(false);
expect(ownTaskMsgs.length).toBe(0);
expect(await throws(async () => {
await Actions.memberPost.handler(ctx, {
memberId: 10, kind: "chat", body: "替别人写的确认", assistantNo: noGemini,
});
})).toBe(true);
// 代回边界: a numbered post under a language member's id is
// subprocess-authored impersonation and is refused — even by his
// own bound handler, and even with an unbound legacy number. The
// real platform reply relays verbatim with NO assistant number.
expect(await throws(async () => {
await Actions.memberPost.handler(ctx, {
memberId: 3, kind: "chat", body: "我这一版开始做了", assistantNo: noGemini, taskId: ownTask.id,
});
})).toBe(true);
expect(await throws(async () => {
await Actions.memberPost.handler(ctx, {
memberId: 10, kind: "chat", body: "旧流程的帖子", assistantNo: 999,
});
})).toBe(true);
await Actions.memberPost.handler(ctx, {
memberId: 3, kind: "progress", body: "平台真实回复原文：开始生成平面展开图", taskId: ownTask.id,
});
// Typing: a bound handler lights only its own member.
const msgRow = (await db.select().from(schema.messages).where(eq(schema.messages.id, mid!)))[0]!;
await Actions.typingSignal.handler(ctx, {
memberId: 10, triggerAt: msgRow.createdAt.toISOString(), messageId: mid!, assistantNo: noGemini,
});
let state = await Actions.getState.handler(ctx, { compact: true});
expect(state.typingSignals.some((s) => s.memberId === 10)).toBe(false);
await Actions.typingSignal.handler(ctx, {
memberId: 3, triggerAt: msgRow.createdAt.toISOString(), messageId: mid!, assistantNo: noGemini,
});
state = await Actions.getState.handler(ctx, { compact: true});
expect(state.typingSignals.some((s) => s.memberId === 3)).toBe(true);
expect(noChatGPT).not.toBe(noGemini);

// 3) Stage aggregation: a two-member fan-out finishes member
// by member — the first finisher's report clears ONLY its own
// member's typing and stores no done; the last finisher's
// report completes the message (aggregate done, all typing
// cleared).
spawns.length = 0;
const [mid2] = (await Actions.sendMessage.handler(ctx, {
body: "@Gemini @ChatGPT 聊聊这个配色",
})).messageIds;
expect([...spawns].sort()).toEqual([`msg-${mid2}-m10`, `msg-${mid2}-m3`].sort());
const archives2 = await db
.select()
.from(schema.promptArchives)
.where(eq(schema.promptArchives.triggerMessageId, mid2!));
const noGemini2 = archives2.find((a) => a.memberId === 3)!.assistantNo;
const noChatGPT2 = archives2.find((a) => a.memberId === 10)!.assistantNo;
const msg2Row = (await db.select().from(schema.messages).where(eq(schema.messages.id, mid2!)))[0]!;
for (const memberId of [3, 10]) {
await Actions.typingSignal.handler(ctx, {
memberId, triggerAt: msg2Row.createdAt.toISOString(), messageId: mid2!,
});
}
state = await Actions.getState.handler(ctx, { compact: true});
const mid2Trigger = msg2Row.createdAt.toISOString();
const mid2Signals = state.typingSignals.filter((s) => s.triggerAt === mid2Trigger);
expect(mid2Signals.filter((s) => s.memberId === 3 || s.memberId === 10)).toHaveLength(2);
await Actions.reportStage.handler(ctx, {
messageId: mid2!, stage: "replied", detail: "Gemini 已回复", assistantNo: noGemini2,
});
state = await Actions.getState.handler(ctx, { compact: true});
expect(state.typingSignals.some((s) => s.triggerAt === mid2Trigger && s.memberId === 3)).toBe(false);
expect(state.typingSignals.some((s) => s.triggerAt === mid2Trigger && s.memberId === 10)).toBe(true);
expect(state.stageEvents.some((e) => e.messageId === mid2 && e.stage === "done")).toBe(false);
await Actions.reportStage.handler(ctx, {
messageId: mid2!, stage: "done", detail: "ChatGPT 已回复", assistantNo: noChatGPT2,
});
state = await Actions.getState.handler(ctx, { compact: true});
expect(state.typingSignals.some((s) => s.triggerAt === mid2Trigger && s.memberId === 10)).toBe(false);
expect(state.stageEvents.some((e) => e.messageId === mid2 && e.stage === "done")).toBe(true);

// 4) Single-mention and @所有人 keep the classic single spawn.
spawns.length = 0;
const [mid3] = (await Actions.sendMessage.handler(ctx, { body: "@Gemini 抠个图"})).messageIds;
expect(spawns).toEqual([`msg-${mid3}`]);
const archives3 = await db
.select()
.from(schema.promptArchives)
.where(eq(schema.promptArchives.triggerMessageId, mid3!));
expect(archives3).toHaveLength(1);
expect(archives3[0]!.memberId).toBeNull();
spawns.length = 0;
const [mid4] = (await Actions.sendMessage.handler(ctx, { body: "@所有人 一起看看"})).messageIds;
expect(spawns).toEqual([`msg-${mid4}`]);
} finally {
memory.close();
}
});
