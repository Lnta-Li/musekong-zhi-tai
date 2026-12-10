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
import { and, asc, desc, eq, gt, inArray, lte, max, ne, sql } from "drizzle-orm";
import * as schema from "./schema";
import { ASSISTANT_AVATAR_BASE64, ASSISTANT_AVATAR_MIME } from "./assistantAvatar";

// Optional assistant number accepted by every posting action: the
// on-duty assistant spawned from a CEO message passes its own number
// so its posts render under the assistant identity (a 总经理特助 with
// an English name — see assistantNameOf below) instead of the GM's.
// memberId still names the member who took the work — assistants pass
// the GM's id (2) for work they run themselves. Omitting it = the GM
// himself / a real member.
const assistantNoArg = z.number().int().positive().max(100_000).optional();

// How a member's platform is reached (members.platform_kind): the tag
// selects the generic route instructions generated into dispatch
// context packages and quota-refresh plans. "custom" / "none" (and a
// null kind on rows that predate the column) fall back to the generic
// route — follow the member's employee card / profile note.
const platformKindArg = z
  .enum(["gemini-web", "deepseek-web", "doubao-web", "fal-web", "minimax-api", "codex-cli", "custom", "none"])
  .nullable()
  .optional();

/**
 * The CEO's form of address inside assembled packages: his current
 * member name + 「总」 (he can rename himself at any time, so this is
 * always read from the roster, never hardcoded). Falls back to "CEO"
 * when the roster has no CEO row yet.
 */
function ceoTitleOf(rows: { role: string; name: string }[]): string {
  const ceo = rows.find((m) => m.role === "ceo");
  return ceo ? `${ceo.name}总` : "CEO";
}

/**
 * Discipline / command texts address the CEO through the "{CEO}"
 * placeholder so one stored text serves every install; assembly
 * points (context package, relay package) substitute the live title.
 * The settings editor keeps the placeholder visible as-is.
 */
function fillCeo(text: string, ceoTitle: string): string {
  return text.split("{CEO}").join(ceoTitle);
}

// Task statuses (task 95, 2026-12-10): beyond 准备中/进行中/已完成/已取消,
// a delivered task waiting for the CEO's acceptance is 待验收 (reviewing)
// and a task that cannot proceed is 已阻塞 (blocked) — neither may sit in
// 进行中 pretending to still run. "review" is the legacy pre-two-state
// value, kept parseable only.
const taskStatusArg = z
  .enum(["queued", "working", "reviewing", "blocked", "done", "cancelled"])
  .optional();

const TASK_STATUS_LABEL: Record<string, string> = {
  queued: "准备中",
  working: "进行中",
  reviewing: "待验收",
  blocked: "已阻塞",
  review: "已完成",
  done: "已完成",
  cancelled: "已取消",
};

// Statuses that keep a task on the unfinished list (context package,
// task resolution): everything except done/cancelled. 待验收 and 已阻塞
// are unfinished but are NOT 进行中 — listings always name their real
// status, and member busyness counts only queued/working.
const OPEN_TASK_STATUSES = ["queued", "working", "reviewing", "blocked"] as const;

// Assistant display names (2026-12-10): an assistant is no longer
// shown as 「Muse总经理助理<号>」 but as a 总经理特助 carrying an
// English name drawn from this pool (periodic-table element names and
// physics / chemistry / astronomy terms). The mapping is deterministic
// — the same assistantNo always yields the same name, on the server
// and in the client (client/src/App.tsx carries an identical copy of
// this pool and formula; keep the two in sync). A stride of 31 over
// the 72-word pool (coprime) walks every word before repeating, so
// neighbouring numbers never share a name and no name repeats within
// any 72 consecutive numbers. The number itself stays purely internal.
const ASSISTANT_NAME_POOL = [
  "Helium", "Photon", "Lithium", "Nebula", "Carbon", "Quasar",
  "Neon", "Entropy", "Silicon", "Aurora", "Sulfur", "Neutron",
  "Argon", "Proton", "Titanium", "Electron", "Vanadium", "Pulsar",
  "Chromium", "Quantum", "Cobalt", "Plasma", "Nickel", "Corona",
  "Copper", "Eclipse", "Zinc", "Comet", "Krypton", "Meteor",
  "Zirconium", "Orbit", "Silver", "Zenith", "Indium", "Solstice",
  "Xenon", "Equinox", "Osmium", "Galaxy", "Iridium", "Cosmos",
  "Platinum", "Asteroid", "Tungsten", "Supernova", "Radon", "Horizon",
  "Boron", "Meridian", "Aluminum", "Parallax", "Phosphorus", "Spectrum",
  "Prism", "Vortex", "Flux", "Quanta", "Isotope", "Catalyst",
  "Molecule", "Crystal", "Magnet", "Kelvin", "Hertz", "Pascal",
  "Joule", "Ampere", "Vector", "Ion", "Mercury", "Nova",
];

function assistantNameOf(no: number): string {
  const idx = (((no - 1) * 31) % ASSISTANT_NAME_POOL.length + ASSISTANT_NAME_POOL.length) %
    ASSISTANT_NAME_POOL.length;
  return ASSISTANT_NAME_POOL[idx] ?? "Helium";
}

type Db = ReturnType<Ctx["db"]>;

const okResponse = z.object({ ok: z.literal(true)});

const spawnTriageTestResponse = z.object({
ok: z.boolean(),
taskId: z.string(),
error: z.string().optional(),
});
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
platformKind: z.string().nullable(),
platformUrl: z.string().nullable(),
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
assistantNo: z.number().nullable(),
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
description: "交付工作成果：需 {CEO} 验收的交付先转「待验收」，{CEO} 确认通过后才标记为已完成；成果文件（视频、图片、音频等）随成果一并发到群里",
},
{
token: "\u3010阻塞\u3011",
name: "阻塞说明",
kind: "blocked",
description: "说明卡点与所需协助，关联任务随即转「已阻塞」，总经理负责协调处理",
},
];

const DEFAULT_DISCIPLINE = [
"本群是回合制工作群，不是即时聊天：成员的工作与发言以状态更新的形式陆续出现；CEO 与总经理之间可以即时对话。",
"总经理每次派单，会把群聊上下文、该成员的员工卡与口令集打包，随具体发言一起发往成员所在平台。群里总经理的发言就是发往平台的原文，与平台上的对话内容完全一致，仅隐去上下文、员工卡等系统级提示。",
"成员用口令回复的内容以成员身份完整呈现，不总结、不摘要、不修饰。成员也可以用口令向 CEO 或总经理提问，或 @ 相关群成员；成员之间可以互相 @、自由对话。",
"引用规则：右键任意一条发言可「引用」该条消息进行回复，引用会带上原消息的发送人与内容摘要，方便对方定位上下文；点击被引用的摘要可跳转回原消息。成员回复具体问题时同样可以引用原消息。",
"同步规则（CEO 已确认）：按任务同步。凡动用群成员（工具/平台）的任务，无论 CEO 在 Muse App 还是在本控制台下令，派发、进度、成果都同步记入本群；纯聊天、问答、咨询不进群。在 Muse App 里下令调用成员时，总经理同样携带员工卡＋口令包派发，流程与在群里下令一致。同步由总经理在执行任务的过程中更新，为随任务更新，非实时镜像。任务状态共五种：准备中、进行中、待验收、已阻塞、已完成（另有已取消）。交付完成、等待 {CEO} 验收的任务转「待验收」，{CEO} 确认通过后才转「已完成」；平台拒绝、登录卡住等无法推进的任务转「已阻塞」并如实汇报，不冒充进行中。上报总经理的任务，在总经理发布汇报后由总经理转待验收或已完成。",
"——成员人格——\n每位成员的人格与特别约定记录在其员工卡的「接入／人格备注」中，派发时随员工卡一并打包：成员以自己的个性与真实情感表达回复，分派、协调时可带自然的人类语气；人格不改变诚信纪律——成员的实质回复只能来自其平台的真实返回，原文呈现，绝不编造。\n——特别约定（按接入方式）——\n· 走网页端的成员：遇到未登录、登录授权过期、需要手机授权验证时，由成员本人如实回复情况，并给出具体的重新登录/授权方法，不得编造。\n· 没有文字聊天能力的成员（如纯语音合成、纯生成类平台）：被 @ 聊天时以其身份回固定口径，说明只能处理本职任务、无法回答问题；其成果正常发回群里，配文只限成果本身，群里以其身份出现的文字只能是其任务成果的说明。\n· 命令行接入的成员：只承接其能力范围内的复杂工作（或 {CEO} 指定的工作），成果以其身份原文单独发回群里。",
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
assistantNo: z.number().nullable(),
status: z.enum(["queued", "working", "review", "reviewing", "blocked", "done", "cancelled"]),
progress: z.number(),
result: z.string(),
// Legacy field, always empty (2026-12-10): replies to him — the
// GM's and every member's — are standalone chat messages, never folded
// into the task card. The card records only the original command and
// system status.
reports: z.array(reportOut),
createdAt: z.string(),
updatedAt: z.string(),
// Auto-acceptance (task 99): when the task entered 待验收 (the
// countdown start; null unless reviewing) and the deadline computed
// from the current 自动验收时长 setting (null when not reviewing or
// when auto-acceptance is off) — the card renders the remaining time
// from autoAcceptAt.
reviewingSince: z.string().nullable(),
autoAcceptAt: z.string().nullable(),
});

const typingSignalOut = z.object({
id: z.number(),
memberId: z.number(),
assistantNo: z.number().nullable(),
triggerAt: z.string(),
signalAt: z.string(),
});

const stageEventOut = z.object({
id: z.number(),
messageId: z.number(),
assistantNo: z.number().nullable(),
stage: z.string(),
detail: z.string(),
createdAt: z.string(),
});

const escalationOut = z.object({
id: z.number(),
taskId: z.number().nullable(),
messageId: z.number(),
assistantNo: z.number(),
detail: z.string(),
status: z.enum(["pending", "done"]),
createdAt: z.string(),
resolvedAt: z.string().nullable(),
});

const changeStampResponse = z.object({
stamp: z.string(),
});

// getMessagePrompt outcome (task 98): the two archived prompt texts
// associated with one message — either may be null when no archive
// exists for that side (always the case for messages that predate the
// archive feature).
const messagePromptResponse = z.object({
assistantInput: z.string().nullable(),
memberDispatch: z.string().nullable(),
});

