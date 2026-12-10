// Actions for the Muse 控制台 — a turn-based, DingTalk/Feishu-style group
// chat where the CEO (the user) directs Muse (总经理/GM) and pulled-in AI
// tools.
//
// Honesty contract (CEO's relay discipline): this app NEVER generates
// speech on anyone's behalf. `sendMessage` only stores the CEO's own
// message — no automatic GM acknowledgement, no auto-assignment, no
// simulated member replies, no fabricated task progress. Everything else
// in the stream was posted explicitly through an action by the GM (the
// real Muse agent) relaying real platform replies verbatim, or by the CEO.
// A task the CEO raises stays untouched until the GM picks it up through
// `createTask` / `memberPost` / `updateTaskProgress`.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq, gt, inArray, max, ne } from "drizzle-orm";
import * as schema from "./schema";

type Db = ReturnType<Ctx["db"]>;

const okResponse = z.object({ ok: z.literal(true)});
// sendMessage also returns the ids of the rows it created, in creation
// order, so the composer can reconcile its optimistic rows onto the
// confirmed ones without remounting them.
const sendMessageResponse = z.object({
ok: z.literal(true),
messageIds: z.array(z.number()),
});

const quotaOut = z.object({
id: z.number(),
label: z.string(),
kind: z.enum(["window", "credits"]),
total: z.number().nullable(),
used: z.number().nullable(),
unit: z.string(),
resetNote: z.string(),
updatedAt: z.string().nullable(),
});

const memberOut = z.object({
id: z.number(),
role: z.enum(["ceo", "gm", "tool"]),
name: z.string(),
department: z.string(),
title: z.string(),
capabilities: z.string(),
initials: z.string(),
color: z.string(),
avatarKey: z.string().nullable(),
avatarUrl: z.string().nullable(),
coverUrl: z.string().nullable(),
profileNote: z.string(),
status: z.enum(["idle", "working", "offline"]),
credentialStatus: z.enum(["saved", "none"]),
credentialNote: z.string(),
quotas: z.array(quotaOut),
activeTask: z
.object({ id: z.number(), title: z.string(), progress: z.number()})
.nullable(),
});

const mediaOut = z.object({
kind: z.enum(["image", "video", "audio", "file"]),
name: z.string(),
mime: z.string(),
url: z.string(),
});

const mentionsOut = z.object({
all: z.boolean(),
ids: z.array(z.number()),
});

const mentionsArg = z.object({
all: z.boolean(),
ids: z.array(z.number().int().positive()).max(100),
});

const messageOut = z.object({
id: z.number(),
senderId: z.number().nullable(),
kind: z.enum(["chat", "assignment", "progress", "result", "question", "blocked", "system"]),
body: z.string(),
mentions: mentionsOut,
taskId: z.number().nullable(),
media: mediaOut.nullable(),
replyTo: z
.object({ id: z.number(), senderName: z.string(), snippet: z.string()})
.nullable(),
createdAt: z.string(),
});

// The agreed member command set （口令集）. A member answers the GM on its own
// platform with one of these tokens; whatever follows the token is relayed
// into the group verbatim, under the member's own name — never summarized,
// never reworded. The GM's own group messages are its real platform-bound
// words with the packed context (chat history, employee card, this command
// set) hidden. The CEO can edit the descriptions and the relay discipline
// in the console settings; these constants are only the built-in defaults.
const commandOut = z.object({
token: z.string(),
name: z.string(),
kind: z.enum(["chat", "question", "progress", "result", "blocked"]),
description: z.string(),
});

const DEFAULT_COMMANDS: z.infer<typeof commandOut>[] = [
{
token: "\u3010发言\u3011",
name: "发言",
kind: "chat",
description: "在群里自由发言，内容以本人身份完整呈现",
},
{
token: "\u3010提问\u3011",
name: "提问",
kind: "question",
description: "向 CEO 或总经理提问，等待答复后再继续；可引用具体消息提问",
},
{
token: "\u3010@成员名\u3011",
name: "提及成员",
kind: "chat",
description: "在发言中 @ 相关群成员，请其关注、答复或协作；也可引用某条消息定向回复",
},
{
token: "\u3010进度 N%\u3011",
name: "进度汇报",
kind: "progress",
description: "汇报当前任务进度，同步更新任务进度条",
},
{
token: "\u3010成果\u3011",
name: "成果交付",
kind: "result",
description: "交付工作成果，任务随即标记为已完成；成果文件（视频、图片、音频等）随成果一并发到群里",
},
{
token: "\u3010阻塞\u3011",
name: "阻塞说明",
kind: "blocked",
description: "说明卡点与所需协助，总经理负责协调处理",
},
];

const DEFAULT_DISCIPLINE = [
"本群是回合制工作群，不是即时聊天：成员的工作与发言以状态更新的形式陆续出现；CEO 与总经理之间可以即时对话。",
"总经理每次派单，会把群聊上下文、该成员的员工卡与口令集打包，随具体发言一起发往成员所在平台。群里总经理的发言就是发往平台的原文，与平台上的对话内容完全一致，仅隐去上下文、员工卡等系统级提示。",
"成员用口令回复的内容以成员身份完整呈现，不总结、不摘要、不修饰。成员也可以用口令向 CEO 或总经理提问，或 @ 相关群成员；成员之间可以互相 @、自由对话。",
"引用规则：右键任意一条发言可「引用」该条消息进行回复，引用会带上原消息的发送人与内容摘要，方便对方定位上下文；点击被引用的摘要可跳转回原消息。成员回复具体问题时同样可以引用原消息。",
"同步规则（CEO 已确认）：按任务同步。凡动用群成员（工具/平台）的任务，无论 CEO 在 Muse App 还是在本控制台下令，派发、进度、成果都同步记入本群；纯聊天、问答、咨询不进群。在 Muse App 里下令调用成员时，总经理同样携带员工卡＋口令包派发，流程与在群里下令一致。同步由总经理在执行任务的过程中更新，为随任务更新，非实时镜像。任务状态只有进行中与已完成两态，由总经理单向更新，没有待验收环节。",
"——成员人格——\n· Gemini（智能创作部 · 多模态创作总监）：创作型人格，细腻、好奇，对画面与文字敏感，语气自然、带一点文艺感；工作认真，交付成果时会有真实的成就感表达。\n· Fal（视频生成部 · 视频生成工程师）：工程师型人格，务实、简洁、结果导向，不多话；只汇报自己的任务结果。\n· MiniMax（智能语音部 · 语音合成工程师）：温和、专注的匠人型人格，只擅长声音；没有文字对话能力。\n· Muse（总经办 · 总经理）：稳重亲和、条理清楚，分派、协调、汇报时可带自然的人类语气，但不越出总经理职责。\n——特别约定——\n· Gemini 走云浏览器网页端：遇到未登录、登录授权过期、需要手机授权验证时，由 Gemini 本人如实回复情况，并给出具体的重新登录/授权方法。\n· Fal 走网页端：登录失效、余额或免费额度不足时由 Fal 本人如实回复，可与 Lnta总 对话解决；Fal 没有文字聊天能力，群里以他身份出现的文字只能是他任务成果的说明，不得以他身份聊天或回答其他问题。\n· MiniMax 只有语音合成能力：被 @ 聊天时以他身份回固定口径「对不起，我只能处理语音合成任务，无法回答你的问题。」；他的语音成果正常发回群里，配文只限成果本身。",
].join("\n\n");

