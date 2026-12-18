import { Database } from "bun:sqlite";
import { test, expect } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { eq, inArray } from "drizzle-orm";
import type { Ctx } from "@hatch/space-sdk";
import { Actions } from "../../server/src/actions";
import * as schema from "../../server/src/schema";

test("compact state preserves the legacy contract and fetches full details on demand", async () => {
  const memory = new Database(":memory:");
  try {
    const migrations = new URL("../../drizzle/", import.meta.url);
    for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
      memory.exec(await Bun.file(new URL(name, migrations)).text());
    }
    const db = drizzle(memory, { schema });
    const ctx = {
      db: () => db,
      blobs: { getUrl: async () => "http://muse.test/asset" },
    } as unknown as Ctx;
    const stamp = new Date(Date.now() - 86_400_000);
    const [message] = await db.insert(schema.messages).values({
      body: "Synthetic message", kind: "chat", createdAt: stamp,
    }).returning({ id: schema.messages.id });
    const [task] = await db.insert(schema.tasks).values({
      title: "Synthetic task",
      detail: "input".repeat(20_000),
      dispatchContext: {
        context: "context".repeat(20_000), employeeCard: "", commands: "", gmMessage: "",
      },
    }).returning({ id: schema.tasks.id });
    const stages = await db.insert(schema.stageEvents).values([
      { messageId: message!.id, stage: "relay", detail: "intermediate".repeat(10_000), createdAt: stamp },
      { messageId: message!.id, stage: "blocked", detail: "Terminal explanation", createdAt: stamp },
    ]).returning({ id: schema.stageEvents.id });
    const full = Actions.getState.response.parse(await Actions.getState.handler(ctx, {}));
    const compact = Actions.getState.response.parse(await Actions.getState.handler(ctx, { compact: true }));
    const summary = compact.tasks.find((row) => row.id === task!.id)!;
    expect(summary.detail).toBe("");
    expect(summary.dispatchContext).toBeNull();
    expect(compact.messages).toEqual(full.messages);
    expect(compact.stageEvents.find((row) => row.id === stages[0]!.id)?.detail).toBe("");
    expect(compact.stageEvents.find((row) => row.id === stages[1]!.id)?.detail).toBe("Terminal explanation");
    expect(await Actions.getTaskDetails.handler(ctx, { taskId: task!.id })).toEqual({
      detail: full.tasks[0]!.detail,
      dispatchContext: full.tasks[0]!.dispatchContext,
    });
    expect(await Actions.getStageDetails.handler(ctx, {
      messageId: message!.id, eventIds: [stages[0]!.id],
    })).toEqual([{ id: stages[0]!.id, detail: "intermediate".repeat(10_000) }]);
    const wireSize = (body: unknown) => Buffer.byteLength(JSON.stringify({ data: body }));
    expect(wireSize(compact)).toBeLessThan(wireSize(full));
    console.log({ fullBytes: wireSize(full), compactBytes: wireSize(compact) });
  } finally {
    memory.close();
  }
});

test("a send spawns once, publishes typing and stage events, and receives a member reply", async () => {
  const memory = new Database(":memory:");
  try {
    const migrations = new URL("../../drizzle/", import.meta.url);
    for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
      memory.exec(await Bun.file(new URL(name, migrations)).text());
    }
    const db = drizzle(memory, { schema });
    await db.insert(schema.members).values([
      { id: 1, role: "ceo", name: "用户" },
      { id: 2, role: "gm", name: "总经理" },
      { id: 3, role: "tool", name: "成员" },
    ]);
    const spawns: string[] = [];
    let invalidations = 0;
    const ctx = {
      db: () => db,
      invalidateQueries: () => { invalidations++; },
      agent: {
        spawnTask: async (_prompt: string, options: { dedupeKey: string }) => {
          spawns.push(options.dedupeKey);
          return { ok: true };
        },
      },
    } as unknown as Ctx;
    const [messageId] = (await Actions.sendMessage.handler(ctx, { body: "@成员 请回复" })).messageIds;
    expect(spawns).toEqual([`msg-${messageId}`]);
    const pending = await Actions.getState.handler(ctx, { compact: true });
    expect(pending.typingSignals.some(signal => signal.memberId === 3)).toBe(true);
    for (const stage of ["triaged", "dispatching", "waiting"]) {
      await Actions.reportStage.handler(ctx, { messageId: messageId!, stage, assistantNo: 1 });
    }
    // Write-frequency fix (2026-12-13): a same-stage re-report within
    // 60s is a duplicate — acknowledged, not stored again.
    await Actions.reportStage.handler(ctx, { messageId: messageId!, stage: "waiting", assistantNo: 1 });
    await Actions.memberPost.handler(ctx, {
      memberId: 3, kind: "chat", body: "收到", replyToId: messageId,
    });
    await Actions.reportStage.handler(ctx, { messageId: messageId!, stage: "done", assistantNo: 1 });
    const settled = await Actions.getState.handler(ctx, { compact: true });
    expect(settled.stageEvents.map(event => event.stage)).toEqual(["triaged", "dispatching", "waiting", "done"]);
    expect(settled.messages.at(-1)).toMatchObject({ senderId: 3, body: "收到", replyTo: { id: messageId } });
    // Poll-only discipline (0.2.1213-19, 2026-12-13): NO action
    // pushes a live refresh any more — sendMessage, memberPost,
    // reportStage and typing writes alike are delivered by the
    // client's 1.5s change-stamp poll. (The count here was 6 when
    // every write pushed, then 2 when only real content did.)
    expect(invalidations).toBe(0);
  } finally {
    memory.close();
  }
});