// refreshMemberQuota outcome: spawned=true means an on-duty assistant
// was derived to read that one platform and write the real numbers
// back; spawned=false carries the reason in note (a platform with no
// readable number, or a spawn failure) for the profile card to show.
const refreshQuotaResponse = z.object({
ok: z.literal(true),
spawned: z.boolean(),
note: z.string(),
});

const stateResponse = z.object({
members: z.array(memberOut),
messages: z.array(messageOut),
tasks: z.array(taskOut),
commands: z.array(commandOut),
discipline: z.string(),
enterToSend: z.boolean(),
syncAppTasks: z.boolean(),
relayContextCount: z.number(),
// 自动验收时长 in total hours (task 99): how long a 待验收 task may
// sit before it is auto-accepted; 0 = auto-acceptance off.
autoAcceptHours: z.number(),
typingSignals: z.array(typingSignalOut),
stageEvents: z.array(stageEventOut),
// The shared assistant avatar (one image for every numbered
// assistant), resolved from the blob named by the
// assistant_avatar_blob_key setting; null until seeded/uploaded, in
// which case the client falls back to its bundled default.
assistantAvatarUrl: z.string().nullable(),
// Escalations still waiting for the GM himself.
escalations: z.array(escalationOut),
});

const DEFAULT_RELAY_CONTEXT_COUNT = 20;
const relayContextCountSchema = z.int().positive();

// Auto-acceptance (task 99, 2026-12-11): the settings key
// auto_accept_hours holds the total hours a 待验收 (reviewing) task may
// sit unaccepted before the program accepts it automatically （转为
// 已完成）. Default 1 day (24); 0 disables auto-acceptance entirely.
// The deadline is always reviewing_since + the CURRENT setting, so
// editing the setting re-times cards that are already counting down.
const AUTO_ACCEPT_SETTING_KEY = "auto_accept_hours";
const DEFAULT_AUTO_ACCEPT_HOURS = 24;
const autoAcceptHoursSchema = z.number().int().min(0).max(31 * 24);

type StateResponse = z.infer<typeof stateResponse>;

// Standing rule (2026-12-10): system surfaces (task card, stage status
// bar) carry only the original command and status. Anything said back
// to him — by the GM or any member, progress/result/blocked included —
// is its own standalone chat message in the stream, never folded into
// a card or status detail.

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
enterToSend: boolean;
syncAppTasks: boolean;
relayContextCount: number;
autoAcceptHours: number;
assistantAvatarBlobKey: string | null;
}> {
const rows = await db.select().from(schema.settings);
let commands = DEFAULT_COMMANDS;
let discipline = DEFAULT_DISCIPLINE;
let enterToSend = false;
// 「同步App私聊任务」defaults to OFF: a stored row always wins; only
// an install that never saved the setting falls back to false.
let syncAppTasks = false;
let relayContextCount = DEFAULT_RELAY_CONTEXT_COUNT;
let autoAcceptHours = DEFAULT_AUTO_ACCEPT_HOURS;
let assistantAvatarBlobKey: string | null = null;
for (const row of rows) {
if (row.key === "assistant_avatar_blob_key" && row.value.trim()) {
assistantAvatarBlobKey = row.value.trim();
}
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
if (row.key === AUTO_ACCEPT_SETTING_KEY && row.value.trim()) {
const parsed = autoAcceptHoursSchema.safeParse(Number(row.value));
if (parsed.success) autoAcceptHours = parsed.data;
}
if (row.key === "enter_to_send") enterToSend = row.value === "true";
if (row.key === "sync_app_tasks") syncAppTasks = row.value === "true";
}
return { commands, discipline, enterToSend, syncAppTasks, relayContextCount, autoAcceptHours, assistantAvatarBlobKey };
}

/** Upserts one settings row by key. */
async function setSetting(db: Db, key: string, value: string) {
await db
.insert(schema.settings)
.values({ key, value })
.onConflictDoUpdate({ target: schema.settings.key, set: { value } });
}

/**
 * First-run seed for a brand-new install (open-install generalization):
 * when the members table is completely empty — a fresh database that
 * has only ever run the migrations — seed the two placeholder members
 * every console starts with (the CEO 「我」· 董事会 · CEO and Muse ·
 * 总经办 · 总经理 with the bundled official logo), the default
 * settings, and the shared assistant avatar. A database that already
 * has ANY member row is never touched: existing installs keep their
 * roster, settings, and avatar exactly as they are, and the seed can
 * never run twice or overwrite an edited value.
 */
async function ensureSeeded(ctx: Ctx, db: Db): Promise<void> {
const existing = await db
.select({ id: schema.members.id })
.from(schema.members)
.limit(1);
if (existing.length > 0) return;
await db.insert(schema.members).values([
{
role: "ceo",
name: "我",
department: "董事会",
title: "CEO",
capabilities: "公司最高决策者，下达指令并验收成果",
initials: "我",
color: "#0a84ff",
avatarKey: null,
profileNote: "",
status: "idle",
credentialStatus: "none",
credentialNote: "",
sortOrder: 0,
},
{
role: "gm",
name: "Muse",
department: "总经办",
title: "总经理",
capabilities:
"理解 CEO 指令、拆解任务、按成员能力分派、跟进进度、验收成果并向 CEO 汇报；也可直接写作、分析、检索与规划",
initials: "M",
color: "#ff6482",
avatarKey: "logo-muse",
profileNote: "",
status: "idle",
credentialStatus: "none",
credentialNote: "",
sortOrder: 1,
},
]);
const defaults: { key: string; value: string }[] = [
{ key: "discipline", value: DEFAULT_DISCIPLINE },
{ key: "commands", value: JSON.stringify(DEFAULT_COMMANDS) },
{ key: "enter_to_send", value: "false" },
{ key: "sync_app_tasks", value: "false" },
{ key: "relay_context_count", value: String(DEFAULT_RELAY_CONTEXT_COUNT) },
{ key: AUTO_ACCEPT_SETTING_KEY, value: String(DEFAULT_AUTO_ACCEPT_HOURS) },
];
for (const row of defaults) {
await db.insert(schema.settings).values(row).onConflictDoNothing();
}
// The shared assistant avatar starts as the built-in default image;
// the CEO can replace it any time in settings (setAssistantAvatar).
try {
const blobKey = "avatars/assistant-default.webp";
await ctx.blobs.put(blobKey, Buffer.from(ASSISTANT_AVATAR_BASE64, "base64"), {
contentType: ASSISTANT_AVATAR_MIME,
});
await db
.insert(schema.settings)
.values({ key: "assistant_avatar_blob_key", value: blobKey })
.onConflictDoNothing();
} catch {
// Avatar seeding is cosmetic; never let it break the first load.
}
}

/** Reads only the 自动验收时长 setting (targeted read for the sweep). */
async function readAutoAcceptHours(db: Db): Promise<number> {
const [row] = await db
.select()
.from(schema.settings)
.where(eq(schema.settings.key, AUTO_ACCEPT_SETTING_KEY))
.limit(1);
if (!row || !row.value.trim()) return DEFAULT_AUTO_ACCEPT_HOURS;
const parsed = autoAcceptHoursSchema.safeParse(Number(row.value));
return parsed.success ? parsed.data : DEFAULT_AUTO_ACCEPT_HOURS;
}

/**
 * Auto-acceptance sweep (task 99): any task still in 待验收 whose
 * deadline (reviewing_since + the CURRENT 自动验收时长） has passed is
 * accepted automatically — status done, progress 100, countdown
 * cleared, card bumped to the newest stream position exactly like a
 * manual 通过. Runs lazily at the head of getState / getChangeStamp,
 * so no external scheduler is needed: the client's 1.5s stamp poll
 * trips it within seconds of a deadline, and the flip bumps
 * tasks.updatedAt, which moves the change stamp and makes every open
 * client refetch. A reviewing task with no recorded start (a row that
 * predates the column and escaped the backfill) is stamped "now" —
 * it gets the full duration from first sight, never an instant flip.
 * Returns true when at least one task flipped.
 */