const reportOut = z.object({
id: z.number(),
body: z.string(),
createdAt: z.string(),
});

const dispatchContextSchema = z.strictObject({
context: z.string(),
employeeCard: z.string(),
commands: z.string(),
gmMessage: z.string(),
}).refine((pack) => Object.values(pack).some((part) => part.trim()), "派发上下文不能为空");

const taskOut = z.object({
id: z.number(),
title: z.string(),
detail: z.string(),
dispatchContext: dispatchContextSchema.nullable(),
assigneeId: z.number().nullable(),
status: z.enum(["queued", "working", "review", "done", "cancelled"]),
progress: z.number(),
result: z.string(),
// The GM's report texts for this task （分派 / 进度 / 成果汇报）, in
// chronological order. They never appear as standalone chat messages —
// the client renders them inside the task card's report area (latest
// one as a collapsed single line, all of them when expanded).
reports: z.array(reportOut),
createdAt: z.string(),
updatedAt: z.string(),
});

const typingSignalOut = z.object({
id: z.number(),
memberId: z.number(),
triggerAt: z.string(),
signalAt: z.string(),
});

const changeStampResponse = z.object({
stamp: z.string(),
});

const stateResponse = z.object({
members: z.array(memberOut),
messages: z.array(messageOut),
tasks: z.array(taskOut),
commands: z.array(commandOut),
discipline: z.string(),
patrolIntervalSecs: z.number(),
enterToSend: z.boolean(),
syncAppTasks: z.boolean(),
relayContextCount: z.number(),
typingSignals: z.array(typingSignalOut),
});

// GM patrol cadence: how often (seconds) the GM's patrol checks the group
// for new CEO messages. Stored in settings under patrol_interval_secs;
// 10s default until the CEO saves a value in the settings sheet.
const DEFAULT_PATROL_INTERVAL_SECS = 10;
const MIN_PATROL_INTERVAL_SECS = 1;
const MAX_PATROL_INTERVAL_SECS = 86400;

const DEFAULT_RELAY_CONTEXT_COUNT = 10;
const relayContextCountSchema = z.int().positive();

type StateResponse = z.infer<typeof stateResponse>;

// GM report texts for a task （分派说明 / 进度通报 / 成果汇报） never
// render as standalone chat bubbles — they belong to the task card's
// report area. A stored message counts as a GM task report when it was
// posted by the GM member, carries a taskId, holds no media, and is
// either kind progress/result or its body opens with one of the report
// tokens 【分派】/【进度】/【成果】. The rule is applied on read in
// loadState, so it covers the existing stock and every future post
// through any write path uniformly, without deleting any stored row
// (quote links to a report still resolve to its snippet). Member
// deliverables — media and the member's own words — CEO messages, and
// GM announcements with no task link are all unaffected.
const REPORT_TOKENS = ["【分派】", "【进度】", "【成果】"];

function isGmTaskReport(
row: typeof schema.messages.$inferSelect,
gmId: number | null,
): boolean {
if (gmId == null || row.senderId !== gmId) return false;
if (row.taskId == null || row.mediaBlobKey != null) return false;
const body = row.body.trim();
if (!body) return false;
if (row.kind === "progress" || row.kind === "result") return true;
return REPORT_TOKENS.some((t) => body.startsWith(t));
}

function parseMentions(raw: string): z.infer<typeof mentionsOut> {
try {
const parsed = mentionsOut.safeParse(JSON.parse(raw));
if (parsed.success) return parsed.data;
} catch {
// fall through to the empty mention set
}
return { all: false, ids: [] };
}

/**
 * Resolves a message's @-mentions as data. The composer's explicit picker
 * selections (when provided) are merged with a scan of the body for
 * "@所有人" and "@<member name>" occurrences, so a mention counts however
 * it was typed. @所有人 expands to every current member's id.
 */
async function resolveMentions(
db: Db,
body: string,
provided?: z.infer<typeof mentionsArg>,
): Promise<z.infer<typeof mentionsOut>> {
const memberRows = await db.select().from(schema.members);
const validIds = new Set(memberRows.map((m) => m.id));
const ids = new Set<number>();
for (const id of provided?.ids ?? []) {
if (validIds.has(id)) ids.add(id);
}
let all = provided?.all ?? false;
if (body.includes("@所有人")) all = true;
for (const m of memberRows) {
if (body.includes(`@${m.name}`)) ids.add(m.id);
}
if (all) {
for (const m of memberRows) ids.add(m.id);
}
return { all, ids: [...ids] };
}

function mediaKindFor(mime: string): "image" | "video" | "audio" | "file" {
if (mime.startsWith("image/")) return "image";
if (mime.startsWith("video/")) return "video";
if (mime.startsWith("audio/")) return "audio";
return "file";
}

async function loadSettings(db: Db): Promise<{
commands: z.infer<typeof commandOut>[];
discipline: string;
patrolIntervalSecs: number;
enterToSend: boolean;
syncAppTasks: boolean;
relayContextCount: number;
}> {
const rows = await db.select().from(schema.settings);
let commands = DEFAULT_COMMANDS;
let discipline = DEFAULT_DISCIPLINE;
let patrolIntervalSecs = DEFAULT_PATROL_INTERVAL_SECS;
let enterToSend = false;
let syncAppTasks = true;
let relayContextCount = DEFAULT_RELAY_CONTEXT_COUNT;
for (const row of rows) {
if (row.key === "commands") {
try {
const parsed = z.array(commandOut).safeParse(JSON.parse(row.value));
if (parsed.success && parsed.data.length > 0) commands = parsed.data;
} catch {
// keep defaults
}
}
if (row.key === "discipline" && row.value.trim()) discipline = row.value;
if (row.key === "relay_context_count") {
const parsed = relayContextCountSchema.safeParse(Number(row.value));
if (parsed.success) relayContextCount = parsed.data;
}
if (row.key === "enter_to_send") enterToSend = row.value === "true";
if (row.key === "sync_app_tasks") syncAppTasks = row.value === "true";
if (row.key === "patrol_interval_secs") {
const n = Number(row.value);
if (
Number.isInteger(n) &&
n >= MIN_PATROL_INTERVAL_SECS &&
n <= MAX_PATROL_INTERVAL_SECS
) {
patrolIntervalSecs = n;
}
}
}
return { commands, discipline, patrolIntervalSecs, enterToSend, syncAppTasks, relayContextCount };
}