test("context assembly and verbatim prompt archives stay usable with a heavy temporary WAL fixture", async () => {
  const directory = mkdtempSync(join(tmpdir(), "muse-context-"));
  const sqlite = new Database(join(directory, "fixture.db"));
  try {
    sqlite.exec("PRAGMA journal_mode=WAL");
    const migrations = new URL("../../drizzle/", import.meta.url);
    for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
      sqlite.exec(await Bun.file(new URL(name, migrations)).text());
    }
    const db = drizzle(sqlite, { schema });
    await db.insert(schema.members).values([
      { id: 1, role: "ceo", name: "用户" },
      { id: 2, role: "gm", name: "总经理" },
      { id: 3, role: "tool", name: "成员", profileNote: "合成员工卡", capabilities: "合成能力" },
    ]);
    await db.insert(schema.settings).values({ key: "relay_context_count", value: "20" });
    const taskRows = await db.insert(schema.tasks).values(Array.from({ length: 50 }, (_, i) => ({
      title: `Synthetic task ${i}`, status: "working" as const, detail: "detail ".repeat(4000),
      dispatchContext: { context: "ctx ".repeat(8000), employeeCard: "", commands: "", gmMessage: "" },
    }))).returning({ id: schema.tasks.id });
    const now = Date.now();
    const history = sqlite.prepare("INSERT INTO messages (sender_id, kind, body, created_at) VALUES (3, 'chat', ?, ?)");
    sqlite.transaction(() => {
      for (let i = 0; i < 5000; i++) history.run("Older synthetic message", now - 6000 + i);
    })();
    const heavy = "### Synthetic **message**\n\n- first\n- second\n".repeat(150);
    await db.insert(schema.messages).values(taskRows.map(({ id }, i) => ({
      senderId: 3, taskId: id, kind: "chat", body: `${heavy} End ${i}`, createdAt: new Date(now + i),
    })));
    let prompt = "";
    const invalidations: unknown[] = [];
    const ctx = {
      db: () => db,
      invalidateQueries: (key: unknown) => { invalidations.push(key); },
      agent: {
        spawnTask: async (value: string) => {
          prompt = value;
          return { ok: true, taskId: "synthetic-only" };
        },
      },
    } as unknown as Ctx;
    const build = async () => {
      const response = await Actions.spawnTriageTest.handler(ctx, { scenario: "Synthetic pack benchmark" });
      if (!response.ok) throw new Error(response.error);
      return prompt;
    };
    const relay = () => Actions.getRelayPackage.handler(ctx, { memberId: 3 });
    const archiveAssistant = () => db.insert(schema.promptArchives).values({
      kind: "assistant_input", assistantNo: 1, triggerMessageId: 5050, content: prompt,
    }).run();
    const pack = await build();
    const relayResult = await relay();
    const dispatch = JSON.stringify(relayResult);
    const archiveDispatch = () => Actions.recordDispatchPrompt.handler(ctx, {
      assistantNo: 1, memberId: 3, taskId: taskRows[0]!.id, prompt: dispatch,
    });
    const benchmark = async (op: () => PromiseLike<unknown> | unknown) => {
      await op();
      const samples = [];
      for (let i = 0; i < 30; i++) {
        const started = performance.now();
        await op();
        samples.push(performance.now() - started);
      }
      samples.sort((a, b) => a - b);
      return { medianMs: +samples[15]!.toFixed(2), maxMs: +samples.at(-1)!.toFixed(2) };
    };
    const stampBeforeArchive = await Actions.getChangeStamp.handler(ctx, {});
    console.log({
      contextBuildWithStub: { bytes: Buffer.byteLength(pack), ...await benchmark(build) },
      relay: { bytes: Buffer.byteLength(dispatch), ...await benchmark(relay) },
      assistantArchiveInsert: await benchmark(archiveAssistant),
      recordDispatchPrompt: await benchmark(archiveDispatch),
    });
    expect(pack).toContain("Synthetic pack benchmark");
    expect(relayResult.context).toContain("End 49");
    expect(relayResult.context).not.toContain("End 29");
    expect(relayResult.employeeCard).toContain("合成员工卡");
    const archived = await db.select().from(schema.promptArchives);
    expect(archived.filter(row => row.kind === "assistant_input")).toHaveLength(31);
    expect(archived.at(-1)?.content).toBe(dispatch);
    expect(await Actions.getChangeStamp.handler(ctx, {})).toEqual(stampBeforeArchive);
    // Poll-only discipline (0.2.1213-19): recordDispatchPrompt no
    // longer pushes ["message-prompt"] either — no action calls
    // ctx.invalidateQueries at all.
    expect(invalidations).toEqual([]);
    const lastTask = taskRows.at(-1)!.id;
    await db.insert(schema.messages).values({ senderId: 3, taskId: lastTask, body: "", kind: "chat" });
    expect(await build()).toContain(
      `id=${lastTask} 标题=Synthetic task 49 承接人=未指派 状态=进行中(working) 内部编号=无 最近进度摘要=detail`,
    );
  } finally {
    sqlite.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("first compact snapshot signs message images, avatars and covers", async () => {
  const sqlite = new Database(":memory:");
  try {
    const migrations = new URL("../../drizzle/", import.meta.url);
    for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
      sqlite.exec(await Bun.file(new URL(name, migrations)).text());
    }
    const db = drizzle(sqlite, { schema });
    await db.insert(schema.members).values(Array.from({ length: 8 }, (_, i) => ({
      name: `Synthetic ${i}`, role: i === 0 ? "ceo" as const : "tool" as const,
      avatarBlobKey: `avatar-${i}`, coverBlobKey: `cover-${i}`,
    })));
    await db.insert(schema.messages).values(Array.from({ length: 50 }, (_, i) => ({
      kind: "chat", body: i < 42 ? "### Synthetic **Markdown**\n\n- item\n".repeat(25) : "",
      mediaBlobKey: i < 42 ? null : `media-${Math.min(i, 48)}`,
      mediaKind: i < 42 ? null : "image",
      mediaMime: i < 42 ? "" : "image/webp",
      createdAt: new Date(1_700_000_000_000 + i),
    })));
    const ctx = {
      db: () => db,
      blobs: { getUrl: async (key: string) => {
        await Bun.sleep(22);
        if (key === "cover-0") throw new Error("fixture missing cover");
        return `https://startup.test/blob/${key}`;
      } },
    } as unknown as Ctx;
    let calls = 0;
    let active = 0;
    let peak = 0;
    const getUrl = ctx.blobs.getUrl;
    ctx.blobs.getUrl = async (key) => {
      calls++;
      peak = Math.max(peak, ++active);
      try { return await getUrl(key); }
      finally { active--; }
    };
    const started = performance.now();
    const result = Actions.getState.response.parse(await Actions.getState.handler(ctx, { compact: true }));
    console.log({ firstSnapshotMs: +(performance.now() - started).toFixed(1),
      payloadBytes: Buffer.byteLength(JSON.stringify({ data: result })), calls, peak });
    expect(result.members[0]?.avatarUrl).toBe("https://startup.test/blob/avatar-0");
    expect(result.members[0]?.coverUrl).toBeNull();
    expect(result.messages.at(-1)?.media?.url).toBe("https://startup.test/blob/media-48");
    expect(result.messages).toHaveLength(50);
    expect(result.messages.at(-2)?.media?.url).toBe(result.messages.at(-1)?.media?.url);
    expect(calls).toBe(23);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(8);
  } finally {
    sqlite.close();
  }
});

test("compact snapshot slims stage events, tasks and standing text, and carries its stamp", async () => {
  const memory = new Database(":memory:");
  try {
    const migrations = new URL("../../drizzle/", import.meta.url);
    for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
      memory.exec(await Bun.file(new URL(name, migrations)).text());
    }
    const db = drizzle(memory, { schema });
    const ctx = {
      db: () => db,
      blobs: { getUrl: async (key: string) => `https://slim.test/${key}` },
    } as unknown as Ctx;
    await db.insert(schema.members).values([
      { id: 1, role: "ceo", name: "用户" },
      { id: 2, role: "gm", name: "总经理" },
    ]);
    await db.insert(schema.settings).values([
      { key: "discipline", value: "纪律条文。".repeat(900) },
      { key: "commands", value: JSON.stringify([{ token: "【发言】", name: "发言", kind: "chat", description: "说明".repeat(200) }]) },
    ]);
    // 60 tasks: only the newest is open; one old task is referenced
    // by a visible card. The other 58 closed tasks must not ship.
    const taskRows = await db.insert(schema.tasks).values(
      Array.from({ length: 60 }, (_, i) => ({
        title: `Synthetic task ${i}`,
        status: i === 59 ? "working" as const : "done" as const,
        assigneeId: 2,
      })),
    ).returning({ id: schema.tasks.id });
    const referencedTaskId = taskRows[5]!.id;
    // 80 messages; the visible window is the newest 50.
    const messageRows = await db.insert(schema.messages).values(
      Array.from({ length: 80 }, (_, i) => ({
        senderId: 2, kind: "chat" as const, body: `message ${i}`,
        taskId: i === 79 ? referencedTaskId : null,
        createdAt: new Date(1_700_000_000_000 + i * 1000),
      })),
    ).returning({ id: schema.messages.id });
    // 300 stage events: 246 on messages outside the window, 54 inside.
    await db.insert(schema.stageEvents).values(
      Array.from({ length: 300 }, (_, i) => ({
        messageId: i < 246 ? messageRows[i % 30]!.id : messageRows[30 + (i % 50)]!.id,
        stage: "waiting", detail: "", assistantNo: 1,
        createdAt: new Date(1_700_000_000_000 + i * 1000),
      })),
    );
    const compact = Actions.getState.response.parse(
      await Actions.getState.handler(ctx, { compact: true }),
    );
    const full = Actions.getState.response.parse(
      await Actions.getState.handler(ctx, {}),
    );
    expect(compact.messages).toHaveLength(50);
    expect(compact.stageEvents).toHaveLength(54);
    const visibleIds = new Set(compact.messages.map((row) => row.id));
    expect(compact.stageEvents.every((row) => visibleIds.has(row.messageId))).toBe(true);
    expect(full.stageEvents).toHaveLength(300);
    expect(compact.discipline).toBe("");
    expect(compact.commands).toEqual([]);
    expect(full.discipline.length).toBeGreaterThan(1000);
    expect(full.commands).toHaveLength(1);
    const settings = await Actions.getConsoleSettings.handler(ctx, {});
    expect(settings.discipline).toBe(full.discipline);
    expect(settings.commands).toEqual(full.commands);
    // Newest 12 + referenced old task; the open newest is inside 12.
    expect(compact.tasks).toHaveLength(13);
    expect(compact.tasks.some((task) => task.id === referencedTaskId)).toBe(true);
    expect(compact.tasks[0]?.status).toBe("working");
    expect(full.tasks).toHaveLength(60);
    // The snapshot stamp matches the stamp endpoint exactly, so the
    // client can suppress the poll's duplicate fetch.
    const stamp = await Actions.getChangeStamp.handler(ctx, {});
    expect(compact.changeStamp).toBe(stamp.stamp);
    const wireSize = (body: unknown) => Buffer.byteLength(JSON.stringify({ data: body }));
    console.log({ compactBytes: wireSize(compact), fullBytes: wireSize(full) });
    expect(wireSize(compact)).toBeLessThan(wireSize(full) * 0.6);
  } finally {
    memory.close();
  }
});

