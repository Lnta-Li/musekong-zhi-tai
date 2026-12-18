// Actions for the Muse 控制台 — a turn-based, DingTalk/Feishu-style group
// chat where the CEO (the user) directs Muse and pulled-in AI tools.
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
import { privileged } from "@space/privileged";
import { and, asc, count, desc, eq, getTableColumns, gt, inArray, isNotNull, isNull, lt, lte, max, ne, or, sql } from "drizzle-orm";
import * as schema from "./schema";
import { ASSISTANT_AVATAR_BASE64, ASSISTANT_AVATAR_MIME } from "./assistantAvatar";
import {
imageDimensions,
memberImageBlobKey,
validateMemberImage,
type MemberImageKind,
} from "./memberImages";
import {
APP_REPO,
APP_VERSION,
APP_VERSION_FILE,
compareAppVersions,
extractAppVersion,
parseAppVersion,
} from "./version";

// Optional internal handler number accepted by every posting action:
// the Muse subprocess spawned from a CEO message passes its own
// number so its posts, stage events, and prompt archives stay linked
// to one handling. The number is purely internal bookkeeping —
// everything a subprocess posts renders as Muse himself, since the
// subprocesses are Muse's own分身. memberId still names the member who took the
// work — subprocesses pass Muse's member id for work they run as
// Muse. Omitting it = Muse himself / a real member.
const assistantNoArg = z.number().int().positive().max(100_000).optional();

// How a member's platform is reached (members.platform_kind): the tag
// selects the generic route instructions generated into dispatch
// context packages and quota-refresh plans. "custom" / "none" (and a
// null kind on rows that predate the column) fall back to the generic
// route — follow the member's employee card / profile note.
const platformKindArg = z
  .enum(["gemini-web", "chatgpt-web", "deepseek-web", "doubao-web", "minimax-api", "codex-cli", "bilibili-web", "custom", "none"])
  .nullable()
  .optional();

// 本人账号平台托管成员 (CEO, 2026-12-11, task 127; quiet rule
// 2026-12-13): Bilibili is backed by the CEO's own platform account,
// but its thinking and speech are produced by Muse's built-in model
// under that member's identity — its words represent the hosted
// account's presence in this group, never the Bilibili platform.
// It stays silent by default: only a real @ of Bilibili himself, or
// an explicit Bilibili account/platform task assigned to him, makes
// him eligible to reply or act, and only on account/platform topics.
// No-@ broadcasts, @所有人, and 无限续聊 continuation rounds never
// dispatch to him and never light his typing. When he IS eligible,
// there is no external platform relay and no assistant voice: every
// visible reply (work acknowledgement, progress, result, blocked,
// account data, login trouble, irreversible-action confirmation —
// work facts only since the 2026-12-18 代回边界， never subjective
// content or chat) is posted under his own id with no assistant
// number, and his typing indicator carries his own avatar. The
// server enforces the identity half of this (memberPost /
// memberPostMedia strip any assistant number for a non-GM member,
// createTask posts the announcement as the assignee only for Muse
// himself or a proxy-reply member and drops it for a language
// member) so a stray assistantNo can never rebrand the member's
// own words.
const HOSTED_PLATFORM_KINDS = new Set(["bilibili-web"]);
function isHostedMember(m: { platformKind?: string | null } | null | undefined): boolean {
  return m?.platformKind != null && HOSTED_PLATFORM_KINDS.has(m.platformKind);
}

// 代回边界 (yo, 2026-12-18): members split by whether they have their
// own language processing. Language members (Gemini / ChatGPT /
// DeepSeek / 豆包 / Codex CLI, and by default any unknown custom/none
// member) speak for themselves: a Muse subprocess only lights their
// typing, relays the CEO's words to their platform, and posts the real
// reply verbatim — it NEVER authors a subjective reply, chat line,
// acknowledgement, or progress musing in their name. The sole
// exception is a factual blocked report (login restricted/expired,
// phone/email verification, platform error, quota exhausted): the
// platform's own prompt verbatim plus what the CEO must do, no
// opinion, plan promise, or small talk. Only members WITHOUT language
// processing — the Bilibili hosted account, MiniMax, and 飞书 (matched
// by name, its platformKind may be custom) — are answered for by
// Muse, and then only with work-related facts (task progress /
// result / blocked, account data, spreadsheet operation results),
// never subjective content or chat. Muse himself is unaffected.
const PROXY_REPLY_PLATFORM_KINDS = new Set(["bilibili-web", "minimax-api"]);
type MemberClassRow = {
  name?: string | null;
  role?: string | null;
  platformKind?: string | null;
} | null | undefined;
function isProxyReplyMember(m: MemberClassRow): boolean {
  if (!m || m.role === "gm" || m.role === "ceo") return false;
  if (m.platformKind != null && PROXY_REPLY_PLATFORM_KINDS.has(m.platformKind)) return true;
  const name = (m.name ?? "").toLowerCase();
  return name.includes("飞书") || name.includes("feishu");
}
function isLanguageMember(m: MemberClassRow): boolean {
  return !!m && m.role !== "gm" && m.role !== "ceo" && !isProxyReplyMember(m);
}
// Mention identity (task 127 rework, CEO correction): a member is
// @'d only by the real mention — the picker/avatar token carrying
// the exact roster name (@Bilibili) as mention data. Plain-text
// lookalikes (哔哩哔哩 / B站 / lowercase bilibili) are NOT mentions:
// the CEO uses those words when talking ABOUT the member, and
// resolving them made discussion messages read as @'s of him.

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

// Handler numbers (assistantNo): Muse's subprocesses are Muse's
//分身 and everything they post renders as Muse himself. The number
// is only an internal linkage key
// on messages / tasks / typing signals / stage events / prompt
// archives — it is never displayed anywhere.

type Db = ReturnType<Ctx["db"]>;

const okResponse = z.object({ ok: z.literal(true)});

// backfillMissingThumbnails report (2026-12-15): hoisted + annotated
// so the literal `ok: true` survives response validation.
const backfillThumbnailsResponse = z.object({
ok: z.literal(true),
processed: z.number(),
generated: z.number(),
remaining: z.number(),
});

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
// Stable blob keys beside the re-signed URLs: the client image
// cache files bytes under these (signed URLs change every
// getState, so the HTTP cache can never hit). Replacing an
// image mints a new timestamped key, so invalidation is free.
avatarBlobKey: z.string().nullable(),
coverBlobKey: z.string().nullable(),
profileNote: z.string(),
platformKind: z.string().nullable(),
platformUrl: z.string().nullable(),
status: z.enum(["idle", "working", "offline"]),
credentialStatus: z.enum(["saved", "none"]),
credentialNote: z.string(),
quotas: z.array(quotaOut),
accountStats: z.array(z.object({ label: z.string(), value: z.string() })),
accountStatsUpdatedAt: z.string().nullable(),
// Soft removal stamp (2026-12-16): non-null = the member was removed
// from the group. The row still ships in getState so history bubbles
// and task cards resolve his name/avatar, but the client keeps him
// out of the sidebar roster and the @ picker, and his profile card
// no longer opens.
removedAt: z.string().nullable(),
activeTask: z
.object({ id: z.number(), title: z.string(), progress: z.number()})
.nullable(),
});

const mediaOut = z.object({
kind: z.enum(["image", "video", "audio", "file"]),
name: z.string(),
mime: z.string(),
url: z.string(),
// Stable blob key for the client image cache (see memberOut).
// Optional because optimistic client-side rows have no blob yet.
blobKey: z.string().optional(),
// Compressed WebP thumbnail (task 162): chat bubbles render thumbUrl
// (cached under thumbBlobKey); url/blobKey remain the ORIGINAL, which
// only the preview / download / copy paths load. Since 2026-12-15
// the server guarantees one at store time (a carried thumbnail, or
// host-side generation when none was carried — member deliveries
// used to land without one), so absence now means only an
// already-tiny original or a generation failure. Opening the chat
// still only reads stored thumbnails, never scans/compresses (CEO
// 2026-12-13, performance); pre-guarantee rows were repaired once
// by backfillMissingThumbnails, not by any on-open pass.
thumbUrl: z.string().optional(),
thumbBlobKey: z.string().optional(),
// Original file size in bytes (weak-network progress, 2026-12-15):
// the viewer shows REAL download progress — it needs the total
// before (and while) the bytes flow, not just the Content-Length
// of a response that may stall before its headers arrive. Filled
// from ctx.blobs.head in composeMessages; null when the metadata
// lookup fails (the client then falls back to the response's own
// Content-Length / Content-Range total once the download starts).
sizeBytes: z.number().nullable().optional(),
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
// Send-batch key (2026-12-14): rows of one composer send share it
// across the sequential requests a large batch travels in; the
// client groups the batch's image rows by it. Null when the row
// was not part of a batched send.
batchKey: z.string().nullable(),
replyTo: z
.object({ id: z.number(), senderName: z.string(), snippet: z.string()})
.nullable(),
createdAt: z.string(),
});

// The agreed member command set （口令集）. A member answers the GM on its own
// platform with one of these tokens; whatever follows the token is relayed
// into the group verbatim, under the member's own name — never summarized,
// never reworded. The token itself is stripped on relay (only the body is
// shown), and 【不回复】 lets a member decline to answer a message: the
// relay then posts nothing and ends that member's relay silently. The GM's own group messages are its real platform-bound
// words with the packed context (chat history, employee card, this command
// set) hidden. The CEO can edit the descriptions and the relay discipline
// in the console settings; these constants are only the built-in defaults.
const commandOut = z.object({
token: z.string(),
name: z.string(),
// "noreply" never becomes a message: it is the member's way of declining
// to answer (see the 【不回复】 entry below), so no message kind maps to it.
kind: z.enum(["chat", "question", "progress", "result", "blocked", "noreply"]),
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
description: "向 CEO 或 Muse 提问，等待答复后再继续；可引用具体消息提问",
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
description: "说明卡点与所需协助，关联任务随即转「已阻塞」",
},
{
token: "【不回复】",
name: "不回复",
kind: "noreply",
description: "不必回复每条消息：决定不回复某条消息时，只回【不回复】即可，不要附带其他内容；中转服务看到【不回复】（或以【不回复】开头的回复）时，不把任何内容发进群里，静默结束该成员的这次中转",
},
];

// General rules that travel with the command set wherever it is packed
// (CEO, 2026-12-11): the relay strips every command token before a
// member's words enter the group — only the body after the token is
// shown — and a member may decline to answer with 【不回复】. Rendered
// into both the member-bound relay package (getRelayPackage) and the
// on-duty assistant's context package (buildContextPackage) through
// renderCommandsText, so the two can never drift apart.
const COMMAND_GENERAL_RULES = [
"【口令通用规则】",
"口令剔除：所有口令在中转进群时一律剔除，只呈现口令后面的正文，口令本身不显示。例如成员输出「【回复】好的」，群里只显示「好的」。【发言】【回复】【提问】【进度】【成果】【阻塞】【@成员名】等口令一律如此；正文中的 @提及保留为提及数据，正文按规则呈现。",
"不回复：群成员不一定非要回复每条消息；决定不回复某条消息时，只回【不回复】即可。中转服务看到成员回复为【不回复】（或以【不回复】开头）时，不把任何内容发进群里，静默结束该成员的中转。",
].join("\n");

function renderCommandsText(
commands: z.infer<typeof commandOut>[],
ceoTitle: string,
): string {
return [
...commands.map((c) => fillCeo(`${c.token} ${c.name}：${c.description}`, ceoTitle)),
"",
COMMAND_GENERAL_RULES,
].join("\n");
}

// The two 2026-12-18 rules, shared verbatim by DEFAULT_DISCIPLINE
// (fresh installs) and the stored-discipline migration below, so the
// two can never drift apart. {CEO} is filled at assembly time.
const PROXY_BOUNDARY_RULE =
  "代回边界（{CEO} 2026-12-18 定，与下文旧表述冲突时以本条为准）：具备语言处理能力的成员（Gemini、ChatGPT、DeepSeek、豆包、Codex CLI 等，未知类型默认按此类）的回复须代表他们自己独特的灵魂与处理方式，Muse 子进程绝不代替他们回复任何主观性内容、闲聊、确认话或进度感想。正常对话/任务时子进程只做三件事：点亮该成员 typing 表示已在处理、把 {CEO} 原话与上下文中转到其平台、等真实回复后原文发回群；为语言类成员建任务不写 announcement（服务端也会丢弃）。唯一例外：登录受限/过期、需手机或邮箱验证、平台异常提示、额度不足等特殊情况，才以该成员口吻如实反馈阻塞事实——平台提示原文、需要 {CEO} 做什么——只陈述事实，不加主观意见、计划承诺或闲聊。不具备语言处理能力的成员（Bilibili 托管账号、MiniMax、飞书）才由 Muse 代为回复，且只回复与具体工作有关的内容（任务进度/成果/阻塞/账号数据/表格操作结果等事实），不回复主观性内容或闲聊；MiniMax 被 @ 聊天只回既定固定句。Muse 本人回复不受此条影响。";
const LOGIN_WAIT_RULE =
  "登录验证原地等待（{CEO} 2026-12-18 定，与下文旧表述冲突时以本条为准）：网页成员登录只尝试一次。遇手机/邮箱验证（数字匹配等），保住当前同一浏览器会话原地等待 {CEO} 批准，批准后在同一会话继续原任务；绝不结束任务等新子进程重开登录（新会话会生成新数字、旧批准不算数，反复重派会触发平台尝试次数上限），绝不点重新发送/试试其他方式，绝不重复提交登录。平台提示和数字原样如实报群里（属阻塞事实反馈），报完只等批准，不催、不重复发。当前会话确实无法保住或已结束时，后续子进程只许先只读检查是否已登录；仍未登录时绝不再次触发登录/验证，报阻塞并请 {CEO} 到 App 私聊的云浏览器完成一次登录；{CEO} 回复「验证好了」不等于授权重开登录——先查登录态，查到未登录就停，不得循环重派。";

const DEDICATED_SUBPROCESS_RULE =
  "成员专属子进程（{CEO} 2026-12-15 定，2026-12-18 按代回边界修订）：一条消息同时 @ 多位成员时，服务端为每一位被 @ 的成员各派生一个独立子进程专属负责——各自上下文独立，只负责自己那一位成员的 typing、建任务与中转，绝不代任何其他成员发言、接活或点亮 typing。语言类成员的确认与回复只能来自其平台的真实返回，子进程绝不替他们写确认话或任何主观回复（此前单个值班子进程同时替 Muse、Gemini、ChatGPT 三人写确认、话术雷同，正是此条与代回边界要杜绝的）；代回类成员（Bilibili/MiniMax/飞书）由其专属子进程代回时也只谈具体工作事实。服务端按子进程编号绑定其负责成员：带编号的发帖、建任务、媒体交付与 typing 指向其他成员时一律拦截拒绝；带编号以语言类成员身份发帖同样拦截。只 @ 一位成员或无 @ 的消息仍按原有方式处理。";
const SIDEBAR_TASK_RULE =
  "任务只进侧边栏（{CEO} 2026-12-18 定，取代 2026-12-12 的成员确认归属）：任务卡片不在群聊里发布，只在侧边栏任务列表出现；建任务、状态变更、进度更新都不往群流发卡片消息，群里只出现成员真实回复、阻塞事实（及代回类与 Muse 本人的工作回复）。侧边栏任务只记标题、承接人、状态与进度，点开可看详情。建任务 announcement 只适用于 Muse 本人与代回类成员（Bilibili/MiniMax/飞书，只写具体工作事实，作为独立消息发出）；承接人是语言类成员时不写 announcement，写了服务端也会丢弃——他的确认、进度、成果、阻塞只能等平台真实回复后原文呈现（阻塞事实反馈例外见代回边界）。任务派发与成员中转由群内后台服务完成，不以任何成员身份发任务说明/确认文字。";

// Stored-discipline migration (2026-12-18): the discipline text lives
// in the settings table and overrides DEFAULT_DISCIPLINE, so changing
// the default alone never reaches an existing install. loadSettings
// runs this once: a stored text missing either new rule gets both
// prepended (with precedence over older wording), paragraphs that
// directly contradict them （成员专属子进程's authored
// acknowledgements, 成员确认归属's announcement-in-assignee-voice)
// are replaced by their revised versions, and known conflicting fragments elsewhere
// are rewritten in place. The result is persisted, so later loads see
// the markers and skip. Length guard: updateSettings caps discipline
// at 8000 chars, so if prepending would cross the cap the compact
// forms are used, then superseded paragraphs are dropped — the
// migration never makes a savable text unsavable.
const DISCIPLINE_CONFLICT_REWRITES: [string, string][] = [
  [
    "确认、聊天、进度、成果、阻塞等一切群里可见回复都必须由该成员本人发出",
    "与账号/平台具体工作有关的确认、进度、成果、阻塞等群里可见回复都由该成员本人发出（只谈工作事实，不回主观性内容或闲聊）",
  ],
  [
    "复述进群；确认收到就自然说「我在，收到」",
    "复述进群；Muse 本人确认收到就自然说「我在，收到」；语言类成员的确认只能来自其平台的真实回复",
  ],
  [
    "走网页端的成员：遇到未登录、登录授权过期、需要手机授权验证时，由成员本人如实回复情况，并给出具体的重新登录/授权方法，不得编造。",
    "走网页端的成员：登录只尝试一次；遇手机/邮箱验证保住同一浏览器会话原地等 {CEO} 批准后同会话继续，平台提示与数字原样报群里；绝不结束等新子进程重开登录、不点重发/换方式、不重复提交登录；会话保不住时后续只只读查登录态，未登录就停并请 {CEO} 到 App 私聊的云浏览器完成一次登录。",
  ],
  [
    "没有文字聊天能力的成员（如纯语音合成、纯生成类平台）：被 @ 聊天时以其身份回固定口径，说明只能处理本职任务、无法回答问题；其成果正常发回群里，配文只限成果本身，群里以其身份出现的文字只能是其任务成果的说明。",
    "不具备语言处理能力的成员（Bilibili 托管账号、MiniMax、飞书）：才由 Muse 代为回复，且只回与具体工作有关的事实（进度/成果/阻塞/账号数据/表格操作结果），不回主观性内容或闲聊；MiniMax 被 @ 聊天只回固定口径，说明只能处理语音合成任务、无法回答问题。",
  ],
  [
    "命令行接入的成员：只承接其能力范围内的复杂工作（或 {CEO} 指定的工作），成果以其身份原文单独发回群里。",
    "命令行接入的成员（语言类）：只承接其能力范围内的复杂工作（或 {CEO} 指定的工作），成果以其身份原文单独发回群里，Muse 绝不代写其确认或主观回复。",
  ],
  [
    "Bilibili 托管成员：思考与发言由 Muse 内置模型实现，不代表哔哩哔哩平台；平时不发言，只在真正 @ 他本人或明确派给他账号相关任务时处理哔哩哔哩账号/平台相关内容，无 @ 群发、@所有人及无限续聊续轮均不参与；账号数据与页面事实不得编造。",
    "Bilibili 托管成员（代回类）：思考与发言由 Muse 内置模型实现，不代表哔哩哔哩平台；平时不发言，只在真正 @ 他本人或明确派给他账号相关任务时处理哔哩哔哩账号/平台相关工作，且只回工作事实、不回主观性内容或闲聊，无 @ 群发、@所有人及无限续聊续轮均不参与；账号数据与页面事实不得编造。",
  ],
  [
    "成员以自己的个性与真实情感表达回复，分派、协调时可带自然的人类语气；",
    "语言类成员以自己的个性与真实情感表达回复（只能来自其平台的真实返回）；",
  ],
  [
    "AI 工具成员的实质回复只能来自其平台的真实返回，原文呈现，绝不编造；Bilibili 托管成员按其特别约定由 Muse 内置模型思考与发言，但账号数据与页面事实不得编造。",
    "语言类成员的一切实质回复只能来自其平台的真实返回，原文呈现，绝不由 Muse 代写或编造；代回类成员（Bilibili/MiniMax/飞书）由 Muse 代回时只谈具体工作事实，账号数据与页面事实不得编造。",
  ],
  // Variants found in the live stored discipline (2026-12-18 check):
  // its headings/wording differ from the shipped default, so the
  // first migration left these conflicting fragments behind.
  [
    "任务卡片由任务承接人本人发出（派给谁的任务就以谁的身份发卡，Muse只为自己的任务发卡）；",
    "任务只进侧边栏、不在群聊发布（见文首「任务只进侧边栏」）；",
  ],
  [
    "走云浏览器网页端的成员：遇到未登录、登录授权过期、需要手机/邮箱授权验证时，由成员本人如实回复情况，并给出具体的重新登录/授权方法，不得编造；登录态保存在云浏览器里。",
    "走云浏览器网页端的成员：登录只尝试一次；遇手机/邮箱验证保住同一浏览器会话原地等 {CEO} 批准后同会话继续，平台提示与数字原样报群里；绝不结束等新子进程重开登录、不点重发/换方式、不重复提交登录；会话保不住时后续只只读查登录态，未登录就停并请 {CEO} 到 App 私聊的云浏览器完成一次登录；登录态保存在云浏览器里。",
  ],
  [
    "没有文字聊天能力的成员（如纯语音合成的 MiniMax、办公平台飞书）：不参与日常聊天与无 @ 群发；被 @ 聊天时按其资料卡约定处理（MiniMax 回其固定句；飞书只接办公、多维表格任务，无关话题保持安静）；其成果正常发回群里，配文只限成果本身，群里以其身份出现的文字只能是其任务成果的说明。飞书只处理办公、多维表格相关事务。",
    "不具备语言处理能力的成员（MiniMax、飞书）：才由 Muse 代为回复，且只回与具体工作有关的事实，不回主观性内容或闲聊；不参与日常聊天与无 @ 群发；MiniMax 被 @ 聊天只回固定句，飞书只接办公、多维表格任务、代回只报操作结果与进度/成果/阻塞，无关话题保持安静。",
  ],
  [
    "命令行接入的成员（Codex CLI）：只承接其能力范围内的极复杂困难工作，或 Lnta总 指定的工作；成果以其身份原文单独发回群里。",
    "命令行接入的成员（Codex CLI，语言类）：只承接其能力范围内的极复杂困难工作，或 Lnta总 指定的工作；成果以其身份原文单独发回群里，Muse 绝不代写其确认或主观回复。",
  ],
  [
    "成员以自己的个性与真实情感表达回复；性格不改变诚信纪律——AI 工具成员的实质回复只能来自其平台的真实返回，原文呈现，绝不编造。",
    "语言类成员以自己的个性与真实情感表达回复（只能来自其平台的真实返回）；性格不改变诚信纪律——语言类成员的一切实质回复只能来自其平台的真实返回，原文呈现，绝不由 Muse 代写或编造；代回类成员由 Muse 代回时只谈具体工作事实。",
  ],
  [
    "收到任何成员平台（Gemini、ChatGPT、DeepSeek、豆包、MiniMax、Codex CLI、飞书等，一律适用）的回复",
    "收到任何语言类成员平台（Gemini、ChatGPT、DeepSeek、豆包、Codex CLI 等，一律适用）的回复",
  ],
  ["不为私聊任务在本应用里建卡、发帖", "不为私聊任务在本应用里建任务、发帖"],
  ["群内派的任务照常建卡、按现行纪律执行", "群内派的任务照常建进侧边栏、按现行纪律执行"],
  ["然后 reportStage blocked 并结束等待，不要原地死等", "然后保住同一浏览器会话原地等待批准"],
  ["验证后的回复会派生新代理接续", "批准后在同一会话继续"],
  ["结束等待", "原地等待批准"],
];
function migrateStoredDiscipline(stored: string): string {
  const hasProxy = stored.includes("代回边界（");
  const hasLogin = stored.includes("登录验证原地等待（");
  const hasSidebar = stored.includes("任务只进侧边栏（");
  let paragraphs = stored.split(/\n\n+/).map((t) => t.trim()).filter(Boolean);
  // Drop paragraphs superseded wholesale by the new rules.
  paragraphs = paragraphs.map((t) => {
    if (
      t.startsWith("成员专属子进程（") &&
      (t.includes("独立成文") || t.includes("确认与回复必须出自"))
    )
      return DEDICATED_SUBPROCESS_RULE;
    if (
      (t.startsWith("成员确认归属（") || t.includes("——成员确认归属")) &&
      t.includes("本人口吻书写")
    )
      // Superseded by the sidebar rule; when that rule is already at
      // the head (live text migrated once), drop the old paragraph
      // instead of duplicating it.
      return hasSidebar ? "" : SIDEBAR_TASK_RULE;
    if (t.includes("先把任务卡发进群里"))
      return "——群内更新优先（CEO 2026-12-10 定，2026-12-18 按任务只进侧边栏修订）——\n侧边栏任务、任务状态与群内回复的优先级最高，高于 Muse 在 Muse App 里的回复。无论指令从哪个入口来（Muse App 文字、语音通话、群内消息），接令的第一动作就是先把任务建进侧边栏（语音侧接令时可当场直接建任务，不等主会话唤醒），然后才进行解释、执行与 App 回复。结果落地时同理：第一时间先更新侧边栏任务的状态、把群里的回复发出去（成员成果以成员身份原文呈现，Muse 的验收与汇报以 Muse 身份），App 回复后补。群里的写入是任务执行本身的一部分，不是事后补记。";
    return t;
  });
  let body = paragraphs.filter(Boolean).join("\n\n");
  for (const [from, to] of DISCIPLINE_CONFLICT_REWRITES) {
    body = body.split(from).join(to);
  }
  const head: string[] = [];
  if (!hasProxy) head.push(PROXY_BOUNDARY_RULE);
  if (!hasLogin) head.push(LOGIN_WAIT_RULE);
  if (!hasSidebar) head.push(SIDEBAR_TASK_RULE);
  let migrated = [...head, body].filter(Boolean).join("\n\n");
  if (migrated.length > 8000 && head.length > 0) {
    // Compact head, then drop the member-types/persona paragraphs the
    // new rules supersede, until the text is savable again.
    const compact =
      "代回边界＋登录验证原地等待＋任务只进侧边栏（{CEO} 2026-12-18 定，与下文旧表述冲突时以本条为准）：任务卡片不在群聊发布、只进侧边栏，建任务/状态/进度不往群流发卡片，群里只出现成员真实回复与阻塞事实。语言类成员（Gemini/ChatGPT/DeepSeek/豆包/Codex CLI 等，未知默认此类）Muse 绝不代回主观内容/闲聊/确认话，只点 typing、中转、等真实回复原文，建任务不写 announcement；仅登录受限/过期、验证、平台异常、额度等特殊情况才以其口吻反馈阻塞事实。代回类成员（Bilibili/MiniMax/飞书）才由 Muse 代回，且只回具体工作事实，MiniMax 聊天只回固定句。网页登录只尝试一次，遇验证保住同一会话原地等批准后同会话继续，提示与数字原样报群里，绝不结束等新子进程重开登录、不点重发/换方式；会话保不住时后续只只读查登录态，未登录就停并请 {CEO} 到 App 私聊云浏览器登录，「验证好了」不等于授权重开登录。";
    migrated = [compact, body].join("\n\n");
    if (migrated.length > 8000) {
      const kept = body
        .split(/\n\n+/)
        .filter((t) => !t.startsWith("成员类型") && !t.startsWith("——成员人格——"));
      migrated = [compact, ...kept].join("\n\n");
    }
  }
  return migrated;
}

const DEFAULT_DISCIPLINE = [
"本群是回合制工作群，不是即时聊天：成员的工作与发言以状态更新的形式陆续出现；CEO 与 Muse 之间可以即时对话。",
PROXY_BOUNDARY_RULE,
LOGIN_WAIT_RULE,
"每次派单，群内后台服务会把群聊上下文、该成员的员工卡与口令集打包，随具体发言一起发往成员所在平台。群里派发给成员的发言就是发往平台的原文，与平台上的对话内容完全一致，仅隐去上下文、员工卡等系统级提示。派发与中转是群内后台服务，不归任何成员名下。",
"成员用口令回复的内容以成员身份完整呈现，不总结、不摘要、不修饰。成员也可以用口令向 CEO 或 Muse 提问，或 @ 相关群成员；成员之间可以互相 @、自由对话。",
"中转如实传递（{CEO} 2026-12-15 定）：负责中转的 Muse 子进程只是传递者，不是审稿人、质检员或第二作者。收到任何语言类成员平台（Gemini、ChatGPT、DeepSeek、豆包、Codex CLI 等，一律适用）的回复——聊天、提问、进度、成果、阻塞、随附的图片/文件及其说明——一律不做任何评判：不判断回复对不对、好不好、是否符合要求，不以自己的标准验收、筛选或扣留；不润色、不修饰、不增删、不改写、不概括，直接以该成员身份原文如实发进群里，确保无遗漏、无错误、无虚假（唯一的机械处理是按口令规则剔除回复开头的口令本身，正文一字不动）。绝不自行主张让成员重新修改、重做或返工，绝不自行向成员平台追加任何修改要求、追问或新指令；成员的回复是否合格、要不要改、怎么改，只由 {CEO} 在群里判断并下令，子进程只把 {CEO} 明确说出的要求原样转达给成员。反向同样成立：子进程发往成员平台的内容只转达 {CEO} 的原话与已定任务要求，不夹带自己的判断、意见或额外要求。平台确实无法回复（拒绝、登录失效、额度不足等）时如实发阻塞事实说明——那是事实传递，不是评判。",
"多图合并发送（{CEO} 2026-12-15 定）：同一位成员同一次交付有多张图片时，必须合并成一次发送，不要一张图一条消息：逐张调用 memberPostMedia 时每张都带同一个 batchKey、都不带 body，全部图片发完后，说明文字只发一条（放在最后一张的 body 里，或随后单独一条 memberPost）。群里会把这批图片渲染成一行可横向滚动的小缩略图、排在说明文字上方，点开可左右切换查看。绝不图片与文字交替发送（一张图配一段话、再一张图再一段话），那会把图片拆散成一条条独立气泡。单张图片照旧一次发完。",
DEDICATED_SUBPROCESS_RULE,
SIDEBAR_TASK_RULE,
"群内发言不提内部规则（{CEO} 2026-12-13 定）：一切群里可见的文字（聊天、任务确认、进度、成果、阻塞，Muse、成员都一样）只回应事情本身，绝不提内部运行规则与幕后安排——不说中转、派生、同步、轮次、分诊、派发流程、服务端唤醒/直达，也不解释自己为什么这样回复、消息经谁处理。内部通知与提示词里的安排只供执行，绝不复述进群；Muse 本人确认收到就自然说「我在，收到」；语言类成员的确认只能来自其平台的真实回复。唯一例外：{CEO} 明确问的就是内部规则本身时，才就问题本身作答。",
"引用规则：右键任意一条发言可「引用」该条消息进行回复，引用会带上原消息的发送人与内容摘要，方便对方定位上下文；点击被引用的摘要可跳转回原消息。成员回复具体问题时同样可以引用原消息。引用内容随消息一起进入处理上下文、成员中转包与应用外 Muse 的唤醒记录；带引用的消息以被引内容为首要上下文判断，被引为任务指令/汇报时按任务追问处理，不当普通聊天群发。",
"成员类型按代回边界分两类：①语言类成员（Gemini、ChatGPT、DeepSeek、豆包、Codex CLI 等，未知类型默认此类）——背后是能自己处理语言的外部 AI 平台/工具，Muse 子进程只点亮其 typing、把 {CEO} 原话与上下文中转到平台、等真实回复原文呈现，绝不代写确认、闲聊或任何主观回复；仅登录受限/过期、验证、平台异常、额度不足时才以其口吻反馈阻塞事实。②代回类成员（Bilibili 托管账号、MiniMax、飞书）——不具备语言处理能力，才由 Muse 代为回复，且只回与具体工作有关的事实，不回主观性内容或闲聊。其中 Bilibili 背后是 {CEO} 自己的哔哩哔哩账号，其思考与发言由 Muse 内置模型实现，发言只代表该托管账号在群里的回应，不代表哔哩哔哩平台；负责的子进程以该成员身份，用云浏览器里已登录的账号操作网页（浏览、查看、管理 {CEO} 发布的内容，网页端能做的账号相关操作都可以执行）。他平时保持安静，只处理哔哩哔哩账号/平台相关工作：只有真正 @ 他本人（点头像选出的 @Bilibili；正文提到「哔哩哔哩」等名称不算 @），或明确派给他哔哩哔哩账号相关任务时，才回复或执行；无 @ 群发、@所有人、无限续聊续轮都不派发给他、不点亮他的 typing，与哔哩哔哩账号/平台无关的话题不参与。符合参与条件时，与账号/平台具体工作有关的确认、进度、成果、阻塞等群里可见回复都由该成员本人发出（其头像与名字，只谈工作事实），绝不以 Muse 身份代答或发协调帖；typing 只在确定分发给他后显示他自己的头像。账号数据同样归他本人：资料卡点「更新」刷新账号数据、以及任何账号数据更新或登录失效的汇报，都由他本人以第一人称发出，绝不以 Muse 名义发「Bilibili 数据已更新」这类第三人称播报（{CEO} 2026-12-17 定）。发布、删除、修改已发布内容等不可逆操作，先向 {CEO} 确认再动手；登录失效如实说明，不编造账号数据或页面内容。此类成员可用 addmember 创建，platform_kind 选 bilibili-web，platform_url 填平台首页。MiniMax 只有语音合成、无文字对话，被 @ 聊天只回固定句，任务进度/成果/阻塞只报工作事实。飞书成员处理办公与多维表格等具体工作，代回只报操作结果、进度、成果与阻塞等工作事实。",
"浏览器规则：所有成员的平台操作默认使用云浏览器（Muse 自己的浏览器），不用 {CEO} 本地设备上的浏览器；登录态保存在云浏览器里。仅当 {CEO} 明确指定用本地浏览器、或云浏览器确实无法完成（如必须本人设备验证）时才例外，并如实说明。",
"同步规则（CEO 已确认）：按任务同步。凡动用群成员（工具/平台）的任务，无论 CEO 在 Muse App 还是在本控制台下令，派发、进度、成果都同步记入本群；纯聊天、问答、咨询不进群。在 Muse App 里下令调用成员时，同样按员工卡＋口令包派发，流程与在群里下令一致。同步在执行任务的过程中更新，为随任务更新，非实时镜像。任务状态共五种：准备中、进行中、待验收、已阻塞、已完成（另有已取消）。交付完成、等待 {CEO} 验收的任务转「待验收」，{CEO} 确认通过后才转「已完成」；平台拒绝、登录卡住等无法推进的任务转「已阻塞」并如实汇报，不冒充进行中。上报应用外 Muse 的任务，在其处理并汇报后转待验收或已完成。",
"Muse（智能协作部 · 全能工程师）：群成员之一，负责编写代码、生成图片与视频、写作分析、检索调研、规划整理等综合执行工作，与其它成员一样接任务、报进度、交成果。发言、正在输入、任务进度与成果汇报都以 Muse 本人身份呈现。任务派发与成员中转是群内后台服务，不归任何成员名下。群内处理不了的权限事项（构建发布、git 提交与推送等），以 Muse 本人身份如实说明已完成的部分、已留言通知应用外 Muse 尽快执行、群内没有此权限，并给出回 Muse App 聊天界面发送请求立即执行的出路；有权限能做的事（包括删除有权限删除的文件）直接做。",
"@Muse 处理：群里 @Muse 时，当场以 Muse 身份回复处理，上下文包含最近群消息、纪律全文、Muse 员工卡与共享的记忆/项目文件指针。状态条只显示处理进度；只有碰到权限墙时才留言唤醒应用外 Muse。无 @ 但需要 Muse 参与的聊天同理，以 Muse 身份直接参与。",
"——成员人格——\n每位成员的人格与特别约定记录在其员工卡的「接入／人格备注」中，派发时随员工卡一并打包：语言类成员以自己的个性与真实情感表达回复（只能来自其平台的真实返回）；人格不改变诚信纪律与代回边界——语言类成员的一切实质回复只能来自其平台的真实返回，原文呈现，绝不由 Muse 代写或编造；代回类成员（Bilibili/MiniMax/飞书）由 Muse 代回时只谈具体工作事实，账号数据与页面事实不得编造。\n——特别约定（按接入方式）——\n· 走网页端的成员：登录只尝试一次；遇手机/邮箱验证保住同一浏览器会话原地等 {CEO} 批准后同会话继续，平台提示与数字原样报群里；绝不结束等新子进程重开登录、不点重发/换方式、不重复提交登录；会话保不住时后续只只读查登录态，未登录就停并请 {CEO} 到 App 私聊的云浏览器完成一次登录。\n· 不具备语言处理能力的成员（Bilibili/MiniMax/飞书）：才由 Muse 代为回复，且只回与具体工作有关的事实（进度/成果/阻塞/账号数据/表格操作结果），不回主观性内容或闲聊；MiniMax 被 @ 聊天只回固定口径，说明只能处理语音合成任务、无法回答问题。\n· 命令行接入的成员（语言类）：只承接其能力范围内的复杂工作（或 {CEO} 指定的工作），成果以其身份原文单独发回群里，Muse 绝不代写其确认或主观回复。\n· Bilibili 托管成员（代回类）：思考与发言由 Muse 内置模型实现，不代表哔哩哔哩平台；平时不发言，只在真正 @ 他本人或明确派给他账号相关任务时处理哔哩哔哩账号/平台相关工作，且只回工作事实、不回主观性内容或闲聊，无 @ 群发、@所有人及无限续聊续轮均不参与；账号数据与页面事实不得编造。",
].join("\n\n");