async function sweepAutoAccept(db: Db): Promise<boolean> {
const hours = await readAutoAcceptHours(db);
if (hours <= 0) return false;
const reviewing = await db
.select()
.from(schema.tasks)
.where(eq(schema.tasks.status, "reviewing"));
if (reviewing.length === 0) return false;
const now = new Date();
const cutoff = now.getTime() - hours * 3_600_000;
let flipped = false;
const affectedMembers = new Set<number>();
for (const t of reviewing) {
if (t.reviewingSince == null) {
await db
.update(schema.tasks)
.set({ reviewingSince: now })
.where(eq(schema.tasks.id, t.id));
continue;
}
if (t.reviewingSince.getTime() <= cutoff) {
await db
.update(schema.tasks)
.set({
status: "done",
progress: 100,
reviewingSince: null,
cardUpdatedAt: now,
updatedAt: now,
})
.where(eq(schema.tasks.id, t.id));
if (t.assigneeId != null) affectedMembers.add(t.assigneeId);
flipped = true;
}
}
for (const memberId of affectedMembers) {
await syncMemberStatus(db, memberId);
}
return flipped;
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
const stageRows = await db
.select()
.from(schema.stageEvents)
.orderBy(desc(schema.stageEvents.id))
.limit(300);
const escalationRows = await db
.select()
.from(schema.escalations)
.where(eq(schema.escalations.status, "pending"))
.orderBy(asc(schema.escalations.id));
const { commands, discipline, enterToSend, syncAppTasks, relayContextCount, autoAcceptHours, assistantAvatarBlobKey } =
await loadSettings(db);

const nameById = new Map(memberRows.map((m) => [m.id, m.name]));
const roleById = new Map(memberRows.map((m) => [m.id, m.role]));
// Display name for a stored row: an assistant-carried row (GM member
// id + assistant number) names the assistant, never the GM himself.
const displayNameOf = (senderId: number | null, assistantNo: number | null): string => {
if (senderId == null) return "系统";
if (assistantNo != null && roleById.get(senderId) === "gm") {
return assistantNameOf(assistantNo);
}
return nameById.get(senderId)?? "成员";
};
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
// No diversion: every reply stays in the message stream as its own
// bubble (see rule above); task.reports stays empty for compatibility.
const streamRows = messageRows;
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
senderName: displayNameOf(target.senderId, target.assistantNo),
snippet,
};
}
}
messages.push({
id: r.id,
senderId: r.senderId,
assistantNo: r.assistantNo,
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
relayContextCount,
autoAcceptHours,
enterToSend,
syncAppTasks,
stageEvents: stageRows
.slice()
.reverse()
.map((s) => ({
id: s.id,
messageId: s.messageId,
assistantNo: s.assistantNo,
stage: s.stage,
detail: s.detail,
createdAt: s.createdAt.toISOString(),
})),
assistantAvatarUrl: assistantAvatarBlobKey
? await ctx.blobs.getUrl(assistantAvatarBlobKey).catch(() => null)
: null,
escalations: escalationRows.map((e) => ({
id: e.id,
taskId: e.taskId,
messageId: e.messageId,
assistantNo: e.assistantNo,
detail: e.detail,
status: e.status,
createdAt: e.createdAt.toISOString(),
resolvedAt: e.resolvedAt? e.resolvedAt.toISOString(): null,
})),
// Dedupe by member + trigger (task 82): rows are id-ascending, so the
// first of each pair is the original signal. The unique index stops
// new duplicates; this keeps any pre-index duplicates from ever
// reaching the client as two indicators.
typingSignals: typingRows
.filter(
(s, i, rows) =>
rows.findIndex(
(r) => r.memberId === s.memberId && r.triggerAt.getTime() === s.triggerAt.getTime(),
) === i,
)
.map((s) => ({
id: s.id,
memberId: s.memberId,
assistantNo: s.assistantNo,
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
platformKind: m.platformKind,
platformUrl: m.platformUrl,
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
assistantNo: t.assistantNo,
status: t.status,
progress: t.progress,
result: "", // reply text lives in its own message, not on the card
reports: [],
createdAt: t.createdAt.toISOString(),
updatedAt: t.updatedAt.toISOString(),
reviewingSince:
t.status === "reviewing" && t.reviewingSince ? t.reviewingSince.toISOString() : null,
autoAcceptAt:
t.status === "reviewing" && t.reviewingSince && autoAcceptHours > 0
? new Date(t.reviewingSince.getTime() + autoAcceptHours * 3_600_000).toISOString()
: null,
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
// Explicit target status for the linked task (task 95): overrides the
// kind-derived transition — e.g. a delivery that still needs the CEO's
// acceptance is posted kind=result with taskStatus="reviewing" so it
// lands in 待验收 instead of 已完成.
taskStatus?: "queued" | "working" | "reviewing" | "blocked" | "done" | "cancelled";
},
) {
if (args.taskId!= null) {
// Kind-derived transition: progress → 进行中, result → 已完成,
// blocked → 已阻塞 (a blocked post used to leave the task sitting in
// 进行中 — the masquerade task 95 removes). chat/question never move
// a task on their own.
const derived =
args.kind === "progress"
? "working"
: args.kind === "result"
? "done"
: args.kind === "blocked"
? "blocked"
: null;
const target = args.taskStatus?? derived;
if (target!= null) {
const task = (
await db.select().from(schema.tasks).where(eq(schema.tasks.id, args.taskId)).limit(1)
)[0];
if (task) {
const now = new Date();
await db
.update(schema.tasks)
.set({
progress:
target === "done"
? 100
: Math.max(task.progress, args.progress?? task.progress),
status: target,
// Auto-acceptance countdown (task 99): entering 待验收 stamps
// the start (re-entering refreshes it); any other target
// clears it, since the task is no longer counting down.
reviewingSince: target === "reviewing" ? now : null,
// The deliverable text is recorded on the task only when the
// delivery actually closes it; a 待验收 delivery's words live
// in their own message, as always.
...(args.kind === "result" && target === "done" ? { result: args.body} : {}),
// A status change moves the task card to the newest stream
// position with a fresh display time; a pure progress tick on an
// already-running task leaves the card where it is.
...(task.status!== target ? { cardUpdatedAt: now} : {}),
updatedAt: now,
})
.where(eq(schema.tasks.id, args.taskId));
}
}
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
const current = open.find((t) =>
(OPEN_TASK_STATUSES as readonly string[]).includes(t.status),
);
return current?.id?? null;
}

async function insertStageEvent(
  db: Db,
  messageId: number,
  stage: string,
  detail: string,
  assistantNo?: number | null,
) {
  await db
    .insert(schema.stageEvents)
    .values({ messageId, stage, detail, assistantNo: assistantNo ?? null });
}

/**
 * Takes the next assistant number from the settings counter
 * (assistant_seq). The increment is a single UPDATE … RETURNING, so
 * concurrent sendMessage calls can never draw the same number; the
 * row is created at 0 on first use. The number belongs to the agent
 * sendMessage is about to spawn for this message — that agent is the
 * 总经理特助 named by assistantNameOf(number) for everything it
 * posts about this message; the number itself stays internal.
 */
async function nextAssistantNo(db: Db): Promise<number> {
  await db
    .insert(schema.settings)
    .values({ key: "assistant_seq", value: "0" })
    .onConflictDoNothing();
  const updated = await db
    .update(schema.settings)
    .set({ value: sql`CAST(CAST(${schema.settings.value} AS INTEGER) + 1 AS TEXT)` })
    .where(eq(schema.settings.key, "assistant_seq"))
    .returning({ value: schema.settings.value });
  const n = Number(updated[0]?.value);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/** The number the next spawned assistant would draw (no increment). */
async function peekAssistantNo(db: Db): Promise<number> {
  const row = (
    await db
      .select()
      .from(schema.settings)
      .where(eq(schema.settings.key, "assistant_seq"))
      .limit(1)
  )[0];
  const n = Number(row?.value);
  return (Number.isFinite(n) && n > 0 ? n : 0) + 1;
}

function truncateText(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

type NewMessageInfo = {
  id: number;
  body: string;
  mentions: z.infer<typeof mentionsOut>;
  createdAt: Date;
  mediaNote: string;
};

type MemberRouteRow = {
  id: number;
  role: string;
  name: string;
  platformKind: string | null;
  platformUrl: string | null;
};

/**
 * One member's platform route line for the dispatch context package,
 * generated from the roster (open-install generalization): the
 * member's platform_kind selects the generic, field-verified route
 * instructions for that kind of platform, and its platform_url —
 * per-install data the GM maintains on the member — is the
 * conversation to open. An empty URL means: open the platform's home
 * page and enter its main conversation. No member id, conversation
 * URL, account name, or local path is hardcoded anywhere in code.
 */
function platformRouteLine(m: MemberRouteRow, ceoTitle: string, gmId: number): string {
  const head = `- ${m.name}(id${m.id})：`;
  if (m.role === "gm" || m.id === gmId) {
    return `${head}总经理本人。你经这一通道做的只有分派、协调与直答，全部带 assistantNo、以特助身份呈现，绝不冒充总经理本人。`;
  }
  const url = m.platformUrl?.trim() ? m.platformUrl.trim() : null;
  switch (m.platformKind) {
    case "gemini-web":
      return `${head}云浏览器打开 ${url ?? "Gemini 平台首页，进入其主对话"} 发送。未登录时用浏览器保存的登录凭据登录后重试；需要手机验证（点数字等）时，以 ${m.name} 身份在群里如实回复登录状态已过期、需要 ${ceoTitle} 按平台提示完成验证（把平台提示原文转述，如打开验证应用点「是」再点数字 X），然后 reportStage blocked 并结束等待，不要原地死等——${ceoTitle} 验证后的回复会派生新代理接续。`;
    case "deepseek-web":
      return `${head}云浏览器打开 ${url ?? "DeepSeek 平台首页，进入其主对话"} 发送。未登录用保存的登录凭据登录；走不通以 ${m.name} 身份如实回复并 blocked。`;
    case "doubao-web":
      return `${head}云浏览器打开 ${url ?? "豆包平台首页，进入其主对话"} 发送。未登录/需验证以 ${m.name} 身份如实回复并 blocked。`;
    case "fal-web":
      return `${head}网页端，无文字聊天；以他身份的文字只能是任务成果说明。登录/余额问题以 ${m.name} 身份如实回复。`;
    case "minimax-api":
      return `${head}只有语音合成（API 接入），无文字对话。被 @ 聊天以他身份回固定句：「对不起，我只能处理语音合成任务，无法回答你的问题。」`;
    case "codex-cli":
      return `${head}本机命令行 codex（exec 模式，stdin 关闭），只做极复杂困难的工作或 ${ceoTitle} 指定时；成果以 ${m.name} 身份原文单独发聊天消息。`;
    default:
      return `${head}按其员工卡与接入备注记录的方式联系该平台；未记录接入方式时，先如实发阻塞说明请总经理补充，不要编造联系渠道。`;
  }
}

async function buildContextPackage(
  db: Db,
  info: NewMessageInfo,
  assistantNo: number,
  extraInstruction?: string,
): Promise<string> {
  const { discipline, commands } = await loadSettings(db);
  const memberRows = await db
    .select()
    .from(schema.members)
    .orderBy(asc(schema.members.sortOrder), asc(schema.members.id));
  const nameById = new Map(memberRows.map((m) => [m.id, m.name]));
  const roster = memberRows
    .map((m) => `- id=${m.id} 名字=${m.name} 部门=${m.department} 职称=${m.title}`)
    .join("\n") || "无";
  const openTaskRows = await db
    .select()
    .from(schema.tasks)
    .where(inArray(schema.tasks.status, [...OPEN_TASK_STATUSES]))
    .orderBy(desc(schema.tasks.id))
    .limit(50);
  let openTasks = "无";
  if (openTaskRows.length > 0) {
    const lines: string[] = [];
    for (const t of openTaskRows) {
      const latest = await db
        .select()
        .from(schema.messages)
        .where(eq(schema.messages.taskId, t.id))
        .orderBy(desc(schema.messages.id))
        .limit(1);
      const summary = latest[0]?.body?.trim()
        ? truncateText(latest[0].body.trim(), 200)
        : truncateText(t.detail || t.result || "", 200) || "无";
      lines.push(
        `- id=${t.id} 标题=${t.title} 承接人=${t.assigneeId != null ? (nameById.get(t.assigneeId) ?? `#${t.assigneeId}`) : "未指派"} 状态=${TASK_STATUS_LABEL[t.status] ?? t.status}(${t.status}) 特助内部编号=${t.assistantNo ?? "无"} 最近进度摘要=${summary}`,
      );
    }
    openTasks = lines.join("\n");
  }
  const recentRows = await db
    .select()
    .from(schema.messages)
    .orderBy(desc(schema.messages.id))
    .limit(12);
  const recent = recentRows
    .slice()
    .reverse()
    .map((r) => {
      const sender = r.senderId != null ? (nameById.get(r.senderId) ?? `成员#${r.senderId}`) : "系统";
      const bodyText = r.body.trim()
        ? truncateText(r.body, 800)
        : r.mediaKind
          ? `[附件 ${r.mediaKind} ${r.mediaName || ""}]`
          : "";
      return `[${r.createdAt.toISOString()}] ${sender}：${bodyText}`;
    })
    .join("\n") || "无";
  const ceoTitle = ceoTitleOf(memberRows);
  const gmRow = memberRows.find((m) => m.role === "gm");
  const gmId = gmRow?.id ?? 2;
  const gmName = gmRow?.name ?? "Muse";
  const commandsText = commands
    .map((c) => fillCeo(`${c.token} ${c.name}：${c.description}`, ceoTitle))
    .join("\n");
  // Member platform routes are generated from the roster: each tool
  // member's platform_kind selects the generic route instructions and
  // its platform_url (when set) is the conversation to open — no
  // member id, URL, or account name is hardcoded here.
  const routeLines = memberRows
    .filter((m) => m.role !== "ceo")
    .map((m) => platformRouteLine(m, ceoTitle, gmId));
  const newMessageText = [
    `id=${info.id}`,
    `原文=${info.body || "（无文字）"}`,
    `mentions=${JSON.stringify(info.mentions)}`,
    info.mediaNote ? `附件=${info.mediaNote}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const fixed = [
    `你是总经理特助 ${assistantNameOf(assistantNo)}（内部编号 ${assistantNo}），总经理 ${gmName} 的当班特助，由 ${ceoTitle} 的新消息即时派生。总经理本人是 ${gmName}，你不是总经理：你发出的所有内容（任务卡、进度、聊天回复、typing 信号、阶段汇报）都必须带 assistantNo=${assistantNo}，以特助身份呈现；绝不以总经理身份（memberId=${gmId} 且不带 assistantNo）发言，那是总经理本人的身份。`,
    `你的任务是处理这条新消息：先分诊，再执行，全程用 reportStage 汇报阶段（messageId 传 ${info.id}，assistantNo 传 ${assistantNo}）。群里称呼他 ${ceoTitle}（或他当前名字＋总），不要称 CEO；称呼成员用名字。`,
    "",
    "【第一步：分诊（最快完成，不要先查数据库，上下文包已足够）】",
    "读新消息、最近群消息、未完成任务清单，判断属于哪一类：",
    `A. 不需要回应（纯确认、闲聊余波、已处理完的回声）→ reportStage(stage="no_action", detail=一句理由)，立即结束，什么都不要发。`,
    `B. 属于已有任务（未完成清单中某任务的补充/追问/确认，如「我验证好了」回应登录阻塞）→ 先 reportStage(stage="attached", detail=归入的任务id与理由)；沿用该任务的 assistant_no 作为你的内部编号发帖（未完成清单里有），保证同一任务进程同一个内部编号；清单里该任务无编号时用你自己的号。补充内容需要推进该任务的，就沿原任务以承接人身份继续推进（回复单独发消息，不写进卡内），不要新建重复任务卡、不要重复派发已在进行的工作；原任务已有人处理且无需你介入的，报告后结束。`,
    `C. 新任务或新对话 → reportStage(stage="triaged", detail="新任务＋一句理由") 后进入执行。`,
    "分诊代号（A/B/C、「X类」）只是你内部分类，绝不写进任何群里可见文案：reportStage 的 detail 只写事情本身（如「新任务：…」「归入任务 88：…」「纯确认，无需回应」），任务标题与消息正文同样不带代号。",
    "",
    "【执行规则】",
    "- 任务型：立刻让承接人本人发任务卡（createtask，assigneeId=承接人，assistantNo=你的编号；归入已有任务时沿用该任务的编号）；真正开始执行后更新为进行中；进度百分比只用 updateTaskProgress 更新任务卡片，绝不为报百分比单独发消息（百分比不上气泡）；成员有实质内容的进度汇报与成果，仍以承接人身份用 memberpost（progress/result）原文单独发聊天消息（带 taskId 只更新状态，消息本身独立成气泡），绝不写进任务卡。派发成员平台时用 getRelayPackage 取上下文＋员工卡＋口令打包发送，并用 setTaskDispatchContext 记录派发包。",
    "- 提示词存档：每次你把一段完整输入发往某个成员平台之后，必须立刻调用 recordDispatchPrompt 把刚发出的那段完整输入原文一字不差地存档（assistantNo=你的编号、memberId=目标成员 id、taskId=关联任务 id（有才传）、prompt=发出的完整输入原文）。任务型派发即使已经用 setTaskDispatchContext 记过 dispatchContext，也要照样再存一份到 recordDispatchPrompt——" + ceoTitle + " 在消息右键菜单「查看输入提示词」里统一从存档读取，漏存就等于他看不到这次派发。",
    "- 任务状态五态，必须如实流转，绝不让任务假挂在进行中：准备中（queued，刚建卡）→ 进行中（working，真正在推进）→ 待验收（reviewing，交付完成、等 " + ceoTitle + " 验收）→ 已完成（done，" + ceoTitle + " 确认通过）；无法推进时转已阻塞（blocked）。你或成员交付完成、成果要等 " + ceoTitle + " 验收时，把任务转待验收：memberpost kind=result 带 taskStatus=\"reviewing\"，或 updatetaskprogress 带 status=\"reviewing\"——不要留在进行中，也不要直接标已完成。" + ceoTitle + " 在群里确认通过（「可以」「验收通过」等）后，把任务转已完成（updatetaskprogress status=\"done\" 或 memberpost 带 taskStatus=\"done\"）。平台拒绝、登录卡住、额度不足等无法推进时转已阻塞并如实汇报：memberpost kind=blocked 会自动把关联任务转已阻塞，也可用 updatetaskprogress status=\"blocked\"；阻塞解除、恢复推进时再转回进行中。",
    "- 对话型：不发任务卡、不发分派帖，直接把消息送到被 @ 成员的平台，等真实回复后以其身份原文发出（memberpost kind=chat）。@所有人逐个送达有文字能力的成员，谁先回复谁先发。",
    `- 问总经理本人或未指名成员的一般提问/聊天：以特助身份直接回复（memberpost memberId=${gmId}＋assistantNo=你的编号）。`,
    "- 你以总经理名义做的派发、协调发言（createtask 的 announcement、协调帖）同样带 assistantNo、以特助身份呈现；成员本人回复仍以成员身份原文发出、不带 assistantNo。",
    "- 成员回复原文完整呈现，绝不摘要改写转述；绝不编造成员发言、进度、成果；做不到如实发阻塞说明。",
    "- 日常聊天简短口语、无轮次概念；群内发言绝不提中转/同步/派生/代理等幕后机制。",
    `- 启动每个成员的平台中转时，先为该成员发 typingSignal（memberId＋triggerAt=当前时间），按实际启动顺序；为你自己发 typingSignal 时 memberId=${gmId} 并带 assistantNo=你的编号，为成员发时不带 assistantNo。`,
    "- 回复与系统信息分离：任务卡只记原始命令与状态，reportStage 的 detail 只写一句系统状态（谁/什么阶段/任务号）；要回复 " + ceoTitle + " 的内容——总经理的、其他成员的都一样——必须单独发一条新的聊天消息（memberpost），绝不放进任务卡、状态条 detail 或任何系统信息里。",
    "- 每个真实阶段都 reportStage：triaged 分诊结论、dispatching 正在派发给谁、waiting 等待谁回复、replied 已收到谁回复、done 处理完成、blocked 阻塞原因。detail 只写一句系统状态（具体对象/任务号），不写回复正文。全部处理完最后报 done。",
    "",
    "【升级规则】",
    "以下事你做不了，不要硬撑、不要假装完成：空间应用构建/发布部署、git 提交与推送、需要总经理本人权限或决策的事项。碰到时：先以特助身份建好任务卡（已有卡则用原卡），调用 escalateToGm 写清卡点与需要总经理做什么（taskId=任务卡 id，有卡才传；messageId=本条消息 id；assistantNo=你的编号；detail=卡点与需要总经理做的事），reportStage(stage=\"escalated\")，在群里以特助身份如实说一句已上报总经理处理，然后结束。总经理会被唤醒亲自执行并进群汇报，你不要原地等待。上报总经理的任务，在总经理发布汇报后由总经理本人转待验收或已完成——你上报后不要再自行改动该任务的状态。",
    "",
    "【成员平台路线】",
    ...routeLines,
  ].join("\n");
  const parts = [
    fixed,
    "",
    "【纪律全文】",
    fillCeo(discipline, ceoTitle),
    "【口令】",
    commandsText,
    "【成员名单】",
    roster,
    "【未完成任务清单】",
    openTasks,
    "【最近群消息】",
    recent,
    "【本次新消息】",
    newMessageText,
  ];
  if (extraInstruction) parts.push("", extraInstruction);
  return parts.join("\n");
}

/**
 * The verified per-platform quota reading method for one member,
 * used by refreshMemberQuota. Returns the instruction for the
 * spawned assistant, or a note when the platform has no readable
 * number at all — in that case nothing is spawned and the profile
 * card simply shows the note. Matching is by the member's
 * platform_kind (per-install data); the member's name is only a
 * fallback for rows whose kind was never set. An unrecognized member
 * gets the honest fallback. No account name or conversation link is
 * baked into any method — methods address platform home/usage pages
 * only.
 */
function quotaRefreshPlan(member: {
  name: string;
  role: string;
  platformKind: string | null;
}): { method: string } | { note: string } {
  if (member.role === "ceo") return { note: "本人没有平台额度，无需刷新。" };
  if (member.role === "gm") {
    return { note: "总经理的额度是订阅制、没有可在线读取的数字，按账本维护，无需刷新。" };
  }
  const name = member.name.toLowerCase();
  const kind =
    member.platformKind ??
    (name.includes("gemini")
      ? "gemini-web"
      : name.includes("fal")
        ? "fal-web"
        : name.includes("minimax")
          ? "minimax-api"
          : name.includes("codex") || name.includes("chatgpt")
            ? "codex-cli"
            : name.includes("deepseek")
              ? "deepseek-web"
              : member.name.includes("豆包") || name.includes("doubao")
                ? "doubao-web"
                : null);
  switch (kind) {
    case "gemini-web":
      return {
        method:
          "云浏览器打开 gemini.google.com/usage（左下角齿轮设置 → 用量限额），读 5 小时窗口与每周限额各自的已用百分比与重置时间。登录过期时用浏览器保存的登录凭据重新登录后重试；遇到手机验证（点数字等）就停下，如实报告卡在登录验证，绝不编数字。",
      };
    case "fal-web":
      return {
        method:
          "云浏览器打开 fal.ai/dashboard/usage-billing/credits，读当前余额（美元）与免费视频剩余条数、免费图片剩余张数。登录失效或页面打不开就停下如实报告，绝不编数字。",
      };
    case "minimax-api":
      return {
        method:
          "读平台余额：在云浏览器打开 platform.minimax.cn，用已登录态读当前可用额度（元，含代金券余额）。不要重复登录开放平台、不要另行核对；读不到就如实报告，绝不编数字。",
      };
    case "codex-cli":
      return {
        method:
          "读 ~/.codex/sessions/ 下 mtime 最新的 rollout JSONL 文件，取其中最新一条带 rate_limits 的记录：primary 是 5 小时窗口、secondary 是 7 天窗口，used_percent 是已用百分比，resets_at 是重置时刻（Unix 秒，换算成北京时间写进 resetNote）。读不到文件或字段就如实报告，绝不编数字。",
      };
    case "deepseek-web":
      return { note: "DeepSeek 网页聊天免费，网页端没有任何额度入口，无需刷新。" };
    case "doubao-web":
      return {
        method:
          "云浏览器打开豆包，点头像 → 设置 → 订阅与额度管理，读生成额度剩余数量。聊天免费不限次数、没有聊天额度需要刷新，只读生成额度这一项。登录失效或页面打不开就停下如实报告，绝不编数字。",
      };
    default:
      return { note: "该成员暂无已验证的额度读法，额度由总经理维护更新。" };
  }
}

export const Actions = {
getState: defineAction({
description:
"Returns the full console state: member roster with quotas and live status, recent group-chat messages (with media attachments, quote links, @-mentions as data, and the assistant number that carried each row when an on-duty assistant posted it; a task card message sorts and timestamps by its task's latest status change), tasks (card data only: original command + status + assistant number; replies are standalone messages, never folded into cards; a 待验收 task also carries reviewingSince — when its countdown started — and autoAcceptAt, the auto-acceptance deadline computed from the current 自动验收时长 setting) — the member command set, the relay discipline text, the 自动验收时长 setting in total hours (autoAcceptHours; 0 = auto-acceptance off), live typing signals from the last 10 minutes, the latest 300 stage events for the per-message stage status bar (each with its reporting assistant's number), the shared assistant avatar URL, and the escalations still pending for the GM himself. Reading the state first runs the auto-acceptance sweep: any 待验收 task past its deadline is flipped to 已完成 before the state is composed.",
request: z.object({}),
response: stateResponse,
async handler(ctx) {
const db = ctx.db<typeof schema>();
// First run on a fresh install: seed the placeholder roster and
// default settings (a no-op on any database that already has
// members, so existing installs are never re-seeded).
await ensureSeeded(ctx, db);
// Auto-acceptance (task 99): flip any 待验收 task whose deadline
// has passed before the state is read, so the response never shows
// an overdue card as still waiting.
await sweepAutoAccept(db);
return loadState(ctx, db);
},
}),

getChangeStamp: defineAction({
description:
"Returns a cheap change stamp for the console: one short string composed of the latest message id, the newest task id and its latest update timestamp (task status/progress/card moves all bump it), the latest member id, the latest quota update timestamp, the latest typing-signal id, the latest stage-event id, and the latest escalation id. Every component is a single indexed MAX aggregate — no rows are serialized — so the client can check this cheaply and only refetch the full getState when the stamp actually changes.",
request: z.object({}),
response: changeStampResponse,
handler: async (ctx): Promise<z.infer<typeof changeStampResponse>> => {
const db = ctx.db<typeof schema>();
// Auto-acceptance (task 99): the sweep runs before the stamp is
// composed — a flip bumps tasks.updatedAt, so the stamp itself
// reports the change and polling clients refetch the full state.
await sweepAutoAccept(db);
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
const [stage] = await db
.select({ v: max(schema.stageEvents.id)})
.from(schema.stageEvents);
const [esc] = await db
.select({ v: max(schema.escalations.id)})
.from(schema.escalations);
const stamp = [
msg?.v?? 0,
task?.id?? 0,
task?.updated? task.updated.getTime(): 0,
member?.v?? 0,
quota?.v? quota.v.getTime(): 0,
signal?.v?? 0,
stage?.v?? 0,
esc?.v?? 0,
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
// Set when the signal stands for the on-duty assistant (memberId is
// then the GM's id): the indicator renders as that numbered
// assistant, not as the GM himself.
assistantNo: assistantNoArg,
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
// Idempotent (task 82): one signal per member per triggering message —
// re-lighting the same member for the same trigger is a no-op, never a
// second indicator.
await db
.insert(schema.typingSignals)
.values({ memberId: args.memberId, triggerAt, assistantNo: args.assistantNo ?? null })
.onConflictDoNothing();
ctx.invalidateQueries();
return { ok: true as const};
},
}),

reportStage: defineAction({
description:
"Records one stage event for a CEO message being handled by the on-duty agent spawned from sendMessage (stage: triaged/dispatching/waiting/replied/done/blocked/no_action/attached/spawn_failed, with a concrete detail). Pure system status for the stage status bar: detail is one short status line only (who/stage/task id), never reply text for the CEO — replies go out as separate memberPost chat messages. It never creates a chat message or speaks for anyone.",
request: z.object({
messageId: z.number().int().min(0),
stage: z.string().trim().min(1).max(64),
detail: z.string().trim().max(2000).optional(), // stored truncated to a short system-status line
// The reporting assistant's number (the stage bar titles itself
// 「<特助英文名> · …」 from it). Omitted only by the GM himself.
assistantNo: assistantNoArg,
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
await db.insert(schema.stageEvents).values({
messageId: args.messageId,
stage: args.stage,
detail: (args.detail ?? "").slice(0, 200),
assistantNo: args.assistantNo ?? null,
});
// Terminal stage → extinguish the GM's typing signal for this message
// (task 82). The signal sendMessage lit for the GM (multi/nobody
// mention) otherwise hangs until the GM happens to post or the
// client's 10-minute cap expires — e.g. when the work was dispatched
// to members and only their replies landed. Scoped to the GM's signal
// whose trigger is exactly this message's creation time, so a newer
// message's signal is never touched. Best-effort: never fail the
// stage report over presence cleanup.
if (["done", "no_action", "blocked", "attached", "escalated"].includes(args.stage)) {
try {
const msg = (
await db
.select()
.from(schema.messages)
.where(eq(schema.messages.id, args.messageId))
.limit(1)
)[0];
const gm = (
await db.select().from(schema.members).where(eq(schema.members.role, "gm")).limit(1)
)[0];
if (msg && gm) {
await db
.delete(schema.typingSignals)
.where(
and(
eq(schema.typingSignals.memberId, gm.id),
eq(schema.typingSignals.triggerAt, msg.createdAt),
),
);
}
} catch {
// presence cleanup only
}
}
ctx.invalidateQueries();
return { ok: true as const };
},
}),

recordDispatchPrompt: defineAction({
description:
"Archives verbatim the full input an on-duty assistant just sent into a member's platform (task 98): the assistant calls this immediately after every platform send with the exact text it pasted in — context package, employee card, command set and the GM's words, all of it, unedited. Stored as a member_dispatch prompt archive so the CEO can later open that member's reply message →「查看输入提示词」and read precisely what the member was given. Task dispatches are archived here too even when the same package was also recorded as the task's dispatchContext — this archive is the one uniform read path for the dialog.",
request: z.object({
assistantNo: z.number().int().positive().max(100_000),
memberId: z.number().int().positive(),
taskId: z.number().int().positive().optional(),
prompt: z.string().min(1).max(200_000),
}),
response: z.object({ id: z.number() }),
handler: async (ctx, args): Promise<{ id: number }> => {
const db = ctx.db<typeof schema>();
const member = (
await db.select().from(schema.members).where(eq(schema.members.id, args.memberId)).limit(1)
)[0];
if (!member) throw new Error("成员不存在");
if (args.taskId != null) {
const task = (
await db.select().from(schema.tasks).where(eq(schema.tasks.id, args.taskId)).limit(1)
)[0];
if (!task) throw new Error("任务不存在");
}
const inserted = await db
.insert(schema.promptArchives)
.values({
kind: "member_dispatch",
assistantNo: args.assistantNo,
memberId: args.memberId,
taskId: args.taskId ?? null,
content: args.prompt,
})
.returning({ id: schema.promptArchives.id });
const id = inserted[0]?.id;
if (!id) throw new Error("recordDispatchPrompt: insert returned no rows");
ctx.invalidateQueries();
return { id };
},
}),

getMessagePrompt: defineAction({
description:
"Returns the archived prompt texts behind one group message (task 98, the message menu's 查看输入提示词）: assistantInput = the full context package the on-duty assistant behind the message was spawned with, memberDispatch = the full input that assistant sent into the relevant member's platform. Association: an assistant_input row matches by trigger message id (for the CEO message that spawned it) or by the message's assistant number (nearest archive at or before the message); a member_dispatch row matches by the message's assistant number, else by its sender member, else through the dispatch row that links the two. Either side is null when nothing was archived for it — always the case for messages from before the archive feature shipped.",
request: z.object({ messageId: z.number().int().positive() }),
response: messagePromptResponse,
handler: async (ctx, args): Promise<z.infer<typeof messagePromptResponse>> => {
const db = ctx.db<typeof schema>();
const msg = (
await db.select().from(schema.messages).where(eq(schema.messages.id, args.messageId)).limit(1)
)[0];
if (!msg) throw new Error("消息不存在");
const at = msg.createdAt;
// A hair past the message's own instant: the assistant_input row for
// a CEO trigger message is written inside the same sendMessage call,
// moments after the message row itself.
const until = new Date(at.getTime() + 5_000);
let assistantInput: string | null = null;
let memberDispatch: string | null = null;
// The trigger message's own spawn package, by exact link.
const own = await db
.select()
.from(schema.promptArchives)
.where(
and(
eq(schema.promptArchives.kind, "assistant_input"),
eq(schema.promptArchives.triggerMessageId, msg.id),
),
)
.orderBy(desc(schema.promptArchives.id))
.limit(1);
if (own[0]) assistantInput = own[0].content;
// The dispatch behind this message: by the carrying assistant's
// number first (its own dispatches), else by the sender member (a
// member's reply follows the dispatch made to that member).
let dispatchRow: typeof schema.promptArchives.$inferSelect | undefined;
if (msg.assistantNo != null) {
dispatchRow = (
await db
.select()
.from(schema.promptArchives)
.where(
and(
eq(schema.promptArchives.kind, "member_dispatch"),
eq(schema.promptArchives.assistantNo, msg.assistantNo),
lte(schema.promptArchives.createdAt, at),
),
)
.orderBy(desc(schema.promptArchives.id))
.limit(1)
)[0];
}
if (!dispatchRow && msg.senderId != null) {
dispatchRow = (
await db
.select()
.from(schema.promptArchives)
.where(
and(
eq(schema.promptArchives.kind, "member_dispatch"),
eq(schema.promptArchives.memberId, msg.senderId),
lte(schema.promptArchives.createdAt, at),
),
)
.orderBy(desc(schema.promptArchives.id))
.limit(1)
)[0];
}
if (dispatchRow) memberDispatch = dispatchRow.content;
// The spawn package behind this message: by its own assistant
// number, else by the number that ran the dispatch it answers.
const inputNo = msg.assistantNo ?? dispatchRow?.assistantNo ?? null;
if (assistantInput == null && inputNo != null) {
const row = (
await db
.select()
.from(schema.promptArchives)
.where(
and(
eq(schema.promptArchives.kind, "assistant_input"),
eq(schema.promptArchives.assistantNo, inputNo),
lte(schema.promptArchives.createdAt, until),
),
)
.orderBy(desc(schema.promptArchives.id))
.limit(1)
)[0];
if (row) assistantInput = row.content;
}
return { assistantInput, memberDispatch };
},
}),

spawnTriageTest: defineAction({
description:
"Regression test only (not surfaced in any UI): spawns an on-duty agent with the same context package sendMessage builds, but with the new message replaced by the given scenario text and messageId 0, and an appended instruction to only triage and reportStage — never post to the group, create task cards, or visit any platform. Returns { ok, taskId }.",
request: z.object({ scenario: z.string().trim().min(1).max(2000) }),
response: spawnTriageTestResponse,
handler: async (ctx, args): Promise<z.infer<typeof spawnTriageTestResponse>> => {
const db = ctx.db<typeof schema>();
try {
const pkg = await buildContextPackage(
db,
{ id: 0, body: args.scenario, mentions: { all: false, ids: [] }, createdAt: new Date(), mediaNote: "" },
await peekAssistantNo(db),
"这是分诊回归测试：只做分诊判断并 reportStage 汇报，不要往群里发任何消息、不要建任务卡、不要去任何平台。",
);
const result = await ctx.agent.spawnTask(pkg, {
expectsAction: "reportStage",
dedupeKey: `msg-0-test-${Date.now()}`,
});
if (!result.ok) return { ok: false, taskId: "", error: result.error };
return { ok: true, taskId: result.taskId };
} catch (e) {
return { ok: false, taskId: "", error: e instanceof Error ? e.message : String(e) };
}
},
}),

escalateToGm: defineAction({
description:
"Escalates work an on-duty assistant cannot do itself (artifact builds/deploys, git commits/pushes, anything needing the GM's own authority or decision) to the GM himself: writes a pending escalation row (the wake channel an external watcher relays to the GM) and a matching stage event (stage=escalated, same detail) on the triggering CEO message. The assistant then tells the group honestly that it has been handed to the GM and stops — it never waits in place and never fakes completion.",
request: z.object({
taskId: z.number().int().positive().optional(),
messageId: z.number().int().min(0),
assistantNo: z.number().int().positive().max(100_000),
detail: z.string().trim().min(1).max(2000),
}),
response: z.object({ id: z.number() }),
handler: async (ctx, args): Promise<{ id: number }> => {
const db = ctx.db<typeof schema>();
if (args.taskId != null) {
const task = (
await db.select().from(schema.tasks).where(eq(schema.tasks.id, args.taskId)).limit(1)
)[0];
if (!task) throw new Error("任务不存在");
}
const inserted = await db
.insert(schema.escalations)
.values({
taskId: args.taskId ?? null,
messageId: args.messageId,
assistantNo: args.assistantNo,
detail: args.detail,
status: "pending",
})
.returning({ id: schema.escalations.id });
const id = inserted[0]?.id;
if (!id) throw new Error("escalateToGm: insert returned no rows");
await insertStageEvent(db, args.messageId, "escalated", args.detail.slice(0, 200), args.assistantNo);
ctx.invalidateQueries();
return { id };
},
}),

resolveEscalation: defineAction({
description:
"Closes an escalation after the GM himself has done the work: marks the row done and stamps resolved_at. getState only surfaces pending rows, so a resolved escalation disappears from the GM's checklist.",
request: z.object({ id: z.number().int().positive() }),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const updated = await db
.update(schema.escalations)
.set({ status: "done", resolvedAt: new Date() })
.where(eq(schema.escalations.id, args.id))
.returning({ id: schema.escalations.id });
if (!updated[0]) throw new Error("升级记录不存在");
ctx.invalidateQueries();
return { ok: true as const };
},
}),

setAssistantAvatar: defineAction({
description:
"Stores a new shared avatar image for all GM assistants (every numbered assistant uses this one image; only the number differs) and makes it effective immediately. Set from the console settings sheet by the CEO, or by the GM.",
request: z.object({ file: fileArg }),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
if (!args.file.mimeType.startsWith("image/")) throw new Error("头像必须是图片文件");
const safeName = args.file.filename.replace(/[^\p{L}\p{N}._-]+/gu, "_");
const blobKey = `avatars/assistant-${Date.now()}-${safeName}`;
await ctx.blobs.put(blobKey, Buffer.from(args.file.dataBase64, "base64"), {
contentType: args.file.mimeType,
});
await setSetting(db, "assistant_avatar_blob_key", blobKey);
ctx.invalidateQueries();
return { ok: true as const };
},
}),

seedAssistantAvatar: defineAction({
description:
"One-time initializer for the shared assistant avatar: when no assistant avatar has been set yet, stores the built-in default (a plush creature with a headset holding a clipboard, generated for this console) as an owned blob and points the assistant_avatar_blob_key setting at it. Never overwrites an avatar the CEO has uploaded — calling it again is a no-op.",
request: z.object({}),
response: okResponse,
handler: async (ctx): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const { assistantAvatarBlobKey } = await loadSettings(db);
if (assistantAvatarBlobKey) return { ok: true as const };
const blobKey = "avatars/assistant-default.webp";
await ctx.blobs.put(blobKey, Buffer.from(ASSISTANT_AVATAR_BASE64, "base64"), {
contentType: ASSISTANT_AVATAR_MIME,
});
await setSetting(db, "assistant_avatar_blob_key", blobKey);
ctx.invalidateQueries();
return { ok: true as const };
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
"Posts a CEO message to the group chat (optionally with multiple file/image attachments and/or quoting an earlier message). One message holds exactly one kind of content: each attachment is stored as its own media message FIRST, then the text (when present) is stored as its own message — so a send's attachments render above its text; text and media are never merged into one row. The text message records its @-mentions as data (mentions: {all, ids} — the composer's picker selections merged server-side with an '@所有人'/'@名称' scan of the body). After the rows are stored, it atomically draws the next assistant number from the settings counter (assistant_seq) — the agent it is about to spawn is that number's 总经理特助 — synchronously posts a typing signal (the single mentioned member with no assistant number, or the GM member carrying the assistant number when @所有人/nobody/multiple) and spawns the on-duty assistant in a single hop with the assembled context package (keyed to the text row when there is one, else the first attachment row); the assembled package is archived verbatim first (an assistant_input row in prompt_archives, readable later via getMessagePrompt); a spawn failure is recorded as a spawn_failed stage event and never fails this action — the message is already stored. The app itself never replies, assigns, or speaks for anyone.",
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
// Attachments are stored BEFORE the text row (2026-12-10): in
// one send the attachment group renders above the text bubble, the
// way memberPostMedia already stores its media first. The created
// row ids go back to the composer in creation order (attachments
// first, text last) so the client can map each optimistic row onto
// its confirmed row and keep the row's stable identity across the
// swap — no remount, no replayed entrance. The quote link rides the
// batch's first row, whichever kind it is.
const messageIds: number[] = [];
let firstRow = true;
let firstMentions: z.infer<typeof mentionsOut> = { all: false, ids: [] };
// The dispatch anchor: stage events and the context package key off
// the TEXT row when the send has one (the stage bar keeps rendering
// under the text bubble, as before), else the first attachment row.
let anchorId: number | null = null;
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
if (args.body) {
const mentions = await resolveMentions(db, args.body, args.mentions);
firstMentions = mentions;
const inserted = await db
.insert(schema.messages)
.values({
senderId: ceo.id,
kind: "chat",
body: args.body,
mentions: JSON.stringify(mentions),
replyToId: firstRow ? (args.replyToId?? null) : null,
})
.returning({ id: schema.messages.id });
const rowId = inserted[0]?.id;
if (rowId != null) {
messageIds.push(rowId);
anchorId = rowId;
}
firstRow = false;
}
if (anchorId == null) anchorId = messageIds[0] ?? null;
ctx.invalidateQueries();
// Single-hop dispatch: the message rows are stored, so neither step
// below may fail this action. 1) Typing signal — exactly one mentioned
// member gets it; @所有人 / nobody / multiple mentions fall back to
// the GM member. triggerAt is the first message's creation time.
// 2) Spawn the on-duty agent with the assembled context package; a
// spawn failure lands as a spawn_failed stage event, never swallowed
// silently and never failing sendMessage.
const firstId = messageIds[0];
const dispatchId = anchorId ?? firstId;
if (firstId != null && dispatchId != null) {
  let firstCreatedAt = new Date();
  let mediaNote = "";
  try {
    const rows = await db
      .select()
      .from(schema.messages)
      .where(inArray(schema.messages.id, messageIds));
    const first = rows.find((r) => r.id === firstId);
    if (first) firstCreatedAt = first.createdAt;
    mediaNote = rows
      .filter((r) => r.mediaKind)
      .map((r) => `${r.mediaKind} ${r.mediaName || ""}`.trim())
      .join("；");
  } catch {
    // keep defaults — dispatch still proceeds
  }
  // Take this dispatch's assistant number before anything spawns:
  // the agent sendMessage is about to derive is the 总经理特助 for
  // that number, and the number rides the synchronous typing
  // signal (when the GM side handles the message) and the whole
  // context package. Numbering never fails the action — a counter
  // hiccup falls back to peeking the next number.
  let assistantNo: number | null = null;
  try {
    assistantNo = await nextAssistantNo(db);
  } catch {
    try {
      assistantNo = await peekAssistantNo(db);
    } catch {
      assistantNo = null;
    }
  }
  try {
    const gm = (
      await db.select().from(schema.members).where(eq(schema.members.role, "gm")).limit(1)
    )[0];
    const gmId = gm?.id ?? 2;
    const targetId =
      !firstMentions.all && firstMentions.ids.length === 1
        ? (firstMentions.ids[0] ?? gmId)
        : gmId;
    // GM-side handling shows the assistant typing (memberId = GM +
    // assistant number); a signal for exactly one mentioned member
    // stays that member's own, with no assistant number.
    const signalAssistantNo = targetId === gmId ? assistantNo : null;
    // onConflictDoNothing (task 82): the watcher backstop may have
    // already lit this exact signal; one message, one indicator.
    await db
      .insert(schema.typingSignals)
      .values({ memberId: targetId, triggerAt: firstCreatedAt, assistantNo: signalAssistantNo })
      .onConflictDoNothing();
  } catch {
    // typing is presence only; never block the dispatch below
  }
  try {
    const pkg = await buildContextPackage(db, {
      id: dispatchId,
      body: args.body,
      mentions: firstMentions,
      createdAt: firstCreatedAt,
      mediaNote,
    }, assistantNo ?? 1);
    // Prompt archive (task 98): the assembled package is stored
    // verbatim BEFORE the spawn, so the CEO can later open any
    // message this assistant posts →「查看输入提示词」and read the
    // exact input it was derived with. Best-effort like the spawn
    // itself — an archive hiccup never fails the send.
    if (assistantNo != null) {
      try {
        await db.insert(schema.promptArchives).values({
          kind: "assistant_input",
          assistantNo,
          triggerMessageId: dispatchId,
          content: pkg,
        });
      } catch { /* archive write is best-effort here */ }
    }
    const result = await ctx.agent.spawnTask(pkg, {
      expectsAction: "reportStage",
      dedupeKey: `msg-${dispatchId}`,
    });
    if (!result.ok) {
      try {
        await insertStageEvent(db, dispatchId, "spawn_failed", result.error);
      } catch { /* stage write is best-effort here */ }
    }
  } catch (e) {
    try {
      await insertStageEvent(db, dispatchId, "spawn_failed", e instanceof Error ? e.message : String(e));
    } catch { /* stage write is best-effort here */ }
  }
}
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
"Creates a task in the console (used by the GM when dispatching work to a member). Starts as queued/接收中； the assignee's first progress post moves it to working/进行中 and a result post completes it （已完成） — every status change bumps the task card to the newest position of the chat stream with a fresh display time. In the group stream the task appears as a standalone task-card message (kind=assignment with an empty body — the card shows the task title, assignee, status, and only — no reply text). The card message is posted by the task's assignee (sender = assignee), not by the GM — a task assigned to the GM is posted by the GM, and an unassigned task falls back to the GM as sender. The GM's optional announcement wording is posted as its own separate message right after the card, never inside it.",
request: z.object({
title: z.string().trim().min(1).max(120),
detail: z.string().trim().max(2000),
assigneeId: z.number().int().positive().optional(),
announcement: z.string().trim().max(2000).optional(),
dispatchContext: dispatchContextSchema.optional(),
// The creating assistant's number: stored on the task (so a later
// assistant attaching to this task reuses the same number) and on the
// card/announcement messages the assistant posts.
assistantNo: assistantNoArg,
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
assistantNo: args.assistantNo?? null,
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
assistantNo: args.assistantNo?? null,
taskId,
});
}
if (gm && args.announcement) {
// The dispatch wording is a separate text message below the card.
await db.insert(schema.messages).values({
senderId: gm.id,
kind: "chat",
body: args.announcement,
assistantNo: args.assistantNo?? null,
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
const ceoRow = (
await db.select().from(members).where(eq(members.role, "ceo")).limit(1)
)[0];
const ceoTitle = ceoRow ? `${ceoRow.name}总` : "CEO";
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
fillCeo(`${token} ${name}：${description}`, ceoTitle),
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
"Posts a member's command reply into the group verbatim — the body after the command token is stored and shown exactly as the member wrote it, never summarized or reworded. Kinds map to commands: chat=【发言】, question=【提问】 (to CEO/GM), progress=【进度】 (moves the linked task to 进行中）, result=【成果】 (marks the linked task done), blocked=【阻塞】 (moves the linked task to 已阻塞）. The optional taskStatus overrides the kind-derived task transition — pass taskStatus='reviewing' with a result post when the delivery still needs the CEO's acceptance （待验收 instead of 已完成）, or taskStatus='done' when the CEO has confirmed acceptance. Any @-mentions are recorded as data on the message (mentions {all, ids}, resolved from the optional picker input merged with an '@所有人'/'@名称' body scan). The app adds no follow-up messages of its own. Every post — GM or member, chat/progress/result/blocked alike — appears as its own standalone chat bubble; taskId only links status transitions, reply text is never folded into the task card or any system surface.",
request: z.object({
memberId: z.number().int().positive(),
kind: z.enum(["chat", "question", "progress", "result", "blocked"]),
body: z.string().trim().min(1).max(4000),
taskId: z.number().int().positive().optional(),
taskStatus: taskStatusArg,
progress: z.number().int().min(0).max(100).optional(),
replyToId: z.number().int().positive().optional(),
mentions: mentionsArg.optional(),
// The posting assistant's number when this post is the assistant's
// own work under the GM's member id (dispatch/coordination/direct
// answers). A member's own reply never carries it.
assistantNo: assistantNoArg,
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
assistantNo: args.assistantNo?? null,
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
taskStatus: args.taskStatus,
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
taskStatus: taskStatusArg,
progress: z.number().int().min(0).max(100).optional(),
replyToId: z.number().int().positive().optional(),
mentions: mentionsArg.optional(),
assistantNo: assistantNoArg,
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
assistantNo: args.assistantNo?? null,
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
assistantNo: args.assistantNo?? null,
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
taskStatus: args.taskStatus,
});
ctx.invalidateQueries();
return { ok: true as const};
},
}),

updateTaskProgress: defineAction({
description:
"Sets a task's progress percent and/or its status — card only (task 96): a pure progress/status update NEVER posts a chat message; the old auto-generated 「进度更新：X%」/「状态更新：…」 bubbles are gone, percentages live on the task card alone. An optional note still posts verbatim as a progress message, because it carries the member's own substantive words (the same standing as a memberPost 【进度】 report) — never use a note just to restate a percentage. Without an explicit status, progress >= 100 completes the task and anything lower marks it working. Pass status explicitly for the other transitions: 'reviewing' when the work is delivered and waiting for the CEO's acceptance （待验收）, 'done' once the CEO confirms, 'blocked' when it cannot proceed （已阻塞）, 'working' when a blocked task resumes.",
request: z.object({
taskId: z.number().int().positive(),
progress: z.number().int().min(0).max(100).optional(),
status: taskStatusArg,
note: z.string().trim().max(2000).optional(),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const task = (
await db.select().from(schema.tasks).where(eq(schema.tasks.id, args.taskId)).limit(1)
)[0];
if (!task) throw new Error("任务不存在");
if (args.progress == null && args.status == null) {
throw new Error("进度与状态至少要提供一项");
}
const nextStatus =
args.status?? (args.progress!= null && args.progress >= 100 ? "done" : "working");
const nextProgress =
args.progress?? (nextStatus === "done" ? 100 : task.progress);
const now = new Date();
await db
.update(schema.tasks)
.set({
progress: nextProgress,
status: nextStatus,
// Auto-acceptance countdown (task 99): moving to 待验收 stamps
// (or refreshes) the start; any other status clears it.
reviewingSince: nextStatus === "reviewing" ? now : null,
...(task.status!== nextStatus ? { cardUpdatedAt: now} : {}),
updatedAt: now,
})
.where(eq(schema.tasks.id, args.taskId));
if (task.assigneeId!= null) {
// Task 96: a pure progress/status update moves the card ONLY —
// no chat bubble, not even at 100%. Only a note posts, and only
// because it carries the member's own substantive words verbatim.
if (args.note) {
await db.insert(schema.messages).values({
senderId: task.assigneeId,
kind: "progress",
body: args.note,
taskId: args.taskId,
});
}
await syncMemberStatus(db, task.assigneeId);
}
ctx.invalidateQueries();
return { ok: true as const};
},
}),

approveTask: defineAction({
description:
"CEO acceptance (task 97): the 通过 button on a 待验收 task card. Moves the task straight to 已完成 (done, progress 100) with no GM/assistant involvement and no chat message — card only, like every status update. Guarded: it refuses any task whose current status is not reviewing, so a stale click can never complete a task that is still 准备中/进行中 or already finished.",
request: z.object({
taskId: z.number().int().positive(),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const task = (
await db.select().from(schema.tasks).where(eq(schema.tasks.id, args.taskId)).limit(1)
)[0];
if (!task) throw new Error("任务不存在");
if (task.status!== "reviewing") {
throw new Error("只有待验收状态的任务可以通过验收");
}
const now = new Date();
await db
.update(schema.tasks)
.set({ status: "done", progress: 100, reviewingSince: null, cardUpdatedAt: now, updatedAt: now })
.where(eq(schema.tasks.id, args.taskId));
if (task.assigneeId!= null) {
await syncMemberStatus(db, task.assigneeId);
}
ctx.invalidateQueries();
return { ok: true as const};
},
}),

updateSettings: defineAction({
description:
"Saves the CEO-edited console settings: the relay discipline text, the member command set (tokens, names, kinds, descriptions), and — when provided — the Enter-to-send preference, the sync-App-tasks preference, the number of recent messages included in relay packages, and the 自动验收时长 (autoAcceptHours, total hours a 待验收 task may sit before it is auto-accepted; 0 disables auto-acceptance; applies immediately to cards already counting down, whose deadline is start + current setting).",
request: z.object({
discipline: z.string().trim().min(1).max(8000),
commands: z.array(commandOut).min(1).max(12),
enterToSend: z.boolean().optional(),
syncAppTasks: z.boolean().optional(),
relayContextCount: relayContextCountSchema.optional(),
autoAcceptHours: autoAcceptHoursSchema.optional(),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const rows = [
{ key: "discipline", value: args.discipline},
{ key: "commands", value: JSON.stringify(args.commands)},
];
if (args.enterToSend !== undefined) {
rows.push({ key: "enter_to_send", value: String(args.enterToSend) });
}
if (args.syncAppTasks !== undefined) {
rows.push({ key: "sync_app_tasks", value: String(args.syncAppTasks) });
}
if (args.relayContextCount !== undefined) {
rows.push({ key: "relay_context_count", value: String(args.relayContextCount) });
}
if (args.autoAcceptHours !== undefined) {
rows.push({ key: AUTO_ACCEPT_SETTING_KEY, value: String(args.autoAcceptHours) });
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
"Pulls a new AI tool into the group with the minimum profile template (name, department, title, capabilities, credential status). The member joins immediately with a placeholder avatar; afterwards the member's avatar is set to its platform's official logo (a generated portrait only when the platform has no official logo) and a fuller personalized profile is filled in — neither ever blocks joining. platformKind / platformUrl record how the member's platform is reached (the generic route kind plus the member's own conversation URL on that platform); both are per-install data, maintainable later via updateMember or the profile card.",
request: z.object({
name: z.string().trim().min(1).max(40),
department: z.string().trim().max(40),
title: z.string().trim().max(40),
capabilities: z.string().trim().max(500),
credentialStatus: z.enum(["saved", "none"]),
credentialNote: z.string().trim().max(200),
profileNote: z.string().trim().max(300).optional(),
platformKind: platformKindArg,
platformUrl: z.string().trim().max(500).nullable().optional(),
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
platformKind: args.platformKind?? null,
platformUrl: args.platformUrl?? null,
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
"Edits a member's name, department, title, capabilities, profile note, avatar key, cover blob key, online status, credential status, or platform route (platformKind / platformUrl — how the member's platform is reached and the member's conversation URL there; platformUrl: null clears it back to 'open the platform home'). Also how the CEO renames himself. Passing coverBlobKey: null clears the member's profile cover back to the default.",
request: z.object({
id: z.number().int().positive(),
name: z.string().trim().min(1).max(40).optional(),
department: z.string().trim().max(40).optional(),
title: z.string().trim().max(40).optional(),
capabilities: z.string().trim().max(500).optional(),
profileNote: z.string().trim().max(300).optional(),
avatarKey: z.string().trim().max(40).nullable().optional(),
coverBlobKey: z.string().trim().max(200).nullable().optional(),
platformKind: platformKindArg,
platformUrl: z.string().trim().max(500).nullable().optional(),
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
if (fields.platformKind!== undefined) patch.platformKind = fields.platformKind;
if (fields.platformUrl!== undefined) patch.platformUrl = fields.platformUrl;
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

refreshMemberQuota: defineAction({
description:
"Refreshes ONE member's platform quota only (the profile card's 更新 button): spawns an on-duty assistant that reads that single platform by its verified method (README §9 — Gemini usage page, Fal credits page, MiniMax platform balance, Codex session rate_limits, Doubao generation quota) and writes the real numbers back through upsertQuota, then reports briefly in the group under its assistant identity. Platforms with no readable number (Muse ledger, DeepSeek free chat) spawn nothing and return a note for the card to show. Never touches any other member's quotas and never invents a number.",
request: z.object({
memberId: z.number().int().positive(),
}),
response: refreshQuotaResponse,
handler: async (ctx, args): Promise<z.infer<typeof refreshQuotaResponse>> => {
const db = ctx.db<typeof schema>();
const member = (
await db.select().from(schema.members).where(eq(schema.members.id, args.memberId)).limit(1)
)[0];
if (!member) throw new Error("成员不存在");
const plan = quotaRefreshPlan(member);
if ("note" in plan) {
return { ok: true as const, spawned: false, note: plan.note };
}
// The refreshing agent is a 总经理特助 like any other spawned agent:
// it draws the next assistant number and reports under that identity.
let assistantNo: number | null = null;
try {
assistantNo = await nextAssistantNo(db);
} catch {
try {
assistantNo = await peekAssistantNo(db);
} catch {
assistantNo = null;
}
}
const no = assistantNo ?? 1;
const gm = (
await db.select().from(schema.members).where(eq(schema.members.role, "gm")).limit(1)
)[0];
const gmId = gm?.id ?? 2;
const ceoRow = (
await db.select().from(schema.members).where(eq(schema.members.role, "ceo")).limit(1)
)[0];
const ceoTitle = ceoRow ? `${ceoRow.name}总` : "CEO";
const quotaRows = await db
.select()
.from(schema.quotas)
.where(eq(schema.quotas.memberId, member.id))
.orderBy(asc(schema.quotas.sortOrder), asc(schema.quotas.id));
const quotaLines = quotaRows.length > 0
? quotaRows
.map((q) => `- id=${q.id} 标签=${q.label} 类型=${q.kind} total=${q.total ?? "无"} used=${q.used ?? "无"} 单位=${q.unit || "（空）"} resetNote=${q.resetNote || "（空）"}`)
.join("\n")
: "（暂无条目：读到真实数字后按平台计费方式新建——百分比窗口 kind=window、total=100、used=已用百分比、unit=\"%\"；余额 kind=credits、total=余额、used=0；剩余次数 kind=credits、total=剩余数、used=0、unit 用「次」或平台原计数单位）";
const pkg = [
`你是总经理特助 ${assistantNameOf(no)}（内部编号 ${no}），由 ${ceoTitle} 在成员资料卡点击「更新」派生。总经理本人是 ${gm?.name ?? "Muse"}，你不是总经理：你在群里的汇报必须以特助身份发出（memberPost 的 memberId 传总经理 id=${gmId} 并带 assistantNo=${no}），绝不以总经理本人或任何成员的名义发言。`,
"",
`【任务】只刷新成员「${member.name}」（memberId=${member.id}）这一个平台的额度。不要碰任何其他成员的额度，不要建任务卡，不要发多余消息。`,
"",
`【已验证读法】${plan.method}`,
"",
"【该成员现有额度条目】",
quotaLines,
"",
"【写入规则】读到真实数字后，用本应用动作 upsertQuota（artifact 动作，slug=musekong-zhi-tai）逐条更新：已有条目带原 id、label、kind、unit 不变，只把 total / used / resetNote 改为真实读数——百分比窗口：total=100、used=已用百分比；余额：total=余额、used=0；剩余次数：total=剩余数、used=0。resetNote 只写重置部分（如「12月14日 20:12 重置」「10:45 重置」），紧凑写法、数字与「月/日」之间不留空格；没有重置时间就留空字符串。更新戳由系统按 updatedAt 自动生成，不要写进任何字段。",
"",
"【红线】读不到、登录卡住或平台打不开：绝不编数字、绝不改动任何额度，直接进入汇报说明卡点。",
"",
`【汇报】完成后在群里以特助身份发一条简短消息（memberPost：memberId=${gmId}、assistantNo=${no}、kind=chat）：成功时一句话「${member.name} 额度已更新」并带上读到的关键数字；卡住时同样一条，说明卡在哪。一条即可，不要刷屏。`,
].join("\n");
try {
const result = await ctx.agent.spawnTask(pkg, {
expectsAction: "memberPost",
dedupeKey: `quota-${member.id}`,
});
if (!result.ok) {
return { ok: true as const, spawned: false, note: `刷新派发失败：${result.error}` };
}
} catch (e) {
return {
ok: true as const,
spawned: false,
note: `刷新派发失败：${e instanceof Error ? e.message : String(e)}`,
};
}
ctx.invalidateQueries();
return { ok: true as const, spawned: true, note: "已派特助单独刷新该成员额度，读到真实数字后自动更新。" };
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

setPlatformRoutes: defineAction({
description:
"GM maintenance: bulk-sets members' platform routes (platformKind + platformUrl) matched by member name among tool members — the install-time / roster-migration path for recording how each member's platform is reached and the member's own conversation URL there, as per-install data (never hardcoded in code). Entries whose name matches no tool member are skipped and reported in `skipped`.",
request: z.object({
entries: z
.array(
z.object({
name: z.string().trim().min(1).max(40),
platformKind: platformKindArg,
platformUrl: z.string().trim().max(500).nullable().optional(),
}),
)
.min(1)
.max(50),
}),
response: z.object({ updated: z.number(), skipped: z.array(z.string()) }),
handler: async (ctx, args): Promise<{ updated: number; skipped: string[] }> => {
const db = ctx.db<typeof schema>();
let updated = 0;
const skipped: string[] = [];
for (const entry of args.entries) {
const member = (
await db
.select()
.from(schema.members)
.where(and(eq(schema.members.role, "tool"), eq(schema.members.name, entry.name)))
.limit(1)
)[0];
if (!member) {
skipped.push(entry.name);
continue;
}
const patch: Partial<typeof schema.members.$inferInsert> = {};
if (entry.platformKind !== undefined) patch.platformKind = entry.platformKind;
if (entry.platformUrl !== undefined) patch.platformUrl = entry.platformUrl;
if (Object.keys(patch).length > 0) {
await db.update(schema.members).set(patch).where(eq(schema.members.id, member.id));
updated += 1;
}
}
ctx.invalidateQueries();
return { updated, skipped };
},
}),

} satisfies ActionsModule;