test("chat image thumbnails ride along with sends, no backfill in app (task 162)", async () => {
  const memory = new Database(":memory:");
  try {
    const migrations = new URL("../../drizzle/", import.meta.url);
    for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
      memory.exec(await Bun.file(new URL(name, migrations)).text());
    }
    const db = drizzle(memory, { schema });
    await db.insert(schema.members).values([
      { id: 1, role: "ceo", name: "用户" },
      { id: 2, role: "gm", name: "总经理" },
      { id: 3, role: "tool", name: "成员" },
    ]);
    const blobs = new Map<string, unknown>();
    let invalidations = 0;
    const ctx = {
      db: () => db,
      invalidateQueries: () => { invalidations++; },
      blobs: {
        put: async (key: string, bytes: unknown) => { blobs.set(key, bytes); },
        getUrl: async (key: string) => `http://muse.test/${key}`,
      },
      agent: { spawnTask: async () => ({ ok: true }) },
    } as unknown as Ctx;
    // Minimal VP8L header carrying real dimensions (the server only
    // reads the header): width-1 / height-1 packed per the WebP spec.
    const webpThumb = (width: number, height: number) => {
      const w = width - 1;
      const h = height - 1;
      const bytes = Buffer.alloc(32);
      bytes.write("RIFF", 0, "ascii");
      bytes.write("WEBP", 8, "ascii");
      bytes.write("VP8L", 12, "ascii");
      bytes[20] = 0x2f;
      bytes[21] = w & 0xff;
      bytes[22] = ((w >> 8) & 0x3f) | ((h & 0x3) << 6);
      bytes[23] = (h >> 2) & 0xff;
      bytes[24] = (h >> 10) & 0x0f;
      return {
        dataBase64: bytes.toString("base64"),
        mimeType: "image/webp",
        filename: "photo.thumb.webp",
      };
    };
    const original = {
      dataBase64: Buffer.from("fake-original-png-bytes").toString("base64"),
      mimeType: "image/png",
      filename: "photo.png",
    };
    // CEO send with a thumbnail: stored beside the original and
    // exposed to bubbles as thumbUrl/thumbBlobKey, original intact.
    const sent = await Actions.sendMessage.handler(ctx, {
      body: "",
      attachments: [{ ...original, thumbnail: webpThumb(640, 480) }],
    });
    const state = await Actions.getState.handler(ctx, { compact: true });
    const sentMedia = state.messages.find((row) => row.id === sent.messageIds[0])!.media!;
    expect(sentMedia.blobKey).toStartWith("media/");
    expect(sentMedia.thumbBlobKey).toStartWith("media-thumbs/");
    expect(sentMedia.thumbUrl).toBe(`http://muse.test/${sentMedia.thumbBlobKey}`);
    expect(sentMedia.url).toBe(`http://muse.test/${sentMedia.blobKey}`);
    expect(blobs.has(sentMedia.thumbBlobKey!)).toBe(true);
    // An oversized "thumbnail" is ignored, never failing the send.
    const oversized = await Actions.sendMessage.handler(ctx, {
      body: "",
      attachments: [{ ...original, thumbnail: webpThumb(2000, 1000) }],
    });
    const afterOversized = await Actions.getState.handler(ctx, { compact: true });
    const oversizedMedia = afterOversized.messages.find(
      (row) => row.id === oversized.messageIds[0],
    )!.media!;
    expect(oversizedMedia.thumbBlobKey).toBeUndefined();
    // Member image WITH a thumbnail at delivery: stored the same
    // way, bubbles render it instead of the original.
    await Actions.memberPostMedia.handler(ctx, {
      memberId: 3, kind: "result", body: "",
      file: { ...original, thumbnail: webpThumb(640, 640) },
    });
    const memberState = await Actions.getState.handler(ctx, { compact: true });
    const memberMedia = memberState.messages.at(-1)!.media!;
    expect(memberMedia.thumbBlobKey).toStartWith("media-thumbs/");
    expect(memberMedia.thumbUrl).toBe(`http://muse.test/${memberMedia.thumbBlobKey}`);
    // No backfill in the program (CEO 2026-12-13): history was
    // backfilled once outside the app, opening the chat only reads
    // stored thumbnails — the backfill action must not exist, and
    // an image sent without a thumbnail stays without one.
    expect("setMessageThumbnail" in Actions).toBe(false);
  } finally {
    memory.close();
  }
});

