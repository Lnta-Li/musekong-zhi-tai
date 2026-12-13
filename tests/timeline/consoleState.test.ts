import { describe, expect, test } from "bun:test";
import type { ApiResponse, api } from "../../client/src/api";
import {
  createConsoleStateFetcher,
  shareConsoleState,
} from "../../client/src/timeline/consoleState";

type State = ApiResponse<typeof api, "getState">;

function stateWithUrls(sig: string, changeStamp = "1"): State {
  return {
    members: [{
      id: 2, role: "gm", name: "Muse", department: "总经办", title: "总经理",
      capabilities: "", initials: "M", color: "#000", avatarKey: null,
      avatarUrl: `https://x/avatar?sig=${sig}`, coverUrl: `https://x/cover?sig=${sig}`,
      avatarBlobKey: "avatar-2", coverBlobKey: "cover-2", profileNote: "",
      platformKind: null, platformUrl: null, status: "idle",
      credentialStatus: "none", credentialNote: "", accountStats: [],
      accountStatsUpdatedAt: null, quotas: [], activeTask: null,
    }],
    messages: [{
      id: 10, senderId: 2, assistantNo: null, kind: "chat", body: "",
      mentions: { all: false, ids: [] }, taskId: null, replyTo: null,
      media: {
        kind: "image", name: "a.png", mime: "image/png",
        url: `https://x/media?sig=${sig}`, blobKey: "media-10",
      },
      createdAt: new Date(0).toISOString(),
    }],
    hasMoreMessages: false, tasks: [], commands: [], discipline: "",
    enterToSend: false, syncAppTasks: false, showStageBar: true,
    relayContextCount: 20, autoAcceptHours: 24, staleCheckSecs: 30, infiniteChatDelaySecs: 30, infiniteChatEnabled: false, infiniteChatSessionId: 0,
    typingSignals: [], stageEvents: [],
    assistantAvatarUrl: `https://x/assistant?sig=${sig}`,
    assistantAvatarBlobKey: "assistant",
    changeStamp, escalations: [],
  } as State;
}

describe("shareConsoleState signed-URL stabilization", () => {
  test("re-signed URLs with the same blob keys reuse every object", () => {
    const first = shareConsoleState(undefined, stateWithUrls("a"));
    const second = shareConsoleState(first, stateWithUrls("b"));
    // Identical snapshot reference: zero row re-renders downstream.
    expect(second).toBe(first);
    expect(second.messages[0]).toBe(first.messages[0]);
    expect(second.members[0]).toBe(first.members[0]);
    expect(second.assistantAvatarUrl).toBe(first.assistantAvatarUrl);
  });

  test("a changed blob key takes the fresh URL", () => {
    const first = shareConsoleState(undefined, stateWithUrls("a"));
    const next = stateWithUrls("b");
    next.members[0] = {
      ...next.members[0]!,
      avatarBlobKey: "avatar-2-new",
      avatarUrl: "https://x/avatar-new?sig=b",
    };
    const second = shareConsoleState(first, next);
    expect(second.members[0]?.avatarUrl).toBe("https://x/avatar-new?sig=b");
    // Untouched rows still reuse their objects.
    expect(second.messages[0]).toBe(first.messages[0]);
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

describe("console state fetcher coalescing", () => {
  test("bridge invalidation during a fetch joins it when the stamp proves it current", async () => {
    let calls = 0;
    const gate = deferred<State>();
    const fetcher = createConsoleStateFetcher({
      fetchState: () => { calls++; return gate.promise; },
      fetchStamp: async () => ({ stamp: "s1" }),
      coalesceMs: 30,
    });
    const first = fetcher.fetchState();
    const joined = fetcher.fetchState();
    // The bridge also invalidates the stamp query; its result lands
    // after the invalidation and matches the in-flight snapshot.
    fetcher.noteChangeStamp("s1");
    gate.resolve(stateWithUrls("a", "s1"));
    expect((await first).changeStamp).toBe("s1");
    expect(await joined).toBe(await first);
    expect(calls).toBe(1);
  });

  test("a newer stamp observed mid-fetch runs exactly one trailing fetch", async () => {
    let calls = 0;
    const gates = [deferred<State>(), deferred<State>()];
    const fetcher = createConsoleStateFetcher({
      fetchState: () => gates[calls++]!.promise,
      fetchStamp: async () => ({ stamp: "2:0:0" }),
      coalesceMs: 10,
    });
    const result = fetcher.fetchState();
    fetcher.noteChangeStamp("2:0:0");
    gates[0]!.resolve(stateWithUrls("a", "1:0:0"));
    await Bun.sleep(30);
    expect(calls).toBe(2);
    gates[1]!.resolve(stateWithUrls("b", "2:0:0"));
    expect((await result).changeStamp).toBe("2:0:0");
    expect(calls).toBe(2);
  });

  test("an older stamp resolving late does not trigger a trailing fetch", async () => {
    let calls = 0;
    const gate = deferred<State>();
    const fetcher = createConsoleStateFetcher({
      fetchState: () => { calls++; return gate.promise; },
      fetchStamp: async () => ({ stamp: "1:0:0" }),
      coalesceMs: 10,
    });
    const result = fetcher.fetchState();
    // Poll started before the write, resolves during the fetch
    // with the pre-write stamp; the snapshot is already newer.
    fetcher.noteChangeStamp("1:0:0");
    gate.resolve(stateWithUrls("a", "2:0:0"));
    expect((await result).changeStamp).toBe("2:0:0");
    await Bun.sleep(30);
    expect(calls).toBe(1);
  });

  test("a burst inside the coalescing window shares one trailing fetch", async () => {
    let calls = 0;
    const fetcher = createConsoleStateFetcher({
      fetchState: async () => stateWithUrls(String(++calls), "s1"),
      fetchStamp: async () => ({ stamp: "s1" }),
      coalesceMs: 60,
    });
    await fetcher.fetchState();
    // Stamp-invisible changes (settings/member edits): the stamp
    // never moves, so the trailing fetch must still happen — once.
    const burst = Array.from({ length: 5 }, () => fetcher.fetchState());
    const results = await Promise.all(burst);
    expect(calls).toBe(2);
    expect(new Set(results).size).toBe(1);
  });

  test("a stamp observed after the invalidation skips the trailing fetch", async () => {
    let calls = 0;
    const fetcher = createConsoleStateFetcher({
      fetchState: async () => { calls++; return stateWithUrls("a", "s1"); },
      fetchStamp: async () => ({ stamp: "s1" }),
      coalesceMs: 60,
    });
    const applied = await fetcher.fetchState();
    const again = fetcher.fetchState();
    fetcher.noteChangeStamp("s1");
    expect(await again).toBe(applied);
    expect(calls).toBe(1);
  });

  test("stamp fetches are single-flight", async () => {
    let calls = 0;
    const gate = deferred<{ stamp: string }>();
    const fetcher = createConsoleStateFetcher({
      fetchState: async () => stateWithUrls("a"),
      fetchStamp: () => { calls++; return gate.promise; },
    });
    const a = fetcher.fetchStamp();
    const b = fetcher.fetchStamp();
    gate.resolve({ stamp: "s9" });
    expect(await a).toEqual({ stamp: "s9" });
    expect(await b).toEqual({ stamp: "s9" });
    expect(calls).toBe(1);
  });
});