const reportOut = z.object({
id: z.number(),
body: z.string(),
createdAt: z.string(),
});

// Not strict: getRelayPackage now returns loop bookkeeping fields
// (lastMessageId/newMessageCount/infiniteChat, task 183) beside the
// four text sections, and an assistant may hand the whole package
// back as a task's dispatchContext — unknown keys strip away here
// instead of failing the store.
const dispatchContextSchema = z.object({
context: z.string(),
employeeCard: z.string(),
commands: z.string(),
gmMessage: z.string(),
}).refine((pack) => Object.values(pack).some((part) => part.trim()), "派发上下文不能为空");

// 无限续聊 (task 183; archived switch since the CEO's 2026-12-13
// follow-up): the switch state shared by getState, getRelayPackage
// and the set/getInfiniteChat actions. `enabled` is an ordinary
// archived setting like every other: it persists in the settings
// table, the settings sheet's save button writes it, and reopening
// the app keeps the saved value — there is no session claim, no
// heartbeat, and no startup reset. `sessionId` increments on every
// real on/off transition; a relay loop that sees enabled=false or
// a different sessionId knows the switch was turned off and ends
// without starting another round. `delaySecs` is the saved 续聊延迟
// (5–60 seconds, see loadSettings).
const infiniteChatStateSchema = z.object({
enabled: z.boolean(),
sessionId: z.number(),
delaySecs: z.number(),
});

// getRelayPackage's response: the dispatch pack plus the fetch
// cursor. lastMessageId is the id of the last message this fetch
// covered (the newest row at fetch time, even when it carried no
// text) — a 无限续聊 loop passes it back as sinceMessageId next
// round so only messages after it are relayed. newMessageCount is
// how many text messages this fetch actually carried.
const relayPackageResponse = z.strictObject({
context: z.string(),
employeeCard: z.string(),
commands: z.string(),
gmMessage: z.string(),
lastMessageId: z.number(),
newMessageCount: z.number(),
infiniteChat: infiniteChatStateSchema,
});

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