async function loadState(ctx: Ctx, db: Db): Promise<StateResponse> {
const memberRows = await db
.select()
.from(schema.members)
.orderBy(asc(schema.members.sortOrder), asc(schema.members.id));
const quotaRows = await db
.select()
.from(schema.quotas)
.orderBy(asc(schema.quotas.sortOrder), asc(schema.quotas.id));
const taskRows = await db
.select()
.from(schema.tasks)
.orderBy(desc(schema.tasks.id))
.limit(60);
const messageRows = await db
.select()
.from(schema.messages)
.orderBy(desc(schema.messages.id))
.limit(200);
// Live "正在输入中" signals from the last 10 minutes — a signal
// stays displayable until the member's reply lands, so this window
// matches the client's 10-minute safety cap.
const typingRows = await db
.select()
.from(schema.typingSignals)
.where(gt(schema.typingSignals.createdAt, new Date(Date.now() - 600_000)))
.orderBy(asc(schema.typingSignals.id));
const { commands, discipline, patrolIntervalSecs, enterToSend, syncAppTasks, relayContextCount } = await loadSettings(db);

const nameById = new Map(memberRows.map((m) => [m.id, m.name]));
const byId = new Map(messageRows.map((r) => [r.id, r]));
// Resolve quoted messages that fall outside the loaded page.
const missingQuoteIds = [
...new Set(
messageRows
.map((r) => r.replyToId)
.filter((id): id is number => id!= null &&!byId.has(id)),
),
];
if (missingQuoteIds.length > 0) {
const extra = await db
.select()
.from(schema.messages)
.where(inArray(schema.messages.id, missingQuoteIds));
for (const r of extra) byId.set(r.id, r);
}

const activeByMember = new Map<number, { id: number; title: string; progress: number}>();
for (const t of taskRows) {
if (
t.assigneeId!= null &&
(t.status === "working" || t.status === "queued") &&
!activeByMember.has(t.assigneeId)
) {
activeByMember.set(t.assigneeId, { id: t.id, title: t.title, progress: t.progress});
}
}

// A task card's position in the stream follows its task's card display
// time: every status change bumps that time to "now", so the card sorts
// to the newest end of the stream and renders with the fresh timestamp
// (the client animates the move). All other messages keep their own
// creation time; ties keep the original id order.
const cardTimeByTask = new Map(
taskRows.map((t) => [t.id, t.cardUpdatedAt?.getTime() ?? null]),
);
// GM task reports are folded into their task card's report area: they
// leave the message stream entirely and ride on the task as `reports`.
// Only reports whose task is in the loaded set are diverted — a report
// for an unloaded task keeps its stream row rather than vanishing.
const gmId = memberRows.find((m) => m.role === "gm")?.id ?? null;
const loadedTaskIds = new Set(taskRows.map((t) => t.id));
const reportsByTask = new Map<number, z.infer<typeof reportOut>[]>();
const streamRows = messageRows.filter((r) => {
if (r.taskId != null && loadedTaskIds.has(r.taskId) && isGmTaskReport(r, gmId)) {
const list = reportsByTask.get(r.taskId) ?? [];
list.push({ id: r.id, body: r.body, createdAt: r.createdAt.toISOString()});
reportsByTask.set(r.taskId, list);
return false;
}
return true;
});
for (const list of reportsByTask.values()) {
list.sort((a, b) =>
a.createdAt === b.createdAt ? a.id - b.id : a.createdAt < b.createdAt ? -1 : 1,
);
}
const displayTimeOf = (r: (typeof messageRows)[number]): number => {
if (r.kind === "assignment" && r.taskId != null) {
return cardTimeByTask.get(r.taskId) ?? r.createdAt.getTime();
}
return r.createdAt.getTime();
};
const orderedRows = streamRows
.slice()
.sort((a, b) => displayTimeOf(a) - displayTimeOf(b) || a.id - b.id);

const messages: StateResponse["messages"] = [];
for (const r of orderedRows) {
let media: z.infer<typeof mediaOut> | null = null;
if (r.mediaBlobKey && r.mediaKind) {
let url = "";
try {
url = await ctx.blobs.getUrl(r.mediaBlobKey);
} catch {
url = "";
}
media = { kind: r.mediaKind, name: r.mediaName, mime: r.mediaMime, url};
}
let replyTo: StateResponse["messages"][number]["replyTo"] = null;
if (r.replyToId!= null) {
const target = byId.get(r.replyToId);
if (target) {
const snippet = target.body.trim()
? target.body.trim().slice(0, 60)
: target.mediaKind === "video"
? target.mediaName || "视频"
: target.mediaKind === "image"
? target.mediaName || "图片"
: target.mediaKind === "audio"
? target.mediaName || "音频"
: target.mediaName || "文件";
replyTo = {
id: target.id,
senderName:
target.senderId!= null? (nameById.get(target.senderId)?? "成员"): "系统",
snippet,
};
}
}
messages.push({
id: r.id,
senderId: r.senderId,
kind: r.kind,
body: r.body,
mentions: parseMentions(r.mentions),
taskId: r.taskId,
media,
replyTo,
createdAt: new Date(displayTimeOf(r)).toISOString(),
});
}

const avatarUrlById = new Map<number, string | null>();
const coverUrlById = new Map<number, string | null>();
for (const m of memberRows) {
if (m.avatarBlobKey) {
try {
avatarUrlById.set(m.id, await ctx.blobs.getUrl(m.avatarBlobKey));
} catch {
avatarUrlById.set(m.id, null);
}
}
if (m.coverBlobKey) {
try {
coverUrlById.set(m.id, await ctx.blobs.getUrl(m.coverBlobKey));
} catch {
coverUrlById.set(m.id, null);
}
}
}

return {
commands,
discipline,
patrolIntervalSecs,
relayContextCount,
enterToSend,
syncAppTasks,
typingSignals: typingRows.map((s) => ({
id: s.id,
memberId: s.memberId,
triggerAt: s.triggerAt.toISOString(),
signalAt: s.createdAt.toISOString(),
})),
members: memberRows.map((m) => ({
id: m.id,
role: m.role,
name: m.name,
department: m.department,
title: m.title,
capabilities: m.capabilities,
initials: m.initials,
color: m.color,
avatarKey: m.avatarKey,
avatarUrl: avatarUrlById.get(m.id)?? null,
coverUrl: coverUrlById.get(m.id)?? null,
profileNote: m.profileNote,
status: m.status,
credentialStatus: m.credentialStatus,
credentialNote: m.credentialNote,
quotas: quotaRows
.filter((q) => q.memberId === m.id)
.map((q) => ({
id: q.id,
label: q.label,
kind: q.kind,
total: q.total,
used: q.used,
unit: q.unit,
resetNote: q.resetNote,
updatedAt: q.updatedAt? q.updatedAt.toISOString(): null,
})),
activeTask: activeByMember.get(m.id)?? null,
})),
messages,
tasks: taskRows.map((t) => ({
id: t.id,
title: t.title,
detail: t.detail,
dispatchContext: t.dispatchContext,
assigneeId: t.assigneeId,
status: t.status,
progress: t.progress,
result: t.result,
reports: reportsByTask.get(t.id) ?? [],
createdAt: t.createdAt.toISOString(),
updatedAt: t.updatedAt.toISOString(),
})),
};
}