test("change stamp moves for member edits, settings, escalation resolution and member removal (poll-only coverage)", async () => {
  const memory = new Database(":memory:");
  try {
    const migrations = new URL("../../drizzle/", import.meta.url);
    for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
      memory.exec(await Bun.file(new URL(name, migrations)).text());
    }
    const db = drizzle(memory, { schema });
    await db.insert(schema.members).values([
      { id: 1, role: "ceo", name: "用户" },
      { id: 2, role: "gm", name: "总经理" },
      { id: 3, role: "tool", name: "成员" },
    ]);
    let invalidations = 0;
    const ctx = {
      db: () => db,
      invalidateQueries: () => { invalidations++; },
      blobs: { getUrl: async () => "http://muse.test/asset" },
      agent: { spawnTask: async () => ({ ok: true }) },
    } as unknown as Ctx;
    const stamp = async () => (await Actions.getChangeStamp.handler(ctx, {})).stamp;
    const s0 = await stamp();
    // Member edit: no max-id change, no updated_at column — the
    // member content hash must move the stamp on its own.
    await Actions.updateMember.handler(ctx, { id: 3, name: "改名成员" });
    const s1 = await stamp();
    expect(s1).not.toBe(s0);
    // Settings save: previously invisible to the stamp entirely.
    await Actions.updateSettings.handler(ctx, { enterToSend: true });
    const s2 = await stamp();
    expect(s2).not.toBe(s1);
    // Escalation lifecycle: insert moves it, and so must the
    // in-place resolution (status + resolved_at, same max id).
    const esc = await Actions.escalateToGm.handler(ctx, {
      messageId: 1, assistantNo: 1, detail: "需要总经理处理",
    });
    const s3 = await stamp();
    expect(s3).not.toBe(s2);
    await Actions.resolveEscalation.handler(ctx, { id: esc.id });
    const s4 = await stamp();
    expect(s4).not.toBe(s3);
    // Member removal: the max member id survives (CEO/GM stay),
    // so only the count/hash components can move the stamp.
    await Actions.removeMember.handler(ctx, { id: 3 });
    const s5 = await stamp();
    expect(s5).not.toBe(s4);
    expect(invalidations).toBe(0);
  } finally {
    memory.close();
  }
});