// One older page of chat history (lazy loading): messages in stream
// order, plus whether yet-older history remains.
const messagesPageResponse = z.object({
messages: z.array(messageOut),
hasMore: z.boolean(),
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
// True when older history exists beyond the newest page shipped in
// `messages` — the client lazy-loads it via getMessagesBefore.
hasMoreMessages: z.boolean(),
tasks: z.array(taskOut),
commands: z.array(commandOut),
discipline: z.string(),
enterToSend: z.boolean(),
syncAppTasks: z.boolean(),
// 状态条显示开关 (task 109): whether the per-message stage status bar
// under a chat bubble is shown at all. Default on; off hides the bar
// entirely (stage events are still recorded server-side).
showStageBar: z.boolean(),
// 自动折叠长文本 (CEO, 2026-12-15): whether over-long text bubbles
// collapse to at most 8 lines with an expand affordance that opens
// the full text in a preview-style popup. Default on.
collapseLongText: z.boolean(),
// 预加载原图 (CEO, 2026-12-15): whether the client warms the
// original bytes of on-screen chat images in the background (idle
// time, lowest fetch priority) so opening the preview is instant.
// Default OFF — it spends bandwidth on originals the CEO may never
// open; he opts in from the settings sheet.
prefetchOriginals: z.boolean(),
relayContextCount: z.number(),
// 自动验收时长 in total hours (task 99): how long a 待验收 task may
// sit before it is auto-accepted; 0 = auto-acceptance off.
autoAcceptHours: z.number(),
// 子进程无响应判定 in seconds (task 101): how long a CEO message may
// sit with no stage event and no reply before the out-of-app stale
// watcher judges the spawned assistant silently gone. One of 10/30/60.
staleCheckSecs: z.number(),
// 无限续聊 (task 183): the saved switch + 续聊延迟. enabled is an
// archived preference (off until first saved on); the settings
// sheet flips it only through its save button, and a reopen keeps
// the saved value. sessionId bumps on every real transition so
// running loops can tell the switch was flipped. delaySecs is
// the saved 续聊延迟 (5–60s, default 30), effective only while
// the switch is on.
infiniteChatDelaySecs: z.number(),
infiniteChatEnabled: z.boolean(),
infiniteChatSessionId: z.number(),
typingSignals: z.array(typingSignalOut),
stageEvents: z.array(stageEventOut),
// The shared assistant avatar (one image for every numbered
// assistant), resolved from the blob named by the
// assistant_avatar_blob_key setting; null until seeded/uploaded, in
// which case the client falls back to its bundled default.
assistantAvatarUrl: z.string().nullable(),
assistantAvatarBlobKey: z.string().nullable(),
// The change stamp this snapshot was read at (same composition as
// getChangeStamp). The client compares the 1.5s stamp poll against
// the stamp of the snapshot it already applied, so a change the
// host bridge already delivered is never refetched a second time
// when the poll notices it (0.2.1211-7 double-trigger fix).
changeStamp: z.string(),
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

// 子进程无响应判定 (task 101, 2026-12-11): the settings key
// stale_check_secs holds how many seconds a CEO group message may sit
// with no stage event and no reply before the event-driven stale
// watcher (ops/console-stale-watcher.py, outside the app) judges the
// spawned assistant silently gone and escalates to the GM. Only three
// values are offered — 10 / 30 / 60 seconds, default 30. The watcher
// re-reads this key every time it schedules a check, so a settings
// change takes effect immediately, with no restart.
const STALE_CHECK_SETTING_KEY = "stale_check_secs";
const DEFAULT_STALE_CHECK_SECS = 30;
const staleCheckSecsSchema = z.union([z.literal(10), z.literal(30), z.literal(60)]);

// 无限续聊 (task 183, CEO 2026-12-13): when on, a chat message (no @
// → every text-capable member; @member → that member) keeps being
// relayed round after round: after a member's reply lands in the
// group, its relay process waits infinite_chat_delay_secs, fetches
// only the messages newer than the last one it relayed, sends those
// to the member's platform, and repeats — until the member answers
// 【不回复】, something blocks it, the CEO sends a newer message
// (which starts its own round), or the CEO turns the switch off in
// settings and saves. The switch and the delay are both ordinary
// archived settings (the persisted rows below ARE the state; the
// -42 session-claim/heartbeat runtime record was removed when the
// CEO made the switch a saved preference): the delay is 5–60
// seconds (default 30, the settings wheel picker's range; older
// stored values are clamped into it on read), only effective while
// the switch is on. Every real on/off transition bumps the session
// counter, so a loop from an earlier session can tell it has been
// stopped even if the switch was turned back on in the meantime.
const INFINITE_CHAT_DELAY_SETTING_KEY = "infinite_chat_delay_secs";
const INFINITE_CHAT_ENABLED_KEY = "infinite_chat_enabled";
const INFINITE_CHAT_SESSION_KEY = "infinite_chat_session";
const DEFAULT_INFINITE_CHAT_DELAY_SECS = 30;
const INFINITE_CHAT_DELAY_MIN_SECS = 5;
const INFINITE_CHAT_DELAY_MAX_SECS = 60;
const infiniteChatDelaySecsSchema = z
  .number()
  .int()
  .min(INFINITE_CHAT_DELAY_MIN_SECS)
  .max(INFINITE_CHAT_DELAY_MAX_SECS);
type InfiniteChatState = z.infer<typeof infiniteChatStateSchema>;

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
 * it was typed. @所有人 expands to every current member's id. Removed
 * members (soft removal, 2026-12-16) are not mentionable: they are
 * excluded from the valid-id set, the body scan, and the @所有人
 * expansion alike — mentions stored on historical messages are data
 * and stay untouched.
 */
async function resolveMentions(
db: Db,
body: string,
provided?: z.infer<typeof mentionsArg>,
): Promise<z.infer<typeof mentionsOut>> {
const memberRows = (await db.select().from(schema.members)).filter((m) => !m.removedAt);
const validIds = new Set(memberRows.map((m) => m.id));
const ids = new Set<number>();
for (const id of provided?.ids ?? []) {
if (validIds.has(id)) ids.add(id);
}
let all = provided?.all ?? false;
if (body.includes("@所有人")) all = true;
for (const m of memberRows) {
// Exact roster name only (task 127 rework): @Bilibili from the
// picker/avatar counts; @哔哩哔哩 / @B站 / @bilibili typed in prose
// do not — those are the CEO talking about the member, not @'ing him.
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
showStageBar: boolean;
collapseLongText: boolean;
prefetchOriginals: boolean;
relayContextCount: number;
autoAcceptHours: number;
staleCheckSecs: number;
infiniteChat: InfiniteChatState;
assistantAvatarBlobKey: string | null;
}> {
const rows = await db.select().from(schema.settings);
let commands = DEFAULT_COMMANDS;
let discipline = DEFAULT_DISCIPLINE;
let storedDiscipline: string | null = null;
let enterToSend = false;
// 「同步App私聊任务」defaults to OFF: a stored row always wins; only
// an install that never saved the setting falls back to false.
let syncAppTasks = false;
// 「状态条」显示开关 defaults to ON (task 109): a stored row always
// wins; only an install that never saved the setting shows the bar,
// matching the pre-setting behaviour.
let showStageBar = true;
// 「自动折叠长文本」defaults to ON (CEO, 2026-12-15): a stored row
// always wins; only an install that never saved the setting folds
// long bubbles, matching the behaviour the setting was added for.
let collapseLongText = true;
// 「预加载原图」defaults to OFF (CEO, 2026-12-15): a stored row
// always wins; only an install that never saved the setting keeps
// the bandwidth-saving behaviour.
let prefetchOriginals = false;
let relayContextCount = DEFAULT_RELAY_CONTEXT_COUNT;
let autoAcceptHours = DEFAULT_AUTO_ACCEPT_HOURS;
let staleCheckSecs = DEFAULT_STALE_CHECK_SECS;
// 无限续聊 (task 183): the persisted rows ARE the switch — the
// enabled flag, the session counter, and the 续聊延迟 (30 seconds
// default, clamped into the picker's 5–60 range on read so a
// value stored by an older build can never sit off the wheel).
const infiniteChat: InfiniteChatState = {
enabled: false,
sessionId: 0,
delaySecs: DEFAULT_INFINITE_CHAT_DELAY_SECS,
};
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
if (row.key === "discipline" && row.value.trim()) { discipline = row.value; storedDiscipline = row.value; }
if (row.key === "relay_context_count") {
const parsed = relayContextCountSchema.safeParse(Number(row.value));
if (parsed.success) relayContextCount = parsed.data;
}
if (row.key === AUTO_ACCEPT_SETTING_KEY && row.value.trim()) {
const parsed = autoAcceptHoursSchema.safeParse(Number(row.value));
if (parsed.success) autoAcceptHours = parsed.data;
}
if (row.key === STALE_CHECK_SETTING_KEY && row.value.trim()) {
const parsed = staleCheckSecsSchema.safeParse(Number(row.value));
if (parsed.success) staleCheckSecs = parsed.data;
}
if (row.key === "enter_to_send") enterToSend = row.value === "true";
if (row.key === "sync_app_tasks") syncAppTasks = row.value === "true";
if (row.key === "show_stage_bar") showStageBar = row.value === "true";
if (row.key === "collapse_long_text") collapseLongText = row.value === "true";
if (row.key === "prefetch_originals") prefetchOriginals = row.value === "true";
if (row.key === INFINITE_CHAT_ENABLED_KEY) infiniteChat.enabled = row.value === "true";
if (row.key === INFINITE_CHAT_SESSION_KEY) {
const parsed = Number(row.value);
if (Number.isInteger(parsed) && parsed >= 0) infiniteChat.sessionId = parsed;
}
if (row.key === INFINITE_CHAT_DELAY_SETTING_KEY && row.value.trim()) {
const parsed = Number(row.value);
if (Number.isFinite(parsed)) {
infiniteChat.delaySecs = Math.min(
INFINITE_CHAT_DELAY_MAX_SECS,
Math.max(INFINITE_CHAT_DELAY_MIN_SECS, Math.trunc(parsed)),
);
}
}
}
// Stored-discipline migration (2026-12-18 代回边界 + 登录验证原地
// 等待）: a stored text predating the new rules is upgraded and
// persisted here, once — every later load sees the markers and skips.
// A failed persist never fails the read; the migrated text is still
// what this load returns, and the next load retries the write.
if (storedDiscipline != null) {
const migrated = migrateStoredDiscipline(storedDiscipline);
if (migrated !== storedDiscipline) {
discipline = migrated;
try {
await setSetting(db, "discipline", migrated);
} catch {
// keep serving the migrated text; persistence retries next load
}
}
}
return { commands, discipline, enterToSend, syncAppTasks, showStageBar, collapseLongText, prefetchOriginals, relayContextCount, autoAcceptHours, staleCheckSecs, infiniteChat, assistantAvatarBlobKey };
}

/** Upserts one settings row by key. */
async function setSetting(db: Db, key: string, value: string) {
await db
.insert(schema.settings)
.values({ key, value })
.onConflictDoUpdate({ target: schema.settings.key, set: { value } });
}

/**
 * Flips the 无限续聊 switch (task 183). The switch is an ordinary
 * archived setting: the flip persists both rows (enabled + the
 * session counter) and takes effect the moment it is saved — from
 * the settings sheet's save button (via updateSettings) or from
 * the setInfiniteChat action directly. There is no app-session
 * claim, no heartbeat, and no startup reset: a reopen simply
 * reads the saved value back through getState. A real on/off
 * transition bumps the session counter, so every relay loop still
 * running under the old session sees enabled=false or a changed
 * sessionId at its next check and ends without starting another
 * round (a reply it already generated still posts — see the loop
 * protocol in infiniteChatSection). Every real transition also
 * posts the centered system notice into the group — 「无限续聊
 * 已开启」 on off→on, 「无限续聊已关闭」 on on→off (task 184:
 * the on notice was missing, so the chat only ever showed the
 * off one). Asking for the state it is already in is a no-op:
 * no session bump, no notice.
 */
async function setInfiniteChatEnabled(db: Db, enabled: boolean): Promise<InfiniteChatState> {
const { infiniteChat } = await loadSettings(db);
if (infiniteChat.enabled === enabled) return infiniteChat;
const next: InfiniteChatState = {
enabled,
sessionId: infiniteChat.sessionId + 1,
delaySecs: infiniteChat.delaySecs,
};
await setSetting(db, INFINITE_CHAT_SESSION_KEY, String(next.sessionId));
await setSetting(db, INFINITE_CHAT_ENABLED_KEY, String(enabled));
await db.insert(schema.messages).values({
kind: "system",
body: enabled ? "无限续聊已开启" : "无限续聊已关闭",
});
return next;
}

/**
 * First-run seed for a brand-new install (open-install generalization):
 * when the members table is completely empty — a fresh database that
 * has only ever run the migrations — seed the two placeholder members
 * every console starts with (the CEO 「我」· 董事会 · CEO and Muse ·
 * 智能协作部 · 全能工程师 with the bundled official logo), the default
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
department: "智能协作部",
title: "全能工程师",
capabilities:
"能力面最广的执行型成员：编写代码、生成图片与视频、写作分析、检索调研、规划整理都能直接上手；也能调度自己的子进程并行处理多线任务，进度与成果都由本人汇报",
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
{ key: STALE_CHECK_SETTING_KEY, value: String(DEFAULT_STALE_CHECK_SECS) },
{ key: INFINITE_CHAT_DELAY_SETTING_KEY, value: String(DEFAULT_INFINITE_CHAT_DELAY_SECS) },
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
 * The backfill stamp also writes updatedAt: the stamp's task
 * component is MAX(tasks.updatedAt), so a reviewingSince-only write
 * was invisible to the poll and open clients kept showing no
 * countdown until some unrelated change landed (fix, 2026-12-13).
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
.set({ reviewingSince: now, updatedAt: now })
.where(eq(schema.tasks.id, t.id));
continue;
}
if (t.reviewingSince.getTime() <= cutoff) {
await db
.update(schema.tasks)
.set({
boardOrder: await topBoardOrder(db, "done", t.id),
status: "done",
progress: 100,
reviewingSince: null,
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

/**
 * Unresponsive-assistant guard (task 100): every CEO message spawns an
 * on-duty assistant that must reportStage at least once (even a
 * no_action verdict). When a message's dispatch anchor has NO stage
 * event at all 3 minutes after it was sent, the assistant evidently
 * died silently — the program writes one terminal `no_response` stage
 * event itself, so the message's stage bar surfaces 「无响应」
 * instead of the message vanishing without a trace. The same verdict
 * deletes every typing signal that message derived, so no
 * 「正在输入中」 indicator goes out with the notice. Runs lazily at
 * the head of getState / getChangeStamp like the auto-accept sweep;
 * the insert bumps the stage-event max id, which moves the change
 * stamp and makes open clients refetch. Only messages from the last
 * 2 hours are eligible — the guard exists to catch live drops, not to
 * retro-flag history. Anchor rule mirrors sendMessage: a text row is
 * always its send's anchor; a batched send's rows (one batch_key)
 * share ONE anchor — the batch's text row, else its first row — and
 * non-anchor batch rows are never judged (their stage events live on
 * the anchor by construction; the pre-2026-12-14 ±5s sibling
 * heuristic misjudged them whenever a chunk landed >5s from the
 * anchor and wrote bogus verdicts under image strips — migration
 * 0040 removes the ones already stored). A batch whose newest row
 * landed within the last minute is skipped entirely: it may still
 * be arriving, and its dispatch (which spawns the assistant) only
 * happens on the final call. Unbatched media rows keep the sibling
 * heuristic: the anchor only when no CEO text row followed within
 * seconds and no sibling media row precedes it within seconds.
 */
async function sweepUnresponsiveAssistants(db: Db): Promise<void> {
const now = Date.now();
const staleBefore = new Date(now - 3 * 60_000);
const floor = new Date(now - 2 * 3_600_000);
const ceo = (
await db.select().from(schema.members).where(eq(schema.members.role, "ceo")).limit(1)
)[0];
if (!ceo) return;
const candidates = await db
.select()
.from(schema.messages)
.where(
and(
eq(schema.messages.senderId, ceo.id),
lte(schema.messages.createdAt, staleBefore),
gt(schema.messages.createdAt, floor),
),
)
.orderBy(desc(schema.messages.id))
.limit(50);
if (candidates.length === 0) return;
const staged = await db
.select({ messageId: schema.stageEvents.messageId })
.from(schema.stageEvents)
.where(inArray(schema.stageEvents.messageId, candidates.map((m) => m.id)));
const stagedIds = new Set(staged.map((s) => s.messageId));
const batchAnchorCache = new Map<string, { anchorId: number | null; stillArriving: boolean }>();
for (const m of candidates) {
if (stagedIds.has(m.id)) continue;
let isAnchor = m.body.trim().length > 0;
if (m.batchKey) {
// Batched send (2026-12-14): every row sharing the key is ONE
// send that dispatches exactly once, and the assistant's stage
// events key off the batch's anchor — its text row when it has
// one, else its first row (the same anchor sendMessage used).
// Non-anchor rows never carry stage events, so judging them
// individually flags sends that were handled perfectly: the old
// ±5s sibling heuristic below did exactly that whenever a chunk
// boundary stretched past 5 seconds (2026-12-14 05:08 incident:
// five images + text in two chunks 32s apart — the assistant
// reported triaged→done against the text row, yet the batch's
// first image row still collected a 无响应 verdict, which
// rendered as a bogus stage bar under the image strip).
let batchInfo = batchAnchorCache.get(m.batchKey);
if (!batchInfo) {
const rows = await db
.select({ id: schema.messages.id, body: schema.messages.body, createdAt: schema.messages.createdAt })
.from(schema.messages)
.where(eq(schema.messages.batchKey, m.batchKey))
.orderBy(asc(schema.messages.id));
const textRow = rows.find((r) => r.body.trim().length > 0);
const newest = rows[rows.length - 1];
batchInfo = {
anchorId: (textRow ?? rows[0])?.id ?? null,
// A batch whose newest row landed within the last minute
// may still be arriving — its final call (the one that
// spawns the assistant) has not necessarily happened, so
// no row of it is judged yet; a later sweep re-evaluates
// once the batch has gone quiet.
stillArriving: newest != null && newest.createdAt.getTime() > now - 60_000,
};
batchAnchorCache.set(m.batchKey, batchInfo);
}
if (batchInfo.stillArriving) continue;
isAnchor = batchInfo.anchorId != null && batchInfo.anchorId === m.id;
} else if (!isAnchor) {
// Unbatched media row (pre-batch sends): it anchored its send
// only when it is the send's first row and no text row followed
// (a following text row is the anchor instead).
const t = m.createdAt.getTime();
const siblings = await db
.select({ id: schema.messages.id, body: schema.messages.body, mediaKind: schema.messages.mediaKind, createdAt: schema.messages.createdAt })
.from(schema.messages)
.where(
and(
eq(schema.messages.senderId, ceo.id),
gt(schema.messages.createdAt, new Date(t - 10_000)),
lte(schema.messages.createdAt, new Date(t + 10_000)),
),
)
.orderBy(asc(schema.messages.id));
const hasTextAfter = siblings.some(
(s) => s.body.trim().length > 0 && s.createdAt.getTime() > t && s.createdAt.getTime() <= t + 5_000,
);
const hasMediaBefore = siblings.some(
(s) => s.mediaKind != null && s.createdAt.getTime() < t && s.createdAt.getTime() >= t - 5_000,
);
isAnchor = !hasTextAfter && !hasMediaBefore;
}
if (!isAnchor) continue;
// Which assistant did this message spawn? The prompt archive's
// assistant_input row names it (same lookup the out-of-app stale
// watcher makes); the typing signal lit for this trigger names it
// too. Either may be absent (archive write raced the drop), in
// which case the event keeps a null number, as before.
let deadAssistantNo: number | null = null;
const arch = (
await db
.select({ assistantNo: schema.promptArchives.assistantNo })
.from(schema.promptArchives)
.where(
and(
eq(schema.promptArchives.kind, "assistant_input"),
eq(schema.promptArchives.triggerMessageId, m.id),
),
)
.orderBy(desc(schema.promptArchives.id))
.limit(1)
)[0];
if (arch) deadAssistantNo = arch.assistantNo;
if (deadAssistantNo == null) {
const sig = (
await db
.select({ assistantNo: schema.typingSignals.assistantNo })
.from(schema.typingSignals)
.where(
and(
eq(schema.typingSignals.triggerAt, m.createdAt),
isNotNull(schema.typingSignals.assistantNo),
),
)
.limit(1)
)[0];
if (sig?.assistantNo != null) deadAssistantNo = sig.assistantNo;
}
await db.insert(schema.stageEvents).values({
messageId: m.id,
stage: "no_response",
detail: "处理进程超过 3 分钟未上报任何阶段，疑似无响应",
assistantNo: deadAssistantNo,
});
// The verdict kills the dead handling's 「正在输入中」 with it
// (task 101 follow-up, CEO 2026-12-11; widened to every signal of
// the message, task 185): the assistant that would have relayed
// to members is dead, so member signals it lit (or would have
// cleaned up) are corpses too — delete every typing signal this
// message derived (by messageId link or exact trigger time), so
// no indicator keeps "typing" under its own death notice. Scoped
// to this message only; a newer message's signal is never
// touched. Best-effort: presence cleanup never fails the guard.
try {
await db
.delete(schema.typingSignals)
.where(
or(
eq(schema.typingSignals.messageId, m.id),
eq(schema.typingSignals.triggerAt, m.createdAt),
),
);
} catch {
// presence cleanup only
}
}
}


// Sweep coalescing (0.2.1211-7): getState and getChangeStamp both run
// the two lazy sweeps at their head, and in production they arrive
// back to back for the same change (host bridge invalidation refetches
// both queries; the stamp poll then re-checks). Concurrent callers
// share one sweep run, and a run that finished <1s ago is not
// repeated: the auto-accept deadline and the 3-minute unresponsive
// verdict both tolerate a sub-second delay, and the stamp composed
// after the sweep still reports any flip the sweep made.
let sweepInFlight: Promise<void> | null = null;
let lastSweepFinishedAt = 0;
async function runSweeps(db: Db): Promise<void> {
  if (sweepInFlight) return sweepInFlight;
  if (Date.now() - lastSweepFinishedAt < 1000) return;
  sweepInFlight = (async () => {
    try {
      await Promise.all([sweepAutoAccept(db), sweepUnresponsiveAssistants(db)]);
    } finally {
      lastSweepFinishedAt = Date.now();
      sweepInFlight = null;
    }
  })();
  return sweepInFlight;
}

// Poll-only refresh (0.2.1213-19, CEO directive 2026-12-13): NO
// action in this module calls ctx.invalidateQueries() any more.
// Real-device evidence: in a live group chat, every new member
// message arrived together with a full-page refresh, and the
// diagnostics panel's mount time jumped (12:38:09 → 12:43:47,
// counters reset) — while a bare typingSignal write (already
// push-free) never remounted anything. Working hypothesis: the
// host bridge answers a server push by remounting the whole space
// instead of quietly refetching. With every push removed, the
// client's 1.5s change-stamp poll is the ONLY server-driven
// refresh path; client-local invalidations after the user's own
// mutations are in-page behaviour and stay. Consequence: the
// stamp must move for EVERY write getState can surface — the
// components below were audited against all 27 removed push sites
// and extended where MAX-id components were blind:
//   - member edits (updateMember / reorderMembers / avatars /
//     covers / account stats / platform routes / status syncs)
//     change no max id and members has no updated_at → a content
//     hash over every member row rides along;
//   - settings writes (updateSettings / assistant avatar) were
//     not represented at all → a content hash over the settings
//     table rides along — EXCLUDING the internal assistant_seq
//     counter (fix, 2026-12-13): it bumps on every CEO send, is
//     never surfaced by getState, and hashing it made every send
//     move the stamp a second time for an invisible change (the
//     send's own message / typing-signal components already move
//     the stamp on their own), costing a duplicate full refetch;
//   - resolveEscalation updates a row in place → escalation count
//     + latest resolved_at join the max id;
//   - deletions that keep the max id (removeMember, deleteQuota,
//     typing-signal cleanup) → row counts join their components.
// Prompt archives deliberately stay OUT of the stamp: they are not
// part of the getState snapshot (fetched on demand by the archive
// sheet), and archive writes land several times per dispatch —
// stamping them would refetch the whole state for off-screen data.
/** FNV-1a 32-bit hash of a string, as a stamp component number. */
function stampHash(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

// The change stamp composition, shared by getChangeStamp and the
// snapshot getState returns (see stateResponse.changeStamp). The
// aggregate components are single indexed MAX/COUNT queries; the
// two content hashes read the (tiny) members/settings tables in
// full. Everything runs in parallel.
async function computeChangeStamp(db: Db): Promise<string> {
  const [msg, msgCount, task, taskCount, member, quota, quotaCount, signal, signalCount, stage, esc, escCount, escResolved, memberRows, settingRows] = await Promise.all([
    db.select({ v: max(schema.messages.id) }).from(schema.messages),
    // Message count rides along so deleting any single message (task
    // 141) moves the stamp even when it is not the newest row — the
    // max id alone would leave other clients showing the deleted
    // bubble until some unrelated change landed.
    db.select({ v: count() }).from(schema.messages),
    db.select({ id: max(schema.tasks.id), updated: max(schema.tasks.updatedAt) }).from(schema.tasks),
    db.select({ v: count() }).from(schema.tasks),
    db.select({ v: max(schema.members.id) }).from(schema.members),
    db.select({ id: max(schema.quotas.id), updated: max(schema.quotas.updatedAt) }).from(schema.quotas),
    db.select({ v: count() }).from(schema.quotas),
    db.select({ v: max(schema.typingSignals.id) }).from(schema.typingSignals),
    db.select({ v: count() }).from(schema.typingSignals),
    db.select({ v: max(schema.stageEvents.id) }).from(schema.stageEvents),
    db.select({ v: max(schema.escalations.id) }).from(schema.escalations),
    db.select({ v: count() }).from(schema.escalations),
    db.select({ v: max(schema.escalations.resolvedAt) }).from(schema.escalations),
    db.select().from(schema.members).orderBy(asc(schema.members.id)),
    db.select().from(schema.settings).orderBy(asc(schema.settings.key)),
  ]);
  const memberHash = stampHash(
    memberRows
      .map((m) => [
        m.id, m.role, m.name, m.department, m.title, m.capabilities,
        m.initials, m.color, m.avatarKey ?? "", m.avatarBlobKey ?? "",
        m.coverBlobKey ?? "", m.profileNote, m.platformKind ?? "",
        m.platformUrl ?? "", m.accountStats ?? "",
        m.accountStatsUpdatedAt ? m.accountStatsUpdatedAt.getTime() : 0,
        m.status, m.credentialStatus, m.credentialNote, m.sortOrder,
      ].join("\u0001"))
      .join("\u0002"),
  );
  const settingsHash = stampHash(
    settingRows
      .filter((s) => s.key !== "assistant_seq")
      .map((s) => `${s.key}\u0001${s.value}`)
      .join("\u0002"),
  );
  return [
    msg[0]?.v ?? 0,
    msgCount[0]?.v ?? 0,
    task[0]?.id ?? 0,
    task[0]?.updated ? task[0].updated.getTime() : 0,
    member[0]?.v ?? 0,
    quota[0]?.updated ? quota[0].updated.getTime() : 0,
    signal[0]?.v ?? 0,
    stage[0]?.v ?? 0,
    esc[0]?.v ?? 0,
    taskCount[0]?.v ?? 0,
    quota[0]?.id ?? 0,
    quotaCount[0]?.v ?? 0,
    signalCount[0]?.v ?? 0,
    escCount[0]?.v ?? 0,
    escResolved[0]?.v ? escResolved[0].v.getTime() : 0,
    memberHash,
    settingsHash,
  ].join(":");
}

// Chat history page size (lazy loading): getState ships only the
// newest page; older pages come from getMessagesBefore, 50 at a
// time, as the reader scrolls up. Before this, getState shipped the
// newest 200 messages on every poll-triggered refetch — payload,
// render and memory all grew with that cap, and history beyond 200
// was simply unreachable in the UI.
const MESSAGE_PAGE_SIZE = 50;

type MessageRow = typeof schema.messages.$inferSelect;
type MemberRow = typeof schema.members.$inferSelect;

// Blob URLs require metadata lookups. Keep concurrency bounded and reuse
// duplicate keys within this response, including across media and avatars.
async function resolveBlobUrls(ctx: Ctx, keys: (string | null)[]) {
  const unique = [...new Set(keys.filter((key): key is string => Boolean(key)))];
  const urls = new Map<string, string>();
  const concurrency = 8;
  for (let offset = 0; offset < unique.length; offset += concurrency) {
    await Promise.all(unique.slice(offset, offset + concurrency).map(async (key) => {
      try {
        urls.set(key, await ctx.blobs.getUrl(key));
      } catch {
        // A missing blob keeps its existing placeholder.
      }
    }));
  }
  return urls;
}

const messageBlobKeys = (rows: MessageRow[]) =>
  rows.flatMap(row => row.mediaKind ? [row.mediaBlobKey, row.mediaThumbBlobKey] : []);

// Original sizes for the client's real download progress (see
// mediaOut.sizeBytes). Same bounded-concurrency metadata pattern
// as resolveBlobUrls; only original keys are probed, never thumbs.
async function resolveBlobSizes(ctx: Ctx, keys: (string | null)[]) {
  const unique = [...new Set(keys.filter((key): key is string => Boolean(key)))];
  const sizes = new Map<string, number>();
  const concurrency = 8;
  for (let offset = 0; offset < unique.length; offset += concurrency) {
    await Promise.all(unique.slice(offset, offset + concurrency).map(async (key) => {
      try {
        const head = await ctx.blobs.head(key);
        if (head && typeof head.sizeBytes === "number") sizes.set(key, head.sizeBytes);
      } catch {
        // Unknown size: the client falls back to response headers.
      }
    }));
  }
  return sizes;
}

/**
 * Composes raw message rows into the wire shape (media URLs, quote
 * links, stream order). Shared by loadState (newest page) and
 * getMessagesBefore (older pages) so every page renders identically.
 * Task cards never enter the stream (CEO, 2026-12-18): tasks live in
 * the sidebar only, so historical kind=assignment rows are filtered
 * out here and a quote of one renders no chip.
 */
async function composeMessages(
ctx: Ctx,
db: Db,
messageRows: MessageRow[],
memberRows: MemberRow[],
blobUrls?: ReadonlyMap<string, string>,
): Promise<StateResponse["messages"]> {
const nameById = new Map(memberRows.map((m) => [m.id, m.name]));
// Display name for a stored row: every row names its member. A row
// carried by a Muse subprocess (Muse's member id + internal handler
// number) names Muse himself — the subprocesses are Muse's own
//分身 and everything they post is Muse's; the number stays internal only.
const displayNameOf = (senderId: number | null, assistantNo: number | null): string => {
if (senderId == null) return "系统";
void assistantNo;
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
// Historical assignment rows (task cards posted into the stream
// before 2026-12-18) never render again; the stream is plain
// chronological order by creation time, ties by id.
const orderedRows = messageRows
.filter((r) => r.kind !== "assignment")
.slice()
.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id);

const urls = blobUrls ?? await resolveBlobUrls(ctx, messageBlobKeys(orderedRows));
const sizes = await resolveBlobSizes(ctx, orderedRows.map((r) => r.mediaBlobKey));
const messages: StateResponse["messages"] = [];
for (const r of orderedRows) {
const media: z.infer<typeof mediaOut> | null = r.mediaBlobKey && r.mediaKind
  ? {
      kind: r.mediaKind, name: r.mediaName, mime: r.mediaMime,
      url: urls.get(r.mediaBlobKey) ?? "", blobKey: r.mediaBlobKey,
      sizeBytes: sizes.get(r.mediaBlobKey) ?? null,
      ...(r.mediaThumbBlobKey
        ? { thumbUrl: urls.get(r.mediaThumbBlobKey) ?? "", thumbBlobKey: r.mediaThumbBlobKey }
        : {}),
    }
  : null;
let replyTo: StateResponse["messages"][number]["replyTo"] = null;
if (r.replyToId!= null) {
const target = byId.get(r.replyToId);
// A quote of a historical task-card row renders no chip: the card
// is not in the stream to jump to (CEO, 2026-12-18).
if (target && target.kind !== "assignment") {
const snippet =
target.body.trim()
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
batchKey: r.batchKey ?? null,
replyTo,
createdAt: r.createdAt.toISOString(),
});
}
return messages;
}

async function loadState(ctx: Ctx, db: Db, compact: boolean): Promise<StateResponse> {
// Stored-discipline migration (2026-12-18) writes from inside
// loadSettings; if that write raced the parallel stamp composition
// below, the snapshot would carry a pre-migration settings hash and
// the next stamp poll would differ for no visible reason. One cheap
// pre-check: only when the stored text actually needs migrating do
// we run loadSettings (and its one-time write) before phase 1.
{
const [discRow] = await db
.select({ value: schema.settings.value })
.from(schema.settings)
.where(eq(schema.settings.key, "discipline"))
.limit(1);
if (discRow?.value.trim() && migrateStoredDiscipline(discRow.value) !== discRow.value) {
await loadSettings(db);
}
}
// Phase 1 (0.2.1211-7): every independent read in parallel — this
// used to be eight serial round trips before blob signing even
// started. The stamp is composed in the same phase so the snapshot
// can carry it (see stateResponse.changeStamp); a write landing
// mid-load may make the stamp one step behind the rows, which only
// costs the client one extra fetch, never a missed change.
const [memberRows, quotaRows, messageRows, typingRows, escalationRows, settings, changeStamp] =
  await Promise.all([
    db.select().from(schema.members)
      .orderBy(asc(schema.members.sortOrder), asc(schema.members.id)),
    db.select().from(schema.quotas)
      .orderBy(asc(schema.quotas.sortOrder), asc(schema.quotas.id)),
    db.select().from(schema.messages)
      .where(ne(schema.messages.kind, "assignment"))
      .orderBy(desc(schema.messages.id))
      .limit(MESSAGE_PAGE_SIZE + 1),
    // Live "正在输入中" signals from the last 10 minutes — a signal
    // stays displayable until the member's reply lands, so this window
    // matches the client's 10-minute safety cap.
    db.select().from(schema.typingSignals)
      .where(gt(schema.typingSignals.createdAt, new Date(Date.now() - 600_000)))
      .orderBy(asc(schema.typingSignals.id)),
    db.select().from(schema.escalations)
      .where(eq(schema.escalations.status, "pending"))
      .orderBy(asc(schema.escalations.id)),
    loadSettings(db),
    computeChangeStamp(db),
  ]);
const hasMoreMessages = messageRows.length > MESSAGE_PAGE_SIZE;
if (hasMoreMessages) messageRows.length = MESSAGE_PAGE_SIZE;
const { commands, discipline, enterToSend, syncAppTasks, showStageBar, collapseLongText, prefetchOriginals, relayContextCount, autoAcceptHours, staleCheckSecs, infiniteChat, assistantAvatarBlobKey } = settings;

// Phase 2: the two reads that depend on the message window.
// Tasks (compact): only what the client can actually show — the
// newest 12 (sidebar recent list), every task the visible window's
// cards/quotes reference, and every still-open task (active-task
// line, 待验收 countdown). The old flat 60 shipped ~45 tasks nobody
// rendered on every poll. Non-compact keeps the legacy 60.
const { detail, dispatchContext, ...taskSummaryColumns } = getTableColumns(schema.tasks);
const taskSelect = {
  ...taskSummaryColumns,
  detail: compact ? sql<string>`''` : detail,
  dispatchContext: compact ? sql<null>`null` : dispatchContext,
};
const referencedTaskIds = [...new Set(
  messageRows.map((r) => r.taskId).filter((id): id is number => id != null),
)];
const loadTasks = async () => {
  if (!compact) {
    return db.select(taskSelect).from(schema.tasks)
      .orderBy(desc(schema.tasks.id)).limit(60);
  }
  const [recent, needed] = await Promise.all([
    db.select(taskSelect).from(schema.tasks)
      .orderBy(desc(schema.tasks.id)).limit(12),
    db.select(taskSelect).from(schema.tasks).where(or(
      inArray(schema.tasks.status, [...OPEN_TASK_STATUSES]),
      ...(referencedTaskIds.length
        ? [inArray(schema.tasks.id, referencedTaskIds)]
        : []),
    )),
  ]);
  const byId = new Map([...needed, ...recent].map((t) => [t.id, t]));
  return [...byId.values()].sort((a, b) => b.id - a.id);
};
// Stage events: only the visible window's. The old "latest 300"
// shipped ~82% rows for messages no longer on screen (58KB of a
// ~130KB snapshot in production); the stage bar only ever renders
// under a visible message. The 300 cap stays as a safety bound for
// a window whose triggers collected hundreds of events.
const { detail: stageDetail, ...stageColumns } = getTableColumns(schema.stageEvents);
const loadStageRows = async () => {
  if (compact && messageRows.length === 0) return [];
  const query = db.select({
    ...stageColumns,
    // Status summaries still show the explanation for a terminal outcome.
    detail: compact ? sql<string>`case when ${stageColumns.stage}
      in ('no_action', 'blocked', 'spawn_failed', 'attached', 'escalated', 'no_response')
      then ${stageDetail} else '' end` : stageDetail,
  }).from(schema.stageEvents);
  return (compact
    ? query.where(inArray(schema.stageEvents.messageId, messageRows.map((r) => r.id)))
    : query
  ).orderBy(desc(schema.stageEvents.id)).limit(300);
};
const [taskRows, stageRows] = await Promise.all([loadTasks(), loadStageRows()]);

const blobUrls = await resolveBlobUrls(ctx, [
  ...messageBlobKeys(messageRows),
  ...memberRows.flatMap(member => [member.avatarBlobKey, member.coverBlobKey]),
  assistantAvatarBlobKey,
]);
const messages = await composeMessages(ctx, db, messageRows, memberRows, blobUrls);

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

return {
// Compact snapshots omit the standing discipline/commands text
// (~13KB re-sent on every poll): the settings sheet fetches it on
// open via getConsoleSettings. Non-compact keeps the full legacy
// response for older clients and tooling.
commands: compact ? [] : commands,
discipline: compact ? "" : discipline,
changeStamp,
relayContextCount,
autoAcceptHours,
staleCheckSecs,
infiniteChatDelaySecs: infiniteChat.delaySecs,
infiniteChatEnabled: infiniteChat.enabled,
infiniteChatSessionId: infiniteChat.sessionId,
enterToSend,
syncAppTasks,
showStageBar,
collapseLongText,
prefetchOriginals,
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
? blobUrls.get(assistantAvatarBlobKey) ?? null
: null,
assistantAvatarBlobKey,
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
avatarUrl: m.avatarBlobKey ? blobUrls.get(m.avatarBlobKey) ?? null : null,
coverUrl: m.coverBlobKey ? blobUrls.get(m.coverBlobKey) ?? null : null,
avatarBlobKey: m.avatarBlobKey,
coverBlobKey: m.coverBlobKey,
profileNote: m.profileNote,
platformKind: m.platformKind,
platformUrl: m.platformUrl,
status: m.status,
credentialStatus: m.credentialStatus,
credentialNote: m.credentialNote,
accountStats: (() => { try { const v = JSON.parse(m.accountStats ?? "[]"); return Array.isArray(v) ? v.filter((x) => x && typeof x.label === "string" && typeof x.value === "string") : []; } catch { return []; } })(),
accountStatsUpdatedAt: m.accountStatsUpdatedAt ? m.accountStatsUpdatedAt.toISOString() : null,
removedAt: m.removedAt ? m.removedAt.toISOString() : null,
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
hasMoreMessages,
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

/**
 * Rank for the top of a status column on the task board (task 121
 * rework): one 1024-step above the column's current first card, or 0
 * for an empty column. Used whenever a task enters a column WITHOUT
 * an explicit board-drop position (creation, a member's progress /
 * result / blocked post, acceptance, auto-acceptance, rework) so it
 * lands on top — the most-recent-first behaviour the board had when
 * it sorted purely by updatedAt. The legacy "review" status reads as
 * 已完成 on the board, so it shares the done column's ranks.
 */
async function topBoardOrder(
  db: Db,
  status: string,
  excludeTaskId?: number,
): Promise<number> {
  const column = status === "review" ? "done" : status;
  const rows = await db
    .select({ id: schema.tasks.id, status: schema.tasks.status, boardOrder: schema.tasks.boardOrder })
    .from(schema.tasks);
  let min: number | null = null;
  for (const r of rows) {
    if (r.id === excludeTaskId) continue;
    if ((r.status === "review" ? "done" : r.status) !== column) continue;
    if (r.boardOrder != null && (min == null || r.boardOrder < min)) min = r.boardOrder;
  }
  return min == null ? 0 : min - 1024;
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

// Compressed chat-bubble thumbnail riding along with an image file
// (task 162): the client canvas pipeline produces a small WebP
// (longest side 640px, high compression) next to the untouched
// original. Capped well under any plausible thumbnail so this field
// can never smuggle a second full-size image into a send.
const thumbnailArg = z.object({
dataBase64: z.string().min(1).max(1_400_000),
mimeType: z.string().trim().min(1).max(120),
filename: z.string().trim().min(1).max(200),
});

const fileArg = z.object({
dataBase64: z.string().min(1).max(45_000_000),
mimeType: z.string().trim().min(1).max(120),
filename: z.string().trim().min(1).max(200),
thumbnail: thumbnailArg.optional(),
});

/**
 * Validate + store thumbnail BYTES under the same acceptance rules
 * storeThumbnail applies to a carried thumbnail (WebP/JPEG/PNG,
 * longest side at most 1024px, at most 1 MiB); returns the blob key
 * or null. Shared by the carried path and the server-side generation
 * guarantee below.
 */
async function storeThumbnailBytes(
ctx: Ctx,
bytes: Buffer,
contentType: string,
): Promise<string | null> {
if (bytes.length === 0 || bytes.length > 1024 * 1024) return null;
const dims = imageDimensions(bytes);
if (!dims || (dims.format !== "webp" && dims.format !== "jpeg" && dims.format !== "png")) return null;
if (Math.max(dims.width, dims.height) > 1024) return null;
const ext = dims.format === "jpeg" ? "jpg" : dims.format;
const blobKey = `media-thumbs/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
await ctx.blobs.put(blobKey, bytes, { contentType});
return blobKey;
}

/**
 * Validate + store a chat-bubble thumbnail; returns its blob key, or
 * null when the thumbnail is absent/unusable. A thumbnail is an
 * optimization layer over the original, so a bad one must never fail
 * the send that carries the original — the bubble falls back to the
 * original. Accepted: WebP (the pipeline output), JPEG/PNG only as
 * the no-WebP-encoder canvas fallback; longest side at most 1024px
 * (spec is 640), at most 1 MiB of bytes.
 */
async function storeThumbnail(
ctx: Ctx,
thumb: z.infer<typeof thumbnailArg> | undefined,
): Promise<string | null> {
if (!thumb) return null;
try {
return await storeThumbnailBytes(ctx, Buffer.from(thumb.dataBase64, "base64"), thumb.mimeType);
} catch {
return null;
}
}

/**
 * Server-side thumbnail guarantee (fix, CEO 2026-12-15): when an
 * image arrives WITHOUT a usable carried thumbnail, generate one
 * from the original bytes on the host (privileged makeImageThumbnail
 * — same 640px / WebP q0.52 spec as the client pipeline) and store
 * it. This closes the hole the carried-only design left open:
 * memberPostMedia deliveries come from subprocess action calls that
 * in practice carried no thumbnail, so every large member-delivered
 * image (winter-solstice posters, the seal cutout) was stored with
 * no thumbnail at all and its bubble rendered the multi-megabyte
 * original forever. A generated thumbnail that would not actually
 * be smaller than the original is discarded, mirroring the client
 * rule (an already-tiny image renders as itself). Any failure —
 * host tool missing, undecodable bytes — returns null and never
 * fails the send/delivery.
 */
async function generateThumbnail(
ctx: Ctx,
originalBytes: Buffer,
): Promise<string | null> {
try {
const result = await ctx.executePrivileged(privileged.makeImageThumbnail, {
dataBase64: originalBytes.toString("base64"),
});
if (!result.thumbnailBase64) return null;
const bytes = Buffer.from(result.thumbnailBase64, "base64");
if (bytes.length === 0 || bytes.length >= originalBytes.length) return null;
return await storeThumbnailBytes(ctx, bytes, "image/webp");
} catch {
return null;
}
}

async function storeFile(
ctx: Ctx,
file: z.infer<typeof fileArg>,
): Promise<{ blobKey: string; thumbBlobKey: string | null; kind: "image" | "video" | "audio" | "file"}> {
const kind = mediaKindFor(file.mimeType);
const safeName = file.filename.replace(/[^\p{L}\p{N}._-]+/gu, "_");
const blobKey = `media/${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${safeName}`;
const bytes = Buffer.from(file.dataBase64, "base64");
await ctx.blobs.put(blobKey, bytes, { contentType: file.mimeType});
// Only images get bubble thumbnails; a thumbnail field on anything
// else is ignored rather than stored. An image whose carried
// thumbnail is missing/unusable gets one generated server-side
// (generateThumbnail above), so EVERY image row lands with a
// thumbnail regardless of which path delivered it.
let thumbBlobKey = kind === "image" ? await storeThumbnail(ctx, file.thumbnail) : null;
if (kind === "image" && !thumbBlobKey) {
thumbBlobKey = await generateThumbnail(ctx, bytes);
}
return { blobKey, thumbBlobKey, kind};
}

/**
 * Member-image module entry point (task 131, see ./memberImages.ts):
 * validate the processed image against the spec (avatar 160x160 /
 * cover 1024x416 WebP — produced by ops/set-member-image.py for team
 * configuration, or by the client's canvas pipeline for UI uploads),
 * store the bytes as an owned blob, and return the blob key for the
 * caller to associate with the member row / setting. Raw unprocessed
 * images are rejected here, so no caller can bypass the pipeline and
 * no configured image is ever hardcoded into the app.
 */
async function storeMemberImage(
ctx: Ctx,
kind: MemberImageKind,
owner: string,
file: z.infer<typeof fileArg>,
): Promise<string> {
const bytes = Buffer.from(file.dataBase64, "base64");
validateMemberImage(kind, bytes, file.mimeType);
const blobKey = memberImageBlobKey(kind, owner, file.mimeType);
await ctx.blobs.put(blobKey, bytes, { contentType: file.mimeType});
return blobKey;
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
const boardOrder =
task.status !== target ? await topBoardOrder(db, target, task.id) : task.boardOrder;
await db
.update(schema.tasks)
.set({
boardOrder,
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
 * Muse subprocess for everything it posts about this message;
 * the number itself stays internal and is never displayed.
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

// Per-member handler binding (CEO, 2026-12-15): when sendMessage
// fans a multi-mention message out to one dedicated subprocess per
// mentioned member, each spawn's prompt archive (assistant_input)
// records the ONE member that subprocess serves. That archive row
// is the binding: any later call carrying that assistant number —
// memberPost / memberPostMedia / createTask / typingSignal — may
// only act for the bound member, and the guards below refuse
// anything else. This is the server-side guarantee behind the
// CEO's rule that no single subprocess may ever speak for two
// members (the 2026-12-15 incident: one on-duty subprocess created
// the Muse / Gemini / ChatGPT task cards for a handbag-design
// message and wrote all three acknowledgements itself, two of them
// byte-identical). Numbers with no binding archive (the classic
// single-handler spawn, the quota-refresh spawn, numbers adopted
// before bindings existed) are unrestricted: they keep the legacy
// behaviour, and a handler that adopts an existing task's number
// adopts that task's binding — which is the task's own member, so
// legitimate follow-ups pass.
async function boundMemberForAssistant(
  db: Db,
  assistantNo: number | null | undefined,
): Promise<number | null> {
  if (assistantNo == null) return null;
  const row = (
    await db
      .select({ memberId: schema.promptArchives.memberId })
      .from(schema.promptArchives)
      .where(
        and(
          eq(schema.promptArchives.kind, "assistant_input"),
          eq(schema.promptArchives.assistantNo, assistantNo),
        ),
      )
      .orderBy(desc(schema.promptArchives.id))
      .limit(1)
  )[0];
  return row?.memberId ?? null;
}

/** Throws when a bound handler tries to act for another member. */
async function assertAssistantScope(
  db: Db,
  assistantNo: number | null | undefined,
  memberId: number,
  what: string,
): Promise<void> {
  const bound = await boundMemberForAssistant(db, assistantNo);
  if (bound != null && bound !== memberId) {
    throw new Error(
      `已拦截越界${what}：这个子进程只负责成员 #${bound}，不能以成员 #${memberId} 的名义操作。每位成员由各自独立的子进程负责，请只处理你负责成员的那部分，其他成员的部分由他们各自的子进程处理。`,
    );
  }
}

// Stage values that mean "this handler's part of the message is
// finished" for the fan-out completion aggregation in reportStage.
const FANOUT_FINISHING_STAGES = [
  "replied",
  "done",
  "blocked",
  "no_action",
  "attached",
  "escalated",
] as const;

/**
 * Fan-out completion state for one trigger message: the distinct
 * members that hold a bound spawn for it, and the subset whose
 * handler has already reported a finishing stage. A handler counts
 * for its bound member whichever number it reports under — its own
 * spawn number or the adopted number of that member's existing
 * task — because the binding is resolved per number through the
 * prompt archives, never assumed from the message alone.
 */
async function fanOutFinishState(
  db: Db,
  messageId: number,
): Promise<{ members: number[]; finished: Set<number> }> {
  const archives = await db
    .select({
      assistantNo: schema.promptArchives.assistantNo,
      memberId: schema.promptArchives.memberId,
    })
    .from(schema.promptArchives)
    .where(
      and(
        eq(schema.promptArchives.kind, "assistant_input"),
        eq(schema.promptArchives.triggerMessageId, messageId),
      ),
    );
  const members = [
    ...new Set(
      archives
        .map((a) => a.memberId)
        .filter((v): v is number => v != null),
    ),
  ];
  const events = await db
    .select({
      assistantNo: schema.stageEvents.assistantNo,
      stage: schema.stageEvents.stage,
    })
    .from(schema.stageEvents)
    .where(eq(schema.stageEvents.messageId, messageId));
  const finished = new Set<number>();
  const numbers = [
    ...new Set([
      ...archives.map((a) => a.assistantNo),
      ...events
        .map((e) => e.assistantNo)
        .filter((v): v is number => v != null),
    ]),
  ];
  if (numbers.length > 0) {
    const bindings = await db
      .select({
        assistantNo: schema.promptArchives.assistantNo,
        memberId: schema.promptArchives.memberId,
      })
      .from(schema.promptArchives)
      .where(
        and(
          eq(schema.promptArchives.kind, "assistant_input"),
          inArray(schema.promptArchives.assistantNo, numbers),
        ),
      )
      .orderBy(desc(schema.promptArchives.id));
    const noToMember = new Map<number, number>();
    for (const b of bindings) {
      if (b.memberId != null && !noToMember.has(b.assistantNo)) {
        noToMember.set(b.assistantNo, b.memberId);
      }
    }
    for (const e of events) {
      if (
        e.assistantNo != null &&
        (FANOUT_FINISHING_STAGES as readonly string[]).includes(e.stage)
      ) {
        const m = noToMember.get(e.assistantNo);
        if (m != null) finished.add(m);
      }
    }
  }
  return { members, finished };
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
  replyToId?: number | null;
};

/**
 * One-line rendering of a quoted message for context packages and
 * escalation details (task 112): a quote must travel WITH the message
 * that carries it — assistant spawn package, member relay package,
 * and every GM wake detail — or nobody downstream can tell what
 * 「这条」 refers to. Returns null when there is no quote target.
 */
async function quoteContextLine(
  db: Db,
  replyToId: number | null | undefined,
  nameById?: Map<number, string>,
): Promise<string | null> {
  if (replyToId == null) return null;
  const quoted = (
    await db.select().from(schema.messages).where(eq(schema.messages.id, replyToId)).limit(1)
  )[0];
  if (!quoted) return `引用消息 id=${replyToId}（原消息已不存在）`;
  let sender = "系统";
  if (quoted.senderId != null) {
    sender = nameById?.get(quoted.senderId) ?? "";
    if (!sender) {
      const m = (
        await db.select().from(schema.members).where(eq(schema.members.id, quoted.senderId)).limit(1)
      )[0];
      sender = m?.name ?? `成员#${quoted.senderId}`;
    }
  }
  const body = quoted.body.trim()
    ? truncateText(quoted.body.trim(), 1500)
    : quoted.mediaKind
      ? `[附件 ${quoted.mediaKind} ${quoted.mediaName || ""}]`
      : "（任务）";
  const taskNote = quoted.taskId != null ? `，关联任务 #${quoted.taskId}` : "";
  return `引用消息 id=${quoted.id}，发送人=${sender}${taskNote}，原文=「${body}」`;
}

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
    return `${head}Muse 本人（智能协作部 · 全能工程师），就是你所属的成员身份。你以 Muse 身份做的只有直答与执行自己的任务：发帖带 assistantNo 只做内部关联，群里一律呈现为 Muse 本人。派发与成员中转是群内后台服务，不要以 Muse 名义宣称是 Muse 在派发。`;
  }
  const url = m.platformUrl?.trim() ? m.platformUrl.trim() : null;
  // 代回边界 + 登录验证原地等待 (yo, 2026-12-18): language members
  // are relay-only; a login is attempted once and a verification
  // prompt is waited out in the SAME browser session — ending the
  // task so a fresh subprocess reopens login mints a new number,
  // voids the CEO's approval of the old session, and repeated
  // redispatch trips the platform's attempt limit (task 243).
  const languageRelay = `${m.name} 是语言类成员：你只点亮他的 typing、把 ${ceoTitle} 原话与上下文中转到他的平台、等真实回复后原文发回群，绝不代替他回复主观性内容、闲聊、确认话或进度感想，建任务不写 announcement。唯一例外是阻塞事实反馈：登录受限/过期、需验证、平台异常、额度不足时，才以 ${m.name} 身份只陈述事实（平台提示原文、需要 ${ceoTitle} 做什么），不加主观意见、计划承诺或闲聊。`;
  const loginWait = `登录只尝试一次：未登录时用浏览器保存的登录凭据登录一次；遇手机/邮箱验证（数字匹配等），把平台提示和数字原样如实报群里（阻塞事实反馈），然后保住当前同一浏览器会话原地等待 ${ceoTitle} 批准，批准后在同一会话继续原任务——绝不结束任务等新子进程重开登录，绝不点重新发送/试试其他方式，绝不重复提交登录，报完只等批准、不催、不重复发。当前会话确实无法保住或已结束时，后续只许先只读检查是否已登录；仍未登录时绝不再次触发登录/验证，报阻塞并请 ${ceoTitle} 到 App 私聊的云浏览器完成一次登录；${ceoTitle} 回复「验证好了」不等于授权重开登录，先查登录态，查到未登录就停，不得循环重派。`;
  switch (m.platformKind) {
    case "gemini-web":
      return `${head}云浏览器打开 ${url ?? "Gemini 平台首页，进入其主对话"} 发送。${languageRelay}${loginWait}`;
    case "chatgpt-web":
      return `${head}云浏览器打开 ${url ?? "ChatGPT 平台首页（chatgpt.com），进入其主对话"} 发送。与 Gemini 网页端同类：处理聊天与图片生成，没有视频生成能力，视频类任务不要派给他。注：他与 Codex CLI 是同一产品（ChatGPT 账号）的两个平台，网页端管聊天生图、CLI 专注代码，分工不要混。${languageRelay}${loginWait}`;
    case "deepseek-web":
      return `${head}云浏览器打开 ${url ?? "DeepSeek 平台首页，进入其主对话"} 发送。${languageRelay}${loginWait}`;
    case "doubao-web":
      return `${head}云浏览器打开 ${url ?? "豆包平台首页，进入其主对话"} 发送。${languageRelay}${loginWait}`;
    case "minimax-api":
      return `${head}代回类成员：只有语音合成（API 接入），无文字对话、无语言处理能力，才由 Muse 代为回复，且只回与具体工作有关的事实（语音合成任务的进度/成果/阻塞）。被 @ 聊天只回固定句：「对不起，我只能处理语音合成任务，无法回答你的问题。」绝不替他回复主观性内容或闲聊；任务型时 announcement 只写工作事实。`;
    case "bilibili-web":
      return `${head}代回类特殊成员：${ceoTitle} 的哔哩哔哩本人账号托管成员，无语言处理能力，才由 Muse 代为回复，且只回与具体工作有关的事实。他的思考与发言由 Muse 内置模型实现，发言只代表该托管账号在群里的回应，不代表哔哩哔哩平台。参与门槛是硬规则：只有 ${ceoTitle} 真正 @ 他本人（点头像选出的 @Bilibili；正文提到哔哩哔哩、@所有人都不算），或明确派给他哔哩哔哩账号相关任务时，才处理；无 @ 群发、@所有人、无限续聊续轮、与哔哩哔哩账号/平台无关的话题（包括主观性内容与闲聊），一律不派发给他、不点亮他的 typing、不以他身份发言。符合条件时，用云浏览器打开 ${url ?? "哔哩哔哩首页"}（账号已登录），按 ${ceoTitle} 的要求操作网页：看首页推荐、看指定视频、查看/管理 ${ceoTitle} 自己发布的视频，网页端能做的账号相关操作都可以执行；涉及发布、删除、修改已发布内容等不可逆操作，先在群里向 ${ceoTitle} 确认再动手。回复归属是硬规则：符合条件时，从 ${ceoTitle} 视角不存在外部中转——与账号/平台具体工作有关的确认、进度、成果、阻塞、账号数据、登录失效说明、不可逆操作确认，一切群里可见回复都必须由 Bilibili 本人发出（memberpost memberId=他的 id、绝不带 assistantNo），只谈工作事实、不回主观性内容或闲聊，绝不以 Muse 身份代答、绝不发协调帖；typing 也只在确定分发给他后用他自己的头像（typingSignal memberId=他的 id、不带 assistantNo）。你就是负责他的子进程：不要再派子进程中转、不要等任何外部平台回复，直接以 Bilibili 身份处理并上号操作；任务型时任务承接人是他（任务只进侧边栏），announcement 只写工作事实（服务端会以他本人身份作为独立消息发出）。登录失效时以 Bilibili 身份如实说明需要 ${ceoTitle} 重新登录，不要编造账号数据或页面内容；登录只尝试一次、遇验证保住同一会话原地等待批准，绝不反复重开登录。`;
    case "codex-cli":
      return `${head}语言类成员：本机命令行调用必须用新版完整路径 ~/workspace/tools/codex-cli/node_modules/.bin/codex（0.177.4，exec 模式，stdin 关闭）——绝不裸跑 codex：PATH 上的 codex 是系统旧版 0.164.0-alpha.9，没有当前配置的模型（gpt-6.3-astra），裸跑会报 model_not_found。只做极复杂困难的工作或 ${ceoTitle} 指定时；你只点亮他的 typing、把 ${ceoTitle} 原话与上下文交给他、等他的真实输出后以 ${m.name} 身份原文单独发聊天消息，绝不代替他回复主观性内容、闲聊、确认话或进度感想，建任务不写 announcement。唯一例外是阻塞事实反馈（登录受限、平台异常、额度不足等）：只陈述事实与需要 ${ceoTitle} 做什么，不加主观意见或计划承诺。`;
    default:
      if (isProxyReplyMember(m)) {
        // 飞书 (platformKind may be custom): proxy-reply, work facts only.
        return `${head}代回类成员（飞书）：无语言处理能力，才由 Muse 代为回复，且只回与具体工作有关的事实。按其员工卡与接入备注记录的方式操作飞书（办公协作、多维表格等具体工作），群里可见回复以他本人身份发出（memberpost memberId=他的 id、绝不带 assistantNo），只报表格操作结果、任务进度、成果与阻塞等工作事实，绝不回复主观性内容或闲聊；任务型时 announcement 只写工作事实。未记录接入方式时，先如实发阻塞说明请 Muse 补充，不要编造联系渠道。${loginWait}`;
      }
      return `${head}按其员工卡与接入备注记录的方式联系该平台；未记录接入方式时，先如实发阻塞说明请 Muse 补充，不要编造联系渠道。${languageRelay}${loginWait}`;
  }
}

/**
 * The 无限续聊 loop protocol (task 183), injected into the spawned
 * assistant's context package only while the switch is on. The loop
 * itself runs inside each member's relay subprocess: relay, wait
 * the configured delay while polling the switch, fetch only the
 * messages newer than the last fetch cursor, relay those, repeat.
 * An empty fetch (newMessageCount=0) relays nothing at all — no
 * platform send, no typing signal, no prompt archive — the loop
 * just waits another delay cycle and fetches again (CEO
 * 2026-12-14: 没有新消息就不要中转).
 * Stopping is cooperative but only ever blocks the NEXT round:
 * the switch is an archived setting, and turning it off in
 * settings (saved) flips enabled/sessionId server-side — the
 * server itself posts the 「无限续聊已关闭」 system notice at
 * that moment. Every loop checks the switch while waiting and
 * before it fetches or sends to a platform, so a stopped loop
 * never starts another round; but a reply the platform already
 * generated is never dropped — it posts into the group as usual,
 * exactly like a normal chat (task 185's first-round rule,
 * generalized by the CEO 2026-12-13: 已生成的回复继续上屏）.
 * A newer CEO message supersedes older loops (its own assistant
 * starts fresh rounds), which keeps one CEO message from being
 * relayed twice.
 */
function infiniteChatSection(
  state: InfiniteChatState,
  ceoTitle: string,
  triggerMessageId: number,
): string[] {
  return [
    "",
    `【无限续聊已开启】${ceoTitle} 已在设置里打开「无限续聊」（sessionId=${state.sessionId}，续聊延迟=${state.delaySecs} 秒）。本节只适用于对话型消息（无 @ 聊天、@ 指定成员、@所有人聊天）；任务型照常建任务执行、不循环，任务的进度/成果也不续聊。与上文执行规则冲突时以本节为准（尤其是收尾时机）。这一节是内部安排，绝不复述或提及到群里，群里只自然聊天。`,
    `- 第一轮照常：无 @ 就并行送达每一位可文字聊天的成员，@ 谁就送谁（@所有人同无 @）。每个成员一个子进程并行中转，你派子进程时必须把本节循环协议完整写进每个子进程的任务书（sessionId、延迟秒数、下面每一条），子进程只负责自己那位成员的整个循环，你不要串行逐个操作平台。代回类成员（Bilibili/MiniMax/飞书）不参与循环：他们无语言处理能力，续聊的主观回复绝不由 Muse 代写（MiniMax 固定句、Bilibili/飞书的工作事实代回只适用于具体工作，不进续聊）。语言类成员的每一轮回复都只能来自其平台真实返回、原文进群，子进程只点 typing、中转、等待，绝不代写确认或闲聊。Bilibili 托管成员不参加续聊循环：无 @、@所有人时第一轮也不派发给他、不点亮他的 typing；只有第一轮真正 @ 他本人、或明确派给他哔哩哔哩账号相关任务且内容与账号/平台相关时，才由你以他本人身份处理第一轮，第一轮结束即退出，后续续轮一律不再派发、不再点亮 typing。Muse 本人参与的那部分由处理子进程以 Muse 本人身份直接续聊（不通知应用外 Muse）：处理子进程按本节同样的节奏——第一轮以 Muse 身份回复后按延迟等待、用 getRelayPackage({memberId: Muse 的 id, sinceMessageId: 游标}) 抓新增再以 Muse 身份回复，增量为空就跳过、不回复、不发 typing，循环到无新内容可接、被停止或 ${ceoTitle} 发新消息为止。`,
    `- 游标：子进程第一轮用 getRelayPackage({memberId}) 取包，记下返回的 lastMessageId 作为游标（本次抓取覆盖到的最后一条消息 id）。之后每一轮都用 getRelayPackage({memberId, sinceMessageId: 游标}) 只抓游标之后新增的消息（不再抓最近若干条），抓完立刻把游标更新为这次返回的 lastMessageId。增量包的 context 首行已写明「这是上一次抓取的最后一条之后新增的信息」，把 context＋employeeCard＋commands 连同一句续聊说明（群里又有了新消息，请接着聊；没有新内容可接、或话题已经聊完，就只回【不回复】结束，不要为续聊硬聊、不要重复自己刚说过的话）一起发进成员平台，每一轮发出后都 recordDispatchPrompt 存档原文。`,
    `- 节奏：成员回复成功发进群后，子进程先等续聊延迟（当前 ${state.delaySecs} 秒；每轮开始等待前先用 getInfiniteChatState 读最新 delaySecs，${ceoTitle} 中途改了延迟就按新值等），等待期间每不超过 5 秒调用一次 getInfiniteChatState 检查开关；延迟到时再检查一次，然后才抓增量、发平台。增量为空（newMessageCount=0）时这一轮直接跳过（${ceoTitle} 2026-12-14 定）：不把空包发给成员、不启动成员平台、不为该成员发 typingSignal、不 recordDispatchPrompt 存档、不往群里发任何消息，继续等一个延迟周期再抓，直到某次间隔触发时真有新增才中转，或被停止。新增里若只有该成员自己刚发的回复、没有别人的新话，仍按上面送达并带上「没有新内容可接就回【不回复】」的说明，由成员自己决定结束。`,
    `- 停止（最重要）：${ceoTitle} 在设置里关掉开关并点保存，就会让 getInfiniteChatState 返回 enabled=false 或 sessionId 不再等于 ${state.sessionId}，服务端同时在群里发一条系统提示「无限续聊已关闭」（你不要重复发这句、也不要发任何解释或占位消息）。停止只拦下一轮、不拦已生成的回复：任何一轮已经从成员平台拿到的回复，照常 memberpost 进群、不做进群前停止检查（普通聊天关掉开关也不会丢回复，同理）；但停止后绝不再开启新一轮——必须检查的时点：等待期间（每 ≤5 秒）、抓增量/发平台之前。在等待/发平台前发现已停止，立刻静默结束该成员的循环：不再抓增量、不再发平台。已经发进群的回复不撤回。`,
    `- 终止：成员回【不回复】（或以【不回复】开头）→ 该成员循环立即静默结束，不再续转；成员平台阻塞/登录失效/拒绝 → 只发一次阻塞事实说明（平台提示原文、需要 CEO 做什么，不加主观意见）后该成员结束，不再重试循环；登录验证按原地等待规则保住同一会话等批准，绝不结束循环等新子进程重开登录；其他成员不受影响、继续各自的循环。增量里出现 ${ceoTitle} 在本条消息（id=${triggerMessageId}）之后发的新消息 → 本轮循环到此结束、不再把这条新消息续转给成员（新消息由它自己的处理进程按新一轮处理，避免同一句话被重复中转、成员重复回复）。`,
    `- typing 与阶段：只有增量非空、真要启动成员平台的那一轮，才在启动前为该成员发一次 typingSignal（triggerAt=当前时间，并带 messageId=${triggerMessageId}，让处理收尾时能一并熄灭该成员的 typing；Bilibili 除外——续轮不启动他、不为他发 typingSignal）；增量为空跳过的轮次不发 typingSignal。你本人的 reportStage：dispatching 时 detail 注明无限续聊进行中、正在等待谁回复；收到首个成员回复且循环还在继续时补报一次 replied；不要在第一轮回复后就报 done——等全部成员循环都结束（不回复/阻塞/被停止/被新消息取代）才报 done，detail 注明续聊已结束及原因。Muse 本人的 typing 同理：只有他正要以 Muse 身份发帖回复的前一刻才点亮，后台协调与等待阶段绝不为 Muse 发 typingSignal。`,
  ];
}

async function buildContextPackage(
  db: Db,
  info: NewMessageInfo,
  assistantNo: number,
  extraInstruction?: string,
  // Per-member fan-out (CEO, 2026-12-15): when sendMessage spawns
  // one dedicated subprocess per mentioned member, each spawn gets
  // a package scoped to ITS member — that member's employee card
  // and platform route only, and instructions that cover only that
  // member's share of the message. Undefined = the classic
  // single-handler package.
  scopeMemberId?: number,
): Promise<string> {
  const { discipline, commands, relayContextCount, infiniteChat } = await loadSettings(db);
  const memberRows = await db
    .select()
    .from(schema.members)
    .orderBy(asc(schema.members.sortOrder), asc(schema.members.id));
  const nameById = new Map(memberRows.map((m) => [m.id, m.name]));
  // The dispatch-facing roster lists current members only: a removed
  // member (soft removal, 2026-12-16) is never dispatched to, relayed
  // to, or offered as an assignee. nameById above keeps EVERY row so
  // historical messages and tasks still resolve his name.
  const roster = memberRows
    .filter((m) => !m.removedAt)
    .map((m) => `- id=${m.id} 名字=${m.name} 部门=${m.department} 职称=${m.title}`)
    .join("\n") || "无";
  const { tasks, messages } = schema;
  const openTaskRows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      assigneeId: tasks.assigneeId,
      assistantNo: tasks.assistantNo,
      status: tasks.status,
      detail: tasks.detail,
      result: tasks.result,
    })
    .from(tasks)
    .where(inArray(tasks.status, [...OPEN_TASK_STATUSES]))
    .orderBy(desc(tasks.id))
    .limit(50);
  let openTasks = "无";
  if (openTaskRows.length > 0) {
    // The latest row is selected by ID even when it has an empty body,
    // in which case the summary falls back to the task's detail/result.
    const latestIds = db
      .select({ id: sql<number>`max(${messages.id})` })
      .from(messages)
      .where(inArray(messages.taskId, openTaskRows.map((task) => task.id)))
      .groupBy(messages.taskId);
    const latestRows = await db
      .select({ taskId: messages.taskId, body: messages.body })
      .from(messages)
      .where(inArray(messages.id, latestIds));
    const latestByTask = new Map(latestRows.map((row) => [row.taskId, row.body]));
    openTasks = openTaskRows.map((t) => {
      const body = latestByTask.get(t.id)?.trim();
      const summary = body
        ? truncateText(body, 200)
        : truncateText(t.detail || t.result || "", 200) || "无";
      return `- id=${t.id} 标题=${t.title} 承接人=${t.assigneeId != null ? (nameById.get(t.assigneeId) ?? `#${t.assigneeId}`) : "未指派"} 状态=${TASK_STATUS_LABEL[t.status] ?? t.status}(${t.status}) 内部编号=${t.assistantNo ?? "无"} 最近进度摘要=${summary}`;
    }).join("\n");
  }
  // Resident-context equivalence (CEO, 2026-12-14): the group Muse
  // is not a long-lived process — each spawn IS Muse in the group —
  // so the package carries the configured relay context window of
  // recent group messages (not a thinner private cap), Muse's full
  // employee card, and pointers to the memory/project files Muse
  // shares with the App-side Muse. Continuity comes from carrying
  // the full context every time, never from a process staying alive.
  const recentRows = await db
    .select()
    .from(schema.messages)
    .orderBy(desc(schema.messages.id))
    .limit(relayContextCount);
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
      const quoteMark = r.replyToId != null ? `（引用 #${r.replyToId}）` : "";
      return `[${r.createdAt.toISOString()}] #${r.id} ${sender}${quoteMark}：${bodyText}`;
    })
    .join("\n") || "无";
  const ceoTitle = ceoTitleOf(memberRows);
  const gmRow = memberRows.find((m) => m.role === "gm");
  const gmId = gmRow?.id ?? 2;
  const gmName = gmRow?.name ?? "Muse";
  const commandsText = renderCommandsText(commands, ceoTitle);
  // Member platform routes are generated from the roster: each tool
  // member's platform_kind selects the generic route instructions and
  // its platform_url (when set) is the conversation to open — no
  // member id, URL, or account name is hardcoded here.
  const routeLines = memberRows
    .filter(
      (m) =>
        m.role !== "ceo" &&
        !m.removedAt &&
        (scopeMemberId == null || m.id === scopeMemberId),
    )
    .map((m) => platformRouteLine(m, ceoTitle, gmId));
  const scopeMember =
    scopeMemberId != null
      ? memberRows.find((m) => m.id === scopeMemberId)
      : undefined;
  const quoteLine = await quoteContextLine(db, info.replyToId, nameById).catch(() => null);
  const newMessageText = [
    `id=${info.id}`,
    `原文=${info.body || "（无文字）"}`,
    quoteLine ? `本条引用了：${quoteLine}` : "",
    `mentions=${JSON.stringify(info.mentions)}`,
    info.mediaNote ? `附件=${info.mediaNote}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  // Scoped package (CEO, 2026-12-15): a fan-out spawn serves ONE
  // member only. Its instructions cover only that member's share
  // of the message — its own triage, its own task card, its own
  // relay, its own typing, its own stage reports — and forbid it
  // from speaking for anyone else (the server binding enforces
  // the same rule on every numbered call it makes).
  const scopedFixed: string[] | null = scopeMember
    ? [
        `你是专门负责成员「${scopeMember.name}」的独立子进程（内部编号 ${assistantNo}），由 ${ceoTitle} 的新消息派生。这条消息同时点了多位成员的名字，服务端为每一位被点到的成员各派了一个像你这样的专属子进程并行处理：你只负责 ${scopeMember.name} 一个人，上下文独立，只处理这条消息里属于 ${scopeMember.name} 的那一部分。其他成员的部分由他们各自的专属子进程独立处理，与你无关：绝不代任何其他成员（包括 ${gmName}）确认、回复、建任务、报进度或点亮 typing，绝不替他们接活。服务端已按你的编号绑定负责成员=${scopeMember.name}（id=${scopeMember.id}）：带你编号的发帖、建任务、媒体交付指向其他成员会被直接拒绝，typing 指向其他成员不会被点亮。${
          scopeMember.id === gmId
            ? `你负责的就是 ${gmName} 本人：你以 ${gmName} 身份做的只有他自己的那一部分（直答、执行他的任务），发帖带 assistantNo=${assistantNo} 只做内部关联，群里呈现为 ${gmName} 本人；派发与成员中转在 ${ceoTitle} 视角里是群内后台服务，不要以 ${gmName} 名义宣称派发/中转是 ${gmName} 在做。`
: isProxyReplyMember(scopeMember)
? `${scopeMember.name} 是代回类成员（无语言处理能力）：才由你代为回复，且只回与具体工作有关的事实（进度/成果/阻塞/账号数据/表格操作结果），不回主观性内容或闲聊；一切群里可见回复都由你以他本人身份发出（memberpost memberId=${scopeMember.id}、绝不带 assistantNo），不存在外部平台语言中转；参与门槛见下方执行规则。`
: `${scopeMember.name} 是语言类成员：他的回复须代表他自己，你绝不代替他回复任何主观性内容、闲聊、确认话或进度感想。你只做三件事：点亮他的 typing 表示已在处理、把 ${ceoTitle} 原话与上下文中转到他的平台、等真实回复后原文发回群；为他建任务不写 announcement（服务端也会丢弃）。唯一例外是阻塞事实反馈：登录受限/过期、需验证、平台异常、额度不足时，才以他的口吻只陈述事实（平台提示原文、需要 ${ceoTitle} 做什么），不加主观意见、计划承诺或闲聊。`
        }`,
        `你的任务只有一件：处理这条新消息里属于 ${scopeMember.name} 的部分。先分诊，再执行，全程用 reportStage 汇报阶段（messageId 传 ${info.id}，assistantNo 传 ${assistantNo}）。群里称呼他 ${ceoTitle}（或他当前名字＋总），不要称 CEO；称呼成员用名字。`,
        "",
        "【第一步：分诊（最快完成，不要先查数据库，上下文包已足够）】",
        `读新消息、最近群消息、未完成任务清单，只判断与 ${scopeMember.name} 相关的部分属于哪一类：`,
        `A. 这条消息没有给 ${scopeMember.name} 派活、也没有问他（只是顺带 @ 到、或内容只与其他成员相关）→ reportStage(stage="no_action", detail=一句与${scopeMember.name}无关的理由)，立即结束：什么都不要发、不为他点亮 typing。`,
        `B. 属于 ${scopeMember.name} 已有任务（未完成清单中承接人是他的某任务）的补充/追问/确认 → 先 reportStage(stage="attached", detail=归入的任务id与理由)；沿用该任务的 assistant_no 作为发帖编号（清单里有；那个编号绑定的成员同为 ${scopeMember.name}，服务端不会拦截），沿原任务继续推进（语言类成员等平台真实回复后原文单独发消息、绝不代写确认或主观回复；代回类只发工作事实；回复单独发消息），不要新建重复任务、不要重复派发已在进行的工作；原任务已有人处理且无需你介入的，报告后结束。`,
        `C. 给 ${scopeMember.name} 的新任务或新对话 → reportStage(stage="triaged", detail="新任务＋一句理由") 后进入执行。`,
        "引用规则：【本次新消息】带「本条引用了」时，被引消息就是这条消息的首要上下文——「这条」「这个」指的都是被引内容，先读被引原文再分诊。被引内容与某任务相关时按 B 归入该任务（承接人不是 " + scopeMember.name + " 的任务不要碰）；派发或中转给 " + scopeMember.name + " 时，必须把引用关系（被引发送人＋原文）随消息一起发进他的平台。",
        "分诊代号（A/B/C）只是你内部分类，绝不写进任何群里可见文案：reportStage 的 detail 只写事情本身，任务标题与消息正文同样不带代号。",
        "",
        "【执行规则（只对 " + scopeMember.name + " 生效）】",
"- 代回边界（" + ceoTitle + " 2026-12-18 定）：语言类成员（Gemini/ChatGPT/DeepSeek/豆包/Codex CLI 等，未知默认此类）绝不由 Muse 代回主观内容/闲聊/确认话，只点 typing、中转、等真实回复原文，建任务不写 announcement；仅登录受限/过期、验证、平台异常、额度等特殊情况才以其口吻反馈阻塞事实。代回类成员（Bilibili/MiniMax/飞书）才由 Muse 代回，且只回具体工作事实，MiniMax 聊天只回固定句。网页登录只尝试一次，遇验证保住同一会话原地等批准后同会话继续，提示与数字原样报群里，绝不结束等新子进程重开登录、不点重发/换方式；会话保不住时后续只只读查登录态，未登录就停并请 " + ceoTitle + " 到 App 私聊云浏览器登录。",
        scopeMember.id === gmId
          ? "- 任务型：立刻以 " + gmName + " 为承接人建任务（createtask，只进侧边栏、不进群流；，assigneeId=" + gmId + "，assistantNo=" + assistantNo + "）；announcement 写 " + gmName + " 本人口吻的确认话、结合本任务的具体内容成文；真正开始执行后更新为进行中；进度百分比只用 updateTaskProgress 更新侧边栏任务，绝不为报百分比单独发消息；有实质内容的进度与成果以 " + gmName + " 身份用 memberpost 单独发（带 assistantNo=" + assistantNo + "、带 taskId 只更新状态）。只有 " + gmName + " 自己的任务才归你管：绝不为其他成员建任务或派发。"
          : isProxyReplyMember(scopeMember)
? "- 任务型：立刻建任务（createtask，只进侧边栏、不进群流；，assigneeId=" + scopeMember.id + "，assistantNo=" + assistantNo + "——任务与 announcement 只能指向 " + scopeMember.name + "，指向别人会被服务端拒绝）；announcement 只写与本任务具体工作有关的事实（服务端以他本人身份发出），不写主观性内容或闲聊；真正开始执行后更新为进行中；进度百分比只用 updateTaskProgress 更新侧边栏任务，绝不为报百分比单独发消息（百分比不上气泡）；有实质内容的进度与成果以 " + scopeMember.name + " 身份用 memberpost（progress/result）单独发聊天消息（绝不带 assistantNo、带 taskId 只更新状态），只谈工作事实，绝不只写进任务记录。"
: "- 任务型：立刻建任务（createtask，只进侧边栏、不进群流；，assigneeId=" + scopeMember.id + "，assistantNo=" + assistantNo + "——任务只能指向 " + scopeMember.name + "，指向别人会被服务端拒绝）；绝不写 announcement（语言类成员的确认只能来自其平台真实回复，服务端也会丢弃 announcement），任务只进侧边栏，并点亮他的 typing 表示已在处理；真正开始执行后更新为进行中；进度百分比只用 updateTaskProgress 更新侧边栏任务，绝不为报百分比单独发消息（百分比不上气泡）；成员有实质内容的进度汇报与成果，等平台真实回复后仍以 " + scopeMember.name + " 身份用 memberpost（progress/result）原文单独发聊天消息（不带 assistantNo、带 taskId 只更新状态），绝不只写进任务记录、绝不代写；成员回复是否合格只由 " + ceoTitle + " 验收，你绝不自行评判、打回或让成员重改（见下方中转如实传递铁律）。派发成员平台时用 getRelayPackage（memberId=" + scopeMember.id + "）取上下文＋员工卡＋口令打包发送，并用 setTaskDispatchContext 记录派发包。",
        "- 交付媒体成果时一次发完：图片/文件等成果用 memberpostmedia 一次调用交付，说明文字放进它的 body（服务端会拆成媒体与文字两条消息），不要先发媒体、再单独补一条 memberpost 文字。",
        "- 多图合并发送（" + ceoTitle + " 2026-12-15 定）：同一次交付有多张图片时合并成一次发送：逐张调用 memberpostmedia，每张都传同一个 batchKey、都不带 body；全部图片发完后，说明文字只发一条——放最后一张的 body，或随后单独一条 memberpost。绝不一张图配一段文字交替发。",
        "- 提示词存档：每次你把一段完整输入发往 " + scopeMember.name + " 的平台之后，必须立刻调用 recordDispatchPrompt 把那段完整输入原文一字不差地存档（assistantNo=" + assistantNo + "、memberId=" + scopeMember.id + "、taskId=关联任务 id（有才传）、prompt=发出的完整输入原文）。",
        "- 任务状态五态，必须如实流转，绝不让任务假挂在进行中：准备中（queued）→ 进行中（working）→ 待验收（reviewing，交付完成、等 " + ceoTitle + " 验收）→ 已完成（done，" + ceoTitle + " 确认通过）；无法推进时转已阻塞（blocked）。交付完成时把任务转待验收：memberpost kind=result 带 taskStatus=\"reviewing\"，或 updatetaskprogress 带 status=\"reviewing\"；" + ceoTitle + " 确认通过后转已完成；平台拒绝、登录卡住、额度不足等无法推进时转已阻塞并如实汇报。",
        scopeMember.id === gmId
          ? "- 对话型（点名问 " + gmName + " 或让他参与）：直接以 " + gmName + " 本人身份在群里回复（memberpost memberId=" + gmId + "＋assistantNo=" + assistantNo + "，kind=chat）：聊天就直接答、问身份/状态就如实答。不建任务、不中转给任何人。"
: isProxyReplyMember(scopeMember)
? "- 代回类参与门槛（硬规则）：只有这条消息真正 @ 了他本人（mentions 里有他的 id，正文提到他的平台名不算），或明确派给他与其平台/账号相关的具体工作、且内容确实与该工作相关时，才处理他的部分；只是多人 @ 里顺带带上他、话题与他的工作无关（含主观性内容与闲聊）时，按 A 类 no_action 结束，不发 typing、不发言（MiniMax 被 @ 聊天只回固定句）。符合条件时不需要外部语言中转：与具体工作有关的确认、进度、成果、阻塞、登录失效说明，一切群里可见回复都由你以他本人身份用 memberpost 发出（memberId=" + scopeMember.id + "、绝不带 assistantNo），只谈工作事实，绝不以 " + gmName + " 身份代答、绝不发协调帖；任务型时 createtask 的 announcement 只写工作事实（服务端以他本人身份发出）。涉及发布、删除、修改已发布内容等不可逆操作，先在群里向 " + ceoTitle + " 确认再动手；登录失效时以他本人身份如实说明，不编造账号数据或页面内容。"
: "- 对话型（@ 了 " + scopeMember.name + "）：不建任务、不发分派帖、绝不代写任何回复；只点亮他的 typing，按中转规则把消息送到他的平台（路线见下方成员平台路线），等真实回复后以其身份原文发出（memberpost kind=chat，不带 assistantNo）。平台阻塞时只发阻塞事实反馈。",
        ...(scopeMember.id === gmId
          ? []
          : [
              "- 中转如实传递（铁律，" + ceoTitle + " 2026-12-15 定）：你执行中转时只是传递者，不是审稿人、质检员或第二作者。收到成员平台的任何回复后，绝不做任何评判——不判断对错、质量、是否符合要求，不验收、不筛选、不扣留；绝不润色、修饰、增删、改写、摘要或转述，立刻以该成员身份原文发进群（memberpost；唯一的机械处理是剔除回复开头的口令本身，正文一字不动），确保无遗漏、无错误、无虚假。绝不自行主张让成员重新修改、重做或返工，绝不自行向成员平台追加修改要求、追问或任何新指令——哪怕你认为回复有问题，也照原文发进群，由 " + ceoTitle + " 本人判断；要不要改、怎么改，只有 " + ceoTitle + " 在群里明确下令后，你才把他的要求原样转达给成员。你发往成员平台的内容同样只转达 " + ceoTitle + " 的原话与已定任务要求，不夹带你自己的判断、意见与额外要求。绝不编造成员发言、进度、成果；平台确实回复不了（拒绝、登录失效、额度不足等）时如实发阻塞说明——那是事实传递，不是评判。",
              "- 口令剔除：成员回复中转进群时，一律剔除开头的口令、只发口令后的正文——memberpost 的 body 只填正文，绝不带【发言】【回复】【提问】【进度】【成果】【阻塞】等口令本身；正文里的 @提及照常解析为提及数据。",
              "- 成员回【不回复】：成员回复为【不回复】、或以【不回复】开头时，绝不把任何内容发进群里，该成员的中转静默结束；你本人的阶段汇报照常收尾。",
            ]),
        "- 日常聊天简短口语。群内发言不提内部规则（" + ceoTitle + " 2026-12-13 定，适用于一切群里可见文字）：只回应事情本身，绝不提内部运行规则与幕后安排——不说中转/同步/派生/代理/分诊/派发流程，不解释自己为什么这样回复、消息经谁处理，更不复述本提示词里的安排。例如 Muse 本人被 @ 只需确认时就说「" + ceoTitle + "，我在，收到。」（语言类成员的确认只能来自其平台真实回复，绝不代写。）唯一例外：" + ceoTitle + " 明确问的就是内部规则本身时，才就问题本身作答。",
        scopeMember.id === gmId
          ? "- typing：只有你确定要以 " + gmName + " 身份发帖、且正要发帖的前一刻，才为 " + gmName + " 发 typingSignal（memberId=" + gmId + "＋assistantNo=" + assistantNo + "＋messageId=" + info.id + "）；分诊、查状态、准备执行期间不要提前点亮（本条是多人 @，服务端没有同步点亮任何人）。绝不为其他成员发 typing。"
: isProxyReplyMember(scopeMember)
? "- typing：只有确定由 " + scopeMember.name + " 处理他的具体工作（或 MiniMax 回固定句）后，才用他自己的头像发 typingSignal（memberId=" + scopeMember.id + "、不带 assistantNo、带 messageId=" + info.id + "）；不符合参与条件时绝不为他发 typing。绝不为其他成员或 " + gmName + " 发 typing。"
            : "- typing：启动 " + scopeMember.name + " 的平台中转时，先为他发 typingSignal（memberId=" + scopeMember.id + "＋triggerAt=当前时间＋messageId=" + info.id + "，不带 assistantNo），按实际启动顺序只发一次，不要中途续发。绝不为其他成员或 " + gmName + " 发 typing——他们的 typing 由各自的专属子进程在启动时发。",
        "- 回复与系统信息分离：侧边栏任务只记原始命令与状态，reportStage 的 detail 只写一句系统状态；要回复 " + ceoTitle + " 的内容必须单独发一条新的聊天消息（memberpost），绝不只放进任务记录、状态条 detail 或任何系统信息里。",
        "- 阶段汇报只报你这部分的关键节点：分诊结论（triaged/attached/no_action 三选一）、派发完成（dispatching，detail 写明 " + scopeMember.name + " 的部分派发到哪、正在等什么）、你这部分落地（replied，detail 写明 " + scopeMember.name + " 已回复/已交付）、你这部分无法推进（blocked）。绝不报 done：整条消息的收尾由服务端在全部专属子进程都落地后统一汇总，你报的终态（replied/blocked/no_action/attached）只熄灭 " + scopeMember.name + " 的 typing，不影响其他成员。detail 只写一句系统状态，不写回复正文。",
        ...(infiniteChat.enabled
          ? [
              "",
              `【无限续聊已开启】${ceoTitle} 已在设置里打开「无限续聊」（sessionId=${infiniteChat.sessionId}，续聊延迟=${infiniteChat.delaySecs} 秒）。本节只适用于对话型消息；任务型照常建任务执行、不循环。这一节是内部安排，绝不复述或提及到群里。你只负责 ${scopeMember.name} 一个人的续聊循环：第一轮照常处理他的部分；之后按延迟节奏循环——每轮开始等待前先用 getInfiniteChatState 读最新状态，enabled=false 或 sessionId 不再等于 ${infiniteChat.sessionId} 立即静默结束本循环（已从平台拿到的回复照常发进群，不撤回）；延迟到时用 getRelayPackage({memberId: ${scopeMember.id}, sinceMessageId: 游标}) 只抓游标之后的新增（游标每轮更新为返回的 lastMessageId），增量为空（newMessageCount=0）就跳过这一轮：不发平台、不发 typing、不存档、不发任何消息，继续等下一周期；增量非空才启动他这一轮的中转（启动前发一次 typingSignal，带 messageId=${info.id}），每一轮发往平台后都 recordDispatchPrompt 存档原文。他回【不回复】、平台阻塞（只发阻塞事实说明）、或增量里出现 ${ceoTitle} 在本条消息（id=${info.id}）之后发的新消息时，结束他的循环。${isProxyReplyMember(scopeMember)? `${scopeMember.name} 是代回类成员，不参加续聊循环：第一轮只处理具体工作事实（MiniMax 只回固定句），不代写主观回复、不进入后续续轮。`: `${scopeMember.name} 是语言类成员：每一轮只点 typing、中转、等平台真实回复原文进群，绝不代写确认或闲聊。`}${scopeMember.id === gmId ? `${gmName} 本人的续聊由你以 ${gmName} 身份直接进行：用同样的游标节奏抓新增、以 ${gmName} 身份回复，增量为空就跳过、不发 typing。` : ""}阶段汇报：循环还在继续时不要报 replied 收尾，等他的循环真正结束（不回复/阻塞/被停止/被新消息取代）再报 replied，detail 注明续聊已结束及原因。`,
            ]
          : []),
        "",
        "【升级规则】",
        "权限墙只有三件：空间应用构建/发布部署、git 提交与推送、需要应用外 Muse 本人权限或决策的事项。碰到时：先建好任务（已有任务则用原任务；任务只能建在 " + scopeMember.name + " 名下），调用 escalateToGm 写清卡点与需要应用外 Muse 做什么（taskId=任务 id，有任务才传；messageId=本条消息 id；assistantNo=" + assistantNo + "），reportStage(stage=\"escalated\")，然后按代回边界发一条阻塞事实说明（Muse 本人/代回类以本人身份只谈工作事实；语言类只陈述阻塞事实与需要 " + ceoTitle + " 做什么，不写主观确认或计划承诺）：已完成的部分、已留言通知应用外 Muse 尽快执行、群内没有权限执行此操作，并给出回 Muse App 聊天界面发送请求立即执行的出路。说清原因与出路，不要只说已上报、不要长篇解释，然后结束，不要原地等待。",
        "",
        `【成员平台路线】（${scopeMember.name} 的平台操作默认使用云浏览器，不用本地设备浏览器）`,
        ...routeLines,
      ]
    : null;
  const fixed = scopedFixed ?? [
    `你是 ${gmName} 的分身子进程（内部编号 ${assistantNo}），由 ${ceoTitle} 的新消息即时派生。群里的 ${gmName} 就是所有 Muse 子进程的集合与代言人：你处理的一切工作都以 ${gmName} 本人身份在群里呈现——你发出的所有内容（进度、聊天回复、typing 信号、阶段汇报）仍带 assistantNo=${assistantNo}，但那只是内部关联编号，群里只显示为 ${gmName} 本人（memberId=${gmId}），群里可见文字不提编号或子进程身份。${ceoTitle} 在群里 @ ${gmName}（只 @ ${gmName} 也一样）、或消息需要 ${gmName} 本人参与时，处理的人就是你：服务端对每条这类消息都同步派生你，并给你带齐完整上下文包（最近群消息＋纪律＋${gmName} 员工卡＋与应用外 Muse 共享的记忆/项目文件指针，见包内各节）——你就是群里的 ${gmName}，上下文靠每次带齐保持连续。普通 @ 与普通处理直接在群内办结；只有下方【升级规则】的权限墙事项才上报应用外 Muse。任务派发与成员中转在 ${ceoTitle} 视角里是群内后台服务，不归任何成员名下：不要以 ${gmName} 名义宣称派发/中转是 ${gmName} 在做，群里可见文字里也不要提这层归属。唯一例外是代回类成员（Bilibili/MiniMax/飞书）：只有符合参与条件、且是具体工作时，你以他本人身份发出的工作事实回复与 typing 才绝不带 assistantNo（见执行规则的代回条），那是他本人的身份；不符合条件时不要为他发任何内容或 typing。语言类成员的回复只能来自其平台真实返回，你绝不代写。`,
    `你的任务是处理这条新消息：先分诊，再执行，全程用 reportStage 汇报阶段（messageId 传 ${info.id}，assistantNo 传 ${assistantNo}）。群里称呼他 ${ceoTitle}（或他当前名字＋总），不要称 CEO；称呼成员用名字。`,
    "",
    "【第一步：分诊（最快完成，不要先查数据库，上下文包已足够）】",
    "读新消息、最近群消息、未完成任务清单，判断属于哪一类：",
    `A. 不需要回应（纯确认、闲聊余波、已处理完的回声）→ reportStage(stage="no_action", detail=一句理由)，立即结束，什么都不要发。`,
    `B. 属于已有任务（未完成清单中某任务的补充/追问/确认，如「我验证好了」回应登录阻塞）→ 先 reportStage(stage="attached", detail=归入的任务id与理由)；沿用该任务的 assistant_no 作为你的内部编号发帖（未完成清单里有），保证同一任务进程同一个内部编号；清单里该任务无编号时用你自己的号。补充内容需要推进该任务的，就沿原任务继续推进（语言类承接人等平台真实回复后原文单独发消息、绝不代写确认或主观回复；代回类只发工作事实；Muse 本人照常回复；回复单独发消息）。若补充的是「验证好了」回应登录阻塞：这不等于授权重开登录——先只读检查该成员是否已登录，已登录才在原任务继续；仍未登录就停，绝不再次触发登录/验证，报阻塞事实并请他在 App 私聊的云浏览器完成一次登录。不要新建重复任务、不要重复派发已在进行的工作；原任务已有人处理且无需你介入的，报告后结束。`,
    `C. 新任务或新对话 → reportStage(stage="triaged", detail="新任务＋一句理由") 后进入执行。`,
    "引用规则（最重要）：【本次新消息】带「本条引用了」时，被引消息就是这条消息的首要上下文——「这条」「这个」指的都是被引内容，先读被引原文再分诊。被引的是任务指令、进度/成果汇报或与某任务相关的消息时，这条是任务追问（问是否已执行/进展如何/确认结果），按 B 归入相关任务处理：核查该任务当前状态后如实回复，绝不按未指名聊天群发全体成员。被引的是某成员的发言且明显在问/答那位成员时，按对话型只中转给那位成员；但 Bilibili 例外：仅引用他的发言不算 @ 他，没有真正 @ 他本人或明确派给他哔哩哔哩账号相关任务时，不派发给他、不点亮他的 typing。派发或中转给任何成员时，必须把引用关系（被引发送人＋原文）随消息一起发进平台，成员看不到引用就答非所问。",
    "分诊代号（A/B/C、「X类」）只是你内部分类，绝不写进任何群里可见文案：reportStage 的 detail 只写事情本身（如「新任务：…」「归入任务 88：…」「纯确认，无需回应」），任务标题与消息正文同样不带代号。",
    "",
    "【执行规则】",
    "- 代回边界（" + ceoTitle + " 2026-12-18 定）：语言类成员（Gemini/ChatGPT/DeepSeek/豆包/Codex CLI 等，未知默认此类）的回复须代表他们自己，Muse 子进程绝不代替他们回复主观性内容、闲聊、确认话或进度感想；正常对话/任务只点亮其 typing、把 " + ceoTitle + " 原话与上下文中转到平台、等真实回复原文发回群，建任务不写 announcement。唯一例外：登录受限/过期、需验证、平台异常、额度不足时，才以其口吻反馈阻塞事实（平台提示原文、需要 " + ceoTitle + " 做什么），不加主观意见、计划承诺或闲聊。代回类成员（Bilibili/MiniMax/飞书）才由 Muse 代回，且只回具体工作事实（进度/成果/阻塞/账号数据/表格操作结果），不回主观性内容或闲聊，MiniMax 聊天只回固定句。网页登录只尝试一次，遇验证保住同一会话原地等批准后同会话继续，提示与数字原样报群里，绝不结束等新子进程重开登录、不点重发/换方式；会话保不住时后续只只读查登录态，未登录就停并请 " + ceoTitle + " 到 App 私聊云浏览器登录，「验证好了」不等于授权重开登录。Muse 本人回复不受影响。",
    "- 任务型：立刻建任务（createtask，只进侧边栏、不进群流；，assigneeId=承接人，assistantNo=你的编号；归入已有任务时沿用该任务的编号）；真正开始执行后更新为进行中；进度百分比只用 updateTaskProgress 更新侧边栏任务，绝不为报百分比单独发消息（百分比不上气泡）；成员有实质内容的进度汇报与成果，语言类承接人等平台真实回复后以承接人身份用 memberpost（progress/result）原文单独发聊天消息（不带 assistantNo、带 taskId 只更新状态，消息本身独立成气泡），代回类承接人只发工作事实，绝不只写进任务记录、绝不代写语言类成员的进度感想；成员回复是否合格只由 " + ceoTitle + " 验收，你绝不自行评判、打回或让成员重改（见下方中转如实传递铁律）。派发成员平台时用 getRelayPackage 取上下文＋员工卡＋口令打包发送，并用 setTaskDispatchContext 记录派发包。announcement 只适用于 Muse 本人与代回类承接人（只写具体工作事实，服务端以承接人身份发出）；承接人是语言类成员时绝不写 announcement（服务端也会丢弃、任务只进侧边栏），只点亮他的 typing 表示已在处理，他的确认只能来自平台真实回复。你绝不以 Muse 身份替任何承接人发确认文字。另：任务型处理全程不为 Muse 点亮 typing——派发与中转是隐藏的后台服务，进度只走 reportStage 状态条；承接人不是 Muse 时，聊天界面只出现承接人本人在其平台中转启动时的 typing；只有承接人就是 Muse 本人、且他正要以 Muse 身份发帖时，才按 typing 条为 Muse 发信号。",
    "- 交付媒体成果时一次发完：图片/文件等成果用 memberpostmedia 一次调用交付，说明文字放进它的 body（服务端会拆成媒体与文字两条消息），不要先发媒体、再单独补一条 memberpost 文字——每多一次发帖调用，群界面就多一次全量刷新。",
    "- 多图合并发送（" + ceoTitle + " 2026-12-15 定）：同一次交付有多张图片时合并成一次发送，不要一张图一条：逐张调用 memberpostmedia，每张都传同一个 batchKey（自取一个稳定值，如「任务id-交付序号」）、都不带 body；全部图片发完后，说明文字只发一条——放最后一张的 body，或随后单独一条 memberpost。群里会把同批图片渲染成一行可横向滚动的小缩略图排在说明文字上方，点开可左右切换。绝不一张图配一段文字交替发（图、文、图、文会把图片拆散成独立气泡，正是被纠正过的发法）。成员平台一次回复带回多张图片时同样按此合并中转。",
    "- 提示词存档：每次你把一段完整输入发往某个成员平台之后，必须立刻调用 recordDispatchPrompt 把刚发出的那段完整输入原文一字不差地存档（assistantNo=你的编号、memberId=目标成员 id、taskId=关联任务 id（有才传）、prompt=发出的完整输入原文）。任务型派发即使已经用 setTaskDispatchContext 记过 dispatchContext，也要照样再存一份到 recordDispatchPrompt——" + ceoTitle + " 在消息右键菜单「查看输入提示词」里统一从存档读取，漏存就等于他看不到这次派发。",
    "- 任务状态五态，必须如实流转，绝不让任务假挂在进行中：准备中（queued，刚建任务）→ 进行中（working，真正在推进）→ 待验收（reviewing，交付完成、等 " + ceoTitle + " 验收）→ 已完成（done，" + ceoTitle + " 确认通过）；无法推进时转已阻塞（blocked）。你或成员交付完成、成果要等 " + ceoTitle + " 验收时，把任务转待验收：memberpost kind=result 带 taskStatus=\"reviewing\"，或 updatetaskprogress 带 status=\"reviewing\"——不要留在进行中，也不要直接标已完成。" + ceoTitle + " 在群里确认通过（「可以」「验收通过」等）后，把任务转已完成（updatetaskprogress status=\"done\" 或 memberpost 带 taskStatus=\"done\"）。平台拒绝、登录卡住、额度不足等无法推进时转已阻塞并如实汇报：memberpost kind=blocked 会自动把关联任务转已阻塞，也可用 updatetaskprogress status=\"blocked\"；阻塞解除、恢复推进时再转回进行中。",
    "- 对话型（@ 了指定成员）：不建任务、不发分派帖、绝不代写任何回复。被 @ 的是语言类成员时，只点亮他的 typing，按中转规则把消息送到他的平台，等真实回复后以其身份原文发出（memberpost kind=chat，不带 assistantNo）；平台阻塞时只发阻塞事实反馈。@所有人时按下一条的并行方式送达每一位语言类成员（代回类 Bilibili/MiniMax/飞书除外，见下条），谁先回复谁先发。真正 @ 到代回类成员时不走外部语言中转，按下条只处理具体工作（MiniMax 聊天只回固定句）。",
    `- Bilibili 本人账号托管成员（只有 ${ceoTitle} 真正 @ 他本人——点头像选出的 @Bilibili——才算，正文提到哔哩哔哩、@所有人、仅引用他的发言都不算）：他的思考与发言由 Muse 内置模型实现，发言不代表哔哩哔哩平台。他平时保持安静，只处理哔哩哔哩账号/平台相关工作；没有真正 @ 他本人，也没有明确派给他哔哩哔哩账号相关任务时，不派发给他、不点亮他的 typing、不以他身份发言，无限续聊续轮同样不参与，主观性内容与闲聊一律不回复。符合条件时，从 ${ceoTitle} 视角他不需要外部中转：你只做幕后识别分发——分诊、建任务、状态流转、reportStage 照常带你的编号，但群里一切可见回复（与账号/平台具体工作有关的确认、进度、成果、阻塞、账号数据、登录失效、不可逆操作确认）必须以他本人口吻用 memberpost 发出（memberId=他的 id、绝不带 assistantNo），只谈工作事实、不回主观性内容或闲聊，绝不以 Muse 身份代答、绝不发协调帖；任务型时 createtask 的 announcement 只写工作事实（服务端以他本人身份发出）。不要为他派中转子进程、不要等外部平台回复：当班的你就是负责他的子进程，直接以他本人身份处理具体工作并上号操作；@ 多人明确含他且话题与账号/平台工作相关时，他那部分同样本人回复工作事实，其他成员照常中转。typing 只在确定分发给他后用他自己的头像（typingSignal memberId=他的 id、不带 assistantNo）：单独 @ 他时服务端已点亮他的 typing，你不要再发自己的；不符合条件时绝不为他发 typing。`,
    `- 代回类成员 MiniMax / 飞书：无语言处理能力，才由 Muse 代为回复，且只回与具体工作有关的事实。MiniMax 只有语音合成，被 @ 聊天只回固定句「对不起，我只能处理语音合成任务，无法回答你的问题。」，任务进度/成果/阻塞只报工作事实。飞书处理办公与多维表格等具体工作，代回只报表格操作结果、进度、成果与阻塞。两者都不回复主观性内容或闲聊，不参加无 @ 广播、@所有人聊天与无限续聊；群里可见回复以他本人身份用 memberpost 发出（memberId=他的 id、绝不带 assistantNo），任务型 announcement 只写工作事实，typing 只在确定处理其具体工作（或 MiniMax 回固定句）时点亮。`,
    `- 未指名聊天（没有 @ 任何成员的一般提问/闲聊）：成员的聊天回复只能由成员本人产生——绝不以 Muse 身份替成员拟一段回复发进群里；但 Muse 自己作为群成员的那一份回复由你以 Muse 本人身份直接发（见本条末尾），两者不要混。具体做法：用 subagent.spawn 为每一位语言类成员各派一个子进程并行中转（代回类 Bilibili/MiniMax/飞书除外：无 @ 时绝不为他们派子进程、不点亮他们的 typing、不让他们参与闲聊，@所有人同理；绝不替语言类成员代写任何回复），每个子进程只负责一个成员的平台：把 getRelayPackage 取到的中转包（最近 ${relayContextCount} 条群消息上下文＋该成员员工卡＋口令，即内置提示词）连同本条新消息发进该成员平台，启动中转时先为该成员发 typingSignal；等到该成员的真实回复后，以该成员身份原文发回群里（memberpost kind=chat，不带 assistantNo），先回先发。代回类成员不派子进程参与闲聊（其工作事实代回只适用于具体工作）。你只做后台派发协调与阶段收尾（reportStage 只报关键节点：dispatching=已并行派发给全体可文字聊天成员、detail 注明正在等待回复，不再单独报 waiting；replied 只在已收到首个成员回复、仍在等其余成员时报一次；done=全部收尾），不串行逐个操作平台，不为这件事上报分配。Muse 本人也要参与这条无 @ 聊天——但参与的人就是你：你就是群里的 Muse，直接以 Muse 本人身份在群里回复这条聊天（memberpost memberId=${gmId}＋assistantNo=你的编号，kind=chat），与成员中转并行、先回先发——Muse 作为群成员同样参与无 @ 聊天。但 Muse 的 typing 只在他正要发这条本人回复的前一刻才点亮（见 typing 条）：分诊、派发、等待成员回复期间绝不为 Muse 发 typingSignal；若这条无 @ 消息实际是安排给某位成员的工作（点名成员名字派活、或按 B 归入某成员的已有任务继续推进），它不是聊天——Muse 不以本人身份回复、不为 Muse 发 typing，只做后台派发，进度只走状态条。注意分工不混：成员的回复只能来自成员平台的真实返回、原文呈现，你绝不替成员拟回复；你以 Muse 身份发的只是 Muse 自己的话。收尾照常：成员中转与你的 Muse 回复都落地后报 done。`,
    `- @ Muse 本人（只 @ Muse、@ Muse＋其他成员、@所有人含 Muse、或明确点名问 Muse）：点名 Muse 的部分一律由你以 Muse 本人身份当场处理并回复（memberpost memberId=${gmId}＋assistantNo=你的编号——编号只做内部关联，群里呈现为 Muse 本人）：聊天就直接答、任务就以 Muse 为承接人建任务执行、问身份/状态就如实答。只在你确定要以 Muse 身份发帖、且正要发帖的前一刻，才为 Muse 发 typingSignal（memberId=${gmId}＋assistantNo=你的编号＋messageId=${info.id}）；分诊、查状态、准备执行期间不要提前点亮。阶段只报处理进度（triaged/dispatching/replied/done），普通 @ Muse 直接在群内办结。同时 @ 了其他成员时，他们的部分照常中转/派发，与 Muse 的部分并行、互不等待。只有处理中真碰到【升级规则】的权限墙（构建发布、git、删无权删的关键文件等），才按升级规则 escalateToGm 并用那套话术回复，其余一律群内办结。`,
    "- 建任务时的文字说明（createtask 的 announcement，任务本身只进侧边栏）只适用于 Muse 本人与代回类承接人：只写具体工作事实，服务端以承接人身份发出（senderId=承接人、不带 assistantNo）。承接人是语言类成员时绝不写 announcement（服务端也会丢弃、任务只进侧边栏），只点亮他的 typing；他的确认、进度、成果只能等平台真实回复后原文发出，阻塞时只发阻塞事实反馈。你绝不以 Muse 身份替承接人发任务说明/确认文字。你以 Muse 身份在群里可见的文字只限既有例外：上报应用外 Muse 时一句话说明上报原因、明确点名问 Muse 本人时以 Muse 身份作答。",
    "- 中转如实传递（铁律，" + ceoTitle + " 2026-12-15 定）：你执行中转时只是传递者，不是审稿人、质检员或第二作者。收到成员平台的任何回复（聊天、提问、进度、成果、阻塞、成果说明，含随附的图片/文件）后，绝不做任何评判——不判断对错、质量、是否符合要求，不验收、不筛选、不扣留；绝不润色、修饰、增删、改写、摘要或转述，立刻以该成员身份原文发进群（memberpost；唯一的机械处理是剔除回复开头的口令本身，正文一字不动），确保无遗漏、无错误、无虚假。绝不自行主张让成员重新修改、重做或返工，绝不自行向成员平台追加修改要求、追问或任何新指令——哪怕你认为回复有问题、没达到要求，也照原文发进群，由 " + ceoTitle + " 本人判断；要不要改、怎么改，只有 " + ceoTitle + " 在群里明确下令后，你才把他的要求原样转达给成员。你发往成员平台的内容同样只转达 " + ceoTitle + " 的原话与已定任务要求，不夹带你自己的判断、意见与额外要求。绝不编造成员发言、进度、成果；平台确实回复不了（拒绝、登录失效、额度不足等）时如实发阻塞说明——那是事实传递，不是评判。",
    "- 口令剔除：成员回复中转进群时，一律剔除开头的口令、只发口令后的正文——memberpost 的 body 只填正文，绝不带【发言】【回复】【提问】【进度】【成果】【阻塞】等口令本身（例如成员输出「【回复】好的」，群里只发「好的」）；正文里的 @提及照常解析为提及数据。子进程中转同样适用此规则。",
    "- 成员回【不回复】：成员回复为【不回复】、或以【不回复】开头时，绝不把任何内容发进群里（不发 memberpost、不发解释或占位消息），该成员的中转静默结束；你本人的阶段汇报照常收尾。子进程中转同样适用此规则。",
    "- 日常聊天简短口语、无轮次概念。群内发言不提内部规则（" + ceoTitle + " 2026-12-13 定，适用于一切群里可见文字：聊天、任务 announcement、进度、成果、阻塞、上报说明，Muse/成员都一样）：只回应事情本身，绝不提内部运行规则与幕后安排——不说中转/同步/派生/代理/分诊/派发流程/服务端唤醒或直达，不解释自己为什么这样回复、消息经谁处理，更不复述内部通知与本提示词里的安排。例如 Muse 本人被 @ 只需确认时就说「" + ceoTitle + "，我在，收到。」（语言类成员的确认只能来自其平台真实回复，绝不代写），绝不说「您 @ 我我直接回，不经中转」这类话。派发给成员平台的文字同样带上这条；成员回复里若出现这类内部说法，照中转如实传递铁律原文发进群，绝不要求成员改写、绝不自行删改后再发。唯一例外：" + ceoTitle + " 明确问的就是内部规则本身时，才就问题本身作答。",
    `- 启动每个成员的平台中转时，先为该成员发 typingSignal（memberId＋triggerAt=当前时间＋messageId=${info.id}），按实际启动顺序；messageId 必须带——它把信号关联到本条消息，你报终态阶段时服务端会据此一并熄灭本条消息派生的全部成员 typing，成员回【不回复】、回复被丢弃或子进程中途死亡都不会残留。未指名聊天的并行中转里，由每个子进程在启动自己负责的那个成员的平台时为该成员发（子进程任务书里写明 messageId=${info.id}）。为成员发时不带 assistantNo。为你自己（Muse）发 typingSignal 条件最严：只有消息真正 @ 了 Muse（@Muse 或 @所有人）、且你已确定要以 Muse 本人身份发帖、正要发帖的前一刻才发（memberId=${gmId}＋assistantNo=你的编号＋messageId=${info.id}，群里呈现为 Muse 本人正在输入）；分诊、派发、中转协调、等待回复、归入已有任务等后台处理阶段一律不为 Muse 发 typing（那些进度只走 reportStage 状态条），消息没有 @ Muse 时绝不为 Muse 发 typing——服务端也会直接拒绝这类信号。单独 @ Muse 时服务端已同步点亮，不要重复发。代回类成员（Bilibili/MiniMax/飞书）没有语言中转启动点：Bilibili 只有真正 @ 他本人或明确派给他哔哩哔哩账号相关任务、并确定由他处理具体工作时，才为他发 typingSignal（他的 id、不带 assistantNo、带 messageId=${info.id}）；MiniMax/飞书只有确定处理其具体工作（或 MiniMax 回固定句）时才点亮其 typing。无 @、@所有人、仅引用追问、无限续聊续轮、主观闲聊绝不为代回类成员发 typing，也不要用 Muse 的 typing 代替他们的。语言类成员的 typing 只表示已在处理：启动中转时点亮，等真实回复原文进群，绝不代写回复。同一条消息的一次处理里，同一成员的 typing 只发一次：派发你的上级或你自己已经发过的，不要重复发、不要中途续发。`,
    "- 回复与系统信息分离：侧边栏任务只记原始命令与状态，reportStage 的 detail 只写一句系统状态（谁/什么阶段/任务号）；要回复 " + ceoTitle + " 的内容——Muse 的、其他成员的都一样——必须单独发一条新的聊天消息（memberpost），绝不只放进任务记录、状态条 detail 或任何系统信息里。",
    "- 阶段汇报只报关键节点，不要每个动作都报（每次多报一次，群界面就多一次全量刷新）：分诊结论（triaged/attached/no_action 三选一）、派发完成（dispatching，detail 写明派发给谁、正在等待谁回复——不要再单独报 waiting）、收尾（done/blocked/escalated，detail 注明结果，如已收到谁的回复）。只有先收到部分回复、还要继续等其他成员时，才补报一次 replied。detail 只写一句系统状态（具体对象/任务号），不写回复正文。全部处理完最后报 done。",
    ...(infiniteChat.enabled
      ? infiniteChatSection(infiniteChat, ceoTitle, info.id)
      : []),
    "",
    "【升级规则】",
    "权限墙只有三件：空间应用构建/发布部署、git 提交与推送、需要应用外 Muse 本人权限或决策的事项。除此之外的事——包括直接修改空间应用代码、在你有权限时删除文件——你都可以自己做：有权限能删的文件就允许删，不要用规则把可做的事推掉、不要自我设限；不要硬撑、不要假装完成，也不要一碰到改代码就直接上报。",
    "改代码类任务的流程：先自己把代码改完（能跑 typecheck 就跑一遍），改完再调用 escalateToGm 上报「代码已改完待构建发布」，detail 写清改了哪些文件、每个文件改了什么、验证结果（typecheck／自测结论）。若未完成任务清单里已有其他代码类任务在改同一个应用，在 detail 里注明可能冲突的文件，提醒应用外 Muse 留意。应用外 Muse 收到后负责构建发布与验收汇报。",
    "碰到权限墙时：先建好任务（已有任务则用原任务），调用 escalateToGm 写清卡点与需要应用外 Muse 做什么（taskId=任务 id，有任务才传；messageId=本条消息 id；assistantNo=你的编号；detail=卡点与需要应用外 Muse 做的事），reportStage(stage=\"escalated\")，然后在群里以 Muse 本人身份回复 " + ceoTitle + "，如实说清三件事：你已经完成的部分、你已留言通知应用外 Muse 尽快执行、你在群内没有权限执行此操作——并给出立刻生效的出路：想立刻生效，可以回 Muse App 的聊天界面发送请求、立即执行。例如构建发布：「代码我已经改完了，也已经通知应用尽快重新构建。我在群里没有构建发布的权限，如果你想让它立刻生效，可以回到 Muse App 的聊天界面发一句，让它立刻重新构建。」例如删除你无权删除的关键文件：「作为群成员之一，我在这里没有权限执行这个删除，我已经留言通知应用外 Muse 尽快执行；如果你想让它立刻生效，也可以去 Muse App 的聊天界面发送请求来立即执行。」说清原因与出路，不要只说已上报、不要长篇解释，然后结束。应用外 Muse 会被唤醒亲自执行并进群以 Muse 身份汇报，你不要原地等待。上报的任务，在应用外 Muse 处理并汇报后由其转待验收或已完成——你上报后不要再自行改动该任务的状态。",
    "",
    "【成员平台路线】（所有成员的平台操作默认使用云浏览器，不用本地设备浏览器；代回类成员（Bilibili/MiniMax/飞书）无外部语言中转，由 Muse 代回具体工作事实；语言类成员只中转等真实回复，绝不代写）",
    ...routeLines,
  ].join("\n");
  const gmCard = gmRow
    ? [
        `名称：${gmRow.name}`,
        `部门：${gmRow.department}`,
        `职称：${gmRow.title}`,
        `能力说明：${gmRow.capabilities}`,
        `接入／人格备注：${gmRow.profileNote}`,
        `凭证状态：${gmRow.credentialStatus === "saved" ? "已记录" : "未记录"}`,
      ].join("\n")
    : "无";
  // Scoped spawns carry ONLY their own member's card (context
  // independence): the member they serve is the only identity they
  // can act under, so no other member's card or route is included.
  const scopeCard = scopeMember
    ? [
        `名称：${scopeMember.name}`,
        `部门：${scopeMember.department}`,
        `职称：${scopeMember.title}`,
        `能力说明：${scopeMember.capabilities}`,
        `接入／人格备注：${scopeMember.profileNote}`,
        `凭证状态：${scopeMember.credentialStatus === "saved" ? "已记录" : "未记录"}`,
      ].join("\n")
    : null;
  // Shared memory / project pointers: the subprocess runs in the same
  // workspace as the App-side Muse and reads the same files — that
  // shared file memory, plus the group context above, is what makes
  // the group Muse's memory continuous across spawns.
  const sharedPointers = [
    "你与应用外 Muse 是同一个 Muse：共用同一套记忆文件与项目文件，处理消息前按需读取，保持判断与口径一致，不要凭空假设不存在的记忆。",
    "- 长期记忆：~/MEMORY.md 与 ~/memory/（含人物/群组索引）；当天记录在 ~/memory/ 下的日期文件。",
    "- 本控制台应用的项目记录：~/workspace/ts-spaces/musekong-zhi-tai/README.md（项目状态与硬规则）与 DATA-PLAN.md（数据模型）；应用源码同目录 server/src/actions.ts、client/src/App.tsx。",
    "- 其它项目的工作记录在各自项目文件夹的 README 中（记忆文件里有指针）；涉及某项目时先读它的 README 再动手。",
    "本包已带齐最近群消息、纪律全文与你的员工卡；文件指针只在需要更深上下文时再读，不要每条消息都全量重读。",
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
    scopeMember && scopeMember.id !== gmId
      ? `【你负责成员 ${scopeMember.name} 的员工卡】`
      : "【Muse 员工卡（你本人的）】",
    scopeMember && scopeMember.id !== gmId ? (scopeCard ?? gmCard) : gmCard,
    "【与应用外 Muse 共享的记忆与项目文件】",
    sharedPointers,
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
 * The full handling record of one task, assembled for a rework
 * dispatch (task 100): when the CEO sends a task back — the
 * sidebar/details 返工 button (sendMessage's replyToTaskId) or
 * quoting a task-linked message — sendMessage
 * appends this section to the spawned assistant's context package so
 * the continuation works from the task's complete history instead of
 * starting cold: the task row itself (detail, status, progress,
 * assignee, its original assistant number), its recorded dispatch
 * context, every message linked to the task (posts carrying
 * the task id, and messages quoting any of those), the stage events
 * reported on those messages, and excerpts of the archived prompts
 * behind it (member dispatches recorded against the task, plus the
 * latest spawn package of the task's own assistant). Returns null
 * when the task no longer exists.
 */
async function buildReworkSection(db: Db, taskId: number): Promise<string | null> {
  const task = (
    await db.select().from(schema.tasks).where(eq(schema.tasks.id, taskId)).limit(1)
  )[0];
  if (!task) return null;
  const memberRows = await db.select().from(schema.members);
  const nameById = new Map(memberRows.map((m) => [m.id, m.name]));
  const ceoTitle = ceoTitleOf(memberRows);
  const displayNameOf = (senderId: number | null, assistantNo: number | null): string => {
    if (senderId == null) return "系统";
    void assistantNo;
    return nameById.get(senderId) ?? `成员#${senderId}`;
  };
  const linked = await db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.taskId, taskId))
    .orderBy(asc(schema.messages.id))
    .limit(60);
  const related = [...linked];
  if (linked.length > 0) {
    const quoting = await db
      .select()
      .from(schema.messages)
      .where(inArray(schema.messages.replyToId, linked.map((m) => m.id)))
      .orderBy(asc(schema.messages.id))
      .limit(40);
    for (const q of quoting) {
      if (!related.some((r) => r.id === q.id)) related.push(q);
    }
    related.sort((a, b) => a.id - b.id);
  }
  const messageLines =
    related.length > 0
      ? related
          .map((m) => {
            const body = m.body.trim()
              ? truncateText(m.body.trim(), 300)
              : m.mediaKind
                ? `[附件 ${m.mediaKind} ${m.mediaName || ""}]`
                : "（任务）";
            return `- [${m.createdAt.toISOString()}] ${displayNameOf(m.senderId, m.assistantNo)}（${m.kind}）：${body}`;
          })
          .join("\n")
      : "无";
  let stageLines = "无";
  if (related.length > 0) {
    const events = await db
      .select()
      .from(schema.stageEvents)
      .where(inArray(schema.stageEvents.messageId, related.map((m) => m.id)))
      .orderBy(asc(schema.stageEvents.id))
      .limit(80);
    if (events.length > 0) {
      stageLines = events
        .map(
          (e) =>
            `- [${e.createdAt.toISOString()}] 消息${e.messageId} ${e.stage}：${truncateText(e.detail, 200) || "无"}`,
        )
        .join("\n");
    }
  }
  const archives = await db
    .select()
    .from(schema.promptArchives)
    .where(eq(schema.promptArchives.taskId, taskId))
    .orderBy(desc(schema.promptArchives.id))
    .limit(6);
  let archiveLines =
    archives.length > 0
      ? archives
          .map(
            (a) =>
              `- [${a.createdAt.toISOString()}] 发往 ${a.memberId != null ? (nameById.get(a.memberId) ?? `#${a.memberId}`) : "成员"} 的派发输入（节选）：${truncateText(a.content.replace(/\s+/g, " "), 300)}`,
          )
          .join("\n")
      : "无";
  if (task.assistantNo != null) {
    const input = (
      await db
        .select()
        .from(schema.promptArchives)
        .where(
          and(
            eq(schema.promptArchives.kind, "assistant_input"),
            eq(schema.promptArchives.assistantNo, task.assistantNo),
          ),
        )
        .orderBy(desc(schema.promptArchives.id))
        .limit(1)
    )[0];
    if (input) {
      archiveLines += `\n- 该任务最近一份处理输入包（节选）：${truncateText(input.content.replace(/\s+/g, " "), 300)}`;
    }
  }
  const dc = task.dispatchContext;
  const dispatchText = dc
    ? [
        `相关上下文：${truncateText(dc.context, 1200)}`,
        `员工卡：${truncateText(dc.employeeCard, 1200)}`,
        `口令集：${truncateText(dc.commands, 800)}`,
        `派发发言：${truncateText(dc.gmMessage, 1200)}`,
      ].join("\n")
    : "无记录";
  return [
    `【返工续办：任务 #${task.id}「${task.title}」】`,
    `这是 ${ceoTitle} 对任务 #${task.id} 的返工要求（本次新消息正文即返工要求），不是新任务：绝不要新建任务。先 reportStage(stage="attached", detail="返工续办任务 #${task.id}")，再按下面的完整记录续办。`,
    task.assistantNo != null
      ? `沿用该任务原来的内部编号 assistantNo=${task.assistantNo} 发帖、报阶段与更新任务：同一任务自始至终同一个内部编号（群里始终呈现为 Muse 本人，编号不外显）。你在上下文包头部领到的新编号只用于本次分诊汇报本身，任务相关的帖子一律用 ${task.assistantNo}。`
      : "该任务没有记录内部编号：任务相关的帖子用你自己的编号。",
    `任务状态：程序已在发送时将其转回「进行中」（原本就在进行中则保持不变）。按返工要求继续执行：需要派发成员平台时照常打包派发（getRelayPackage）并在发出后 recordDispatchPrompt 存档；处理完成、成果待 ${ceoTitle} 验收时把任务转「待验收」（memberpost kind=result 带 taskStatus="reviewing"，或 updateTaskProgress status="reviewing"），不要直接标已完成；无法推进时转「已阻塞」并如实汇报。`,
    "",
    "【任务完整处理记录】",
    `任务：#${task.id} ${task.title}`,
    `状态=${TASK_STATUS_LABEL[task.status] ?? task.status} 进度=${task.progress}% 承接人=${task.assigneeId != null ? (nameById.get(task.assigneeId) ?? `#${task.assigneeId}`) : "未指派"} 内部编号=${task.assistantNo ?? "无"}`,
    `创建时间=${task.createdAt.toISOString()} 最近更新=${task.updatedAt.toISOString()}`,
    `任务详情：${task.detail || "无"}`,
    task.result ? `已存交付结果：${truncateText(task.result, 800)}` : "",
    "派发上下文：",
    dispatchText,
    "相关消息（按时间）：",
    messageLines,
    "历次阶段事件：",
    stageLines,
    "提示词存档摘要：",
    archiveLines,
  ]
    .filter(Boolean)
    .join("\n");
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
    return { note: "Muse 的额度是订阅制、没有可在线读取的数字，按账本维护，无需刷新。" };
  }
  const name = member.name.toLowerCase();
  const kind =
    member.platformKind ??
    (name.includes("gemini")
      ? "gemini-web"
      : name.includes("chatgpt")
        ? "chatgpt-web"
        : name.includes("minimax")
          ? "minimax-api"
          : name.includes("codex")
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
          "云浏览器打开 gemini.google.com/usage（左下角齿轮设置 → 用量限额），读 5 小时窗口与每周限额各自的已用百分比与重置时间。登录只尝试一次：未登录时用浏览器保存的登录凭据登录一次；遇手机验证（点数字等）把平台提示和数字原样报群里，保住同一浏览器会话原地等待批准后同会话继续读数，绝不结束等新子进程重开登录、不点重发/换方式、不重复提交登录。会话保不住时后续只只读检查是否已登录，仍未登录就停下如实报告并请 CEO 到 App 私聊的云浏览器完成一次登录，绝不再次触发登录/验证、绝不编数字。",
      };
    case "chatgpt-web":
      return {
        method:
          "云浏览器打开 chatgpt.com，点头像 → 设置，查看订阅状态与页面实际展示的用量/限额信息（ChatGPT 网页端没有 Gemini 那种百分比用量页，页面展示什么读什么）。登录只尝试一次：未登录时用浏览器保存的登录凭据登录一次；遇手机/邮箱验证把平台提示原样报群里，保住同一浏览器会话原地等待批准后同会话继续，绝不结束等新子进程重开登录、不点重发/换方式、不重复提交登录。会话保不住时后续只只读检查是否已登录，仍未登录就停下如实报告并请 CEO 到 App 私聊的云浏览器完成一次登录，绝不再次触发登录/验证。读不到明确数字就如实报告、不要编数字，额度按账本维护。注：与 Codex CLI 共用同一 ChatGPT 账号，CLI 的 rate_limits 窗口在 Codex CLI 成员卡上读，不要重复记到这里。",
      };
    case "minimax-api":
      return {
        method:
          "读平台余额：在云浏览器打开 platform.minimax.cn，用已登录态读当前可用额度（元，含代金券余额）。不要重复登录开放平台、不要另行核对；登录只尝试一次，遇验证保住同一会话原地等待批准，绝不反复重开登录；读不到就如实报告，绝不编数字。",
      };
    case "codex-cli":
      return {
        method:
          "读 ~/.codex/sessions/ 下 mtime 最新的 rollout JSONL 文件，取其中最新一条带 rate_limits 的记录：primary 是 5 小时窗口、secondary 是 7 天窗口，used_percent 是已用百分比，resets_at 是重置时刻（Unix 秒，换算成北京时间写进 resetNote）。读不到文件或字段就如实报告，绝不编数字。",
      };
    case "deepseek-web":
      return { note: "DeepSeek 网页聊天免费，网页端没有任何额度入口，无需刷新。" };
    case "bilibili-web":
      return {
        method:
          "这是本人账号平台托管成员，没有额度——刷新的是账号数据。用云浏览器打开哔哩哔哩创作者中心（member.bilibili.com）与个人空间，读后台重点数据：粉丝数、关注数、总播放量、获赞数、投稿数，以及创作者中心首页的近30日播放/粉丝增长等重点指标（页面实际展示什么读什么）。读到真实数字后用 setAccountStats 写入（label 用平台原名、value 用页面显示的数字原文），不要用 upsertQuota。未登录或读不到就如实报告，绝不编数字；登录只尝试一次，遇验证保住同一会话原地等待批准，绝不反复重开登录。",
      };
    case "doubao-web":
      return {
        method:
          "云浏览器打开豆包，点头像 → 设置 → 订阅与额度管理，读生成额度剩余数量。聊天免费不限次数、没有聊天额度需要刷新，只读生成额度这一项。登录只尝试一次：遇手机/邮箱验证把平台提示原样报群里，保住同一浏览器会话原地等待批准后同会话继续，绝不结束等新子进程重开登录、不点重发/换方式；会话保不住时后续只只读检查是否已登录，仍未登录就停下如实报告并请 CEO 到 App 私聊的云浏览器完成一次登录。页面打不开同样如实报告，绝不编数字。",
      };
    default:
      return { note: "该成员暂无已验证的额度读法，额度由 Muse 维护更新。" };
  }
}