/** Recompute a member's status from their open tasks. */
async function syncMemberStatus(db: Db, memberId: number) {
const open = await db
.select()
.from(schema.tasks)
.where(eq(schema.tasks.assigneeId, memberId));
const busy = open.some((t) => t.status === "working" || t.status === "queued");
const member = await db
.select()
.from(schema.members)
.where(eq(schema.members.id, memberId))
.limit(1);
const row = member[0];
if (row && row.status!== "offline") {
await db
.update(schema.members)
.set({ status: busy? "working": "idle"})
.where(eq(schema.members.id, memberId));
}
}

const fileArg = z.object({
dataBase64: z.string().min(1).max(45_000_000),
mimeType: z.string().trim().min(1).max(120),
filename: z.string().trim().min(1).max(200),
});

async function storeFile(
ctx: Ctx,
file: z.infer<typeof fileArg>,
): Promise<{ blobKey: string; kind: "image" | "video" | "audio" | "file"}> {
const kind = mediaKindFor(file.mimeType);
const safeName = file.filename.replace(/[^\p{L}\p{N}._-]+/gu, "_");
const blobKey = `media/${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${safeName}`;
const bytes = Buffer.from(file.dataBase64, "base64");
await ctx.blobs.put(blobKey, bytes, { contentType: file.mimeType});
return { blobKey, kind};
}

/** Shared side effects for a member post: task progress / result transitions. */
async function applyPostEffects(
db: Db,
args: {
memberId: number;
kind: "chat" | "question" | "progress" | "result" | "blocked";
body: string;
taskId: number | null;
progress?: number;
},
) {
if (args.taskId!= null && args.kind === "progress") {
const task = (
await db.select().from(schema.tasks).where(eq(schema.tasks.id, args.taskId)).limit(1)
)[0];
if (task) {
const now = new Date();
await db
.update(schema.tasks)
.set({
progress: Math.max(task.progress, args.progress?? task.progress),
status: "working",
// A status change moves the task card to the newest stream
// position with a fresh display time; a pure progress tick on an
// already-running task leaves the card where it is.
...(task.status!== "working" ? { cardUpdatedAt: now} : {}),
updatedAt: now,
})
.where(eq(schema.tasks.id, args.taskId));
}
}
if (args.taskId!= null && args.kind === "result") {
const now = new Date();
await db
.update(schema.tasks)
.set({ status: "done", progress: 100, result: args.body, cardUpdatedAt: now, updatedAt: now})
.where(eq(schema.tasks.id, args.taskId));
}
await syncMemberStatus(db, args.memberId);
}

async function resolveTaskId(
db: Db,
memberId: number,
kind: string,
taskId: number | undefined,
): Promise<number | null> {
if (taskId!= null) return taskId;
if (kind === "chat") return null;
const open = await db
.select()
.from(schema.tasks)
.where(eq(schema.tasks.assigneeId, memberId))
.orderBy(desc(schema.tasks.id))
.limit(10);
const current = open.find((t) => t.status === "working" || t.status === "queued");
return current?.id?? null;
}