test("infinite chat archived switch, incremental relay fetch and delay setting (task 183)", async () => {
  const memory = new Database(":memory:");
  try {
    const migrations = new URL("../../drizzle/", import.meta.url);
    for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
      memory.exec(await Bun.file(new URL(name, migrations)).text());
    }
    const db = drizzle(memory, { schema });
    await db.insert(schema.members).values([
      { id: 1, role: "ceo", name: "用户" },
      { id: 2, role: "gm", name: "总经理" },
      { id: 3, role: "tool", name: "成员" },
    ]);
    const prompts: string[] = [];
    const ctx = {
      db: () => db,
      blobs: { getUrl: async () => "http://muse.test/asset" },
      agent: {
        spawnTask: async (prompt: string) => {
          prompts.push(prompt);
          return { ok: true };
        },
      },
    } as unknown as Ctx;

    const closedNotices = async () =>
      (await db.select().from(schema.messages))
        .filter((m) => m.kind === "system" && m.body === "无限续聊已关闭");
    const openedNotices = async () =>
      (await db.select().from(schema.messages))
        .filter((m) => m.kind === "system" && m.body === "无限续聊已开启");

    // Defaults (never saved): switch off, session 0, delay 30 —
    // and asking for the state it is already in (enabled=false
    // while off) is a no-op that writes no new session and posts
    // no notice.
    expect(await Actions.getInfiniteChatState.handler(ctx, {}))
      .toEqual({ enabled: false, sessionId: 0, delaySecs: 30 });
    expect(await Actions.setInfiniteChat.handler(ctx, { enabled: false }))
      .toEqual({ enabled: false, sessionId: 0, delaySecs: 30 });
    expect((await closedNotices()).length).toBe(0);
    expect((await openedNotices()).length).toBe(0);

    // Turning on starts a session and posts the 「无限续聊已开启」
    // system notice (task 184 — it used to post only the off one);
    // re-affirming on posts no second notice; re-affirming on keeps it (running
    // loops must not be killed); the delay is a saved setting that
    // reads back through state and the switch state alike.
    const on = await Actions.setInfiniteChat.handler(ctx, { enabled: true });
    expect(on).toEqual({ enabled: true, sessionId: 1, delaySecs: 30 });
    expect((await openedNotices()).length).toBe(1);
    expect(await Actions.setInfiniteChat.handler(ctx, { enabled: true })).toEqual(on);
    expect((await openedNotices()).length).toBe(1);
    await Actions.updateSettings.handler(ctx, { infiniteChatDelaySecs: 45 });
    expect(await Actions.getInfiniteChatState.handler(ctx, {}))
      .toEqual({ enabled: true, sessionId: 1, delaySecs: 45 });
    const state = await Actions.getState.handler(ctx, { compact: true });
    expect(state.infiniteChatEnabled).toBe(true);
    expect(state.infiniteChatSessionId).toBe(1);
    expect(state.infiniteChatDelaySecs).toBe(45);

    // First relay fetch: recent window + cursor at the newest row.
    const first = await db.insert(schema.messages).values([
      { senderId: 1, kind: "chat", body: "第一句" },
      { senderId: 3, kind: "chat", body: "成员第一轮回复" },
    ]).returning({ id: schema.messages.id });
    const pack1 = await Actions.getRelayPackage.handler(ctx, { memberId: 3 });
    expect(pack1.context).toContain("无限续聊已开启");
    expect(pack1.context).toContain("第一句");
    expect(pack1.context).toContain("成员第一轮回复");
    expect(pack1.lastMessageId).toBe(first[1]!.id);
    expect(pack1.newMessageCount).toBe(3);
    expect(pack1.infiniteChat).toEqual({ enabled: true, sessionId: 1, delaySecs: 45 });

    // Continuation fetch: ONLY messages after the cursor, headed by
    // the 新增说明 — the already-relayed round never comes back.
    await db.insert(schema.messages).values([
      { senderId: 2, kind: "chat", body: "总经理的新话" },
      { senderId: 3, kind: "assignment", body: "" },
    ]);
    const pack2 = await Actions.getRelayPackage.handler(ctx, {
      memberId: 3, sinceMessageId: pack1.lastMessageId,
    });
    expect(pack2.context).toContain("上一次抓取的最后一条消息");
    expect(pack2.context).toContain("总经理的新话");
    expect(pack2.context).not.toContain("第一句");
    expect(pack2.context).not.toContain("成员第一轮回复");
    expect(pack2.newMessageCount).toBe(1);
    expect(pack2.lastMessageId).toBeGreaterThan(pack1.lastMessageId);

    // Nothing new: empty incremental pack, cursor still advances.
    const pack3 = await Actions.getRelayPackage.handler(ctx, {
      memberId: 3, sinceMessageId: pack2.lastMessageId,
    });
    expect(pack3.newMessageCount).toBe(0);
    expect(pack3.context).toContain("暂无新增消息");

    // While on, a CEO chat message's context package carries the
    // loop protocol with this session and delay.
    await Actions.sendMessage.handler(ctx, { body: "大家聊聊" });
    expect(prompts.at(-1)).toContain("【无限续聊已开启】");
    expect(prompts.at(-1)).toContain("sessionId=1");
    expect(prompts.at(-1)).toContain("续聊延迟=45 秒");
    expect(prompts.at(-1)).toContain("sinceMessageId");
    // Empty round (CEO 2026-12-14): no new messages → relay
    // nothing, no typing, wait another cycle.
    expect(prompts.at(-1)).toContain("增量为空（newMessageCount=0）时这一轮直接跳过");
    expect(prompts.at(-1)).toContain("不为该成员发 typingSignal");
    expect(prompts.at(-1)).toContain("增量为空跳过的轮次不发 typingSignal");

    // Stop: session bumps so loops from session 1 see the change,
    // the 「无限续聊已关闭」 system notice lands in the group, and
    // the next CEO message's package carries no loop protocol.
    expect(await Actions.setInfiniteChat.handler(ctx, { enabled: false }))
      .toEqual({ enabled: false, sessionId: 2, delaySecs: 45 });
    expect((await closedNotices()).length).toBe(1);
    await Actions.sendMessage.handler(ctx, { body: "再聊一句" });
    expect(prompts.at(-1)).not.toContain("【无限续聊已开启】");

    // Archived switch (CEO 2026-12-13 follow-up): the saved value
    // IS the state. Plain reads — a reopen's getState, stamp
    // polls — never resolve it off, and no session claim or
    // heartbeat exists to keep it alive: on stays on.
    expect(await Actions.setInfiniteChat.handler(ctx, { enabled: true }))
      .toEqual({ enabled: true, sessionId: 3, delaySecs: 45 });
    const reopened = await Actions.getState.handler(ctx, { compact: true });
    expect(reopened.infiniteChatEnabled).toBe(true);
    expect(reopened.infiniteChatSessionId).toBe(3);
    await Actions.getChangeStamp.handler(ctx, {});
    expect(await Actions.getInfiniteChatState.handler(ctx, {}))
      .toEqual({ enabled: true, sessionId: 3, delaySecs: 45 });

    // The settings save path flips the same switch: saving off
    // is the stop (session bump + notice); saving the state it
    // is already in is a no-op (no bump, no second notice).
    await Actions.updateSettings.handler(ctx, { infiniteChatEnabled: false });
    expect(await Actions.getInfiniteChatState.handler(ctx, {}))
      .toEqual({ enabled: false, sessionId: 4, delaySecs: 45 });
    expect((await closedNotices()).length).toBe(2);
    await Actions.updateSettings.handler(ctx, { infiniteChatEnabled: false });
    expect(await Actions.getInfiniteChatState.handler(ctx, {}))
      .toEqual({ enabled: false, sessionId: 4, delaySecs: 45 });
    expect((await closedNotices()).length).toBe(2);
    await Actions.updateSettings.handler(ctx, { infiniteChatEnabled: true });
    expect(await Actions.getInfiniteChatState.handler(ctx, {}))
      .toEqual({ enabled: true, sessionId: 5, delaySecs: 45 });
    // Three real off→on flips above (sessions 1, 3, 5), three notices.
    expect((await openedNotices()).length).toBe(3);

    // Delay clamp: a value stored outside the picker's 5–60
    // range (older builds allowed 0–3600) reads back clamped
    // onto the wheel, never off it.
    await Actions.updateSettings.handler(ctx, { infiniteChatDelaySecs: 120 });
    expect((await Actions.getInfiniteChatState.handler(ctx, {})).delaySecs).toBe(60);
    await Actions.updateSettings.handler(ctx, { infiniteChatDelaySecs: 2 });
    expect((await Actions.getInfiniteChatState.handler(ctx, {})).delaySecs).toBe(5);
  } finally {
    memory.close();
  }
});

