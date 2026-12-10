// Drizzle schema for the Muse 控制台 (group-chat AI team console).
//
// Tables:
//   members  — group roster: the CEO, Muse (GM), and pulled-in AI tools.
//   quotas   — per-member quota entries (5h window / weekly window / credits).
//   tasks    — work items the GM assigns to members; carries live progress.
//   messages — the group-chat stream (chat, assignment, progress, result,
//              and system notices such as a member joining the group).

import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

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
  // The CEO's self-uploaded avatar: bytes live in ctx.blobs under this key.
  // Set only through the setCeoAvatar action from the CEO's profile card.
  avatarBlobKey: text("avatar_blob_key"),
  // Profile-card cover (background poster): bytes live in ctx.blobs under
  // this key. Set through the setMemberCover action (GM-maintained, e.g.
  // from a member's own generated portrait); null renders the card's
  // default gradient cover. Same fixed-height banner on every card.
  coverBlobKey: text("cover_blob_key"),
  // Per-member profile detail that differs by how the member is actually
  // connected (API key recorded, browser login, subscription, …). Every
  // member shares the same minimum profile template; this note carries the
  // member-specific part of their profile card.
  profileNote: text("profile_note").notNull().default(""),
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
  sortOrder: integer("sort_order").notNull().default(0),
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
    enum: ["queued", "working", "review", "done", "cancelled"],
  })
    .notNull()
    .default("queued"),
  progress: integer("progress").notNull().default(0),
  // The deliverable text the member posted when finishing.
  result: text("result").notNull().default(""),
  dispatchContext: text("dispatch_context", { mode: "json" }).$type<{
    context: string;
    employeeCard: string;
    commands: string;
    gmMessage: string;
  }>(),
  // Display time of this task's card message in the chat stream. Set at
  // creation and bumped to "now" on every status change, so the card
  // re-sorts to the newest position of the stream each time its status
  // moves （接收中 → 进行中 → 已完成）. Null on rows created before this
  // column existed — readers fall back to the card message's own time.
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
  // One message holds exactly one kind of content (IM convention): an
  // assignment message with a task_id and an empty body is the task card
  // (the client renders only the task's title / assignee / status for it);
  // media messages carry an empty body, and any wording that accompanied
  // a file or a dispatch is stored as its own separate text message.
  kind: text("kind", {
    enum: ["chat", "assignment", "progress", "result", "question", "blocked", "system"],
  })
    .notNull()
    .default("chat"),
  body: text("body").notNull(),
  taskId: integer("task_id").references(() => tasks.id),
  // Optional media attachment: the bytes live in ctx.blobs under
  // mediaBlobKey; kind/mime/name describe how the client renders the card
  // (inline image, playable video/audio player, or a file card).
  mediaKind: text("media_kind", { enum: ["image", "video", "audio", "file"] }),
  mediaBlobKey: text("media_blob_key"),
  mediaName: text("media_name").notNull().default(""),
  mediaMime: text("media_mime").notNull().default(""),
  // Quote/reply link: the id of the message this one quotes (right-click →
  // 引用). No FK annotation: a self-reference here breaks Drizzle's type
  // inference for the table; the link is resolved in loadState.
  replyToId: integer("reply_to_id"),
  // Who this message @-mentions, as data — not just "@名称" text in the
  // body — so the GM's patrol can tell exactly who the CEO mentioned.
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
export const typingSignals = sqliteTable("typing_signals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  // When the triggering (CEO) message was sent — the 15-second display
  // window is measured from the signal's arrival against this instant.
  triggerAt: integer("trigger_at", { mode: "timestamp_ms" }).notNull(),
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
