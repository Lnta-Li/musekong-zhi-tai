// Drizzle schema for the Muse 控制台 (group-chat AI team console).
//
// Tables:
//   members  — group roster: the CEO, Muse (GM), and pulled-in AI tools.
//   quotas   — per-member quota entries (5h window / weekly window / credits).
//   tasks    — work items the GM assigns to members; carries live progress.
//   messages — the group-chat stream (chat, progress, result, and
//              system notices such as a member joining the group).
//              Historical assignment rows (task cards, pre-2026-12-18)
//              stay in the table but never render: tasks are
//              sidebar-only (CEO, 2026-12-18).

import { integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const members = sqliteTable("members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // ceo = the user (right-side bubbles), gm = Muse, tool = an AI platform.
  role: text("role", { enum: ["ceo", "gm", "tool"] }).notNull(),
  name: text("name").notNull(),
  department: text("department").notNull().default(""),
  title: text("title").notNull().default(""),
  // Free-text capability summary the GM uses when assigning tasks.
  capabilities: text("capabilities").notNull().default(""),
  // Monogram shown in the iOS-style avatar circle.
  initials: text("initials").notNull().default(""),
  color: text("color").notNull().default("#8e8e93"),
  // Key of the member's avatar asset (a client asset): the platform's
  // official brand logo ("logo-gemini", "logo-fal", …). Null = no logo yet —
  // new members join with a placeholder avatar; the official logo is
  // attached afterwards (a generated portrait only when the platform has
  // no official logo) and never blocks joining.
  avatarKey: text("avatar_key"),
  // Team-configured avatar (task 131 member-image module): bytes live in
  // ctx.blobs under this key, processed to 160x160 WebP by
  // ops/set-member-image.py (team) or the client canvas pipeline (CEO
  // upload) and stored via setMemberImage / setCeoAvatar. Takes display
  // precedence over the avatarKey logo fallback; configured images are
  // database data, never hardcoded app assets.
  avatarBlobKey: text("avatar_blob_key"),
  // Profile-card cover (background poster): bytes live in ctx.blobs under
  // this key, processed to 1024x416 WebP the same way and stored via
  // setMemberImage / setMemberCover / setCeoCover; null renders the
  // card's default gradient cover. Same fixed-height banner on every card.
  coverBlobKey: text("cover_blob_key"),
  // Per-member profile detail that differs by how the member is actually
  // connected (API key recorded, browser login, subscription, …). Every
  // member shares the same minimum profile template; this note carries the
  // member-specific part of their profile card.
  profileNote: text("profile_note").notNull().default(""),
  // How the member's platform is reached (open-install generalization):
  // a kind tag — "gemini-web" / "chatgpt-web" / "deepseek-web" /
  // "doubao-web" / "minimax-api" / "codex-cli" /
  // "bilibili-web" / "custom" / "none" — that ("fal-web" was retired
  // with Fal's removal, 2026-12-16; a stored row may still carry it,
  // it simply routes through the generic fallback)
  // selects the generic route instructions the dispatch context package
  // generates for this member, plus the member's own conversation URL
  // on that platform (null = open the platform home and enter its main
  // conversation). Both are per-install data maintained by the GM
  // (updateMember / the profile card's maintenance area); no platform
  // route, account name, or conversation URL is hardcoded in code.
  platformKind: text("platform_kind"),
  platformUrl: text("platform_url"),
  // Account stats for 本人账号平台托管成员 (e.g. Bilibili): such a member
  // has no quota — the profile card shows account data instead
  // (粉丝/关注/播放/获赞/投稿…). JSON array of {label, value} strings,
  // GM-maintained via setAccountStats; null for AI-tool members.
  accountStats: text("account_stats"),
  accountStatsUpdatedAt: integer("account_stats_updated_at", { mode: "timestamp_ms" }),
  // idle = available, working = on a task, offline = not connected.
  status: text("status", { enum: ["idle", "working", "offline"] })
    .notNull()
    .default("idle"),
  // Credential bookkeeping only — never a secret value. Actual credentials
  // live in Muse's secure vault / the user's own login sessions.
  credentialStatus: text("credential_status", {
    enum: ["saved", "none"],
  })
    .notNull()
    .default("none"),
  credentialNote: text("credential_note").notNull().default(""),
  // Sidebar display order (long-press drag reorder, 2026-12-11):
  // getState returns members by sort_order then id; reorderMembers
  // rewrites it to the roster index, addMember appends at the count.
  sortOrder: integer("sort_order").notNull().default(0),
  // Soft removal (CEO, 2026-12-16): removeMember stamps this instead
  // of deleting the row, so history keeps its attribution — past
  // messages keep their sender and past tasks their assignee, and
  // getState still resolves the member's name/avatar for those rows.
  // A removed member is excluded from the sidebar roster, the @
  // picker, @所有人 / no-@ broadcast / infinite-chat dispatch lists,
  // employee cards and relay routes, and can no longer post, be
  // dispatched to, or have quotas refreshed. Null = current member.
  removedAt: integer("removed_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const quotas = sqliteTable("quotas", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  label: text("label").notNull(),
  // window = a regenerating allowance (5h / weekly / monthly); credits = a
  // points balance. Both render as a remaining-percent bar once amounts are
  // recorded; total/used stay null until real values are entered.
  kind: text("kind", { enum: ["window", "credits"] }).notNull(),
  total: real("total"),
  used: real("used"),
  unit: text("unit").notNull().default(""),
  // Free-text reset description, e.g. "每 5 小时滚动重置" / "周一重置".
  resetNote: text("reset_note").notNull().default(""),
  // When the GM last verified/updated this entry. The card renders it as
  // one short stamp — 「M月d日 HH:MM 已更新」 — next to the reset note;
  // stamped by upsertQuota on every write, null on rows that predate it.
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const tasks = sqliteTable("tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  detail: text("detail").notNull().default(""),
  assigneeId: integer("assignee_id").references(() => members.id),
  status: text("status", {
    // queued=准备中, working=进行中, reviewing=待验收 (delivered, waiting
    // for the CEO's acceptance — task 95, 2026-12-10: delivered work no
    // longer sits in 进行中 pretending to still run), blocked=已阻塞
    // (cannot proceed — platform refusal, stuck login — reported as-is
    // instead of masquerading as working), done=已完成, cancelled=已取消.
    // "review" is the pre-2026-12-09 legacy value; migration 0008 already
    // converted stored rows to done, it stays in the enum only so old
    // payloads keep parsing.
    enum: ["queued", "working", "review", "reviewing", "blocked", "done", "cancelled"],
  })
    .notNull()
    .default("queued"),
  progress: integer("progress").notNull().default(0),
  // Internal handler number of the Muse subprocess that created
  // this task: subprocesses are Muse's分身, carry Muse's member id
  // as assignee/sender, and everything they post renders as Muse
  // himself; the number is linkage bookkeeping only, never displayed.
  // Null = posted by Muse himself or a member.
  assistantNo: integer("assistant_no"),
  // Auto-acceptance countdown start (task 99, CEO, 2026-12-11):
  // stamped every time the task is set to 待验收 (reviewing) — entering
  // reviewing starts the clock, re-entering refreshes it — and cleared
  // when the task leaves reviewing. The deadline is never stored: it is
  // always reviewing_since + the CURRENT 自动验收时长 setting, so a
  // settings change takes effect on already-counting cards at once.
  // Null on tasks that are not in reviewing (and on pre-migration rows
  // until the 0026 backfill / the sweep's defensive stamp).
  reviewingSince: integer("reviewing_since", { mode: "timestamp_ms" }),
  // Manual position inside the task's status column on the task
  // management board (task 121 rework, CEO 2026-12-11): dragging a
  // card up/down within its own column persists the new order here
  // as a fractional rank between its neighbours (1024-spaced, so a
  // drop between two cards takes their midpoint and only the dragged
  // row is written). Null on pre-migration rows until the 0031
  // backfill; readers then fall back to updatedAt-desc, the board's
  // historical order. A status change that does not come from a
  // board drop re-ranks the task to the top of its new column (the
  // most-recent-first behaviour the board always had); a same-status
  // progress post never touches it, so a manual order is stable.
  boardOrder: real("board_order"),
  // The deliverable text the member posted when finishing.
  result: text("result").notNull().default(""),
  dispatchContext: text("dispatch_context", { mode: "json" }).$type<{
    context: string;
    employeeCard: string;
    commands: string;
    gmMessage: string;
  }>(),
  // Legacy (pre-2026-12-18): display time of this task's card message
  // in the chat stream. Tasks are sidebar-only now — nothing writes
  // or reads this column; it stays to avoid a destructive migration.
  cardUpdatedAt: integer("card_updated_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const messages = sqliteTable("messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // Null sender = system notice (centered gray line, iOS style).
  senderId: integer("sender_id").references(() => members.id),
  // chat = 【发言】, question = 【提问】, progress = 【进度】,
  // result = 【成果】, blocked = 【阻塞】, system = centered notice.
  // Member command bodies are stored verbatim — never summarized or edited.
  // One message holds exactly one kind of content (IM convention):
  // media messages carry an empty body, and any wording that accompanied
  // a file or a dispatch is stored as its own separate text message.
  kind: text("kind", {
    enum: ["chat", "assignment", "progress", "result", "question", "blocked", "system"],
  })
    .notNull()
    .default("chat"),
  body: text("body").notNull(),
  // Internal linkage only (see tasks.assistantNo): the member id
  // still names the member who took the work (Muse, id 2, for
  // subprocess-run work); a non-null assistantNo no longer changes
  // how the row renders — it displays as Muse himself.
  assistantNo: integer("assistant_no"),
  taskId: integer("task_id").references(() => tasks.id),
  // Optional media attachment: the bytes live in ctx.blobs under
  // mediaBlobKey; kind/mime/name describe how the client renders the card
  // (inline image, playable video/audio player, or a file card).
  mediaKind: text("media_kind", { enum: ["image", "video", "audio", "file"] }),
  mediaBlobKey: text("media_blob_key"),
  // Compressed WebP thumbnail for image bubbles (task 162): the chat
  // timeline renders this small image; mediaBlobKey stays the
  // original, loaded only when the preview opens (and for download /
  // copy). Written once at send/delivery time beside the original.
  // Since 2026-12-15 the server guarantees it at store time: a
  // carried thumbnail is kept, otherwise one is generated host-side
  // from the original (member deliveries used to arrive with none
  // and stay thumbnail-less forever). Null only on non-image media,
  // an already-tiny original, or a generation failure. No on-open
  // backfill runs in the app (CEO 2026-12-13: pre-guarantee rows
  // were repaired once by the backfillMissingThumbnails action).
  mediaThumbBlobKey: text("media_thumb_blob_key"),
  mediaName: text("media_name").notNull().default(""),
  mediaMime: text("media_mime").notNull().default(""),
  // Quote/reply link: the id of the message this one quotes (right-click →
  // 引用). No FK annotation: a self-reference here breaks Drizzle's type
  // inference for the table; the link is resolved in loadState.
  replyToId: integer("reply_to_id"),
  // Send-batch key (2026-12-14): every row created by ONE composer
  // send shares this key, even when the batch's attachments travelled
  // in several sequential sendMessage requests (the host caps one
  // request at ~12 MiB, so a dozen full-size photos cannot ride in a
  // single call). The client groups image rows by it — a batch is
  // one multi-image strip however long its uploads took — instead of
  // relying only on the historical ≤10s-gap heuristic. Null on rows
  // that were not part of a batched send (all pre-2026-12-14 rows,
  // single-request sends, member posts).
  batchKey: text("batch_key"),
  // Who this message @-mentions, as data — not just "@名称" text in the
  // body — so the on-duty agent spawned on send can tell exactly who
  // the CEO mentioned.
  // JSON: {"all": boolean, "ids": number[]}; "all" is @所有人 and ids then
  // holds every member's id at send time. Resolved server-side from the
  // composer's picker selections merged with an "@名称" body scan.
  mentions: text("mentions").notNull().default('{"all":false,"ids":[]}'),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// "正在输入中" signals: the GM posts one through the typingSignal action
// when it starts working on a CEO message (for itself or for a member it
// just dispatched to). A signal is pure presence data — it carries no
// speech and the app never invents one. The client shows the typing
// animation only when the signal landed within 15 seconds of the
// triggering message, runs its own human-like type/pause rhythm, and
// drops the animation the moment the member's real message appears.
// One signal per member per triggering message, enforced by a unique
// index (task 82): sendMessage lights the first signal synchronously and
// the inotify watcher backstops it, and the two used to race — the
// watcher saw the stored message before the action's signal landed and
// both inserted, leaving two identical indicators hanging. Every
// insert path now uses onConflictDoNothing against this index.
export const typingSignals = sqliteTable(
  "typing_signals",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    memberId: integer("member_id")
      .notNull()
      .references(() => members.id),
    // The CEO message whose handling lit this signal, when the caller
    // knows it (migration 0036): relay subprocesses pass it on every
    // typingSignal so reportStage's terminal cleanup can extinguish
    // ALL signals a message derived — a member whose reply was
    // discarded, who answered 【不回复】, or whose subprocess died
    // must not keep "typing" until the 10-minute cap. Null on signals
    // lit before the linkage existed (sendMessage's own inserts and
    // the terminal cleanup still find those by exact triggerAt).
    messageId: integer("message_id"),
    // Set when the signal stands for a Muse subprocess (memberId is
    // then Muse's): the indicator renders as Muse himself typing.
    assistantNo: integer("assistant_no"),
    // When the triggering (CEO) message was sent — the 15-second display
    // window is measured from the signal's arrival against this instant.
    triggerAt: integer("trigger_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("typing_signals_member_trigger_unique").on(
      table.memberId,
      table.triggerAt,
    ),
  ],
);

// Stage events for the per-message stage status bar: the on-duty agent
// spawned by sendMessage reports each real stage of handling a CEO
// message (triaged / dispatching / waiting / replied / done / blocked /
// no_action / attached / spawn_failed) through the reportStage action.
// Pure progress data — it carries no speech and never creates a message.
export const stageEvents = sqliteTable("stage_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // The CEO message that triggered the handling (0 = triage regression test).
  messageId: integer("message_id").notNull(),
  // The subprocess that reported this stage (null = Muse himself
  // or a pre-subprocess-system event). Internal linkage only: the
  // stage bar shows just the stage label, never a handler name.
  assistantNo: integer("assistant_no"),
  stage: text("stage").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Escalations (CEO, 2026-12-10): a Muse subprocess that hits
// something only the App-side Muse can do (artifact builds/deploys,
// git commits, App-side decisions) writes one of these through
// escalateToGm instead of faking completion. Subprocesses cannot
// message the main agent directly, so this table is the wake channel:
// an external watcher sees a pending row and wakes the App-side
// Muse, who does the work and closes the row with
// resolveEscalation. getState surfaces the pending rows so he can
// verify none are waiting.
export const escalations = sqliteTable("escalations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // The task the escalation belongs to, when the assistant had already
  // created (or attached to) a task card for the work.
  taskId: integer("task_id").references(() => tasks.id),
  // The CEO message whose handling hit the wall.
  messageId: integer("message_id").notNull(),
  // The subprocess (internal handler number) that escalated.
  assistantNo: integer("assistant_no").notNull(),
  // What is blocked and what the GM needs to do — written by the
  // assistant, read by the GM verbatim.
  detail: text("detail").notNull().default(""),
  status: text("status", { enum: ["pending", "done"] })
    .notNull()
    .default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
});

// Prompt archives (CEO, task 98, 2026-12-11): the verbatim prompt
// packages behind member/Muse messages, kept so the CEO can open
// any member or Muse message's context menu →「查看输入提示词」and
// read exactly what went in. Two kinds of rows:
//   assistant_input — the full context package sendMessage assembled
//     when it spawned the handling subprocess for a CEO message
//     (assistant_no + trigger_message_id identify it).
//   member_dispatch — the full input a subprocess actually sent into
//     a member's platform, recorded verbatim through
//     recordDispatchPrompt right after sending (assistant_no +
//     member_id, task_id when the dispatch served a task).
// Nothing is ever generated or summarized here — rows store only text
// that was really assembled / really sent.
export const promptArchives = sqliteTable("prompt_archives", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", { enum: ["assistant_input", "member_dispatch"] })
    .notNull(),
  assistantNo: integer("assistant_no").notNull(),
  memberId: integer("member_id").references(() => members.id),
  taskId: integer("task_id").references(() => tasks.id),
  // The CEO message whose sendMessage spawn produced an assistant_input
  // row. Null on member_dispatch rows (recordDispatchPrompt carries no
  // trigger id; those rows associate by assistant/member + time).
  triggerMessageId: integer("trigger_message_id"),
  content: text("content").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Editable console settings, maintained by the CEO in the settings sheet:
// the relay discipline text and the member command set descriptions.
// Stored as JSON under well-known keys; the server falls back to built-in
// defaults when a row is absent.
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
});