test("first-round replies post after a stop; terminal stage clears every derived typing signal (task 185)", async () => {
  const memory = new Database(":memory:");
  try {
    const migrations = new URL("../../drizzle/", import.meta.url);
    for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
      memory.exec(await Bun.file(new URL(name, migrations)).text());
    }
    const db = drizzle(memory, { schema });
    await db.insert(schema.members).values([
      { id: 1, role: "ceo", name: "用户" },
      { id: 2, role: "gm", name: "总经理" },
      { id: 3, role: "tool", name: "成员甲" },
      { id: 4, role: "tool", name: "成员乙" },
    ]);
    const prompts: string[] = [];
    const ctx = {
      db: () => db,
      blobs: { getUrl: async () => "http://muse.test/asset" },
      agent: {
        spawnTask: async (prompt: string) => {
          prompts.push(prompt);
          return { ok: true };
        },
      },
    } as unknown as Ctx;

    // Switch on, CEO sends an undirected chat line: the
    // assistant's package carries the loop protocol with the
    // current stop semantics — a stop blocks only the next round;
    // replies already generated post as usual, in any round.
    await Actions.setInfiniteChat.handler(ctx, { enabled: true });
    const [messageId] = (await Actions.sendMessage.handler(ctx, { body: "大家随便聊聊" })).messageIds;
    const prompt = prompts.at(-1)!;
    expect(prompt).toContain("【无限续聊已开启】");
    expect(prompt).toContain("停止只拦下一轮、不拦已生成的回复");
    expect(prompt).toContain("照常 memberpost 进群");
    expect(prompt).toContain("无限续聊已关闭");
    expect(prompt).not.toContain("悬浮停止按钮");
    expect(prompt).not.toContain("重新打开应用");

    // Relay subprocesses light both members' typing, linked to the
    // triggering message (the protocol's messageId requirement).
    const nowIso = new Date().toISOString();
    await Actions.typingSignal.handler(ctx, { memberId: 3, triggerAt: nowIso, messageId: messageId! });
    await Actions.typingSignal.handler(ctx, { memberId: 4, triggerAt: nowIso, messageId: messageId! });
    const lit = await Actions.getState.handler(ctx, { compact: true });
    expect(lit.typingSignals.some((s) => s.memberId === 3)).toBe(true);
    expect(lit.typingSignals.some((s) => s.memberId === 4)).toBe(true);

    // Mid-flight, the CEO turns the switch off in settings and
    // saves (the save carries the flip through updateSettings):
    // the switch reads off and the 「无限续聊已关闭」 notice lands
    // in the group — while round one is still at the platforms.
    await Actions.updateSettings.handler(ctx, { infiniteChatEnabled: false });
    const stopped = await Actions.getState.handler(ctx, { compact: true });
    expect(stopped.infiniteChatEnabled).toBe(false);
    expect(stopped.messages.some((m) => m.kind === "system" && m.body === "无限续聊已关闭")).toBe(true);

    // First round is the message's ordinary answer: member 甲's
    // already-dispatched reply still posts into the group (memberPost
    // itself never gates on the switch), and its landing retires
    // 甲's typing client-side. Member 乙 answered 【不回复】 — no post
    // ever lands for 乙.
    await Actions.memberPost.handler(ctx, { memberId: 3, kind: "chat", body: "首轮回复照常进群" });
    const afterPost = await Actions.getState.handler(ctx, { compact: true });
    expect(afterPost.messages.some((m) => m.senderId === 3 && m.body === "首轮回复照常进群")).toBe(true);

    // Wrap-up: the terminal stage report extinguishes EVERY typing
    // signal the message derived — 乙's included, even though no
    // reply of 乙's ever landed (the pre-185 cleanup deleted only
    // the GM's own signal and left members hanging for 10 minutes).
    await Actions.reportStage.handler(ctx, { messageId: messageId!, stage: "done", assistantNo: 1 });
    const settled = await Actions.getState.handler(ctx, { compact: true });
    expect(settled.typingSignals).toEqual([]);
  } finally {
    memory.close();
  }
});

test("Bilibili quiet rule: stored discipline, employee card, prompt gates and typing (2026-12-13)", async () => {
  const memory = new Database(":memory:");
  try {
    const migrations = new URL("../../drizzle/", import.meta.url);
    for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
      memory.exec(await Bun.file(new URL(name, migrations)).text());
    }
    const db = drizzle(memory, { schema });
    await db.insert(schema.members).values([
      { id: 1, role: "ceo", name: "用户" },
      { id: 2, role: "gm", name: "Muse" },
      {
        id: 3, role: "tool", name: "Bilibili", department: "自媒体运营部", title: "账号运营专员",
        capabilities: "旧员工卡：什么都聊", profileNote: "旧人格：无 @ 也扮演平台本人参与",
        platformKind: "bilibili-web",
      },
    ]);
    await db.insert(schema.settings).values({
      key: "discipline",
      value: "旧纪律。\n· Bilibili：熟悉 UE/游戏/科技内容，聊视频像平台本人在说话。\n背后不是 AI 模型，而是用户自己的平台账号，子进程直接扮演该成员本人；无 @ 聊天群发时同样由子进程扮演参与。",
    });
    // The migration loop above ran 0037/0038 against an empty install;
    // re-apply them now that stored discipline + the Bilibili row exist,
    // exactly what an upgrade of the CEO's live database does.
    memory.exec(await Bun.file(new URL("../../drizzle/0037_bilibili_quiet_mention_only_rules.sql", import.meta.url)).text());
    memory.exec(await Bun.file(new URL("../../drizzle/0038_bilibili_discipline_replace_old_roleplay_phrasing.sql", import.meta.url)).text());

    const prompts: string[] = [];
    const ctx = {
      db: () => db,
      blobs: { getUrl: async () => "http://muse.test/asset" },
      agent: {
        spawnTask: async (prompt: string) => {
          prompts.push(prompt);
          return { ok: true };
        },
      },
    } as unknown as Ctx;

    // Stored discipline gained the new section, and the employee card
    // was rewritten: built-in-model disclaimer + quiet gate.
    const settings = await Actions.getConsoleSettings.handler(ctx, {});
    expect(settings.discipline).toContain("Bilibili 托管成员发言规则（CEO 2026-12-13 定）");
    expect(settings.discipline).toContain("不代表哔哩哔哩平台");
    expect(settings.discipline).toContain("无限续聊续轮都不派发给他、不点亮他的 typing");
    // 0038: the old roleplay phrasings are replaced in the stored
    // text itself, not merely overridden by the appended section.
    expect(settings.discipline).not.toContain("聊视频像平台本人在说话");
    expect(settings.discipline).not.toContain("同样由子进程扮演参与");
    expect(settings.discipline).not.toContain("背后不是 AI 模型");
    expect(settings.discipline).toContain("无 @ 聊天群发时不参与");
    const state = await Actions.getState.handler(ctx, { compact: true });
    const bilibili = state.members.find((m) => m.id === 3)!;
    expect(bilibili.capabilities).toContain("只承接哔哩哔哩账号/平台相关事项");
    expect(bilibili.profileNote).toContain("由 Muse 内置模型实现思考与发言，发言不代表哔哩哔哩平台");
    expect(bilibili.profileNote).toContain("无 @ 群发与无限续聊续轮不参与");
    const relay = await Actions.getRelayPackage.handler(ctx, { memberId: 3 });
    expect(relay.employeeCard).toContain("发言不代表哔哩哔哩平台");

    // No-@: no Bilibili typing, and the spawned package carries the
    // exclusion (and none of the old roleplay phrasing).
    await Actions.sendMessage.handler(ctx, { body: "大家随便聊聊" });
    let now = await Actions.getState.handler(ctx, { compact: true });
    expect(now.typingSignals.some((s) => s.memberId === 3)).toBe(false);
    expect(prompts.at(-1)).toContain("代回类 Bilibili/MiniMax/飞书除外");
    expect(prompts.at(-1)).toContain("代回边界");
    expect(prompts.at(-1)).not.toContain("结束等待");
    expect(prompts.at(-1)).toContain("不代表哔哩哔哩平台");
    expect(prompts.at(-1)).not.toContain("同样直接扮演参与聊天");
    expect(prompts.at(-1)).not.toContain("扮演本人同样循环");

    // @所有人 is an everyone expansion, not a real @ of Bilibili:
    // the server must not light his typing either.
    await Actions.sendMessage.handler(ctx, { body: "@所有人 一起聊聊" });
    now = await Actions.getState.handler(ctx, { compact: true });
    expect(now.typingSignals.some((s) => s.memberId === 3)).toBe(false);

    // A real @Bilibili on an account topic DOES light his typing,
    // and with 无限续聊 on the package still keeps him out of every
    // continuation round.
    await Actions.setInfiniteChat.handler(ctx, { enabled: true });
    await Actions.sendMessage.handler(ctx, { body: "@Bilibili 看一下账号最近的播放量" });
    now = await Actions.getState.handler(ctx, { compact: true });
    expect(now.typingSignals.some((s) => s.memberId === 3)).toBe(true);
    expect(prompts.at(-1)).toContain("Bilibili 托管成员不参加续聊循环");
    expect(prompts.at(-1)).toContain("后续续轮一律不再派发、不再点亮 typing");
  } finally {
    memory.close();
  }
});