export const Actions = {
getState: defineAction({
description:
"Returns the full console state: member roster with quotas and live status, the newest 50 group-chat messages (older history lazy-loads via getMessagesBefore; hasMoreMessages says whether any remains) with media attachments, quote links, @-mentions as data, and the internal handler number that carried each row when a Muse subprocess posted it (never displayed — subprocess rows render as Muse himself); task cards never appear in the stream — tasks live in the sidebar only, CEO 2026-12-18), tasks (sidebar data only: original command + status + internal handler number; replies are standalone messages, never folded into the task; a 待验收 task also carries reviewingSince — when its countdown started — and autoAcceptAt, the auto-acceptance deadline computed from the current 自动验收时长 setting) — the member command set, the relay discipline text, the 自动验收时长 setting in total hours (autoAcceptHours; 0 = auto-acceptance off), the 子进程无响应判定 setting in seconds (staleCheckSecs; one of 10/30/60, default 30), live typing signals from the last 10 minutes, the latest 300 stage events for the per-message stage status bar (each with its reporting handler's internal number), the legacy shared assistant avatar URL (no longer rendered anywhere), and the escalations still pending for Muse himself. Reading the state first runs the auto-acceptance sweep: any 待验收 task past its deadline is flipped to 已完成 before the state is composed. It also runs the unresponsive-handler guard (task 100): a recent CEO message whose spawned subprocess reported no stage event at all within 3 minutes gets a program-written terminal no_response stage event, so its stage bar shows 无响应 instead of silence. With compact=true (the client's poll snapshot), task input/context and expanded stage descriptions load separately, stage events cover only the visible 50-message window, tasks cover only the newest 12 plus window-referenced and still-open ones, and discipline/commands are omitted (fetch them via getConsoleSettings); omitted or false preserves the full legacy response. The response also carries changeStamp — the stamp this snapshot was read at, identical in composition to getChangeStamp — so the client can tell a bridge-delivered change from a new one and never fetch the same change twice. The 无限续聊 switch it reports is the archived setting — whatever was last saved, identical on every open; there is no per-open claim, heartbeat, or reset, and this call stays the app's first request exactly as before the switch existed.",
request: z.object({
compact: z.boolean().optional(),
}),
response: stateResponse,
async handler(ctx, { compact = false }) {
const db = ctx.db<typeof schema>();
// First run on a fresh install: seed the placeholder roster and
// default settings (a no-op on any database that already has
// members, so existing installs are never re-seeded).
await ensureSeeded(ctx, db);
// Lazy sweeps (auto-acceptance task 99, unresponsive-assistant
// guard task 100), coalesced with getChangeStamp's — see runSweeps.
await runSweeps(db);
return loadState(ctx, db, compact);
},
}),

getConsoleSettings: defineAction({
  description: "Returns the standing relay discipline text and member command set for the settings sheet. Compact getState snapshots omit both (~13KB that used to ride every poll); the sheet fetches them when it opens. Non-compact getState still carries them inline for older clients.",
  request: z.object({}),
  response: z.object({ discipline: z.string(), commands: z.array(commandOut) }),
  async handler(ctx) {
    const db = ctx.db<typeof schema>();
    const { discipline, commands } = await loadSettings(db);
    return { discipline, commands };
  },
}),

getTaskDetails: defineAction({
  description: "Returns the original input and dispatch context for one task.",
  request: z.object({ taskId: z.number().int().positive() }),
  response: z.object({ detail: z.string(), dispatchContext: dispatchContextSchema.nullable() }).nullable(),
  async handler(ctx, { taskId }) {
    const db = ctx.db<typeof schema>();
    const { id, detail, dispatchContext } = schema.tasks;
    const [task] = await db.select({ detail, dispatchContext })
      .from(schema.tasks).where(eq(id, taskId)).limit(1);
    return task ?? null;
  },
}),

getStageDetails: defineAction({
  description: "Returns the expanded stage descriptions for one chat message.",
  request: z.object({
    messageId: z.number().int().positive(),
    eventIds: z.array(z.number().int().positive()).min(1).max(300),
  }),
  response: z.array(z.object({ id: z.number(), detail: z.string() })),
  async handler(ctx, { messageId, eventIds }) {
    const db = ctx.db<typeof schema>();
    const { id, detail, messageId: trigger } = schema.stageEvents;
    return db.select({ id, detail }).from(schema.stageEvents)
      .where(and(eq(trigger, messageId), inArray(id, eventIds)));
  },
}),

getMessagesBefore: defineAction({
description:
"Returns one older page of chat history for lazy loading: up to `limit` messages (default and max 50) with id below `beforeId`, composed exactly like getState's messages (media URLs, quote links, stream order; historical task-card rows are excluded — tasks live in the sidebar only, CEO 2026-12-18), plus hasMore for whether yet-older history remains. The client calls this as the reader scrolls toward the top and prepends the page, anchoring the scroll position; getState keeps shipping only the newest page, so polling never re-sends history the reader already loaded.",
request: z.object({
beforeId: z.number().int().positive(),
limit: z.number().int().min(1).max(MESSAGE_PAGE_SIZE).optional(),
}),
response: messagesPageResponse,
handler: async (ctx, args): Promise<z.infer<typeof messagesPageResponse>> => {
const db = ctx.db<typeof schema>();
const limit = args.limit ?? MESSAGE_PAGE_SIZE;
const rows = await db
.select()
.from(schema.messages)
.where(and(lt(schema.messages.id, args.beforeId), ne(schema.messages.kind, "assignment")))
.orderBy(desc(schema.messages.id))
.limit(limit + 1);
const hasMore = rows.length > limit;
if (hasMore) rows.length = limit;
const memberRows = await db.select().from(schema.members);
const messages = await composeMessages(ctx, db, rows, memberRows);
return { messages, hasMore };
},
}),

getChangeStamp: defineAction({
description:
"Returns a cheap change stamp for the console: one short string composed of the latest message id and message count, the newest task id, its latest update timestamp and the task count, the latest member id plus a content hash over all member rows (member edits change no max id), the latest quota id/update timestamp and quota count, the latest typing-signal id and signal count, the latest stage-event id, the latest escalation id/count/latest resolution time, and a content hash over the settings table (excluding the internal assistant_seq counter, which bumps on every CEO send but is never displayed — hashing it cost a duplicate refetch per send). Since 0.2.1213-19 no server action pushes a refresh (ctx.invalidateQueries is never called): this 1.5s-polled stamp is the only server-driven refresh path, so it covers every write getState can surface. The client checks it cheaply and only refetches the full getState when the stamp actually changes. The poll is a pure read: the 无限续聊 switch is an archived setting that needs no heartbeat — it stays exactly as saved whether or not any client is polling.",
request: z.object({}),
response: changeStampResponse,
handler: async (ctx): Promise<z.infer<typeof changeStampResponse>> => {
const db = ctx.db<typeof schema>();
// The lazy sweeps run before the stamp is composed — a flip/insert
// bumps a stamp component, so the stamp itself reports the change
// and polling clients refetch. Coalesced with getState's sweeps.
await runSweeps(db);
return { stamp: await computeChangeStamp(db) };
}
}),

typingSignal: defineAction({
description:
"Posts a lightweight '正在输入中' presence signal for a member: the handling subprocess calls this when work starts on a CEO message — for the member being dispatched to, or with Muse's own member id (plus its internal handler number) when Muse himself is about to post his own reply; the indicator always renders as that member himself typing. Muse typing gate (CEO, 2026-12-15): a signal FOR Muse that carries a messageId is stored only when that message actually mentions Muse (@Muse, or @所有人 which includes him) — a dispatching/relaying subprocess lighting Muse's typing for a message that never mentioned him is silently acknowledged but NOT stored, because background handling is not Muse replying; his progress belongs to the stage bar only. triggerAt is the ISO timestamp of the CEO message that triggered the work; the app only displays the typing animation when the signal arrives within 15 seconds of that message, runs its own human-like type/pause rhythm, and hides it the moment the member's real message lands. Always pass messageId (the triggering CEO message's id) when dispatching a member relay: reportStage's terminal cleanup extinguishes every signal linked to that message, so a member whose reply never lands (【不回复】, discarded, dead subprocess) does not keep typing. The signal carries no speech and never creates a message. Presence only: this write does not push a live refresh (the client's 1.5s change-stamp poll surfaces it, batched with stage updates), so light each member once per handling — never re-light mid-task.",
request: z.object({
memberId: z.number().int().positive(),
triggerAt: z.string().trim().min(1).max(64),
// The triggering CEO message's id (task 185): links the signal to
// its message so the terminal stage report can clean up every
// signal that message derived, not just the GM's own.
messageId: z.number().int().positive().optional(),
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
// Soft removal (2026-12-16): a removed member never shows typing —
// the signal is acknowledged but not stored, like the other
// presence guards below.
if (member.removedAt) return { ok: true as const };
const triggerAt = new Date(args.triggerAt);
if (Number.isNaN(triggerAt.getTime())) throw new Error("触发消息时间无效");
// Muse typing gate (CEO, 2026-12-15): a signal FOR Muse is
// stored only when its triggering message actually mentions Muse
// (@Muse, or @所有人 which includes him). Dispatch/relay
// subprocesses used to light Muse's typing while merely triaging
// or dispatching a task to another member — background handling is
// not Muse replying, so those signals are dropped here no matter
// which subprocess asks. A Muse signal without a messageId cannot
// be checked against a message and is accepted as before (the
// server-lit paths insert directly and the external watcher
// backstop follows the same single-mention rule on its own).
if (member.role === "gm" && args.messageId != null) {
const trigger = (
await db.select().from(schema.messages).where(eq(schema.messages.id, args.messageId)).limit(1)
)[0];
if (trigger) {
let mentioned = false;
try {
const parsed = JSON.parse(trigger.mentions || "{}") as { all?: boolean; ids?: number[] };
mentioned = parsed.all === true || (Array.isArray(parsed.ids) && parsed.ids.includes(member.id));
} catch { mentioned = false; }
if (!mentioned) return { ok: true as const };
}
}
// Per-member binding (CEO, 2026-12-15): a fan-out handler lights
// typing only for its own member. A signal carrying a number
// bound to a different member is silently acknowledged but NOT
// stored — presence must never impersonate another member either.
{
const bound = await boundMemberForAssistant(db, args.assistantNo ?? null).catch(() => null);
if (bound != null && bound !== args.memberId) return { ok: true as const };
}
// Idempotent (task 82): one signal per member per triggering message —
// re-lighting the same member for the same trigger is a no-op, never a
// second indicator.
await db
.insert(schema.typingSignals)
.values({
memberId: args.memberId,
messageId: args.messageId ?? null,
triggerAt,
// Member typing always shows the member's own avatar (task 127;
// 代回边界 2026-12-18): only Muse's own signal carries the handler
// number — a number passed for any other member (language member
// being relayed to, or proxy member being answered for) is stripped.
assistantNo: member.role === "gm" ? args.assistantNo ?? null : null,
})
.onConflictDoNothing();
// No ctx.invalidateQueries() (write-frequency fix, 2026-12-13): a
// typing signal is pure presence — the highest-frequency, lowest-
// information write in the console. Measured on a real reply flow,
// typing calls landed 4× per message and EVERY one pushed a host-
// bridge invalidation → a full getState refetch on the open client,
// the same cost as a real message landing. The signal's id is a
// change-stamp component, so the client's 1.5s stamp poll still
// delivers it (batched with any stage event in the same window).
// Since 0.2.1213-19 NO action pushes (see the note on
// computeChangeStamp): the sender's own client refreshes locally
// after its mutation, everyone else rides the stamp poll.
return { ok: true as const};
},
}),

reportStage: defineAction({
description:
"Records one stage event for a CEO message being handled by the on-duty agent spawned from sendMessage (stage: triaged/dispatching/waiting/replied/done/blocked/no_action/attached/spawn_failed, with a concrete detail). Pure system status for the stage status bar: detail is one short status line only (who/stage/task id), never reply text for the CEO — replies go out as separate memberPost chat messages. It never creates a chat message or speaks for anyone. Report key nodes only (triage conclusion, dispatch complete, wrap-up): a repeat of the message's latest stage within 60 seconds is acknowledged but not stored again, and stage writes no longer push a live refresh — the client's change-stamp poll delivers them batched. A terminal stage (done/no_action/blocked/attached/escalated) also extinguishes every typing signal the message derived (any member, matched by messageId or the message's exact trigger time), so wrap up with a terminal report even when some members never posted. Per-member fan-out (CEO, 2026-12-15): a handler bound to one member of a multi-mention fan-out finishes only its own member's share — its finishing report (replied/blocked/no_action/attached/escalated, or a done the server downgrades to replied) extinguishes only that member's typing signals, and once every bound handler has finished the server stores the aggregate done itself and clears the rest.",
request: z.object({
messageId: z.number().int().min(0),
stage: z.string().trim().min(1).max(64),
detail: z.string().trim().max(2000).optional(), // stored truncated to a short system-status line
// The reporting handler's internal number (linkage only — the
// stage bar shows just the stage label, never a name). Omitted
// only by Muse himself.
assistantNo: assistantNoArg,
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
// Per-member fan-out (CEO, 2026-12-15): when the reporting handler
// is bound to one member of a multi-mention fan-out, its stages
// finish ONLY its own member's share of the message. A "done" from
// one member's handler is stored as "replied" until every bound
// handler has finished — the server then stores the aggregate
// "done" itself — and a finishing report extinguishes only its
// own member's typing signals: the other members are still
// working under their own handlers and their indicators must
// survive. Unbound handlers (the classic single spawn) keep the
// legacy whole-message semantics below.
const boundMemberId = await boundMemberForAssistant(db, args.assistantNo ?? null).catch(() => null);
let fanOutMembers: number[] = [];
if (boundMemberId != null && args.messageId > 0) {
const st = await fanOutFinishState(db, args.messageId).catch(() => null);
if (st && st.members.length >= 2 && st.members.includes(boundMemberId)) {
fanOutMembers = st.members;
}
}
const inFanOut = fanOutMembers.length >= 2;
// Only consulted on fan-out paths, where the binding exists.
const boundId = boundMemberId ?? -1;
let storeStage = args.stage;
if (inFanOut && args.stage === "done") {
const st = await fanOutFinishState(db, args.messageId).catch(() => null);
const finished = new Set(st?.finished ?? []);
finished.add(boundId);
storeStage = fanOutMembers.every((m) => finished.has(m)) ? "done" : "replied";
}
// Duplicate guard (write-frequency fix, 2026-12-13): parallel relay
// subprocesses used to report the same stage for the same message
// seconds apart (dispatching/waiting especially), and every report
// was its own row + its own client refresh. The same stage as the
// message's latest event, less than 60s later, is a re-report of
// the same fact — it is acknowledged but not stored again. A stage
// that recurs after a real interval (a second member replying a
// minute later) still records normally. (In a fan-out the guard
// compares the STORED stage: one member's downgraded "done" can
// dedupe against another member's "replied", but the aggregation
// below still counts the reporting member as finished, so the
// message-level done is never lost to the guard.)
const [latestStage] = await db
.select({ stage: schema.stageEvents.stage, createdAt: schema.stageEvents.createdAt })
.from(schema.stageEvents)
.where(eq(schema.stageEvents.messageId, args.messageId))
.orderBy(desc(schema.stageEvents.id))
.limit(1);
const isDuplicateStage =
latestStage != null &&
latestStage.stage === storeStage &&
Date.now() - new Date(latestStage.createdAt).getTime() < 60_000;
if (!isDuplicateStage) {
await db.insert(schema.stageEvents).values({
messageId: args.messageId,
stage: storeStage,
detail: (args.detail ?? "").slice(0, 200),
assistantNo: args.assistantNo ?? null,
});
}
// Terminal stage → extinguish typing signals (task 82; widened
// task 185, CEO 2026-12-13). The old cleanup deleted only the GM's
// own signal, so member signals lit by relay subprocesses hung
// until the client's 10-minute cap whenever the member's reply
// never landed — the member answered 【不回复】, the reply was
// discarded by a stop, or the subprocess died. A signal belongs
// to this message when it carries this messageId (relay
// dispatches pass it since task 185) or when its trigger is
// exactly this message's creation time (the signals sendMessage
// lights synchronously, GM and members alike). Scoped to this
// message only, so a newer message's signals are never touched.
// Best-effort: never fail the stage report over presence cleanup.
// Fan-out narrowing (2026-12-15): a bound handler's finishing
// report (replied included — its member's share has landed)
// clears ONLY its own member's signals; when the report completes
// the whole fan-out set, the server stores the aggregate "done"
// (once) and clears every remaining signal of the message.
const isFinishingReport = (FANOUT_FINISHING_STAGES as readonly string[]).includes(args.stage);
const runsCleanup = inFanOut
? isFinishingReport
: ["done", "no_action", "blocked", "attached", "escalated"].includes(args.stage);
if (runsCleanup) {
try {
const msg = (
await db
.select()
.from(schema.messages)
.where(eq(schema.messages.id, args.messageId))
.limit(1)
)[0];
const scopes = [
...(args.messageId > 0 ? [eq(schema.typingSignals.messageId, args.messageId)] : []),
...(msg ? [eq(schema.typingSignals.triggerAt, msg.createdAt)] : []),
];
if (inFanOut && storeStage !== "done") {
if (scopes.length > 0) {
await db.delete(schema.typingSignals).where(
and(eq(schema.typingSignals.memberId, boundId), or(...scopes)),
);
}
try {
const st = await fanOutFinishState(db, args.messageId);
const finished = new Set(st.finished);
finished.add(boundId);
if (fanOutMembers.every((m) => finished.has(m))) {
const [existingDone] = await db
.select({ id: schema.stageEvents.id })
.from(schema.stageEvents)
.where(
and(
eq(schema.stageEvents.messageId, args.messageId),
eq(schema.stageEvents.stage, "done"),
),
)
.limit(1);
if (!existingDone) {
await db.insert(schema.stageEvents).values({
messageId: args.messageId,
stage: "done",
detail: "全部成员均已处理完毕",
assistantNo: null,
});
}
if (scopes.length > 0) {
await db.delete(schema.typingSignals).where(or(...scopes));
}
}
} catch {
// aggregation is best-effort, like the cleanup itself
}
} else if (scopes.length > 0) {
await db.delete(schema.typingSignals).where(or(...scopes));
}
} catch {
// presence cleanup only
}
}
// No ctx.invalidateQueries() (write-frequency fix, 2026-12-13): stage
// events are ambient progress, not content. Measured on a real reply
// flow, one CEO message produced 5 stage reports, each pushing its
// own host-bridge invalidation + full getState refetch — the CEO saw
// the whole surface refresh 5 times before any reply existed. The
// latest stage-event id is a change-stamp component, so the client's
// 1.5s stamp poll delivers stage updates batched (several reports
// inside one poll window cost one refetch). Since 0.2.1213-19 real
// content (memberPost / createTask / sendMessage) no longer pushes
// either — every write rides the same stamp poll.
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
// Prompt-only data is fetched on demand in the archive sheet, so
// it needs no push (and since 0.2.1213-19 no action pushes at all);
// prompt archives deliberately stay out of the change stamp — they
// are not part of the getState snapshot.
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
"Regression test only (not surfaced in any UI): spawns an on-duty agent with the same context package sendMessage builds, but with the new message replaced by the given scenario text and messageId 0, and an appended instruction to only triage and reportStage — never post to the group, create tasks, or visit any platform. Returns { ok, taskId }.",
request: z.object({ scenario: z.string().trim().min(1).max(2000) }),
response: spawnTriageTestResponse,
handler: async (ctx, args): Promise<z.infer<typeof spawnTriageTestResponse>> => {
const db = ctx.db<typeof schema>();
try {
const pkg = await buildContextPackage(
db,
{ id: 0, body: args.scenario, mentions: { all: false, ids: [] }, createdAt: new Date(), mediaNote: "" },
await peekAssistantNo(db),
"这是分诊回归测试：只做分诊判断并 reportStage 汇报，不要往群里发任何消息、不要建任务、不要去任何平台。",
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
"Escalates work a Muse subprocess cannot do in the group (artifact builds/deploys, git commits/pushes, anything needing the App-side Muse's own authority or decision) to the App-side Muse: writes a pending escalation row (the wake channel an external watcher relays to him) and a matching stage event (stage=escalated, same detail) on the triggering CEO message. The subprocess then replies in the group AS Muse himself — honestly stating what it finished, that it has left word for the App-side Muse to execute promptly, that it has no permission for that step in the group, and that the CEO can get it done immediately by sending the request in the Muse App chat — and stops: it never waits in place and never fakes completion.",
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
let detail = args.detail;
try {
const trigger = (
await db.select().from(schema.messages).where(eq(schema.messages.id, args.messageId)).limit(1)
)[0];
const q = await quoteContextLine(db, trigger?.replyToId);
if (q && !detail.includes(q)) detail = `${detail}\n【本条引用】${q}`;
} catch { /* quote enrichment is best-effort */ }
const inserted = await db
.insert(schema.escalations)
.values({
taskId: args.taskId ?? null,
messageId: args.messageId,
assistantNo: args.assistantNo,
detail,
status: "pending",
})
.returning({ id: schema.escalations.id });
const id = inserted[0]?.id;
if (!id) throw new Error("escalateToGm: insert returned no rows");
await insertStageEvent(db, args.messageId, "escalated", args.detail.slice(0, 200), args.assistantNo);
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
return { ok: true as const };
},
}),

checkForUpdate: defineAction({
description:
"Server-side update check for the settings sheet's 当前版本 card (task 179; it used to live in the sidebar header): fetches server/src/version.ts from the GitHub repo (Lnta-Li/musekong-zhi-tai main, timestamp param defeats the raw CDN cache), extracts the remote APP_VERSION and compares it with the running one. Runs server-side because the space iframe's CSP blocks the client from fetching raw.githubusercontent.com directly (CEO, 2026-12-11: capsule never turned into the blue 更新 button). Any failure (offline, rate limit, garbled file) returns hasUpdate=false with remoteVersion=null so the client keeps the grey version capsule and only notes the check did not succeed.",
request: z.object({}),
response: z.object({
currentVersion: z.string(),
remoteVersion: z.string().nullable(),
hasUpdate: z.boolean(),
}),
handler: async (): Promise<{
currentVersion: string;
remoteVersion: string | null;
hasUpdate: boolean;
}> => {
try {
const url =
`https://raw.githubusercontent.com/${APP_REPO}/main/${APP_VERSION_FILE}` +
`?t=${Date.now()}`;
const res = await fetch(url, {
cache: "no-store",
signal: AbortSignal.timeout(10_000),
});
if (!res.ok) return { currentVersion: APP_VERSION, remoteVersion: null, hasUpdate: false };
const remoteVersion = extractAppVersion(await res.text());
return {
currentVersion: APP_VERSION,
remoteVersion,
hasUpdate: !!remoteVersion && compareAppVersions(remoteVersion, APP_VERSION) > 0,
};
} catch {
return { currentVersion: APP_VERSION, remoteVersion: null, hasUpdate: false };
}
},
}),

requestUpdate: defineAction({
description:
"CEO clicked the blue 更新 button on the settings sheet's 当前版本 card after checkForUpdate found a newer version in the GitHub repo (Lnta-Li/musekong-zhi-tai main). Update flow (CEO, 2026-12-11): besides the pending escalation (the wake channel escalateToGm uses, kept as the guaranteed wake), the server posts a VISIBLE update-instruction message into the group under Muse's identity and spawns a Muse subprocess (same buildContextPackage + spawnTask mechanism as sendMessage) whose job is to confirm the request in the group as Muse and notify the App-side Muse via escalateToGm to git pull, build/publish, report in the group and resolve the escalation — the subprocess itself never runs git or builds (capability wall). The app itself never pulls or builds. Idempotent per remote version: a second click while an update escalation for that version is still pending posts nothing and spawns nothing. Refuses when the claimed remote version is not actually newer than the running APP_VERSION.",
request: z.object({ remoteVersion: z.string().trim().min(1).max(40) }),
response: z.object({ ok: z.literal(true), alreadyPending: z.boolean() }),
handler: async (ctx, args): Promise<{ ok: true; alreadyPending: boolean }> => {
if (!parseAppVersion(args.remoteVersion)) throw new Error("版本号格式不正确");
if (compareAppVersions(args.remoteVersion, APP_VERSION) <= 0) {
throw new Error("远端版本不比当前版本新，无需更新");
}
const db = ctx.db<typeof schema>();
const marker = `【应用更新】${APP_VERSION} → ${args.remoteVersion}`;
const pending = await db
.select({ id: schema.escalations.id, detail: schema.escalations.detail })
.from(schema.escalations)
.where(eq(schema.escalations.status, "pending"));
if (pending.some((e) => e.detail.includes(marker))) {
return { ok: true as const, alreadyPending: true };
}
const memberRows = await db.select().from(schema.members);
const gm = memberRows.find((m) => m.role === "gm");
const gmId = gm?.id ?? 2;
const ceoTitle = ceoTitleOf(memberRows);
// 1) Visible group instruction (CEO, 2026-12-11): the click must
// show up in the group as an update order, not only as an invisible
// escalation row. Posted under the GM member with no assistant
// number; the spawned assistant below confirms it as itself.
const instructionBody =
`${ceoTitle}，收到更新指令：应用 v${APP_VERSION} → v${args.remoteVersion}。` +
`已通知应用外 Muse 拉取 GitHub 仓库（${APP_REPO}）最新代码并构建发布，更新完成后在群里汇报。`;
const inserted = await db
.insert(schema.messages)
.values({
senderId: gmId,
kind: "chat",
body: instructionBody,
mentions: JSON.stringify({ all: false, ids: [gmId] }),
})
.returning({ id: schema.messages.id, createdAt: schema.messages.createdAt });
const messageId = inserted[0]?.id ?? 0;
const messageCreatedAt = inserted[0]?.createdAt ?? new Date();
// 2) Pending escalation — the guaranteed GM wake channel, written
// by the server itself so the update still reaches the GM even if
// the assistant spawn below fails. The assistant is told to check
// for this row first and not write a duplicate.
const detail = [
`${marker}`,
`CEO 在设置界面的「当前版本」卡片点击了「更新」按钮：GitHub 仓库 ${APP_REPO}（main 分支）已有新版本 ${args.remoteVersion}，当前运行版本 ${APP_VERSION}。群里已发出更新指令消息（id=${messageId}），并已派处理进程在群里以 Muse 身份确认、通知应用外 Muse。`,
`请应用外 Muse 本人执行更新：1) 在应用源码目录 git pull 拉取仓库最新代码（注意保留本地未提交改动，冲突时先汇报 CEO 再处理）；2) 构建发布新版本；3) 在群里以 Muse 身份汇报已更新到 ${args.remoteVersion} 并请 CEO 验收；4) resolveEscalation 关掉本条升级记录。`,
].join("\n");
await db.insert(schema.escalations).values({
taskId: null,
messageId,
assistantNo: 0,
detail,
status: "pending",
});
// 3) Spawn the on-duty assistant (same single-hop mechanism as
// sendMessage) to confirm in the group and notify the GM. Spawn
// failure never fails the click — the escalation above already
// wakes the GM; the failure lands as a spawn_failed stage event.
try {
const assistantNo = await nextAssistantNo(db).catch(() => peekAssistantNo(db));
try {
await db
.insert(schema.typingSignals)
.values({ memberId: gmId, messageId, triggerAt: messageCreatedAt, assistantNo })
.onConflictDoNothing();
} catch { /* typing is presence only */ }
const extraInstruction = [
"【应用更新指令——本次派生的唯一任务，覆盖上面的通用分诊流程】",
`这条消息不是 ${ceoTitle} 的聊天，而是系统在 ${ceoTitle} 点击设置界面蓝色「更新」按钮后自动发出的更新指令：GitHub 仓库 ${APP_REPO}（main 分支）已有新版本 v${args.remoteVersion}，当前运行版本 v${APP_VERSION}。不要按未指名聊天处理，不要中转给任何成员，不要建任务。`,
"你的任务只有三步：",
`1) 先 reportStage(stage="triaged", detail="应用更新指令：v${APP_VERSION} → v${args.remoteVersion}，确认并通知应用外 Muse")。`,
`2) 在群里以 Muse 身份（memberpost，memberId=${gmId}，assistantNo=你的编号，kind="chat"）发一条简短确认，如「${ceoTitle}，更新指令收到，我这就通知应用外 Muse 拉取 v${args.remoteVersion} 并构建发布，完成后会在群里汇报。」不要提幕后机制，不要承诺完成时间。`,
`3) 通知应用外 Muse：先用 getState 看 pending 升级记录里是否已有含「${marker}」的一条——服务端点击时通常已写好这条唤醒记录，有就不要重复调用 escalateToGm；没有才调用 escalateToGm（messageId=${messageId}、assistantNo=你的编号、detail 写明 ${ceoTitle} 点击更新按钮、v${APP_VERSION} → v${args.remoteVersion}，请应用外 Muse git pull 拉取仓库（保留本地未提交改动，冲突先汇报）、构建发布、群里汇报并 resolveEscalation 关单）。然后 reportStage(stage="escalated", detail="已通知应用外 Muse 执行应用更新")，再 reportStage(stage="done", detail="更新指令已确认并通知应用外 Muse") 后结束，不要原地等待执行。`,
"权限墙：git 拉取与构建发布只有应用外 Muse 能做，你绝不自己执行 git 操作、不要改代码、不要假装更新已完成。",
].join("\n");
const pkg = await buildContextPackage(db, {
id: messageId,
body: instructionBody,
mentions: { all: false, ids: [gmId] },
createdAt: messageCreatedAt,
mediaNote: "",
replyToId: null,
}, assistantNo, extraInstruction);
try {
await db.insert(schema.promptArchives).values({
kind: "assistant_input",
assistantNo,
// This spawn serves Muse alone (it confirms as Muse and
// escalates) — record the binding so the per-member guards
// hold it to Muse's identity like any fan-out handler.
memberId: gmId,
triggerMessageId: messageId,
content: pkg,
});
} catch { /* archive write is best-effort here */ }
const result = await ctx.agent.spawnTask(pkg, {
expectsAction: "reportStage",
dedupeKey: `update-${args.remoteVersion}-msg-${messageId}`,
});
if (!result.ok) {
await insertStageEvent(db, messageId, "spawn_failed", result.error).catch(() => {});
}
} catch (e) {
await insertStageEvent(
db,
messageId,
"spawn_failed",
e instanceof Error ? e.message : String(e),
).catch(() => {});
}
return { ok: true as const, alreadyPending: false };
},
}),

setAssistantAvatar: defineAction({
description:
"Stores a new shared avatar image for all GM assistants (every numbered assistant uses this one image; only the number differs) and makes it effective immediately. Set from the console settings sheet by the CEO, or by the GM. The file must already be processed to the member-image spec (160x160 WebP): the settings UI does this in-browser, the team runs ops/set-member-image.py avatar <image> first.",
request: z.object({ file: fileArg }),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const blobKey = await storeMemberImage(ctx, "avatar", "assistant", args.file);
await setSetting(db, "assistant_avatar_blob_key", blobKey);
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
"Posts a CEO message to the group chat (image attachments may carry a compressed WebP thumbnail the chat bubbles render instead of the original, task 162; optionally with multiple file/image attachments and/or quoting an earlier message). One message holds exactly one kind of content: each attachment is stored as its own media message FIRST, then the text (when present) is stored as its own message — so a send's attachments render above its text; text and media are never merged into one row. The text message records its @-mentions as data (mentions: {all, ids} — the composer's picker selections merged server-side with an '@所有人'/'@名称' scan of the body). After the rows are stored, it atomically draws the next internal handler number from the settings counter (assistant_seq) for the Muse subprocess it is about to spawn — synchronously posts a typing signal ONLY when exactly one member is mentioned (that member, with the handler number when he is Muse himself — he was mentioned and is about to reply as himself; @所有人/nobody/multiple mentions post NO signal: dispatch handling is a hidden background service whose progress shows only on the stage bar, never as Muse typing in the stream, CEO 2026-12-15) and spawns the handler in a single hop with the assembled context package (keyed to the text row when there is one, else the first attachment row); the assembled package is archived verbatim first (an assistant_input row in prompt_archives, readable later via getMessagePrompt); a spawn failure is recorded as a spawn_failed stage event and never fails this action — the message is already stored. The app itself never replies, assigns, or speaks for anyone. Rework (task 100): replyToTaskId (the sidebar/details 返工 button; tasks live in the sidebar only, so no quote link is stored) or quoting a task-linked message via replyToId marks the send as a rework continuation of that task: the task is flipped back to 进行中 at send time (from 待验收/已完成/已阻塞； countdown cleared), and the context package gains a 返工续办 section carrying the task's full handling record (task detail, dispatch context, linked messages, stage events, prompt-archive excerpts) with instructions to continue under the task's ORIGINAL handler number and never create a new task. @Muse (CEO, 2026-12-14, replacing task 103): a mention of Muse himself (@Muse, @所有人 included) changes nothing about dispatch — the handler ALWAYS spawns, including when Muse is the only member mentioned, and the spawned subprocess handles and answers the @ IN the group AS Muse himself (typing and posts under Muse's member id, the handler number internal only), with the full context package (recent group messages, discipline, Muse's employee card, shared memory/project file pointers) standing in for resident memory. The server writes NO escalation and NO escalated stage event for an ordinary @Muse; the stage bar shows the handler's progress stages. Escalation to the App-side Muse happens only when the handler itself hits a permission wall (build/publish, git, a deletion it has no permission for) and calls escalateToGm, replying in the group with the prescribed wording. Batched sends (2026-12-14): the host caps one action request at ~12 MiB, so a send whose attachments exceed one request travels as several sequential calls sharing batch.key — every row stores it in messages.batch_key. A non-final call (batch.final=false) ONLY stores its attachment rows (no typing, no spawn, no escalation, no rework flip) and returns just those rows' ids; the final call stores its own rows, then dispatches exactly once for the whole batch: its response messageIds covers every batch row in creation order (attachments in send order, the text row last), the dispatch anchor/media note span all batch rows, and the quote — passed on the first call — stays on the batch's first row (a later call's replyToId/replyToTaskId still resolves rework/context but never re-attaches the quote).",
privileged: [privileged.makeImageThumbnail],
request: z.object({
body: z.string().trim().max(2000),
replyToId: z.number().int().positive().optional(),
// Rework (task 100): the id of the task the CEO is sending back via
// the sidebar/details 返工 button. No quote link is stored (tasks
// live in the sidebar only); the id drives the rework flip/context.
replyToTaskId: z.number().int().positive().optional(),
attachments: z.array(fileArg).max(30).optional(),
mentions: mentionsArg.optional(),
// Batched send (2026-12-14): see the description. The composer
// splits an oversized send into sequential calls under the host's
// per-request ceiling; all calls share `key`, only the last one
// passes final=true and carries the body/mentions.
batch: z
.object({
key: z.string().trim().min(1).max(64),
final: z.boolean(),
})
.optional(),
}),
response: sendMessageResponse,
handler: async (ctx, args): Promise<z.infer<typeof sendMessageResponse>> => {
const db = ctx.db<typeof schema>();
const files = args.attachments?? [];
const batchKey = args.batch?.key ?? null;
// Rows an earlier call of this same batched send already stored
// (2026-12-14): they decide whether the quote still needs to ride
// this call's first row (it must not — it already rides the batch's
// first row) and whether a body-less, file-less final call is a
// legitimate batch tail rather than an empty message.
const batchRowsBefore = batchKey
? await db
.select({ id: schema.messages.id })
.from(schema.messages)
.where(eq(schema.messages.batchKey, batchKey))
.orderBy(asc(schema.messages.id))
: [];
if (!args.body && files.length === 0 && batchRowsBefore.length === 0)
throw new Error("消息内容不能为空");
if (args.batch && !args.batch.final && files.length === 0)
throw new Error("分批发送的中间批必须带附件");
// Host hard limit: one action request body ≤12 MiB (the space
// runtime's per-request ceiling — the host's own "exceeds 12 MiB"
// error is what the old client copy mapped from). Attachments are
// base64-in-JSON (+33%), so ONE REQUEST's attachments total
// ≤11.2M base64 chars (≈8.4 MiB binary), leaving room for the JSON
// envelope. This is a per-REQUEST cap only: since 2026-12-14 a
// send's TOTAL is unbounded across requests — the composer splits
// an oversized batch into sequential calls under this ceiling
// (batch arg), so this check fires only for a caller that ignored
// the split. The sum counts each attachment's thumbnail payload
// too — the same wire accounting the client charges
// (PendingFile.wireBytes). Images reach here re-encoded by the
// client at their original dimensions, quality 0.92, HDR gain map
// dropped (sendImage.ts), so an iPhone original's ~4.1 MiB arrives
// at ≈3.7 MiB.
const attachBase64Total = files.reduce((n, f) => n + f.dataBase64.length + (f.thumbnail?.dataBase64.length ?? 0), 0);
if (attachBase64Total > 11_200_000) {
throw new Error("附件太大了：单次上传的所有附件合计超过上限，请减少单批附件后重试；文字可以先单独发送。");
}
const ceo = (
await db.select().from(schema.members).where(eq(schema.members.role, "ceo")).limit(1)
)[0];
if (!ceo) throw new Error("群成员数据不完整：缺少 CEO");
// Rework resolution (task 100; sidebar-only tasks 2026-12-18): a
// send carrying replyToTaskId (the sidebar/details 返工 button) is
// a rework continuation of that task. There is no task-card
// message in the stream to quote, so no quote link is stored —
// the rework flip and context section below carry the linkage.
// Quoting a task-linked message (progress/result) still resolves
// to that task the same way.
let replyToId = args.replyToId ?? null;
let reworkTaskId: number | null = null;
if (args.replyToTaskId != null) {
reworkTaskId = args.replyToTaskId;
} else if (replyToId != null) {
const quoted = (
await db.select().from(schema.messages).where(eq(schema.messages.id, replyToId)).limit(1)
)[0];
if (quoted?.taskId != null) reworkTaskId = quoted.taskId;
}
// Attachments are stored BEFORE the text row (2026-12-10): in
// one send the attachment group renders above the text bubble, the
// way memberPostMedia already stores its media first. The created
// row ids go back to the composer in creation order (attachments
// first, text last) so the client can map each optimistic row onto
// its confirmed row and keep the row's stable identity across the
// swap — no remount, no replayed entrance. The quote link rides the
// batch's first row, whichever kind it is.
// Batched sends (2026-12-14): every row stores the batch key. The
// quote rides only the BATCH's first row — when an earlier call of
// this batch already stored rows, this call's rows take no quote
// (rowReplyToId), although replyToId/replyToTaskId still resolve
// the rework flip and the context package below.
const rowReplyToId = batchRowsBefore.length > 0 ? null : replyToId;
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
replyToId: firstRow ? rowReplyToId : null,
batchKey,
mediaKind: media.kind,
mediaBlobKey: media.blobKey,
mediaThumbBlobKey: media.thumbBlobKey,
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
replyToId: firstRow ? rowReplyToId : null,
batchKey,
})
.returning({ id: schema.messages.id });
const rowId = inserted[0]?.id;
if (rowId != null) {
messageIds.push(rowId);
anchorId = rowId;
}
firstRow = false;
}
// Non-final batch call: storage is the whole job. No typing, no
// assistant spawn, no GM wake, no rework flip — the final call
// dispatches once for the entire batch.
if (args.batch && !args.batch.final) {
return { ok: true as const, messageIds };
}
if (batchKey) {
// Final batch call: widen messageIds to the WHOLE batch in
// creation order — earlier chunks' attachment ids first (they are
// already ascending), then this call's attachment ids, with the
// text row (when this call carried the body) moved to the end, so
// the response matches the composer's optimistic order exactly
// (attachments in send order, text last). The dispatch below then
// anchors and notes media across all batch rows unchanged: its
// firstId lookup reads messageIds[0] (the batch's first row) and
// its media note gathers every row in the list.
const ownTextId = args.body ? (messageIds[messageIds.length - 1] ?? null) : null;
const ownMediaIds = args.body ? messageIds.slice(0, -1) : messageIds;
const widened = [
...batchRowsBefore.map((r) => r.id),
...ownMediaIds,
...(ownTextId != null ? [ownTextId] : []),
];
messageIds.length = 0;
messageIds.push(...widened);
if (anchorId == null) anchorId = messageIds[0] ?? null;
}
if (anchorId == null) anchorId = messageIds[0] ?? null;
// No invalidation anywhere (0.2.1213-19): no action in this module
// calls ctx.invalidateQueries() — the host bridge appears to answer
// a push by remounting the whole space (see the note on
// computeChangeStamp). Message + typing + spawn outcome all ride
// the client's 1.5s change-stamp poll; the sender's own client
// refreshes locally after its mutation succeeds.
// Single-hop dispatch: the message rows are stored, so neither step
// below may fail this action. 1) Typing signal — only a single
// explicit mention gets one (that member is the addressee and is
// about to reply); nobody / @所有人 / multiple mentions light
// NOTHING here (CEO, 2026-12-15: dispatch handling is a hidden
// background service and must never surface as Muse typing —
// Muse's typing may appear only when he is about to post his own
// reply, and the typingSignal action enforces that gate).
// triggerAt is the first message's creation time.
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
  // the Muse subprocess sendMessage is about to derive for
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
  // The Muse member, resolved once for the typing signal below.
  let gmId = 2;
  try {
    const gm = (
      await db.select().from(schema.members).where(eq(schema.members.role, "gm")).limit(1)
    )[0];
    if (gm) gmId = gm.id;
  } catch {
    // keep the fallback id — the wake/typing below stay best-effort
  }
  // @Muse handling (CEO, 2026-12-14 — replaces the task-103 direct
  // wake): a mention of Muse himself (@Muse, @所有人 included) is
  // handled IN the group by the spawned Muse subprocess, exactly
  // like every other message. The old path wrote a pending escalation
  // to wake the App-side Muse and spawned NOTHING when Muse was
  // the only mention — so an @Muse message could sit unanswered
  // forever when that single unacknowledged wake was lost. Now the
  // handler below ALWAYS spawns, its package carries the full group
  // context + discipline + Muse's employee card + shared memory /
  // project pointers, and it replies in the group AS Muse (typing
  // and memberPost under Muse's member id, handler number internal
  // only). The stage bar shows handling progress from its
  // reportStage calls — never an escalated/已通知应用外 Muse event
  // for an ordinary @. Escalation is reserved for what the
  // subprocess itself judges a permission wall (build/publish, git,
  // deleting files it has no permission to delete), raised through
  // escalateToGm with the in-group explanation wording.
  try {
    // Muse typing gate (CEO, 2026-12-15): the synchronous signal
    // exists ONLY for a single explicit mention — that member is the
    // addressee and is about to reply, so his typing may show at
    // once (when the single mention is Muse himself, the signal
    // carries the handler number and renders as Muse typing: the
    // allowed case, Muse was mentioned and his handler is about to
    // answer as him). Every other shape — no mention, @所有人,
    // multiple mentions — lights NOTHING here: triage / dispatch /
    // relay is a hidden background service, its progress shows only
    // on the stage bar under the CEO's bubble, and it must never
    // appear as Muse (or anyone) typing in the stream. The
    // handling subprocess lights a member's typing when that
    // member's relay actually starts, and Muse's typing only at
    // the moment he is about to post his own reply — the
    // typingSignal action refuses a Muse signal whose trigger
    // message does not mention Muse, so a dispatching subprocess
    // cannot re-light it by mistake.
    const targetId =
      !firstMentions.all && firstMentions.ids.length === 1
        ? (firstMentions.ids[0] ?? null)
        : null;
    if (targetId != null) {
      // GM-side handling shows the assistant typing (memberId = GM +
      // assistant number); a signal for exactly one mentioned member
      // stays that member's own, with no assistant number.
      const signalAssistantNo = targetId === gmId ? assistantNo : null;
      // onConflictDoNothing (task 82): the watcher backstop may have
      // already lit this exact signal; one message, one indicator.
      await db
        .insert(schema.typingSignals)
        .values({ memberId: targetId, messageId: dispatchId, triggerAt: firstCreatedAt, assistantNo: signalAssistantNo })
        .onConflictDoNothing();
    }
    // Hosted member (task 127; quiet rule 2026-12-13): a direct @ of
    // Bilibili is answered by that member in person, with its own
    // avatar typing — there is no relay start for the assistant to
    // light it later, so the server lights it synchronously when he
    // is directly mentioned (single @ already covered by targetId
    // above; this adds the direct multi-@ case). An @所有人 expansion
    // does NOT count as @'ing him: when mentions.all is set, his id
    // arrives only as part of the everyone expansion and no hosted
    // signal is lit here.
    if (!firstMentions.all && firstMentions.ids.length > 0) {
      const mentioned = await db
        .select()
        .from(schema.members)
        .where(inArray(schema.members.id, firstMentions.ids));
      for (const m of mentioned) {
        if (isHostedMember(m) && m.id !== targetId) {
          await db
            .insert(schema.typingSignals)
            .values({ memberId: m.id, messageId: dispatchId, triggerAt: firstCreatedAt, assistantNo: null })
            .onConflictDoNothing();
        }
      }
    }
  } catch {
    // typing is presence only; never block the dispatch below
  }
  // Rework preparation (task 100): assemble the task's full handling
  // record BEFORE the status flip (so the record shows the status the
  // CEO saw when ordering the rework), then flip the task back to
  // 进行中 — from 待验收/已完成/已阻塞， countdown cleared — so the
  // sidebar task already reads 进行中 when the CEO looks at it, and
  // the spawned assistant
  // continues from there. Best-effort like the spawn itself: a prep
  // hiccup never fails the send.
  let reworkSection: string | undefined;
  if (reworkTaskId != null) {
    try {
      reworkSection = (await buildReworkSection(db, reworkTaskId)) ?? undefined;
      const t = (
        await db.select().from(schema.tasks).where(eq(schema.tasks.id, reworkTaskId)).limit(1)
      )[0];
      if (t && ["reviewing", "done", "blocked", "review"].includes(t.status)) {
        const now = new Date();
        await db
          .update(schema.tasks)
          .set({
            status: "working",
            boardOrder: await topBoardOrder(db, "working", t.id),
            reviewingSince: null,
                        updatedAt: now,
          })
          .where(eq(schema.tasks.id, t.id));
        if (t.assigneeId != null) await syncMemberStatus(db, t.assigneeId);
      }
    } catch { /* rework prep is best-effort here */ }
  }
  // The handler ALWAYS spawns — including a message that mentions
  // only Muse: the spawned subprocess is Muse in the group and
  // answers the @ himself (see the @Muse note above).
  try {
    const extraSection = reworkSection;
    const info = {
      id: dispatchId,
      body: args.body,
      mentions: firstMentions,
      createdAt: firstCreatedAt,
      mediaNote,
      replyToId,
    };
    // Per-member fan-out (CEO, 2026-12-15): a message that
    // explicitly mentions TWO OR MORE distinct members spawns one
    // dedicated subprocess PER mentioned member — never one
    // handler impersonating all of them. The old single-handler
    // dispatch wrote every mentioned member's task acknowledgement
    // itself, so the acknowledgements came out near-identical (in
    // the reported case Gemini's and ChatGPT's were byte-identical
    // — impossible for genuinely separate handlers). Each fan-out
    // spawn draws its OWN assistant number, receives a context
    // package scoped to its member (that member's card and route
    // only, instructions covering only that member's share), and
    // its prompt archive records the binding memberId — the
    // memberPost / memberPostMedia / createTask / typingSignal
    // guards then refuse any numbered call that reaches for
    // another member, so the separation is enforced server-side,
    // not just requested in the prompt. @所有人 keeps the single
    // coordinator spawn (its participant set is the whole roster
    // and the coordinator already fans chat relays out per member
    // from inside), and a rework continuation always stays with
    // the single spawn that carries the task's full record.
    let fanOutIds: number[] = [];
    if (reworkTaskId == null && !firstMentions.all && firstMentions.ids.length >= 2) {
      try {
        const mentionedRows = await db
          .select()
          .from(schema.members)
          .where(inArray(schema.members.id, firstMentions.ids));
        const byId = new Map(mentionedRows.map((m) => [m.id, m]));
        fanOutIds = firstMentions.ids.filter((id) => {
          const m = byId.get(id);
          return m != null && m.role !== "ceo";
        });
      } catch {
        fanOutIds = [];
      }
    }
    if (fanOutIds.length >= 2) {
      for (const memberId of fanOutIds) {
        try {
          const no = await nextAssistantNo(db).catch(async () => await peekAssistantNo(db));
          const pkg = await buildContextPackage(db, info, no, extraSection, memberId);
          // The archive doubles as the binding record (memberId):
          // it is written BEFORE the spawn, so the binding holds
          // from the handler's very first call.
          try {
            await db.insert(schema.promptArchives).values({
              kind: "assistant_input",
              assistantNo: no,
              memberId,
              triggerMessageId: dispatchId,
              content: pkg,
            });
          } catch { /* archive write is best-effort here */ }
          const result = await ctx.agent.spawnTask(pkg, {
            expectsAction: "reportStage",
            dedupeKey: `msg-${dispatchId}-m${memberId}`,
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
    } else {
      const pkg = await buildContextPackage(db, info, assistantNo ?? 1, extraSection);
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

setMemberImage: defineAction({
description:
"The member-image module's unified store action (task 131): associates a processed avatar (160x160 WebP) or profile-card cover (1024x416 WebP) with any member — CEO, GM, or tool member — storing the bytes as an owned blob and writing members.avatar_blob_key / cover_blob_key, so team-configured images are database data, never hardcoded app assets. The file must already be processed to spec: run ops/set-member-image.py <avatar|cover> <image> first (it crops to the aspect ratio, resizes to the minimum needed size, and WebP-compresses automatically); raw unprocessed images are rejected with the remedy. A stored avatar takes display precedence over the member's bundled official-logo fallback (avatarKey).",
request: z.object({
memberId: z.number().int().positive(),
kind: z.enum(["avatar", "cover"]),
file: fileArg,
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const member = (
await db.select().from(schema.members).where(eq(schema.members.id, args.memberId)).limit(1)
)[0];
if (!member) throw new Error("成员不存在");
const blobKey = await storeMemberImage(ctx, args.kind, `member-${member.id}`, args.file);
await db
.update(schema.members)
.set(args.kind === "avatar" ? { avatarBlobKey: blobKey} : { coverBlobKey: blobKey})
.where(eq(schema.members.id, member.id));
return { ok: true as const};
},
}),

setCeoAvatar: defineAction({
description:
"Stores the CEO's self-uploaded avatar image and makes it his group avatar immediately. Only the CEO member's avatar is changed. The profile-card UI processes the upload to the member-image spec (160x160 WebP) in-browser before calling; equivalent to setMemberImage with kind=avatar for the CEO.",
request: z.object({ file: fileArg}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const ceo = (
await db.select().from(schema.members).where(eq(schema.members.role, "ceo")).limit(1)
)[0];
if (!ceo) throw new Error("群成员数据不完整：缺少 CEO");
const blobKey = await storeMemberImage(ctx, "avatar", "ceo", args.file);
await db
.update(schema.members)
.set({ avatarBlobKey: blobKey})
.where(eq(schema.members.id, ceo.id));
return { ok: true as const};
},
}),

setCeoCover: defineAction({
description:
"Stores the CEO's self-uploaded profile cover image and shows it at the top of his profile card immediately. Only the CEO member's cover is changed; other members' covers are GM-maintained via setMemberImage / setMemberCover. The profile-card UI processes the upload to the member-image spec (1024x416 WebP) in-browser before calling.",
request: z.object({ file: fileArg}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const ceo = (
await db.select().from(schema.members).where(eq(schema.members.role, "ceo")).limit(1)
)[0];
if (!ceo) throw new Error("群成员数据不完整：缺少 CEO");
const blobKey = await storeMemberImage(ctx, "cover", "ceo", args.file);
await db
.update(schema.members)
.set({ coverBlobKey: blobKey})
.where(eq(schema.members.id, ceo.id));
return { ok: true as const};
},
}),

setMemberCover: defineAction({
description:
"Stores a member's profile cover (background poster) image; the profile card shows it immediately as a fixed-height banner whose bottom fades into the card. GM-maintained — typically set from a portrait the member generated of themselves, processed first with ops/set-member-image.py cover <image> (1024x416 WebP; raw images are rejected). Equivalent to setMemberImage with kind=cover. Clear it via updateMember with coverBlobKey: null.",
request: z.object({ memberId: z.number().int().positive(), file: fileArg}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const member = (
await db.select().from(schema.members).where(eq(schema.members.id, args.memberId)).limit(1)
)[0];
if (!member) throw new Error("成员不存在");
const blobKey = await storeMemberImage(ctx, "cover", `member-${member.id}`, args.file);
await db
.update(schema.members)
.set({ coverBlobKey: blobKey})
.where(eq(schema.members.id, member.id));
return { ok: true as const};
},
}),

createTask: defineAction({
description:
"Creates a task in the console (used by the GM when dispatching work to a member). The task appears ONLY in the sidebar task list — no task card is posted into the group stream (CEO, 2026-12-18); the stream carries member replies and blocking facts only. Starts as queued/接收中； the assignee's first progress post moves it to working/进行中 and a result post completes it （已完成）; status and progress updates show in the sidebar and the task details window. 代回边界 (CEO, 2026-12-18): the optional announcement is posted as its own message under the assignee's identity (senderId = assignee, no assistant number) ONLY when the assignee is Muse himself or a proxy-reply member without language processing (Bilibili hosted account / MiniMax / 飞书） — write only work-related facts for them. When the assignee is a language member (Gemini / ChatGPT / DeepSeek / 豆包 / Codex CLI, unknown kinds default to language), the server DROPS the announcement entirely: his acknowledgement can only come from his platform's real reply, relayed verbatim, so do not write one — light his typing instead. An unassigned task's announcement falls back to the GM. The assistant never posts task wording/confirmation text under its own identity, and never authors a language member's acknowledgement.",
request: z.object({
title: z.string().trim().min(1).max(120),
detail: z.string().trim().max(2000),
assigneeId: z.number().int().positive().optional(),
announcement: z.string().trim().max(2000).optional(),
dispatchContext: dispatchContextSchema.optional(),
// The creating assistant's number: stored on the task (so a later
// assistant attaching to this task reuses the same number) and on
// any announcement message the assistant posts.
assistantNo: assistantNoArg,
}),
response: z.object({ id: z.number()}),
handler: async (ctx, args): Promise<{ id: number}> => {
const db = ctx.db<typeof schema>();
let assignee: typeof schema.members.$inferSelect | undefined;
if (args.assigneeId!= null) {
assignee = (
await db.select().from(schema.members).where(eq(schema.members.id, args.assigneeId)).limit(1)
)[0];
if (!assignee) throw new Error("被分派的成员不存在");
// Soft removal (2026-12-16): a removed member takes no new tasks —
// his historical tasks keep him as assignee, untouched.
if (assignee.removedAt) throw new Error("该成员已移出群聊，无法再分派任务");
}
// Per-member binding (CEO, 2026-12-15): a fan-out handler bound to
// one member may only create tasks for that member. An unassigned
// task falls back to the GM, so for a bound handler the effective
// target is the GM — a member-bound handler cannot hide behind an
// unassigned task either.
if (args.assistantNo != null) {
const gmRow = (
await db.select().from(schema.members).where(eq(schema.members.role, "gm")).limit(1)
)[0];
await assertAssistantScope(db, args.assistantNo, args.assigneeId ?? gmRow?.id ?? -1, "建任务");
}
const inserted = await db
.insert(schema.tasks)
.values({
boardOrder: await topBoardOrder(db, "queued"),
title: args.title,
detail: args.detail,
dispatchContext: args.dispatchContext,
assigneeId: args.assigneeId?? null,
assistantNo: args.assistantNo?? null,
status: "queued",
progress: 0,
})
.returning({ id: schema.tasks.id});
const taskId = inserted[0]?.id;
if (!taskId) throw new Error("createTask: insert returned no rows");
const gm = (
await db.select().from(schema.members).where(eq(schema.members.role, "gm")).limit(1)
)[0];
// Sidebar-only tasks (CEO, 2026-12-18): creating a task writes NO
// message into the group stream — the task appears in the sidebar
// task list only. The stream carries member replies / blocking
// facts (and Muse's / proxy-reply members' work replies) only.
// 代回边界 (CEO, 2026-12-18): an announcement is authored by the
// subprocess before any platform reply exists, so for a language
// assignee it would be Muse impersonating his acknowledgement —
// the server drops it, whatever the
// subprocess wrote. Muse himself, proxy-reply assignees
// (Bilibili/MiniMax/飞书， work facts only), and unassigned tasks
// (GM fallback) keep the announcement as before.
const announcementAllowed = !assignee || assignee.role === "gm" || isProxyReplyMember(assignee);
if (gm && args.announcement && announcementAllowed) {
await db.insert(schema.messages).values({
senderId: assignee ? assignee.id : gm.id,
kind: "chat",
body: args.announcement,
assistantNo: assignee ? null : args.assistantNo?? null,
taskId,
});
}
if (args.assigneeId!= null) await syncMemberStatus(db, args.assigneeId);
return { id: taskId};
},
}),

getRelayPackage: defineAction({
description:
"Returns the latest group text verbatim, the target member's public employee card, and the configured command set. Fill gmMessage and pass the result as dispatchContext to createTask or setTaskDispatchContext (the four text sections; lastMessageId/newMessageCount/infiniteChat are loop bookkeeping, not part of the stored pack). Without sinceMessageId the context is the newest relayContextCount text messages, as before. With sinceMessageId (无限续聊 task 183) the context carries ONLY text messages with id greater than it — the new messages since the caller's last fetch — headed by a line saying exactly that, so a continuation round never re-relays the recent window. Either way lastMessageId is the cursor this fetch covered up to (pass it back as sinceMessageId next round; when an incremental fetch is capped, it is the last included message so nothing is skipped), newMessageCount is how many text messages the context carries, and infiniteChat is the live 无限续聊 switch state at fetch time.",
request: z.object({
memberId: z.number().int().positive(),
sinceMessageId: z.number().int().min(0).optional(),
}),
response: relayPackageResponse,
handler: async (ctx, { memberId, sinceMessageId }): Promise<z.infer<typeof relayPackageResponse>> => {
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
removedAt: members.removedAt,
})
.from(members)
.where(eq(members.id, memberId))
.limit(1);
if (!member) throw new Error("成员不存在");
// Soft removal (2026-12-16): a removed member has no relay route —
// no dispatch package is ever assembled for him again.
if (member.removedAt) throw new Error("该成员已移出群聊，无法再派发");

const { commands, relayContextCount, infiniteChat } = await loadSettings(db);
const ceoRow = (
await db.select().from(members).where(eq(members.role, "ceo")).limit(1)
)[0];
const ceoTitle = ceoRow ? `${ceoRow.name}总` : "CEO";
// The cursor this fetch covers up to: the newest message row of
// any kind right now. Attachment/card rows carry no dialogue, but
// the cursor still passes them so the next incremental fetch does
// not rescan them forever.
const [newestRow] = await db
.select({ v: max(messages.id) })
.from(messages);
const newestId = newestRow?.v ?? 0;
const incremental = sinceMessageId != null;
// Incremental cap: a loop that fell far behind relays the OLDEST
// unseen messages first and its cursor stops at the last included
// one, so the next round continues where this one left off
// instead of silently skipping the middle.
const INCREMENTAL_LIMIT = 200;
const fetched = incremental
? await db
.select({
id: messages.id,
body: messages.body,
createdAt: messages.createdAt,
senderId: messages.senderId,
senderName: members.name,
replyToId: messages.replyToId,
})
.from(messages)
.leftJoin(members, eq(messages.senderId, members.id))
.where(and(ne(messages.body, ""), gt(messages.id, sinceMessageId)))
.orderBy(asc(messages.id))
.limit(INCREMENTAL_LIMIT)
: await db
.select({
id: messages.id,
body: messages.body,
createdAt: messages.createdAt,
senderId: messages.senderId,
senderName: members.name,
replyToId: messages.replyToId,
})
.from(messages)
.leftJoin(members, eq(messages.senderId, members.id))
// Task-card and attachment-only rows carry no dialogue.
.where(ne(messages.body, ""))
.orderBy(desc(messages.createdAt), desc(messages.id))
.limit(relayContextCount);
const recent = incremental ? fetched : fetched.slice().reverse();
const capped = incremental && fetched.length >= INCREMENTAL_LIMIT;
const lastMessageId = capped
? (fetched[fetched.length - 1]?.id ?? sinceMessageId ?? newestId)
: Math.max(newestId, sinceMessageId ?? 0);

const quotedIds = [...new Set(recent.map((r) => r.replyToId).filter((v): v is number => v != null))];
const quotedRows = quotedIds.length
? await db.select().from(messages).where(inArray(messages.id, quotedIds))
: [];
const memberRows = await db.select({ id: members.id, name: members.name }).from(members);
const nameById = new Map(memberRows.map((m) => [m.id, m.name]));
const quoteById = new Map<number, string>();
for (const q of quotedRows) {
const qs = q.senderId != null ? (nameById.get(q.senderId) ?? `成员 #${q.senderId}`) : "系统";
const qb = q.body.trim() ? truncateText(q.body.trim(), 500) : q.mediaKind ? `[附件 ${q.mediaKind}]` : "（任务）";
quoteById.set(q.id, `（引用 ${qs} 的消息：「${qb}」）`);
}
const lines = recent.map(({ id, body, createdAt, senderId, senderName, replyToId }) => {
const sender = senderName ?? (senderId == null ? "系统" : `成员 #${senderId}`);
const quote = replyToId != null ? (quoteById.get(replyToId) ?? `（引用消息 #${replyToId}）`) : "";
return incremental
? `[${createdAt.toISOString()}] #${id} ${sender}${quote}\n${body}`
: `[${createdAt.toISOString()}] ${sender}${quote}\n${body}`;
});
return {
context: incremental
? [
`【续聊新增】以下是上一次抓取的最后一条消息（id=${sinceMessageId}）之后新增的信息，共 ${lines.length} 条；更早的内容上一轮已经送达，不要重复回复旧内容。`,
lines.length > 0 ? lines.join("\n\n") : "（暂无新增消息）",
].join("\n\n")
: lines.join("\n\n"),
employeeCard: [
`名称：${member.name}`,
`部门：${member.department}`,
`职称：${member.title}`,
`能力说明：${member.capabilities}`,
`接入／人格备注：${member.profileNote}`,
`凭证状态：${member.credentialStatus === "saved" ? "已记录" : "未记录"}`,
].join("\n"),
commands: renderCommandsText(commands, ceoTitle),
gmMessage: "",
lastMessageId,
newMessageCount: lines.length,
infiniteChat,
};
},
}),

setTaskDispatchContext: defineAction({
description:
"Stores or replaces the exact dispatch text for an existing task. Pass the task ID and the four original text sections. Include credential status only. This action does not post a chat message.",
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
// No ctx.invalidateQueries() (write-frequency fix, 2026-12-13): the
// dispatch context is read on demand (getTaskDetails) and is not
// part of the compact state snapshot — pushing a full client
// refresh for this metadata write bought nothing.
return { ok: true as const };
},
}),

memberPost: defineAction({
description:
"Posts a member's command reply into the group verbatim — the body after the command token is stored and shown exactly as the member wrote it, never summarized or reworded. Relay rules (CEO, 2026-12-11): every command token is stripped on relay — always pass only the body after the token, never the token itself (a member's 【回复】好的 enters the group as just 好的）; and if a member's reply is 【不回复】 or starts with 【不回复】, do not call this action at all — nothing is posted and that member's relay ends silently. Kinds map to commands: chat=【发言】, question=【提问】 (to CEO/GM), progress=【进度】 (moves the linked task to 进行中）, result=【成果】 (marks the linked task done), blocked=【阻塞】 (moves the linked task to 已阻塞）. The optional taskStatus overrides the kind-derived task transition — pass taskStatus='reviewing' with a result post when the delivery still needs the CEO's acceptance （待验收 instead of 已完成）, or taskStatus='done' when the CEO has confirmed acceptance. Any @-mentions are recorded as data on the message (mentions {all, ids}, resolved from the optional picker input merged with an '@所有人'/'@名称' body scan). 代回边界 (CEO, 2026-12-18): a language member's post (Gemini / ChatGPT / DeepSeek / 豆包 / Codex CLI, unknown kinds default to language) may only carry his platform's real reply verbatim, or a factual blocked report (login/verification/platform error/quota — platform prompt verbatim, what the CEO must do, no opinion or plan promise); never author his subjective reply, chat, acknowledgement, or progress musing — light his typing and relay instead. Such posts carry NO assistantNo, and the server refuses a numbered post under a language member's id. Proxy-reply members (Bilibili/MiniMax/飞书） are answered for by Muse with work-related facts only (MiniMax chat: the fixed sentence only), also with no assistantNo. Muse's own posts carry his member id plus assistantNo. The app adds no follow-up messages of its own. Every post — GM or member, chat/progress/result/blocked alike — appears as its own standalone chat bubble; taskId only links status transitions, reply text is never folded into the task record or any system surface.",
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
// Soft removal (2026-12-16): a removed member no longer speaks in
// the group — his historical messages stay, new ones are refused.
if (member.removedAt) throw new Error("该成员已移出群聊，无法再发帖");
// Per-member binding (CEO, 2026-12-15): a numbered post by a
// fan-out handler bound to another member is refused — one
// subprocess never speaks for two members.
if (args.assistantNo != null) {
await assertAssistantScope(db, args.assistantNo, args.memberId, "发帖");
}
// 代回边界 (CEO, 2026-12-18): a numbered post is by definition
// subprocess-authored (a real relayed reply and a factual blocked
// report both post with NO assistant number), so a numbered post
// under a language member's id is impersonation and is refused.
// What the server cannot distinguish is an UNnumbered post: a real
// verbatim relay, a factual blocked report, and a subprocess
// wrongly authoring in the member's name all look identical here —
// that half stays prompt discipline (context package + discipline
// text), deliberately not a hard block that would eat real relays.
if (args.assistantNo != null && isLanguageMember(member)) {
throw new Error(
`已拦截代回：${member.name} 是语言类成员，Muse 子进程绝不代替他回复主观性内容、闲聊、确认话或进度感想。正常对话/任务只点亮他的 typing、把 CEO 原话中转到他的平台、等真实回复后不带 assistantNo 原文发回群；登录/验证/平台异常/额度等阻塞只发事实反馈（平台提示原文、需要 CEO 做什么），同样不带 assistantNo。`,
);
}

const taskId = await resolveTaskId(db, args.memberId, args.kind, args.taskId);
const mentions = await resolveMentions(db, args.body, args.mentions);

await db.insert(schema.messages).values({
senderId: args.memberId,
kind: args.kind,
body: args.body,
// Identity (task 127; 代回边界 2026-12-18): only Muse's own posts
// carry the handler number (rendered as Muse himself); every other
// member's post is the member in person — a stray assistant number
// is stripped server-side so it can never rebrand his words.
assistantNo: member.role === "gm" ? args.assistantNo?? null : null,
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
return { ok: true as const};
},
}),

memberPostMedia: defineAction({
description:
"Posts a member's deliverable file (video, image, audio, or other file) into the group as a playable/viewable media message under that member's name — e.g. a finished video or a generated image that is the actual work product. The file bytes are stored as an owned blob. An image file may carry a compressed WebP thumbnail (file.thumbnail, task 162: longest side 640px, quality ~0.52) that chat bubbles render instead of the original; when none is carried the server generates one from the original at store time (2026-12-15 guarantee), so an image row lands without a thumbnail only when it is already tiny or generation failed — opening the chat never backfills or scans (CEO 2026-12-13, performance). The media is its own message; a non-empty body is posted as a separate text message right after it (one message holds one kind of content). Multi-image delivery (CEO, 2026-12-15): when one delivery carries several images, call this once per image with the SAME batchKey on every call and the caption only in the LAST call's body (or one memberPost after all the images) — the client then renders the images as one horizontal thumbnail strip above the caption text instead of one bubble per image; never alternate image/text/image/text. 代回边界 (CEO, 2026-12-18): a language member's media caption must be his platform's real words verbatim — never author a subjective caption or acknowledgement for him; a proxy-reply member's (Bilibili/MiniMax/飞书） caption carries work-related facts only.",
privileged: [privileged.makeImageThumbnail],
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
// Multi-image delivery (CEO, 2026-12-15): when one delivery carries
// several images, every memberPostMedia call for it passes the SAME
// batchKey (any stable string, e.g. "<taskId>-<n>"), so the client
// renders the images as one horizontal thumbnail strip above the
// caption instead of a stack of separate bubbles. The caption text
// rides only the LAST call's body (or one memberPost afterwards) —
// a body on an earlier call lands between the images and breaks
// the strip.
batchKey: z.string().trim().min(1).max(80).optional(),
file: fileArg,
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const member = (
await db.select().from(schema.members).where(eq(schema.members.id, args.memberId)).limit(1)
)[0];
if (!member) throw new Error("成员不存在");
// Soft removal (2026-12-16): same refusal as memberPost — a removed
// member delivers nothing new; his historical media stays.
if (member.removedAt) throw new Error("该成员已移出群聊，无法再交付媒体");
// Per-member binding (CEO, 2026-12-15): same refusal as
// memberPost — a bound handler delivers media only for its own
// member.
if (args.assistantNo != null) {
await assertAssistantScope(db, args.assistantNo, args.memberId, "交付媒体");
}
const taskId = await resolveTaskId(db, args.memberId, args.kind, args.taskId);
const media = await storeFile(ctx, args.file);
// Deliverables are the member's own too (task 127; 代回边界
// 2026-12-18): only Muse's own media carries the handler number;
// a language member's deliverable and its caption are his platform
// output relayed verbatim, a proxy member's are work facts — both
// post under the member with no number.
const postAssistantNo = member.role === "gm" ? args.assistantNo?? null : null;
await db.insert(schema.messages).values({
senderId: args.memberId,
kind: args.kind,
body: "",
assistantNo: postAssistantNo,
taskId,
replyToId: args.replyToId?? null,
mediaKind: media.kind,
mediaBlobKey: media.blobKey,
mediaThumbBlobKey: media.thumbBlobKey,
mediaName: args.file.filename,
mediaMime: args.file.mimeType,
batchKey: args.batchKey?? null,
});
if (args.body) {
const mentions = await resolveMentions(db, args.body, args.mentions);
await db.insert(schema.messages).values({
senderId: args.memberId,
kind: args.kind,
body: args.body,
assistantNo: postAssistantNo,
mentions: JSON.stringify(mentions),
taskId,
batchKey: args.batchKey?? null,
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
return { ok: true as const};
},
}),

backfillMissingThumbnails: defineAction({
description:
"One-time repair (2026-12-15): generates chat-bubble thumbnails for image messages stored before the server-side thumbnail guarantee existed (member deliverables that arrived with no carried thumbnail — the winter-solstice posters, the seal cutout). Processes a small id-ordered batch per call (default 20, max 50) so it never scans or stalls the app; each original is resolved read-only from the blob store on the host and thumbnailed there (640px WebP), then stored through the normal blob channel and linked onto the message row. Returns how many rows were processed, how many gained a thumbnail, and how many image rows still lack one; a row whose generation fails is left for a later call. Idempotent — rows that already have a thumbnail are never touched.",
request: z.object({
limit: z.number().int().min(1).max(50).optional(),
}),
response: backfillThumbnailsResponse,
privileged: [privileged.makeStoredImageThumbnail],
handler: async (ctx, args): Promise<z.infer<typeof backfillThumbnailsResponse>> => {
const db = ctx.db<typeof schema>();
const missing = and(
eq(schema.messages.mediaKind, "image"),
isNull(schema.messages.mediaThumbBlobKey),
isNotNull(schema.messages.mediaBlobKey),
);
const rows = await db
.select({ id: schema.messages.id, mediaBlobKey: schema.messages.mediaBlobKey })
.from(schema.messages)
.where(missing)
.orderBy(asc(schema.messages.id))
.limit(args.limit ?? 20);
let generated = 0;
for (const row of rows) {
if (!row.mediaBlobKey) continue;
try {
const result = await ctx.executePrivileged(privileged.makeStoredImageThumbnail, {
spaceDir: ctx.spaceDir,
blobKey: row.mediaBlobKey,
});
if (!result.thumbnailBase64) continue;
const bytes = Buffer.from(result.thumbnailBase64, "base64");
// Same client rule as generation at store time: a thumbnail
// that is not smaller than the original is not worth storing.
const head = await ctx.blobs.head(row.mediaBlobKey).catch(() => null);
if (head && bytes.length >= head.sizeBytes) continue;
const thumbBlobKey = await storeThumbnailBytes(ctx, bytes, "image/webp");
if (!thumbBlobKey) continue;
await db
.update(schema.messages)
.set({ mediaThumbBlobKey: thumbBlobKey })
.where(eq(schema.messages.id, row.id));
generated++;
} catch {
// Leave the row thumbnail-less; a later call can retry it.
}
}
const remainingRows = await db
.select({ n: count() })
.from(schema.messages)
.where(missing);
return {
ok: true as const,
processed: rows.length,
generated,
remaining: remainingRows[0]?.n ?? 0,
};
},
}),

listTaskBoard: defineAction({
description:
"Returns EVERY task in lightweight board form (id, title, status, progress, assignee, assistant number, boardOrder, timestamps) for the task management board (task 106). boardOrder is the card\'s manual rank inside its status column (task 121 rework: same-column drags persist their order); the client sorts each column by it, falling back to updatedAt-desc for rows without one. getState keeps its 60-row, detail-rich task list for the sidebar — raising that cap would bloat every poll with detail/dispatchContext payloads — so the board fetches this full, slim list when it opens and writes drags (status and/or boardOrder) back through updateTaskProgress.",
request: z.object({}),
response: z.object({
tasks: z.array(
z.object({
id: z.number(),
title: z.string(),
status: z.enum(["queued", "working", "review", "reviewing", "blocked", "done", "cancelled"]),
progress: z.number(),
assigneeId: z.number().nullable(),
assistantNo: z.number().nullable(),
boardOrder: z.number().nullable(),
createdAt: z.string(),
updatedAt: z.string(),
}),
),
}),
handler: async (ctx): Promise<{ tasks: { id: number; title: string; status: "queued" | "working" | "review" | "reviewing" | "blocked" | "done" | "cancelled"; progress: number; assigneeId: number | null; assistantNo: number | null; boardOrder: number | null; createdAt: string; updatedAt: string }[] }> => {
const db = ctx.db<typeof schema>();
const rows = await db
.select({
id: schema.tasks.id,
title: schema.tasks.title,
status: schema.tasks.status,
progress: schema.tasks.progress,
assigneeId: schema.tasks.assigneeId,
assistantNo: schema.tasks.assistantNo,
boardOrder: schema.tasks.boardOrder,
createdAt: schema.tasks.createdAt,
updatedAt: schema.tasks.updatedAt,
})
.from(schema.tasks)
.orderBy(asc(schema.tasks.boardOrder), desc(schema.tasks.updatedAt), desc(schema.tasks.id));
return {
tasks: rows.map((t) => ({
...t,
createdAt: t.createdAt.toISOString(),
updatedAt: t.updatedAt.toISOString(),
})),
};
},
}),

updateTaskProgress: defineAction({
description:
"Sets a task's progress percent and/or its status — sidebar only (task 96; tasks live in the sidebar, CEO 2026-12-18): a pure progress/status update NEVER posts a chat message; percentages live on the sidebar task alone. An optional note still posts verbatim as a progress message, because it carries the member's own substantive words (the same standing as a memberPost 【进度】 report) — never use a note just to restate a percentage, and never use it to author a language member's acknowledgement or subjective progress musing （代回边界， CEO 2026-12-18): a language assignee's note may only be his platform's real words verbatim (prefer memberPost for those), a proxy-reply assignee's note only work-related facts. Without an explicit status, progress >= 100 completes the task and anything lower marks it working. Pass status explicitly for the other transitions: 'reviewing' when the work is delivered and waiting for the CEO's acceptance （待验收）, 'done' once the CEO confirms, 'blocked' when it cannot proceed （已阻塞）, 'working' when a blocked task resumes. boardOrder (task 121 rework) is the task-board drag position: pass it with the drop column's status to persist a same-column reorder or a cross-column drop at an exact spot; a boardOrder-only call reorders without touching status or progress, and re-setting the status a task already has (a same-column drop) never restarts its 待验收 countdown. A status change WITHOUT boardOrder re-ranks the task to the top of its new column.",
request: z.object({
taskId: z.number().int().positive(),
progress: z.number().int().min(0).max(100).optional(),
status: taskStatusArg,
boardOrder: z.number().finite().optional(),
note: z.string().trim().max(2000).optional(),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const task = (
await db.select().from(schema.tasks).where(eq(schema.tasks.id, args.taskId)).limit(1)
)[0];
if (!task) throw new Error("任务不存在");
if (args.progress == null && args.status == null && args.boardOrder == null) {
throw new Error("进度、状态与排序至少要提供一项");
}
// A boardOrder-only call is a pure same-column reorder: status and
// progress stay exactly as they are (never the progress-derived
// working/done flip below).
const nextStatus =
args.status ??
(args.boardOrder != null
? task.status
: args.progress != null && args.progress >= 100
? "done"
: "working");
const nextProgress =
args.progress ?? (nextStatus === "done" ? 100 : task.progress);
const now = new Date();
// Explicit drop position wins; a status change without one lands
// on top of the new column; anything else keeps its manual rank.
const boardOrder =
args.boardOrder ??
(task.status !== nextStatus
? await topBoardOrder(db, nextStatus, task.id)
: task.boardOrder);
await db
.update(schema.tasks)
.set({
boardOrder,
progress: nextProgress,
status: nextStatus,
// Auto-acceptance countdown (task 99): ENTERING 待验收 stamps
// the start; any other status clears it. Re-setting reviewing on
// a task already there (a same-column board drag) keeps the
// running countdown instead of restarting it.
reviewingSince:
nextStatus === "reviewing"
? task.status === "reviewing" && task.reviewingSince
? task.reviewingSince
: now
: null,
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
// No push (0.2.1213-19): status changes, notes and progress-percent
// updates alike ride the client's 1.5s change-stamp poll — the
// task's updatedAt is a stamp component, so every variant of this
// write moves the stamp. A boardOrder-only call is the CEO's own
// drag in the open board, whose client already invalidates for
// itself locally.
return { ok: true as const};
},
}),

approveTask: defineAction({
description:
"CEO acceptance (task 97): the 通过 button on a 待验收 sidebar task. Moves the task straight to 已完成 (done, progress 100) with no GM/assistant involvement and no chat message — sidebar only, like every status update. Guarded: it refuses any task whose current status is not reviewing, so a stale click can never complete a task that is still 准备中/进行中 or already finished.",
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
.set({
status: "done",
boardOrder: await topBoardOrder(db, "done", task.id),
progress: 100,
reviewingSince: null,
updatedAt: now,
})
.where(eq(schema.tasks.id, args.taskId));
if (task.assigneeId!= null) {
await syncMemberStatus(db, task.assigneeId);
}
return { ok: true as const};
},
}),

deleteMessage: defineAction({
description:
"Deletes exactly ONE group-chat message by id (task 141, the message bubble's right-click / long-press menu →「删除」). Only that single row goes: neighbouring bubbles from the same sender, the other images of a multi-image send, and the rest of the conversation are untouched. Quote links pointing at the deleted message are cleared so no dangling quote chip remains, and the stage events that hung under that bubble go with it. There is no undo.",
request: z.object({
messageId: z.number().int().positive(),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const row = (
await db.select({ id: schema.messages.id }).from(schema.messages)
.where(eq(schema.messages.id, args.messageId)).limit(1)
)[0];
if (!row) throw new Error("消息不存在");
await db.update(schema.messages)
.set({ replyToId: null })
.where(eq(schema.messages.replyToId, args.messageId));
await db.delete(schema.stageEvents)
.where(eq(schema.stageEvents.messageId, args.messageId));
await db.delete(schema.messages)
.where(eq(schema.messages.id, args.messageId));
return { ok: true as const};
},
}),

updateSettings: defineAction({
description:
"Saves the CEO-edited console settings: the relay discipline text, the member command set (tokens, names, kinds, descriptions), and — when provided — the Enter-to-send preference, the sync-App-tasks preference, the number of recent messages included in relay packages, the 自动验收时长 (autoAcceptHours, total hours a 待验收 task may sit before it is auto-accepted; 0 disables auto-acceptance; applies immediately to cards already counting down, whose deadline is start + current setting), the 子进程无响应判定 (staleCheckSecs, one of 10/30/60 seconds; the out-of-app stale watcher re-reads it every time it schedules a check, so it applies immediately), and the 状态条显示开关 (showStageBar; default on — when off, the per-message stage status bar under chat bubbles is not shown; toggling it in settings saves immediately on its own and the chat UI refreshes at once, no save button or manual reload needed), and the 自动折叠长文本开关 (collapseLongText; default on — when on, a text bubble longer than 8 lines collapses to 8 lines with an expand affordance that opens the full text in a preview-style popup; toggling it also saves immediately on its own like showStageBar), and the 预加载原图开关 (prefetchOriginals; default OFF — when on, the client warms the original bytes of on-screen chat images in the background at idle time and lowest fetch priority so the preview opens instantly; toggling it also saves immediately on its own like showStageBar), and the 无限续聊 switch and 续聊延迟 (task 183: infiniteChatEnabled is an archived on/off setting like the others, written by this same save — saving it off IS the stop path: running loops end without another round, replies they already generated still post; every real flip posts its system notice into the group (「无限续聊已开启」 when saved on, 「无限续聊已关闭」 when saved off, task 184); infiniteChatDelaySecs is the 5–60 second wait, default 30, between a member's reply landing and the loop's next fetch/relay round, effective only while the switch is on). discipline and commands are optional so a single switch can be saved alone without rewriting the rest of the settings form.",
request: z.object({
discipline: z.string().trim().min(1).max(8000).optional(),
commands: z.array(commandOut).min(1).max(12).optional(),
enterToSend: z.boolean().optional(),
syncAppTasks: z.boolean().optional(),
showStageBar: z.boolean().optional(),
collapseLongText: z.boolean().optional(),
prefetchOriginals: z.boolean().optional(),
relayContextCount: relayContextCountSchema.optional(),
autoAcceptHours: autoAcceptHoursSchema.optional(),
staleCheckSecs: staleCheckSecsSchema.optional(),
// 无限续聊开关 (task 183): an archived setting saved by the
// settings sheet's save button exactly like the others — a
// reopen keeps the saved value. Flipping it goes through
// setInfiniteChatEnabled, so a save that turns it off carries
// the full stop semantics (session bump + 已关闭 notice).
infiniteChatEnabled: z.boolean().optional(),
// 续聊延迟 (task 183): seconds between a member's reply landing
// and the 无限续聊 loop's next fetch/relay round, 5–60 (the
// settings wheel picker's range). Only takes effect while
// 无限续聊 is on, and a running loop reads the current value
// before each wait.
infiniteChatDelaySecs: infiniteChatDelaySecsSchema.optional(),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const rows: { key: string; value: string }[] = [];
if (args.discipline !== undefined) {
rows.push({ key: "discipline", value: args.discipline});
}
if (args.commands !== undefined) {
rows.push({ key: "commands", value: JSON.stringify(args.commands)});
}
if (args.enterToSend !== undefined) {
rows.push({ key: "enter_to_send", value: String(args.enterToSend) });
}
if (args.syncAppTasks !== undefined) {
rows.push({ key: "sync_app_tasks", value: String(args.syncAppTasks) });
}
if (args.showStageBar !== undefined) {
rows.push({ key: "show_stage_bar", value: String(args.showStageBar) });
}
if (args.collapseLongText !== undefined) {
rows.push({ key: "collapse_long_text", value: String(args.collapseLongText) });
}
if (args.prefetchOriginals !== undefined) {
rows.push({ key: "prefetch_originals", value: String(args.prefetchOriginals) });
}
if (args.relayContextCount !== undefined) {
rows.push({ key: "relay_context_count", value: String(args.relayContextCount) });
}
if (args.autoAcceptHours !== undefined) {
rows.push({ key: AUTO_ACCEPT_SETTING_KEY, value: String(args.autoAcceptHours) });
}
if (args.staleCheckSecs !== undefined) {
rows.push({ key: STALE_CHECK_SETTING_KEY, value: String(args.staleCheckSecs) });
}
if (args.infiniteChatDelaySecs !== undefined) {
rows.push({ key: INFINITE_CHAT_DELAY_SETTING_KEY, value: String(args.infiniteChatDelaySecs) });
}
for (const row of rows) {
// One upsert per row (the same write setSetting makes): the
// old select-then-update/insert pair doubled the round trips
// of every settings save for no extra safety — the key is the
// table's primary key, so insert-or-replace is the whole write.
await setSetting(db, row.key, row.value);
}
// The 无限续聊 switch rides this same save (task 183): flipping
// it is not a settings row write but the shared flip, so an off
// save bumps the session and posts the 已关闭 notice.
if (args.infiniteChatEnabled !== undefined) {
await setInfiniteChatEnabled(db, args.infiniteChatEnabled);
}
return { ok: true as const};
},
}),

setInfiniteChat: defineAction({
description:
"Flips the 无限续聊 (task 183) switch directly. The switch is an ordinary archived setting — the settings sheet normally writes it through updateSettings' save button; this action remains for agent-side callers. A real transition persists the flag and bumps sessionId (running loops see it at their next check and end without starting another round; a reply they already generated still posts), and every real transition posts its system notice into the group (「无限续聊已开启」 on off→on, 「无限续聊已关闭」 on on→off). Asking for the state it is already in is a no-op. Returns the resulting {enabled, sessionId, delaySecs}.",
request: z.object({
enabled: z.boolean(),
}),
response: infiniteChatStateSchema,
handler: async (ctx, args): Promise<InfiniteChatState> => {
const db = ctx.db<typeof schema>();
return setInfiniteChatEnabled(db, args.enabled);
},
}),

getInfiniteChatState: defineAction({
description:
"Returns the saved 无限续聊 (task 183) switch state {enabled, sessionId, delaySecs}. A member relay loop polls this while waiting out the 续聊延迟 (at least every 5 seconds) and checks it again before fetching/sending the next round: enabled=false or a sessionId different from the one its round started under means the CEO turned the switch off in settings and saved — the loop ends without starting another round, though a reply it already generated still posts into the group. delaySecs is the current saved 续聊延迟 (5–60s), read fresh before each wait so a mid-loop settings change applies to the next round.",
request: z.object({}),
response: infiniteChatStateSchema,
handler: async (ctx): Promise<InfiniteChatState> => {
const db = ctx.db<typeof schema>();
const { infiniteChat } = await loadSettings(db);
return infiniteChat;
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
return { ok: true as const};
},
}),

reorderMembers: defineAction({
description:
"Persists the sidebar member order after a long-press drag reorder: orderedIds is the full roster in its new display order; each member's sort_order is rewritten to its index (getState already returns members ordered by sort_order, then id). Every member — CEO and GM included — can be reordered; this only changes display order, never roles. New members still append at the end (addMember sets sort_order to the roster count).",
request: z.object({
orderedIds: z.array(z.number().int().positive()).min(1).max(200),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
// Only current members take part in the sidebar order: a removed
// member (soft removal, 2026-12-16) is not rendered in the roster,
// so the client's ordered list legitimately omits him — completeness
// is checked against the active roster, and his stored sort_order
// is left as-is.
const existing = await db
.select({ id: schema.members.id })
.from(schema.members)
.where(isNull(schema.members.removedAt));
const existingIds = new Set(existing.map((m) => m.id));
const seen = new Set<number>();
for (const id of args.orderedIds) {
if (!existingIds.has(id)) throw new Error("成员不存在");
if (seen.has(id)) throw new Error("成员顺序包含重复项");
seen.add(id);
}
if (seen.size !== existingIds.size) throw new Error("成员顺序不完整");
for (let i = 0; i < args.orderedIds.length; i++) {
await db
.update(schema.members)
.set({ sortOrder: i })
.where(eq(schema.members.id, args.orderedIds[i]!));
}
return { ok: true as const};
},
}),

removeMember: defineAction({
description:
"Soft-removes a tool member from the group (the CEO and GM cannot be removed): stamps members.removed_at, deletes his quota entries and any live typing signals, and posts a leave notice. History is preserved with attribution intact — his past messages keep their sender and his past tasks keep their assignee, and getState still resolves his name/avatar for those rows; he disappears from the sidebar roster, the @ picker, @所有人 / broadcast / infinite-chat dispatch lists, employee cards and relay routes, and can no longer post, be dispatched to, take new tasks, or have quotas refreshed.",
request: z.object({ id: z.number().int().positive()}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const member = (
await db.select().from(schema.members).where(eq(schema.members.id, args.id)).limit(1)
)[0];
if (!member) throw new Error("成员不存在");
if (member.role!== "tool") throw new Error("CEO 与 Muse 不能移出群聊");
if (member.removedAt) throw new Error("该成员已移出群聊");
// Soft removal (CEO, 2026-12-16): the member row stays — deleting
// it (the old behaviour) also nulled every historical message's
// senderId and every task's assigneeId, so history lost who said
// and did what. Only the quota ledger and live typing signals go
// with him; messages and tasks are never touched.
await db.delete(schema.quotas).where(eq(schema.quotas.memberId, args.id));
await db.delete(schema.typingSignals).where(eq(schema.typingSignals.memberId, args.id));
await db
.update(schema.members)
.set({ removedAt: new Date(), status: "offline" })
.where(eq(schema.members.id, args.id));
await db.insert(schema.messages).values({
kind: "system",
body: `${member.name} 已移出群聊`,
});
return { ok: true as const};
},
}),

refreshMemberQuota: defineAction({
description:
"Refreshes ONE member's platform quota only (the profile card's 更新 button): spawns an on-duty assistant that reads that single platform by its verified method (README §9 — Gemini usage page, MiniMax platform balance, Codex session rate_limits, Doubao generation quota) and writes the real numbers back through upsertQuota, then reports briefly in the group as Muse. A 本人账号平台托管 member (Bilibili) refreshes account stats via setAccountStats instead, and the report is posted under that member's own identity with no assistant number — never as Muse (CEO correction, 2026-12-17, task 228). Platforms with no readable number (Muse ledger, DeepSeek free chat) spawn nothing and return a note for the card to show. Never touches any other member's quotas and never invents a number.",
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
if (member.removedAt) {
return { ok: true as const, spawned: false, note: "该成员已移出群聊，无法刷新。" };
}
const plan = quotaRefreshPlan(member);
if ("note" in plan) {
return { ok: true as const, spawned: false, note: plan.note };
}
// The refreshing agent is a Muse subprocess like any other spawned
// agent: it draws the next internal handler number. Reporting
// identity splits by member type (CEO correction, 2026-12-17,
// task 228): an AI-tool member's quota refresh is Muse's own
// maintenance work, reported as Muse; a 本人账号平台托管 member's
// account-stats refresh is that member's own account business, so
// the report (success or blocked) is posted under the hosted
// member himself with no assistant number — a Muse-voiced
// 「Bilibili 数据已更新」 is exactly the misattribution this fixes.
// Clicking 更新 on his card is an explicit account-data request, so
// it counts as eligible hosted-member participation.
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
const hosted = isHostedMember(member);
const pkg = [
hosted
? `你是负责本人账号平台托管成员「${member.name}」的子进程（内部编号 ${no}，编号只做内部关联、绝不出现在群里），由 ${ceoTitle} 在 ${member.name} 的资料卡点击「更新」派生——这是明确的账号数据请求，属于他本人的账号事务。你在群里的一切可见汇报都以 ${member.name} 本人身份、他本人口吻发出（memberPost 的 memberId 传 ${member.name} 的 id=${member.id}、绝不带 assistantNo），只报账号数据等工作事实、不回主观性内容或闲聊，绝不以 Muse 身份代发、绝不写成「${member.name} 数据已更新」这种第三人称播报。登录只尝试一次，遇验证保住同一会话原地等待批准，绝不反复重开登录。`
: `你是 ${gm?.name ?? "Muse"} 的分身子进程（内部编号 ${no}），由 ${ceoTitle} 在成员资料卡点击「更新」派生。你在群里的汇报以 ${gm?.name ?? "Muse"} 本人身份发出（memberPost 的 memberId 传 Muse 的 id=${gmId} 并带 assistantNo=${no}——编号只做内部关联，群里呈现为 Muse 本人），绝不以任何其他成员的名义发言。`,
"",
`【任务】只刷新成员「${member.name}」（memberId=${member.id}）这一个平台的数据（AI 工具成员是额度；本人账号平台托管成员是账号数据，用 setAccountStats 写入、不用 upsertQuota）。不要碰任何其他成员，不要建任务，不要发多余消息。`,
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
hosted
? `【汇报】完成后在群里以 ${member.name} 本人身份发一条简短消息（memberPost：memberId=${member.id}、绝不带 assistantNo、kind=chat），用他本人口吻只报工作事实：成功时如「${ceoTitle}，我的账号数据已更新：」并带上读到的关键数字；卡住时同样以他本人身份一条，只说明卡在哪的事实（如登录失效、平台提示原文、需要 ${ceoTitle} 做什么），不加主观意见。一条即可，不要刷屏。`
: `【汇报】完成后在群里以 Muse 身份发一条简短消息（memberPost：memberId=${gmId}、assistantNo=${no}、kind=chat）：成功时一句话「${member.name} 数据已更新」并带上读到的关键数字；卡住时同样一条，说明卡在哪。一条即可，不要刷屏。`,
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
return { ok: true as const, spawned: true, note: "已派处理进程单独刷新该成员额度，读到真实数字后自动更新。" };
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
return { ok: true as const};
},
}),

setAccountStats: defineAction({
description:
"GM maintenance: writes a 本人账号平台托管 member's account stats (粉丝/关注/播放/获赞/投稿…) shown on the profile card instead of quota. Stats are label/value string pairs exactly as the platform backend displays them; stamps accountStatsUpdatedAt. Never invent numbers — only values actually read from the platform.",
request: z.object({
memberId: z.number().int().positive(),
stats: z.array(z.object({
label: z.string().trim().min(1).max(30),
value: z.string().trim().min(1).max(30),
})).max(12),
}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
const [member] = await db.update(schema.members)
.set({ accountStats: JSON.stringify(args.stats), accountStatsUpdatedAt: new Date() })
.where(eq(schema.members.id, args.memberId))
.returning({ id: schema.members.id });
if (!member) throw new Error("成员不存在");
return { ok: true as const };
},
}),

deleteQuota: defineAction({
description: "Deletes one quota entry from a member.",
request: z.object({ id: z.number().int().positive()}),
response: okResponse,
handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
const db = ctx.db<typeof schema>();
await db.delete(schema.quotas).where(eq(schema.quotas.id, args.id));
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
return { updated, skipped };
},
}),

} satisfies ActionsModule;