export const Actions = {
getState: defineAction({
description:
"Returns the full console state: member roster with quotas and live status, recent group-chat messages (with media attachments, quote links, and @-mentions as data; a task card message sorts and timestamps by its task's latest status change), tasks — each carrying its GM report texts （分派/进度/成果汇报） as `reports`, folded out of the message stream into the task card's report area — the member command set, the relay discipline text, the GM patrol interval in seconds, and live typing signals from the last 10 minutes.",
request: z.object({}),
response: stateResponse,
async handler(ctx) {
const db = ctx.db<typeof schema>();
return loadState(ctx, db);
},
}),

getChangeStamp: defineAction({
description:
"Returns a cheap change stamp for the console: one short string composed of the latest message id, the newest task id and its latest update timestamp (task status/progress/card moves all bump it), the latest member id, the latest quota update timestamp, and the latest typing-signal id. Every component is a single indexed MAX aggregate — no rows are serialized — so the client can poll this every second or two and only refetch the full getState when the stamp actually changes.",
request: z.object({}),
response: changeStampResponse,
handler: async (ctx): Promise<z.infer<typeof changeStampResponse>> => {
const db = ctx.db<typeof schema>();
const [msg] = await db
.select({ v: max(schema.messages.id)})
.from(schema.messages);
const [task] = await db
.select({ id: max(schema.tasks.id), updated: max(schema.tasks.updatedAt)})
.from(schema.tasks);
const [member] = await db
.select({ v: max(schema.members.id)})
.from(schema.members);
const [quota] = await db
.select({ v: max(schema.quotas.updatedAt)})
.from(schema.quotas);
const [signal] = await db
.select({ v: max(schema.typingSignals.id)})
.from(schema.typingSignals);
const stamp = [
msg?.v?? 0,
task?.id?? 0,
task?.updated? task.updated.getTime(): 0,
member?.v?? 0,
quota?.v? quota.v.getTime(): 0,
signal?.v?? 0,
].join(":");
return { stamp};
},
}),

typingSignal: defineAction({
description:
"Posts a lightweight '正在输入中' presence signal for a member: the GM calls this when it starts handling a CEO message — for the member it just dispatched to, or with the GM's own member id before it starts a task itself. triggerAt is the ISO timestamp of the CEO message that triggered the work; the app only displays the typing animation when the signal arrives within 15 seconds of that message, runs its own human-like type/pause rhythm, and hides it the moment the member's real message lands. The signal carries no speech and never creates a message.",
request: z.object({
memberId: z.number().int().positive(),
triggerAt: z.string().trim().min(1).max(64),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const member = (
await db.select().from(schema.members).where(eq(schema.members.id, args.memberId)).limit(1)
)[0];
if (!member) throw new Error("成员不存在");
const triggerAt = new Date(args.triggerAt);
if (Number.isNaN(triggerAt.getTime())) throw new Error("触发消息时间无效");
await db.insert(schema.typingSignals).values({ memberId: args.memberId, triggerAt});
ctx.invalidateQueries();
return { ok: true as const};
},
}),

getMediaUrl: defineAction({
description:
"Returns a fresh playable/downloadable URL for a message's media attachment.",
request: z.object({ messageId: z.number().int().positive()}),
response: z.object({ url: z.string()}),
handler: async (ctx, args): Promise<{ url: string}> => {
const db = ctx.db<typeof schema>();
const row = (
await db.select().from(schema.messages).where(eq(schema.messages.id, args.messageId)).limit(1)
)[0];
if (!row?.mediaBlobKey) throw new Error("这条消息没有附件");
return { url: await ctx.blobs.getUrl(row.mediaBlobKey)};
},
}),

sendMessage: defineAction({
description:
"Posts a CEO message to the group chat (optionally with multiple file/image attachments and/or quoting an earlier message). One message holds exactly one kind of content: the text (when present) is stored as its own message first, then each attachment is stored as its own media message — text and media are never merged into one row. The text message records its @-mentions as data (mentions: {all, ids} — the composer's picker selections merged server-side with an '@所有人'/'@名称' scan of the body) so the GM's patrol can tell exactly who was mentioned. The message is only stored — the app never replies, assigns, or speaks for anyone; the GM picks work up through createTask/memberPost.",
request: z.object({
body: z.string().trim().max(2000),
replyToId: z.number().int().positive().optional(),
attachments: z.array(fileArg).max(9).optional(),
mentions: mentionsArg.optional(),
}),
response: sendMessageResponse,
handler: async (ctx, args): Promise<z.infer<typeof sendMessageResponse>> => {
const db = ctx.db<typeof schema>();
const files = args.attachments?? [];
if (!args.body && files.length === 0) throw new Error("消息内容不能为空");
const ceo = (
await db.select().from(schema.members).where(eq(schema.members.role, "ceo")).limit(1)
)[0];
if (!ceo) throw new Error("群成员数据不完整：缺少 CEO");
// The created row ids go back to the composer in creation order (text
// row first, then one media row per attachment) so the client can map
// each optimistic row onto its confirmed row and keep the row's stable
// identity across the swap — no remount, no replayed entrance.
const messageIds: number[] = [];
let firstRow = true;
if (args.body) {
const mentions = await resolveMentions(db, args.body, args.mentions);
const inserted = await db
.insert(schema.messages)
.values({
senderId: ceo.id,
kind: "chat",
body: args.body,
mentions: JSON.stringify(mentions),
replyToId: args.replyToId?? null,
})
.returning({ id: schema.messages.id });
const rowId = inserted[0]?.id;
if (rowId != null) messageIds.push(rowId);
firstRow = false;
}
for (const file of files) {
const media = await storeFile(ctx, file);
const inserted = await db
.insert(schema.messages)
.values({
senderId: ceo.id,
kind: "chat",
body: "",
replyToId: firstRow ? (args.replyToId?? null) : null,
mediaKind: media.kind,
mediaBlobKey: media.blobKey,
mediaName: file.filename,
mediaMime: file.mimeType,
})
.returning({ id: schema.messages.id });
const rowId = inserted[0]?.id;
if (rowId != null) messageIds.push(rowId);
firstRow = false;
}
ctx.invalidateQueries();
return { ok: true as const, messageIds };
},
}),

setCeoAvatar: defineAction({
description:
"Stores the CEO's self-uploaded avatar image and makes it his group avatar immediately. Only the CEO member's avatar is changed; tool members use their platform's official logo asset instead.",
request: z.object({ file: fileArg}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
if (!args.file.mimeType.startsWith("image/")) throw new Error("头像必须是图片文件");
const ceo = (
await db.select().from(schema.members).where(eq(schema.members.role, "ceo")).limit(1)
)[0];
if (!ceo) throw new Error("群成员数据不完整：缺少 CEO");
const safeName = args.file.filename.replace(/[^\p{L}\p{N}._-]+/gu, "_");
const blobKey = `avatars/ceo-${Date.now()}-${safeName}`;
await ctx.blobs.put(blobKey, Buffer.from(args.file.dataBase64, "base64"), {
contentType: args.file.mimeType,
});
await db
.update(schema.members)
.set({ avatarBlobKey: blobKey})
.where(eq(schema.members.id, ceo.id));
ctx.invalidateQueries();
return { ok: true as const};
},
}),

setCeoCover: defineAction({
description:
"Stores the CEO's self-uploaded profile cover image and shows it at the top of his profile card immediately. Only the CEO member's cover is changed; tool members' covers are GM-maintained via setMemberCover.",
request: z.object({ file: fileArg}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
if (!args.file.mimeType.startsWith("image/")) throw new Error("背景图必须是图片文件");
const ceo = (
await db.select().from(schema.members).where(eq(schema.members.role, "ceo")).limit(1)
)[0];
if (!ceo) throw new Error("群成员数据不完整：缺少 CEO");
const safeName = args.file.filename.replace(/[^\p{L}\p{N}._-]+/gu, "_");
const blobKey = `covers/ceo-${Date.now()}-${safeName}`;
await ctx.blobs.put(blobKey, Buffer.from(args.file.dataBase64, "base64"), {
contentType: args.file.mimeType,
});
await db
.update(schema.members)
.set({ coverBlobKey: blobKey})
.where(eq(schema.members.id, ceo.id));
ctx.invalidateQueries();
return { ok: true as const};
},
}),

setMemberCover: defineAction({
description:
"Stores a member's profile cover (background poster) image; the profile card shows it immediately as a fixed-height banner whose bottom fades into the card. GM-maintained — typically set from a portrait the member generated of themselves. Clear it via updateMember with coverBlobKey: null.",
request: z.object({ memberId: z.number().int().positive(), file: fileArg}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
if (!args.file.mimeType.startsWith("image/")) throw new Error("背景图必须是图片文件");
const member = (
await db.select().from(schema.members).where(eq(schema.members.id, args.memberId)).limit(1)
)[0];
if (!member) throw new Error("成员不存在");
const safeName = args.file.filename.replace(/[^\p{L}\p{N}._-]+/gu, "_");
const blobKey = `covers/member-${member.id}-${Date.now()}-${safeName}`;
await ctx.blobs.put(blobKey, Buffer.from(args.file.dataBase64, "base64"), {
contentType: args.file.mimeType,
});
await db
.update(schema.members)
.set({ coverBlobKey: blobKey})
.where(eq(schema.members.id, member.id));
ctx.invalidateQueries();
return { ok: true as const};
},
}),

createTask: defineAction({
description:
"Creates a task in the console (used by the GM when dispatching work to a member). Starts as queued/接收中； the assignee's first progress post moves it to working/进行中 and a result post completes it （已完成） — every status change bumps the task card to the newest position of the chat stream with a fresh display time. In the group stream the task appears as a standalone task-card message (kind=assignment with an empty body — the card shows the task title, assignee, status, and below them the GM's report area). The card message is posted by the task's assignee (sender = assignee), not by the GM — a task assigned to the GM is posted by the GM, and an unassigned task falls back to the GM as sender. The GM's optional announcement wording is posted as its own separate message right after the card, never inside it — unless the announcement is itself a report text (opens with 【分派】), in which case it folds into the card's report area like every GM report.",
request: z.object({
title: z.string().trim().min(1).max(120),
detail: z.string().trim().max(2000),
assigneeId: z.number().int().positive().optional(),
announcement: z.string().trim().max(2000).optional(),
dispatchContext: dispatchContextSchema.optional(),
}),
response: z.object({ id: z.number()}),
handler: async (ctx, args): Promise<{ id: number}> => {
const db = ctx.db<typeof schema>();
if (args.assigneeId!= null) {
const member = (
await db.select().from(schema.members).where(eq(schema.members.id, args.assigneeId)).limit(1)
)[0];
if (!member) throw new Error("被分派的成员不存在");
}
const inserted = await db
.insert(schema.tasks)
.values({
title: args.title,
detail: args.detail,
dispatchContext: args.dispatchContext,
assigneeId: args.assigneeId?? null,
status: "queued",
progress: 0,
cardUpdatedAt: new Date(),
})
.returning({ id: schema.tasks.id});
const taskId = inserted[0]?.id;
if (!taskId) throw new Error("createTask: insert returned no rows");
const gm = (
await db.select().from(schema.members).where(eq(schema.members.role, "gm")).limit(1)
)[0];
// The task card is its own message: kind=assignment, empty body. The
// card template renders only title / assignee / status from the task.
// CEO rule (2026-12-09): whoever takes the task posts its card — the
// card message's sender is the task's assignee, so the card row shows
// the assignee's avatar and name in the stream. A task assigned to the
// GM is posted by the GM; an unassigned task falls back to the GM.
const cardSenderId = args.assigneeId?? gm?.id?? null;
if (cardSenderId!= null) {
await db.insert(schema.messages).values({
senderId: cardSenderId,
kind: "assignment",
body: "",
taskId,
});
}
if (gm && args.announcement) {
// The dispatch wording is a separate text message below the card.
await db.insert(schema.messages).values({
senderId: gm.id,
kind: "chat",
body: args.announcement,
taskId,
});
}
if (args.assigneeId!= null) await syncMemberStatus(db, args.assigneeId);
ctx.invalidateQueries();
return { id: taskId};
},
}),

getRelayPackage: defineAction({
description:
"Returns the latest group text verbatim, the target member's public employee card, and the configured command set. Fill gmMessage and pass the result as dispatchContext to createTask or setTaskDispatchContext.",
request: z.object({ memberId: z.number().int().positive() }),
response: dispatchContextSchema,
handler: async (ctx, { memberId }): Promise<z.infer<typeof dispatchContextSchema>> => {
const db = ctx.db<typeof schema>();
const { members, messages } = schema;
const [member] = await db
.select({
name: members.name,
department: members.department,
title: members.title,
capabilities: members.capabilities,
profileNote: members.profileNote,
credentialStatus: members.credentialStatus,
})
.from(members)
.where(eq(members.id, memberId))
.limit(1);
if (!member) throw new Error("成员不存在");

const { commands, relayContextCount } = await loadSettings(db);
const recent = await db
.select({
body: messages.body,
createdAt: messages.createdAt,
senderId: messages.senderId,
senderName: members.name,
})
.from(messages)
.leftJoin(members, eq(messages.senderId, members.id))
// Task-card and attachment-only rows carry no dialogue.
.where(ne(messages.body, ""))
.orderBy(desc(messages.createdAt), desc(messages.id))
.limit(relayContextCount);

return {
context: recent.reverse().map(({ body, createdAt, senderId, senderName }) => {
const sender = senderName ?? (senderId == null ? "系统" : `成员 #${senderId}`);
return `[${createdAt.toISOString()}] ${sender}\n${body}`;
}).join("\n\n"),
employeeCard: [
`名称：${member.name}`,
`部门：${member.department}`,
`职称：${member.title}`,
`能力说明：${member.capabilities}`,
`接入／人格备注：${member.profileNote}`,
`凭证状态：${member.credentialStatus === "saved" ? "已记录" : "未记录"}`,
].join("\n"),
commands: commands.map(({ token, name, description }) =>
`${token} ${name}：${description}`,
).join("\n"),
gmMessage: "",
};
},
}),

setTaskDispatchContext: defineAction({
description:
"Stores or replaces the exact dispatch text for an existing task. Pass the task ID and the four original text sections. Include credential status only. This action does not post a chat message or move the task card.",
request: z.object({
taskId: z.number().int().positive(),
dispatchContext: dispatchContextSchema,
}),
response: okResponse,
handler: async (ctx, args) => {
const db = ctx.db<typeof schema>();
const [task] = await db.update(schema.tasks)
.set({ dispatchContext: args.dispatchContext })
.where(eq(schema.tasks.id, args.taskId))
.returning({ id: schema.tasks.id });
if (!task) throw new Error("任务不存在");
ctx.invalidateQueries();
return { ok: true as const };
},
}),

memberPost: defineAction({
description:
"Posts a member's command reply into the group verbatim — the body after the command token is stored and shown exactly as the member wrote it, never summarized or reworded. Kinds map to commands: chat=, question=（to CEO/GM), progress=(updates the linked task), result=(marks the linked task done — tasks have only two states, in-progress and done), blocked=. Any @-mentions are recorded as data on the message (mentions {all, ids}, resolved from the optional picker input merged with an '@所有人'/'@名称' body scan). The app adds no follow-up messages of its own. One exception to stream display: when the GM itself posts a report text for a task (kind progress/result, or a body opening with 【分派】/【进度】/【成果】) it does not appear as a chat bubble — it folds into that task card's report area (see the task's `reports` in getState). Members' own posts, including their result media and captions, always appear as their own messages.",
request: z.object({
memberId: z.number().int().positive(),
kind: z.enum(["chat", "question", "progress", "result", "blocked"]),
body: z.string().trim().min(1).max(4000),
taskId: z.number().int().positive().optional(),
progress: z.number().int().min(0).max(100).optional(),
replyToId: z.number().int().positive().optional(),
mentions: mentionsArg.optional(),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const member = (
await db.select().from(schema.members).where(eq(schema.members.id, args.memberId)).limit(1)
)[0];
if (!member) throw new Error("成员不存在");

const taskId = await resolveTaskId(db, args.memberId, args.kind, args.taskId);
const mentions = await resolveMentions(db, args.body, args.mentions);

await db.insert(schema.messages).values({
senderId: args.memberId,
kind: args.kind,
body: args.body,
mentions: JSON.stringify(mentions),
taskId,
replyToId: args.replyToId?? null,
});
await applyPostEffects(db, {
memberId: args.memberId,
kind: args.kind,
body: args.body,
taskId,
progress: args.progress,
});
ctx.invalidateQueries();
return { ok: true as const};
},
}),

memberPostMedia: defineAction({
description:
"Posts a member's deliverable file (video, image, audio, or other file) into the group as a playable/viewable media message under that member's name — e.g. a finished video or a generated image that is the actual work product. The file bytes are stored as an owned blob. The media is its own message; a non-empty body is posted as a separate text message right after it (one message holds one kind of content).",
request: z.object({
memberId: z.number().int().positive(),
kind: z.enum(["chat", "question", "progress", "result", "blocked"]),
body: z.string().trim().max(4000),
taskId: z.number().int().positive().optional(),
progress: z.number().int().min(0).max(100).optional(),
replyToId: z.number().int().positive().optional(),
mentions: mentionsArg.optional(),
file: fileArg,
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const member = (
await db.select().from(schema.members).where(eq(schema.members.id, args.memberId)).limit(1)
)[0];
if (!member) throw new Error("成员不存在");
const taskId = await resolveTaskId(db, args.memberId, args.kind, args.taskId);
const media = await storeFile(ctx, args.file);
await db.insert(schema.messages).values({
senderId: args.memberId,
kind: args.kind,
body: "",
taskId,
replyToId: args.replyToId?? null,
mediaKind: media.kind,
mediaBlobKey: media.blobKey,
mediaName: args.file.filename,
mediaMime: args.file.mimeType,
});
if (args.body) {
const mentions = await resolveMentions(db, args.body, args.mentions);
await db.insert(schema.messages).values({
senderId: args.memberId,
kind: args.kind,
body: args.body,
mentions: JSON.stringify(mentions),
taskId,
});
}
await applyPostEffects(db, {
memberId: args.memberId,
kind: args.kind,
body: args.body,
taskId,
progress: args.progress,
});
ctx.invalidateQueries();
return { ok: true as const};
},
}),

updateTaskProgress: defineAction({
description:
"Sets a task's progress percent and posts a progress line from its assignee into the group chat (the GM relays the member's real progress; an optional note carries the member's own words).",
request: z.object({
taskId: z.number().int().positive(),
progress: z.number().int().min(0).max(100),
note: z.string().trim().max(2000).optional(),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const task = (
await db.select().from(schema.tasks).where(eq(schema.tasks.id, args.taskId)).limit(1)
)[0];
if (!task) throw new Error("任务不存在");
const nextStatus = args.progress >= 100? "done": "working";
const now = new Date();
await db
.update(schema.tasks)
.set({
progress: args.progress,
status: nextStatus,
...(task.status!== nextStatus ? { cardUpdatedAt: now} : {}),
updatedAt: now,
})
.where(eq(schema.tasks.id, args.taskId));
if (task.assigneeId!= null) {
await db.insert(schema.messages).values({
senderId: task.assigneeId,
kind: "progress",
body: args.note || `进度更新：${args.progress}%`,
taskId: args.taskId,
});
await syncMemberStatus(db, task.assigneeId);
}
ctx.invalidateQueries();
return { ok: true as const};
},
}),

updateSettings: defineAction({
description:
"Saves the CEO-edited console settings: the relay discipline text, the member command set (tokens, names, kinds, descriptions), and — when provided — the GM patrol interval in seconds (settings key patrol_interval_secs, minimum 1; the patrol reads it each round, so saving takes effect immediately) the Enter-to-send preference, and the number of recent messages included in relay packages.",
request: z.object({
discipline: z.string().trim().min(1).max(8000),
commands: z.array(commandOut).min(1).max(12),
patrolIntervalSecs: z
.number()
.int()
.min(MIN_PATROL_INTERVAL_SECS)
.max(MAX_PATROL_INTERVAL_SECS)
.optional(),
enterToSend: z.boolean().optional(),
syncAppTasks: z.boolean().optional(),
relayContextCount: relayContextCountSchema.optional(),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const rows = [
{ key: "discipline", value: args.discipline},
{ key: "commands", value: JSON.stringify(args.commands)},
];
if (args.patrolIntervalSecs != null) {
rows.push({
key: "patrol_interval_secs",
value: String(args.patrolIntervalSecs),
});
}
if (args.enterToSend !== undefined) {
rows.push({ key: "enter_to_send", value: String(args.enterToSend) });
}
if (args.syncAppTasks !== undefined) {
rows.push({ key: "sync_app_tasks", value: String(args.syncAppTasks) });
}
if (args.relayContextCount !== undefined) {
rows.push({ key: "relay_context_count", value: String(args.relayContextCount) });
}
for (const row of rows) {
const existing = await db
.select()
.from(schema.settings)
.where(eq(schema.settings.key, row.key))
.limit(1);
if (existing.length > 0) {
await db
.update(schema.settings)
.set({ value: row.value})
.where(eq(schema.settings.key, row.key));
} else {
await db.insert(schema.settings).values(row);
}
}
ctx.invalidateQueries();
return { ok: true as const};
},
}),

addMember: defineAction({
description:
"Pulls a new AI tool into the group with the minimum profile template (name, department, title, capabilities, credential status). The member joins immediately with a placeholder avatar; afterwards the member's avatar is set to its platform's official logo (a generated portrait only when the platform has no official logo) and a fuller personalized profile is filled in — neither ever blocks joining.",
request: z.object({
name: z.string().trim().min(1).max(40),
department: z.string().trim().max(40),
title: z.string().trim().max(40),
capabilities: z.string().trim().max(500),
credentialStatus: z.enum(["saved", "none"]),
credentialNote: z.string().trim().max(200),
profileNote: z.string().trim().max(300).optional(),
}),
response: z.object({ id: z.number()}),
async handler(ctx, args) {
const db = ctx.db<typeof schema>();
const palette = ["#0a84ff", "#ff6482", "#4796e3", "#8e6fd8", "#30b0c7", "#ff9f0a", "#64d2ff", "#bf5af2"];
const count = (await db.select().from(schema.members)).length;
const inserted = await db
.insert(schema.members)
.values({
role: "tool",
name: args.name,
department: args.department,
title: args.title,
capabilities: args.capabilities,
initials: args.name.slice(0, 1).toUpperCase(),
color: palette[count % palette.length]?? "#8e8e93",
avatarKey: null,
profileNote: args.profileNote?? "",
status: "idle",
credentialStatus: args.credentialStatus,
credentialNote: args.credentialNote,
sortOrder: count,
})
.returning({ id: schema.members.id});
const id = inserted[0]?.id;
if (!id) throw new Error("addMember: insert returned no rows");
await db.insert(schema.messages).values({
kind: "system",
body: `${args.name}（${args.department || "新部门"}${args.title? ` · ${args.title}`: ""}）已加入群聊`,
});
ctx.invalidateQueries();
return { id};
},
}),

updateMember: defineAction({
description:
"Edits a member's name, department, title, capabilities, profile note, avatar key, cover blob key, online status, or credential status. Also how the CEO renames himself. Passing coverBlobKey: null clears the member's profile cover back to the default.",
request: z.object({
id: z.number().int().positive(),
name: z.string().trim().min(1).max(40).optional(),
department: z.string().trim().max(40).optional(),
title: z.string().trim().max(40).optional(),
capabilities: z.string().trim().max(500).optional(),
profileNote: z.string().trim().max(300).optional(),
avatarKey: z.string().trim().max(40).nullable().optional(),
coverBlobKey: z.string().trim().max(200).nullable().optional(),
status: z.enum(["idle", "working", "offline"]).optional(),
credentialStatus: z.enum(["saved", "none"]).optional(),
credentialNote: z.string().trim().max(200).optional(),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const { id,...fields} = args;
const patch: Partial<typeof schema.members.$inferInsert> = {};
if (fields.name!== undefined) {
patch.name = fields.name;
patch.initials = fields.name.slice(0, 1);
}
if (fields.department!== undefined) patch.department = fields.department;
if (fields.title!== undefined) patch.title = fields.title;
if (fields.capabilities!== undefined) patch.capabilities = fields.capabilities;
if (fields.profileNote!== undefined) patch.profileNote = fields.profileNote;
if (fields.avatarKey!== undefined) patch.avatarKey = fields.avatarKey;
if (fields.coverBlobKey!== undefined) patch.coverBlobKey = fields.coverBlobKey;
if (fields.status!== undefined) patch.status = fields.status;
if (fields.credentialStatus!== undefined) patch.credentialStatus = fields.credentialStatus;
if (fields.credentialNote!== undefined) patch.credentialNote = fields.credentialNote;
if (Object.keys(patch).length > 0) {
await db.update(schema.members).set(patch).where(eq(schema.members.id, id));
}
ctx.invalidateQueries();
return { ok: true as const};
},
}),

removeMember: defineAction({
description:
"Removes a tool member from the group (the CEO and GM cannot be removed) and posts a leave notice.",
request: z.object({ id: z.number().int().positive()}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const member = (
await db.select().from(schema.members).where(eq(schema.members.id, args.id)).limit(1)
)[0];
if (!member) throw new Error("成员不存在");
if (member.role!== "tool") throw new Error("CEO 与总经理不能移出群聊");
await db
.update(schema.tasks)
.set({ assigneeId: null})
.where(eq(schema.tasks.assigneeId, args.id));
await db.delete(schema.quotas).where(eq(schema.quotas.memberId, args.id));
await db
.update(schema.messages)
.set({ senderId: null})
.where(eq(schema.messages.senderId, args.id));
await db.delete(schema.members).where(eq(schema.members.id, args.id));
await db.insert(schema.messages).values({
kind: "system",
body: `${member.name} 已移出群聊`,
});
ctx.invalidateQueries();
return { ok: true as const};
},
}),

upsertQuota: defineAction({
description:
"Creates or updates one quota entry for a member (window or credits kind, with total/used amounts).",
request: z.object({
id: z.number().int().positive().optional(),
memberId: z.number().int().positive(),
label: z.string().trim().min(1).max(40),
kind: z.enum(["window", "credits"]),
total: z.number().min(0).nullable(),
used: z.number().min(0).nullable(),
unit: z.string().trim().max(10),
resetNote: z.string().trim().max(100),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const values = {
memberId: args.memberId,
label: args.label,
kind: args.kind,
total: args.total,
used: args.used,
unit: args.unit,
resetNote: args.resetNote,
updatedAt: new Date(),
};
if (args.id) {
await db.update(schema.quotas).set(values).where(eq(schema.quotas.id, args.id));
} else {
const existing = await db
.select()
.from(schema.quotas)
.where(eq(schema.quotas.memberId, args.memberId));
await db.insert(schema.quotas).values({...values, sortOrder: existing.length});
}
ctx.invalidateQueries();
return { ok: true as const};
},
}),

deleteQuota: defineAction({
description: "Deletes one quota entry from a member.",
request: z.object({ id: z.number().int().positive()}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
await db.delete(schema.quotas).where(eq(schema.quotas.id, args.id));
ctx.invalidateQueries();
return { ok: true as const};
},
}),

} satisfies ActionsModule;