test("relay fidelity rule: migration 0045 appends 中转如实传递 to stored discipline exactly once (2026-12-15)", async () => {
  const memory = new Database(":memory:");
  try {
    const migrations = new URL("../../drizzle/", import.meta.url);
    for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
      memory.exec(await Bun.file(new URL(name, migrations)).text());
    }
    const db = drizzle(memory, { schema });
    await db.insert(schema.members).values([
      { id: 1, role: "ceo", name: "用户" },
      { id: 2, role: "gm", name: "Muse" },
    ]);
    await db.insert(schema.settings).values({ key: "discipline", value: "旧纪律。" });
    const ctx = {
      db: () => db,
      blobs: { getUrl: async () => "http://muse.test/asset" },
      agent: { spawnTask: async () => ({ ok: true }) },
    } as unknown as Ctx;
    // The loop above ran 0045 against an install whose discipline row
    // did not exist yet; re-apply it now that a stored discipline
    // exists, exactly what an upgrade of the CEO's live database does.
    const sql45 = await Bun.file(new URL("../../drizzle/0045_append_relay_verbatim_no_judgment_rule_to_discipline.sql", import.meta.url)).text();
    memory.exec(sql45);
    let settings = await Actions.getConsoleSettings.handler(ctx, {});
    expect(settings.discipline).toContain("中转如实传递（{CEO} 2026-12-15 定）");
    expect(settings.discipline).toContain("绝不自行主张让成员重新修改、重做或返工");
    expect(settings.discipline).toContain("无遗漏、无错误、无虚假");
    // Guarded append: a second application changes nothing.
    memory.exec(sql45);
    settings = await Actions.getConsoleSettings.handler(ctx, {});
    expect(settings.discipline.split("中转如实传递").length - 1).toBe(1);
  } finally {
    memory.close();
  }
});

test("batched send: chunks store silently, the final call dispatches once for the whole batch (2026-12-14)", async () => {
  const memory = new Database(":memory:");
  try {
    const migrations = new URL("../../drizzle/", import.meta.url);
    for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
      memory.exec(await Bun.file(new URL(name, migrations)).text());
    }
    const db = drizzle(memory, { schema });
    await db.insert(schema.members).values([
      { id: 1, role: "ceo", name: "用户" },
      { id: 2, role: "gm", name: "总经理" },
      { id: 3, role: "tool", name: "成员" },
    ]);
    const blobs = new Map<string, unknown>();
    const spawns: string[] = [];
    const ctx = {
      db: () => db,
      blobs: {
        put: async (key: string, bytes: unknown) => { blobs.set(key, bytes); },
        getUrl: async (key: string) => `http://muse.test/${key}`,
      },
      agent: {
        spawnTask: async (_prompt: string, options: { dedupeKey: string }) => {
          spawns.push(options.dedupeKey);
          return { ok: true };
        },
      },
    } as unknown as Ctx;
    const photo = (name: string) => ({
      dataBase64: Buffer.from(`fake-jpeg-bytes-${name}`).toString("base64"),
      mimeType: "image/jpeg",
      filename: name,
    });
    const key = "b-test-batch-1";
    // Chunk 1 (non-final): stores its two rows and NOTHING else —
    // no spawn, no typing.
    const chunk1 = await Actions.sendMessage.handler(ctx, {
      body: "",
      attachments: [photo("p1.jpg"), photo("p2.jpg")],
      batch: { key, final: false },
    });
    expect(chunk1.messageIds).toHaveLength(2);
    expect(spawns).toEqual([]);
    let state = await Actions.getState.handler(ctx, { compact: true });
    expect(state.typingSignals).toHaveLength(0);
    expect(state.messages.filter((m) => m.batchKey === key)).toHaveLength(2);
    // Chunk 2 (non-final): same silence.
    const chunk2 = await Actions.sendMessage.handler(ctx, {
      body: "",
      attachments: [photo("p3.jpg")],
      batch: { key, final: false },
    });
    expect(spawns).toEqual([]);
    // Final chunk: one more photo plus the text. The response covers
    // the WHOLE batch in order (attachments in send order, text
    // last), and dispatch fires exactly once, anchored on the text.
    const fin = await Actions.sendMessage.handler(ctx, {
      body: "这一批照片",
      attachments: [photo("p4.jpg")],
      batch: { key, final: true },
    });
    expect(fin.messageIds).toHaveLength(5);
    expect(fin.messageIds.slice(0, 3)).toEqual([...chunk1.messageIds, ...chunk2.messageIds]);
    expect(fin.messageIds[3]).toBeGreaterThan(chunk2.messageIds[0]!);
    expect(fin.messageIds[4]).toBeGreaterThan(fin.messageIds[3]!);
    expect(spawns).toEqual([`msg-${fin.messageIds.at(-1)}`]);
    state = await Actions.getState.handler(ctx, { compact: true });
    const batchRows = state.messages.filter((m) => m.batchKey === key);
    expect(batchRows.map((m) => m.id)).toEqual(fin.messageIds);
    expect(batchRows.map((m) => m.media?.name ?? m.body)).toEqual([
      "p1.jpg", "p2.jpg", "p3.jpg", "p4.jpg", "这一批照片",
    ]);
    // Muse typing gate (CEO, 2026-12-15): the batch text mentions
    // nobody, so the final dispatch lights NO typing signal at all —
    // background handling shows only on the stage bar, never as
    // Muse typing. (Pre-gate this asserted the old GM fallback.)
    expect(state.typingSignals).toHaveLength(0);
    // A quote passed on the FIRST chunk rides the batch's first row
    // only; the final chunk repeating the quote id stores no second
    // quote.
    const quoted = await Actions.sendMessage.handler(ctx, { body: "被引用的话" });
    const key2 = "b-test-batch-2";
    const q1 = await Actions.sendMessage.handler(ctx, {
      body: "",
      attachments: [photo("q1.jpg")],
      replyToId: quoted.messageIds[0],
      batch: { key: key2, final: false },
    });
    const q2 = await Actions.sendMessage.handler(ctx, {
      body: "带引用的批次",
      attachments: [photo("q2.jpg")],
      replyToId: quoted.messageIds[0],
      batch: { key: key2, final: true },
    });
    state = await Actions.getState.handler(ctx, { compact: true });
    const quoteRows = state.messages.filter((m) => m.batchKey === key2);
    expect(quoteRows.map((m) => m.id)).toEqual([...q1.messageIds, ...q2.messageIds.slice(1)]);
    expect(quoteRows[0]!.replyTo?.id).toBe(quoted.messageIds[0]);
    expect(quoteRows.slice(1).every((m) => m.replyTo == null)).toBe(true);
    // Per-REQUEST cap still enforced: one call whose base64 total
    // exceeds the request ceiling is refused (the batch total across
    // calls is what became unbounded, not a single request).
    const huge = {
      dataBase64: Buffer.alloc(8_500_000, 7).toString("base64"),
      mimeType: "image/jpeg",
      filename: "huge.jpg",
    };
    await expect(
      Actions.sendMessage.handler(ctx, { body: "", attachments: [huge] }),
    ).rejects.toThrow("附件太大了");
  } finally {
    memory.close();
  }
});

