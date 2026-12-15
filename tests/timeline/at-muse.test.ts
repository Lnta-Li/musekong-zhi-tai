import { Database} from "bun:sqlite";
import { test, expect} from "bun:test";
import { readdirSync} from "node:fs";
import { drizzle} from "drizzle-orm/bun-sqlite";
import { eq} from "drizzle-orm";
import type { Ctx} from "@hatch/space-sdk";
import { Actions} from "../../server/src/actions";
import * as schema from "../../server/src/schema";

// Regression (CEO, 2026-12-14): an @Muse message — including one that
// mentions ONLY Muse — must be handled in the group by the spawned
// Muse subprocess replying AS Muse, never by the old task-103 path
// (server-written escalation + escalated stage event + no spawn).
// Escalation is reserved for the permission wall via escalateToGm.
test("only-@Muse spawns the in-group Muse handler, replies as Muse, never escalates", async () => {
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
{ id: 3, role: "tool", name: "成员"},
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

// Stored discipline (migrated) carries the in-group @Muse rule.
const settings = await Actions.getConsoleSettings.handler(ctx, {});
expect(settings.discipline).toContain("@Muse 处理：群里 @Muse 时，当场以 Muse 身份回复处理");

// 1) ONLY @Muse: exactly one spawn, Muse typing (with the
// internal handler number), no escalation row, no stage events
// at all yet — and certainly no escalated/已通知应用外 Muse.
const [mid] = (await Actions.sendMessage.handler(ctx, { body: "@Muse 你现在是什么身份"})).messageIds;
expect(spawns).toEqual([`msg-${mid}`]);
let state = await Actions.getState.handler(ctx, { compact: true});
expect(state.escalations).toEqual([]);
expect(state.stageEvents.filter((e) => e.messageId === mid)).toEqual([]);
const museTyping = state.typingSignals.find((s) => s.memberId === 2);
expect(museTyping).toBeDefined();
expect(museTyping!.assistantNo).not.toBeNull();

// The package is the resident-equivalent context: Muse's own
// employee card, shared memory/project pointers, group context,
// and the direct @Muse handling rule — with none of the old
// direct-wake wording left.
const pkg = prompts.at(-1)!;
expect(pkg).toContain("");
expect(pkg).toContain("智能协作部");
expect(pkg).toContain("全能工程师");
expect(pkg).toContain("");
expect(pkg).toContain("~/MEMORY.md");
expect(pkg).toContain("@ Muse 本人（只 @ Muse");
expect(pkg).toContain("普通 @ Muse 直接在群内办结");
expect(pkg).not.toContain("Muse 部分已由服务端直达应用外 Muse 本人");
expect(pkg).not.toContain("服务端未派生处理子进程");

// The handler works the message as Muse: progress stages only,
// then a memberPost under Muse's own member id.
await Actions.reportStage.handler(ctx, { messageId: mid!, stage: "triaged", detail: "新问题：询问 Muse 身份", assistantNo: 1});
await Actions.memberPost.handler(ctx, {
memberId: 2, kind: "chat", body: "我是智能协作部的全能工程师，普通员工，有事直接吩咐。", assistantNo: 1,
});
await Actions.reportStage.handler(ctx, { messageId: mid!, stage: "done", detail: "已以 Muse 身份回复", assistantNo: 1});
state = await Actions.getState.handler(ctx, { compact: true});
expect(state.messages.some((m) => m.senderId === 2 && m.body.includes("全能工程师"))).toBe(true);
expect(state.stageEvents.filter((e) => e.messageId === mid).map((e) => e.stage)).toEqual(["triaged", "done"]);
expect(state.escalations).toEqual([]);
// Terminal stage extinguished the typing signal.
expect(state.typingSignals.some((s) => s.memberId === 2)).toBe(false);

// 2) @Muse + another member: since the CEO's 2026-12-15
// per-member rule this fans out — ONE dedicated spawn per
// mentioned member (Muse's own handler plus the member's), each
// with its own dedupe key — and still no escalation.
const [mid2] = (await Actions.sendMessage.handler(ctx, { body: "@Muse @成员 一起看看这个方案"})).messageIds;
expect(spawns).toEqual([`msg-${mid}`, `msg-${mid2}-m2`, `msg-${mid2}-m3`]);
state = await Actions.getState.handler(ctx, { compact: true});
expect(state.escalations).toEqual([]);
expect(state.stageEvents.some((e) => e.messageId === mid2 && e.stage === "escalated")).toBe(false);

// 3) No-@ chat: the package has Muse participate in-group as
// himself — no escalate-to-notify instruction for chat.
await Actions.sendMessage.handler(ctx, { body: "大家聊聊近况"});
const pkg3 = prompts.at(-1)!;
expect(pkg3).toContain("Muse 本人也要参与这条无 @ 聊天");
expect(pkg3).not.toContain("同步通知应用外 Muse 参与回复");
state = await Actions.getState.handler(ctx, { compact: true});
expect(state.escalations).toEqual([]);

// 4) The permission wall still escalates — through escalateToGm
// alone, with the escalated stage event that path has always had.
const esc = await Actions.escalateToGm.handler(ctx, {
messageId: mid!, assistantNo: 1, detail: "代码已改完，待应用外 Muse 构建发布",
});
expect(esc.id).toBeGreaterThan(0);
state = await Actions.getState.handler(ctx, { compact: true});
expect(state.escalations).toHaveLength(1);
expect(state.stageEvents.some((e) => e.messageId === mid && e.stage === "escalated")).toBe(true);
const rows = await db.select().from(schema.escalations);
expect(rows[0]!.detail).toContain("构建发布");
expect(eq).toBeDefined();
} finally {
memory.close();
}
});

