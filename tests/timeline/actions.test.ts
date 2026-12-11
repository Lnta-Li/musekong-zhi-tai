import { Database } from "bun:sqlite";
import { test, expect } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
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
    await Actions.memberPost.handler(ctx, {
      memberId: 3, kind: "chat", body: "收到", replyToId: messageId,
    });
    await Actions.reportStage.handler(ctx, { messageId: messageId!, stage: "done", assistantNo: 1 });
    const settled = await Actions.getState.handler(ctx, { compact: true });
    expect(settled.stageEvents.map(event => event.stage)).toEqual(["triaged", "dispatching", "waiting", "done"]);
    expect(settled.messages.at(-1)).toMatchObject({ senderId: 3, body: "收到", replyTo: { id: messageId } });
    expect(invalidations).toBe(6);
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
    expect(invalidations).toEqual(Array(31).fill({ queryKey: ["message-prompt"] }));
    const lastTask = taskRows.at(-1)!.id;
    await db.insert(schema.messages).values({ senderId: 3, taskId: lastTask, body: "", kind: "chat" });
    expect(await build()).toContain(
      `id=${lastTask} 标题=Synthetic task 49 承接人=未指派 状态=进行中(working) 特助内部编号=无 最近进度摘要=detail`,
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