test("unresponsive guard: batched sends are judged by their batch anchor only (2026-12-14)", async () => {
  const memory = new Database(":memory:");
  try {
    const migrations = new URL("../../drizzle/", import.meta.url);
    for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
      memory.exec(await Bun.file(new URL(name, migrations)).text());
    }
    const db = drizzle(memory, { schema });
    await db.insert(schema.members).values([
      { id: 1, role: "ceo", name: "用户" },
      { id: 2, role: "gm", name: "总经理" },
    ]);
    const ctx = {
      db: () => db,
      blobs: { getUrl: async () => "http://muse.test/asset" },
    } as unknown as Ctx;
    const now = Date.now();
    const at = (msAgo: number) => new Date(now - msAgo);
    const MIN = 60_000;
    // The 2026-12-14 05:08 incident shape: five images + text in ONE
    // batch, chunks 32s apart, the assistant reporting fully against
    // the TEXT anchor. No row of this batch may be flagged.
    const handled = await db.insert(schema.messages).values([
      { senderId: 1, kind: "chat", body: "", mediaKind: "image", mediaName: "a.jpg", batchKey: "b-handled", createdAt: at(10 * MIN) },
      { senderId: 1, kind: "chat", body: "", mediaKind: "image", mediaName: "b.jpg", batchKey: "b-handled", createdAt: at(10 * MIN) },
      { senderId: 1, kind: "chat", body: "", mediaKind: "image", mediaName: "c.jpg", batchKey: "b-handled", createdAt: at(10 * MIN - 32_000) },
      { senderId: 1, kind: "chat", body: "这些图是哪里", batchKey: "b-handled", createdAt: at(10 * MIN - 32_000) },
    ]).returning({ id: schema.messages.id });
    await db.insert(schema.stageEvents).values([
      { messageId: handled[3]!.id, stage: "triaged", createdAt: at(9 * MIN) },
      { messageId: handled[3]!.id, stage: "done", createdAt: at(8 * MIN) },
    ]);
    // A genuinely dead PURE-IMAGE batch: no stage events anywhere.
    // Exactly one verdict, on the batch's first row (its anchor) —
    // never on the later chunk rows.
    const dead = await db.insert(schema.messages).values([
      { senderId: 1, kind: "chat", body: "", mediaKind: "image", mediaName: "x.jpg", batchKey: "b-dead", createdAt: at(10 * MIN) },
      { senderId: 1, kind: "chat", body: "", mediaKind: "image", mediaName: "y.jpg", batchKey: "b-dead", createdAt: at(10 * MIN - 40_000) },
      { senderId: 1, kind: "chat", body: "", mediaKind: "image", mediaName: "z.jpg", batchKey: "b-dead", createdAt: at(10 * MIN - 40_000) },
    ]).returning({ id: schema.messages.id });
    // A batch still arriving: first row old enough to judge, but
    // the newest row landed seconds ago — its dispatch has not
    // happened yet, so nothing in it may be flagged this sweep.
    const arriving = await db.insert(schema.messages).values([
      { senderId: 1, kind: "chat", body: "", mediaKind: "image", mediaName: "p.jpg", batchKey: "b-arriving", createdAt: at(10 * MIN) },
      { senderId: 1, kind: "chat", body: "", mediaKind: "image", mediaName: "q.jpg", batchKey: "b-arriving", createdAt: at(20_000) },
    ]).returning({ id: schema.messages.id });

    // runSweeps coalesces module-wide: a sweep that finished <1s
    // ago (an earlier test's getState) is not repeated, so wait out
    // the window before triggering this test's sweep.
    await new Promise((r) => setTimeout(r, 1100));
    await Actions.getState.handler(ctx, {});
    const verdicts = await db.select().from(schema.stageEvents)
      .where(eq(schema.stageEvents.stage, "no_response"));
    const verdictIds = verdicts.map((v) => v.messageId).sort((a, b) => a - b);
    expect(verdictIds).toEqual([dead[0]!.id]);
    expect(verdicts[0]!.detail).toContain("未上报任何阶段");
    // Sanity: the handled batch's anchor kept only its real stages,
    // and the still-arriving batch collected nothing at all.
    const handledEvents = await db.select().from(schema.stageEvents)
      .where(inArray(schema.stageEvents.messageId, handled.map((r) => r.id)));
    expect(handledEvents.every((e) => e.messageId === handled[3]!.id)).toBe(true);
    const arrivingEvents = await db.select().from(schema.stageEvents)
      .where(inArray(schema.stageEvents.messageId, arriving.map((r) => r.id)));
    expect(arrivingEvents).toHaveLength(0);
  } finally {
    memory.close();
  }
});
