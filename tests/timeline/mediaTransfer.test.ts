import { afterEach, expect, test } from "bun:test";
import { subscribeTransfer, type Progress } from "../../client/src/mediaTransfer";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
function run(key: string, size: number, url = "https://test.invalid/first") {
  const events: Progress[] = [];
  const finished = new Promise<Blob | undefined>(resolve => {
    subscribeTransfer({ key, url, size }, "foreground", (event, blob) => {
      events.push(event);
      if (blob || event.status === "failed") resolve(blob);
    });
  });
  return { events, finished };
}
function mock(respond: (range: string | null, url: string) => Response | Promise<Response>) {
  globalThis.fetch = (async (input, init) => respond(new Headers(init?.headers).get("Range"), String(input))) as typeof fetch;
}

test("truncation resumes from actual bytes, total available before response headers", async () => {
  const ranges: (string | null)[] = [];
  mock(range => {
    ranges.push(range);
    return range ? new Response("cdef", { status: 206, headers: { "Content-Range": "bytes 2-5/6" } }) : new Response("ab");
  });
  const { events, finished } = run("resume", 6);
  expect(events[0]?.total).toBe(6);
  expect(await (await finished)?.text()).toBe("abcdef");
  expect(events.some(p => p.loaded === 2 && p.status === "retrying")).toBe(true);
  expect(ranges).toEqual([null, "bytes=2-"]);
});

test("valid server-limited ranges do not consume the failure budget", async () => {
  let requests = 0;
  mock(range => {
    const n = requests++;
    expect(range).toBe(n ? `bytes=${n}-` : null);
    return new Response(String(n), { status: 206, headers: { "Content-Range": `bytes ${n}-${n}/8` } });
  });
  expect(await (await run("segments", 8).finished)?.text()).toBe("01234567");
  expect(requests).toBe(8);
});

test("ignored Range replaces partial instead of appending a second copy", async () => {
  mock(range => new Response(range ? "whole" : "wh"));
  expect(await (await run("replace", 5).finished)?.text()).toBe("whole");
});

test("an invalid offset cannot contaminate the next full response", async () => {
  let count = 0;
  mock(() => ++count === 1 ? new Response("ab") : count === 2
    ? new Response("zz", { status: 206, headers: { "Content-Range": "bytes 1-2/4" } })
    : new Response("abcd"));
  expect(await (await run("invalid", 4).finished)?.text()).toBe("abcd");
});

test("manual retry under a fresh signature retains the partial", async () => {
  let count = 0;
  mock((range, url) => {
    if (++count === 1) return new Response("ab");
    if (url.endsWith("first")) return new Response(null, { status: 403 });
    expect(range).toBe("bytes=2-");
    return new Response("cd", { status: 206, headers: { "Content-Range": "bytes 2-3/4" } });
  });
  const first = run("manual", 4);
  expect(await first.finished).toBeUndefined();
  expect(first.events.at(-1)?.status).toBe("failed");
  expect(await (await run("manual", 4, "https://test.invalid/new").finished)?.text()).toBe("abcd");
});

test("same-key consumers share one request, a released queued item does not fetch", async () => {
  const urls: string[] = [];
  mock((_, url) => { urls.push(url); return new Response("data"); });
  const stop = subscribeTransfer({ key: "away", url: "/away" }, "background", () => {});
  const a = run("same", 4);
  const b = run("same", 4);
  stop();
  expect(await a.finished).toBe(await b.finished);
  expect(urls).toHaveLength(1);
});

test("visible thumbnails preempt nearby work and the queue reserves four slots synchronously", async () => {
  const started: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => release = resolve);
  mock(async (_, url) => { started.push(url); await gate; return new Response("ok"); });
  const finished = ["near", "1", "2", "3", "4", "5"].map(key => new Promise<void>(resolve => {
    subscribeTransfer({ key, url: key }, key === "near" ? "background" : "visible",
      (_, blob) => { if (blob) resolve(); });
  }));
  await Promise.resolve();
  expect(started).toEqual(["1", "2", "3", "4"]);
  release();
  await Promise.all(finished);
  expect(started.slice(-2)).toEqual(["5", "near"]);
});

test("stream tail is counted once and resumed independently of the contiguous prefix", async () => {
  const ranges: (string | null)[] = [];
  const seen: number[] = [];
  mock(range => {
    ranges.push(range);
    if (!range) return new Response("ab");
    const segment = (text: string, span: string) => new Response(text,
      { status: 206, headers: { "Content-Range": "bytes " + span + "/8" } });
    if (range === "bytes=6-") return segment("g", "6-7");
    if (range === "bytes=7-") return segment("h", "7-7");
    return segment("cdef", "2-5");
  });
  const blob = await new Promise<Blob | undefined>(resolve => {
    subscribeTransfer({ key: "tail", url: "/tail", size: 8 }, "foreground", (p, bytes) => {
      if (p.loaded !== seen.at(-1)) seen.push(p.loaded);
      if (bytes || p.status === "failed") resolve(bytes);
    }, undefined, chunks => chunks.length ? 6 : undefined);
  });
  expect(await blob?.text()).toBe("abcdefgh");
  expect(ranges).toEqual([null, "bytes=6-", "bytes=7-", "bytes=2-5"]);
  expect(seen).toEqual([0, 2, 3, 4, 8]);
});

test("rejected tail range falls back to sequential transfer without another seek", async () => {
  const ranges: (string | null)[] = [];
  mock(range => {
    ranges.push(range);
    if (range) return new Response(null, {status: 416});
    return new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("ab"));
        controller.enqueue(new TextEncoder().encode("cdefgh"));
        controller.close();
      },
    }));
  });
  const blob = await new Promise<Blob | undefined>(resolve => {
    subscribeTransfer({ key: "noseek", url: "/noseek", size: 8 }, "foreground", (p, bytes) => {
      if (bytes || p.status === "failed") resolve(bytes);
    }, undefined, chunks => chunks.length ? 6 : undefined);
  });
  expect(await blob?.text()).toBe("abcdefgh");
  expect(ranges).toEqual([null, "bytes=6-", null]);
});
