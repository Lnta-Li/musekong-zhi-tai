// A job belongs to an immutable blob key. Signed URLs and viewport priority
// belong to consumers and can change independently of the retained bytes.
export type Priority = "prefetch" | "background" | "visible" | "neighbour" | "foreground";
const rank = { prefetch: 0, background: 1, visible: 2, neighbour: 3, foreground: 4 };
const limit = [1, 2, 4, 2, 2];
export type Transfer = {
  key: string;
  url: string;
  size?: number | null;
  mime?: string;
  image?: boolean;
};
export type Progress = {
  loaded: number;
  total: number | null;
  status: "queued" | "loading" | "retrying" | "offline" | "checking" | "failed" | "done";
  attempt: number;
};
// Append-only for one representation. A new array invalidates all decoder
// cursors. Consumers can request an index at EOF without owning a fetch.
export type Chunks = readonly { offset: number; data: Uint8Array }[];
export type StreamConsumer = (chunks: Chunks, complete: boolean) => number | undefined;
type Consumer = { stream?: StreamConsumer; priority: Priority; notify: (progress: Progress, blob?: Blob) => void };
type Job = {
  source: Transfer;
  progress: Progress;
  chunks: Array<Chunks[number]>;
  tail?: { start: number; loaded: number };
  sequential?: boolean;
  type: string;
  validator: string | null;
  consumers: Set<Consumer>;
  controller?: AbortController;
  waiting?: ReturnType<typeof setTimeout>;
  check: (blob: Blob) => Promise<void>;
};
const jobs = new Map<string, Job>();
const validSize = (n: number | null | undefined) => n && n > 0 && Number.isSafeInteger(n) ? n : null;
const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;
function deliver(job: Job, consumer: Consumer, blob?: Blob) {
  const next = consumer.stream?.(job.chunks, !!blob);
  const { total, loaded } = job.progress;
  if (!job.sequential && !job.tail && total && next && Number.isSafeInteger(next) &&
      next > loaded && next < total && total - next <= 16 * 1024 ** 2) {
    job.tail = { start: next, loaded: 0 };
  }
  consumer.notify(job.progress, blob);
}
function report(job: Job, status: Progress["status"], blob?: Blob) {
  job.progress = { ...job.progress, status };
  for (const consumer of job.consumers) deliver(job, consumer, blob);
}
function reset(job: Job) {
  job.chunks = [];
  job.tail = undefined;
  job.type = "";
  job.validator = null;
  job.progress = { ...job.progress, loaded: 0, total: validSize(job.source.size) };
}
function priority(job: Job) {
  let best = -1;
  for (const c of job.consumers) best = Math.max(best, rank[c.priority]);
  return best;
}
// Retain paused work across viewer closes and manual retries. Never evict
// live requests or the newest partial solely because it's a large video.
function prune() {
  let bytes = 0, count = 0;
  for (const [key, job] of [...jobs].reverse()) {
    if (job.consumers.size || job.controller) continue;
    bytes += job.progress.loaded;
    if (!job.progress.loaded || ++count > 48 || (count > 1 && bytes > 64 * 1024 ** 2)) jobs.delete(key);
  }
}
export function subscribeTransfer(source: Transfer, priority: Priority, notify: Consumer["notify"],
  check: Job["check"] = async () => {}, stream?: StreamConsumer) {
  const { key } = source;
  let job = jobs.get(key);
  if (!job) {
    job = {
      source, check, consumers: new Set(), chunks: [], type: "", validator: null,
      progress: { loaded: 0, total: validSize(source.size), status: "queued", attempt: 1 },
    };
  }
  jobs.delete(key);
  jobs.set(key, job);
  job.source = source;
  job.check = check;
  if (source.size && source.size !== job.progress.total) {
    if (job.progress.total) reset(job);
    job.progress = { ...job.progress, total: source.size };
  }
  const consumer = { priority, notify, stream };
  job.consumers.add(consumer);
  deliver(job, consumer);
  queueMicrotask(schedule);
  return () => {
    job.consumers.delete(consumer);
    queueMicrotask(schedule);
  };
}
if (typeof window !== "undefined") {
  window.addEventListener("online", schedule);
  window.addEventListener("offline", schedule);
}
function schedule() {
  const ready: Job[] = [];
  let best = -1;
  for (const job of jobs.values()) {
    const tier = priority(job);
    if (tier < 0 || offline()) {
      job.controller?.abort();
      clearTimeout(job.waiting);
      job.waiting = undefined;
      if (tier >= 0 && job.progress.status !== "offline") report(job, "offline");
    } else if (!job.waiting) {
      if (tier > best) { ready.length = 0; best = tier; }
      if (tier === best) ready.push(job);
    }
  }
  // Reserve slots synchronously, including running jobs. A burst of cache
  // misses must not all see an empty pool before the first await returns.
  ready.sort((a, b) => Number(!!b.controller) - Number(!!a.controller));
  const selected = new Set(ready.slice(0, limit[best] ?? 0));
  for (const job of jobs.values()) {
    if (!selected.has(job)) job.controller?.abort();
  }
  for (const job of selected) {
    if (!job.controller) void run(job);
  }
  prune();
}
class Permanent extends Error {}
class InvalidBody extends Error {}
async function read(job: Job, signal: AbortSignal, arm: () => void) {
  const { source } = job;
  // Complete a requested index first, then fill only the gap. loaded
  // always counts unique bytes, even across a disconnect inside the index.
  const tail = job.tail;
  const atEnd = tail && tail.start + tail.loaded < job.progress.total!;
  let offset = atEnd ? tail.start + tail.loaded : job.progress.loaded - (tail?.loaded ?? 0);
  const bound = tail && !atEnd ? tail.start : null;
  const headers: Record<string, string> = {};
  if (offset || bound) headers.Range = `bytes=${offset}-${bound ? bound - 1 : ""}`;
  const response = await fetch(source.url, { headers, signal, cache: "no-store" });
  signal.throwIfAborted();
  if (response.status === 416) throw new InvalidBody();
  if (response.status >= 400 && response.status < 500 && ![408, 429].includes(response.status)) {
    if (source.url !== job.source.url) throw new Error("signature refreshed");
    throw new Permanent();
  }
  if (response.status !== 200 && response.status !== 206) throw new Error("unavailable");
  const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (type === "text/html" && source.mime !== type) throw new Error("gateway page");
  const encoded = (response.headers.get("content-encoding") ?? "identity") !== "identity";
  const size = encoded ? null : validSize(Number(response.headers.get("content-length")));
  const validator = response.headers.get("etag") ?? response.headers.get("last-modified");
  let end: number | null = null;
  if (response.status === 206) {
    const range = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(response.headers.get("content-range") ?? "");
    const total = validSize(Number(range?.[3]));
    end = Number(range?.[2]) + 1;
    if (!total || encoded || Number(range?.[1]) !== offset || end <= offset || end > total || (bound && end > bound) ||
        (size && size !== end - offset) || (job.progress.total && total !== job.progress.total) ||
        (validator && job.validator && validator !== job.validator)) throw new InvalidBody();
    job.progress = { ...job.progress, total };
  } else {
    // Range ignored. A complete replacement may be used, never appended.
    if (headers.Range) job.sequential = true;
    reset(job);
    offset = 0;
    if (size && job.progress.total && size > job.progress.total) throw new InvalidBody();
    job.progress = { ...job.progress, total: job.progress.total ?? size };
    end = job.progress.total;
  }
  job.validator = validator ?? job.validator;
  job.type = type && type !== "application/octet-stream" ? type : source.mime || job.type;
  report(job, "loading");
  if (!response.body) throw new Error("missing body");
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      if (!value.byteLength) continue;
      arm();
      if (end && offset + value.byteLength > end) throw new InvalidBody();
      job.chunks.push({ offset, data: value });
      offset += value.byteLength;
      if (atEnd && job.tail === tail) tail.loaded += value.byteLength;
      job.progress = { ...job.progress, loaded: job.progress.loaded + value.byteLength };
      report(job, "loading");
      if (!tail && job.tail && offset >= job.tail.start) job.tail = undefined;
      if (!tail && job.tail) {
        void reader.cancel().catch(() => {});
        return null;
      }
    }
  } finally {
    reader.releaseLock();
  }
  if (response.status === 206 && end === offset && job.progress.loaded < job.progress.total!) return null;
  if (!job.progress.loaded || (job.progress.total && job.progress.loaded !== job.progress.total))
    throw new Error("truncated body");
  const ordered = job.tail ? [...job.chunks].sort((a, b) => a.offset - b.offset) : job.chunks;
  return new Blob(ordered.map(chunk => chunk.data), { type: job.type });
}
async function run(job: Job) {
  const controller = job.controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout>;
  let stalled = false;
  const arm = () => {
    clearTimeout(timeout);
    timeout = setTimeout(() => { stalled = true; controller.abort(); }, 12_000);
  };
  try {
    report(job, "loading");
    arm();
    const blob = await read(job, controller.signal, arm);
    clearTimeout(timeout!);
    if (!blob) return;
    report(job, "checking");
    try { await job.check(blob); } catch { throw new InvalidBody(); }
    jobs.delete(job.source.key);
    job.progress = { ...job.progress, total: blob.size };
    report(job, "done", blob);
  } catch (error) {
    const paused = controller.signal.aborted && !stalled;
    controller.abort();
    if (error instanceof InvalidBody) {
      if (job.tail) job.sequential = true;
      reset(job);
    }
    if (paused || offline() || !job.consumers.size) {
      report(job, offline() ? "offline" : "queued");
    } else if (error instanceof Permanent || job.progress.attempt >= 5) {
      report(job, "failed");
      job.consumers.clear();
      job.progress = { ...job.progress, status: "queued", attempt: 1 };
    } else {
      const delay = 500 * 2 ** (job.progress.attempt - 1) + Math.random() * 250;
      job.progress = { ...job.progress, attempt: job.progress.attempt + 1 };
      report(job, "retrying");
      job.waiting = setTimeout(() => { job.waiting = undefined; schedule(); }, delay);
    }
  } finally {
    clearTimeout(timeout!);
    job.controller = undefined;
    schedule();
  }
}