// Regression (CEO, 2026-12-15): Muse typing must NOT appear when a
// message does not mention Muse. The old sendMessage fallback lit
// Muse for nobody / @所有人 / multiple mentions, and a dispatching
// subprocess could light Muse's typing while merely relaying a
// task to another member — background handling rendered as Muse
// "typing" in the stream. Now: the synchronous signal exists only
// for a single explicit mention, and the typingSignal action
// refuses a Muse signal whose trigger message does not mention
// Muse. Muse typing remains exactly where it belongs: an @Muse
// message whose handler is about to reply as Muse.
test("Muse typing gate: no Muse typing unless the message mentions Muse (2026-12-15)", async () => {
const memory = new Database(":memory:");
try {
const migrations = new URL("../../drizzle/", import.meta.url);
for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
memory.exec(await Bun.file(new URL(name, migrations)).text());
}
const db = drizzle(memory, { schema});
await db.insert(schema.members).values([
{ id: 1, role: "ceo", name: "用户"},
{ id: 2, role: "gm", name: "Muse", department: "智能协作部", title: "全能工程师"},
{ id: 3, role: "tool", name: "成员"},
]);
const ctx = {
db: () => db,
blobs: { getUrl: async () => "http://muse.test/asset"},
agent: {
spawnTask: async () => ({ ok: true }),
},
} as unknown as Ctx;

// 1) A task for another member (@成员 only): that member's typing
// lights, Muse's does NOT.
const [taskMsg] = (await Actions.sendMessage.handler(ctx, { body: "@成员 把这个章抠出来"})).messageIds;
let state = await Actions.getState.handler(ctx, { compact: true});
expect(state.typingSignals.some((s) => s.memberId === 3)).toBe(true);
expect(state.typingSignals.some((s) => s.memberId === 2)).toBe(false);

// 2) The dispatching subprocess tries to light Muse's typing for
// that same message (the old background-service leak): refused.
const taskRow = state.messages.find((m) => m.id === taskMsg)!;
await Actions.typingSignal.handler(ctx, {
memberId: 2, triggerAt: taskRow.createdAt, messageId: taskMsg!, assistantNo: 1,
});
state = await Actions.getState.handler(ctx, { compact: true});
expect(state.typingSignals.some((s) => s.memberId === 2)).toBe(false);

// 3) No mention at all: NO synchronous typing for anyone.
await Actions.sendMessage.handler(ctx, { body: "保持真实感"});
state = await Actions.getState.handler(ctx, { compact: true});
expect(state.typingSignals.filter((s) => s.memberId === 2)).toHaveLength(0);
const plain = state.messages.at(-1)!;
await Actions.typingSignal.handler(ctx, {
memberId: 2, triggerAt: plain.createdAt, messageId: plain.id, assistantNo: 1,
});
state = await Actions.getState.handler(ctx, { compact: true});
expect(state.typingSignals.some((s) => s.memberId === 2)).toBe(false);

// 4) @所有人 includes Muse: no synchronous signal (the handler
// lights Muse's typing only when he is about to post), but a
// typingSignal for Muse IS accepted for that message.
const [allMsg] = (await Actions.sendMessage.handler(ctx, { body: "@所有人 一起看看"})).messageIds;
state = await Actions.getState.handler(ctx, { compact: true});
expect(state.typingSignals.some((s) => s.memberId === 2)).toBe(false);
const allRow = state.messages.find((m) => m.id === allMsg)!;
await Actions.typingSignal.handler(ctx, {
memberId: 2, triggerAt: allRow.createdAt, messageId: allMsg!, assistantNo: 1,
});
state = await Actions.getState.handler(ctx, { compact: true});
expect(state.typingSignals.some((s) => s.memberId === 2)).toBe(true);

// 5) The spawned package carries the gate for the handler itself.
const prompts: string[] = [];
const ctx2 = {
db: () => db,
blobs: { getUrl: async () => "http://muse.test/asset"},
agent: {
spawnTask: async (prompt: string) => { prompts.push(prompt); return { ok: true }; },
},
} as unknown as Ctx;
await Actions.sendMessage.handler(ctx2, { body: "@成员 再补一张图"});
expect(prompts.at(-1)).toContain("任务型处理全程不为 Muse 点亮 typing");
expect(prompts.at(-1)).toContain("消息没有 @ Muse 时绝不为 Muse 发 typing");
// 6) Relay fidelity (CEO 2026-12-15): the package orders the handler
// to relay member replies verbatim — no judging, no polishing, no
// self-initiated revision requests back to the member platform —
// and the old "ask the member to rewrite first" clause is gone.
expect(prompts.at(-1)).toContain("中转如实传递（铁律");
expect(prompts.at(-1)).toContain("绝不自行主张让成员重新修改、重做或返工");
expect(prompts.at(-1)).toContain("成员回复是否合格只由");
expect(prompts.at(-1)).not.toContain("先请其改写再发进群");
} finally {
memory.close();
}
});
