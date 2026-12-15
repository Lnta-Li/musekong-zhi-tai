// Image byte cache keyed by the STABLE blob key, not the signed URL.
//
// Why this exists (2026-12-11): every getState re-signs blob URLs
// (ctx.blobs.getUrl), so the URL of the same avatar / cover / chat
// image differs on every load. The browser HTTP cache matches by
// URL, so it can never hit — every app open re-downloaded every
// image. The server now also ships the stable blob key alongside
// each signed URL; this module caches the bytes under that key:
//
//   memory (Blob, LRU) -> Cache Storage (persistent) -> network
//
// A hit renders from an objectURL with zero network. A miss fetches
// the signed URL once, stores the bytes, and renders from them.
// Replacing an avatar/cover mints a new timestamped blob key
// (memberImageBlobKey), so invalidation is automatic: the new key
// misses and fetches fresh, the old entry ages out via LRU pruning.
//
// Degradation: Cache Storage may be unavailable in some iframe /
// WebView sandboxes (or throw on open). Every storage touch is
// guarded; without it the cache is memory-only for the session and
// images still load over HTTP exactly as before. A failed fetch
// (CORS, expired signature) also falls back to the plain signed URL
// as <img src>, which needs no CORS.
//
// Weak-network engine (CEO, 2026-12-15): the user reaches the app
// through a lossy proxy — connections drop mid-download and packets
// vanish. The old network leg was a bare fetch().blob(): no
// timeout (a hung connection hung forever), no retry, and any
// interruption restarted the file from byte zero. The network leg
// is now downloadResumable():
//   - bytes stream through a reader into a per-key PARTIAL buffer
//     that survives failed attempts (and a closed viewer), so a
//     retry resumes with a Range header from the byte it reached
//     instead of starting over (a server that answers 200 to a
//     Range request simply restarts that attempt — never corrupt);
//   - an attempt that receives no bytes for the stall window is
//     aborted and resumed, so a silently dead connection cannot
//     pin a download forever;
//   - attempts retry with backoff (foreground originals get the
//     most), and only after they are exhausted does the caller
//     fall back — with the partial kept, so a manual retry also
//     resumes rather than restarting;
//   - progress (bytes loaded / total, from Content-Range /
//     Content-Length, seeded by the server-shipped sizeBytes) is
//     published per key — the viewer's pill shows the REAL percent
//     instead of an indeterminate sweep.
// The same engine backs fetchFileResumable() for plain files
// (document preview / download), keyed by URL.

import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from "react";

const CACHE_NAME = "console-image-cache-v1";
const INDEX_KEY = "console-image-cache-index-v1";
// Synthetic origin for Cache Storage request keys: the real signed
// URL changes every load, so entries are filed under the blob key.
const KEY_ORIGIN = "https://console-image-cache.invalid/";

// Capacity: persistent store pruned to ~150MB / 400 entries (LRU by
// last use); memory blobs capped tighter so a long session
// scrolling history cannot hold unbounded cached bytes.
const MAX_PERSIST_BYTES = 150 * 1024 * 1024;
const MAX_PERSIST_ENTRIES = 400;
const MAX_MEMORY_BYTES = 64 * 1024 * 1024;
const MAX_MEMORY_ENTRIES = 160;
// Don't persist absurdly large single files (a huge chat original
// still renders, it just isn't kept).
const MAX_ENTRY_BYTES = 16 * 1024 * 1024;
// Partial downloads kept for resume across attempts / viewer
// reopens, capped so a string of abandoned multi-MB originals
// cannot grow memory without bound (oldest non-active partials
// are evicted first).
const MAX_PARTIAL_BYTES = 48 * 1024 * 1024;

type MemoryEntry = { blob: Blob; lastUsed: number };
const memory = new Map<string, MemoryEntry>();
let memoryBytes = 0;
const inflight = new Map<string, Promise<Blob | null>>();

/* --------------------- load priority scheduling --------------------- */
// Preview priority (CEO, 2026-12-15): when the media viewer opens,
// the current item's original loads FIRST and alone; its ±1
// neighbours' originals load immediately after it lands; everything
// else pauses — "其余资源全部暂停，优先当前，紧接着左右". Every
// byte fetch in this module therefore carries a priority:
//   foreground — the viewer's CURRENT original. Starting one
//     ABORTS every lower-priority in-flight fetch (its caller
//     transparently re-queues and resumes from its partial bytes
//     once the higher tiers drain) and blocks lower tiers from
//     starting.
//   neighbour  — the viewer's ±1 originals. Starts only when no
//     foreground fetch is running; aborts visible/background
//     fetches, and is itself aborted by a foreground fetch.
//   visible    — thumbnails actually inside the viewport (added
//     2026-12-15 weak-network pass: what the user is looking at
//     right now outranks what is merely near). Starts when no
//     foreground/neighbour fetch runs, at most 6 at a time.
//   background — thumbnails near the viewport (the 600px-margin
//     lazy-load ring), avatars, covers. Starts when nothing above
//     it runs, at most 3 at a time: on a lossy link an unbounded
//     burst of parallel fetches congests the link and they ALL
//     crawl / fail together — a short queue drains faster.
//   prefetch   — idle original preloads (the 预加载原图 setting);
//     starts only when nothing above it is running either.
// A later caller can raise an in-flight key's priority (the viewer
// asking for a key a prefetch is already warming, or a neighbour
// slide becoming the current one, upgrades that fetch in place
// instead of queueing behind it — see boostCachedImagePriority).
export type ImageLoadPriority = "foreground" | "neighbour" | "visible" | "background" | "prefetch";
const PRIORITY_RANK: Record<ImageLoadPriority, number> = {
  prefetch: 0,
  background: 1,
  visible: 2,
  neighbour: 3,
  foreground: 4,
};
const MAX_VISIBLE_CONCURRENT = 6;
const MAX_BACKGROUND_CONCURRENT = 3;
const inflightPriority = new Map<string, ImageLoadPriority>();
let foregroundCount = 0;
let neighbourCount = 0;
let visibleCount = 0;
let backgroundCount = 0;
// Abortable in-flight fetches, by tier: a foreground start aborts
// all three sets; a neighbour start aborts visible+background; a
// visible start aborts only the background set.
const neighbourControllers = new Set<AbortController>();
const visibleControllers = new Set<AbortController>();
const backgroundControllers = new Set<AbortController>();
const schedulerWaiters = new Set<() => void>();

function pokeScheduler() {
  for (const check of [...schedulerWaiters]) check();
}

function waitUntil(cond: () => boolean): Promise<void> {
  if (cond()) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const check = () => {
      if (cond()) {
        schedulerWaiters.delete(check);
        resolve();
      }
    };
    schedulerWaiters.add(check);
  });
}

function abortControllers(set: Set<AbortController>) {
  for (const controller of set) {
    try {
      controller.abort();
    } catch {
      // already settled — nothing to pause
    }
  }
}

function abortBackgroundFetches() {
  abortControllers(backgroundControllers);
}

function abortBelowNeighbour() {
  abortControllers(visibleControllers);
  abortControllers(backgroundControllers);
}

function abortBelowForeground() {
  abortControllers(neighbourControllers);
  abortBelowNeighbour();
}
// Keys whose fetch exhausted its retries recently: render via the
// signed URL and don't hammer the network on every re-render. The
// window is short (20s) — on a flaky link the failure is usually
// transient, and the viewer's manual retry clears it instantly
// (clearImageFailure).
const failedAt = new Map<string, number>();
const FAILED_RETRY_MS = 20_000;

export function clearImageFailure(key: string) {
  failedAt.delete(key);
}

function requestFor(key: string): Request {
  return new Request(KEY_ORIGIN + encodeURIComponent(key));
}

async function openCache(): Promise<Cache | null> {
  try {
    if (typeof caches === "undefined") return null;
    return await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

/* ---------------- persistent LRU index (localStorage) ---------------- */

type IndexEntry = { size: number; last: number };
type CacheIndex = Record<string, IndexEntry>;

function readIndex(): CacheIndex {
  try {
    const raw = window.localStorage.getItem(INDEX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as CacheIndex;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

let indexWriteTimer: number | null = null;
function writeIndexSoon(index: CacheIndex) {
  if (indexWriteTimer != null) return;
  indexWriteTimer = window.setTimeout(() => {
    indexWriteTimer = null;
    try {
      window.localStorage.setItem(INDEX_KEY, JSON.stringify(index));
    } catch {
      // quota / private mode — pruning just becomes best-effort
    }
  }, 500);
}

function touchIndex(key: string, size: number) {
  const index = readIndex();
  index[key] = { size, last: Date.now() };
  writeIndexSoon(index);
  void prunePersistent(index);
}

let pruning = false;
async function prunePersistent(index: CacheIndex) {
  if (pruning) return;
  const entries = Object.entries(index).sort((a, b) => a[1].last - b[1].last);
  let total = entries.reduce((sum, [, e]) => sum + (e.size || 0), 0);
  if (total <= MAX_PERSIST_BYTES && entries.length <= MAX_PERSIST_ENTRIES) return;
  pruning = true;
  try {
    const cache = await openCache();
    let count = entries.length;
    for (const [key, entry] of entries) {
      if (total <= MAX_PERSIST_BYTES && count <= MAX_PERSIST_ENTRIES) break;
      if (memory.has(key)) continue; // on screen right now; skip
      total -= entry.size || 0;
      count -= 1;
      delete index[key];
      try {
        await cache?.delete(requestFor(key));
      } catch {
        // entry already gone — index cleanup above is what matters
      }
    }
    writeIndexSoon(index);
  } finally {
    pruning = false;
  }
}

/* ------------------------------ memory ------------------------------ */

function rememberInMemory(key: string, blob: Blob): Blob {
  const existing = memory.get(key);
  if (existing) {
    existing.lastUsed = Date.now();
    return existing.blob;
  }
  memory.set(key, { blob, lastUsed: Date.now() });
  memoryBytes += blob.size;
  // LRU eviction; never evict the entry just added.
  while (
    (memoryBytes > MAX_MEMORY_BYTES || memory.size > MAX_MEMORY_ENTRIES) &&
    memory.size > 1
  ) {
    let oldestKey: string | null = null;
    let oldest = Infinity;
    for (const [k, e] of memory) {
      if (k !== key && e.lastUsed < oldest) {
        oldest = e.lastUsed;
        oldestKey = k;
      }
    }
    if (!oldestKey) break;
    const evicted = memory.get(oldestKey)!;
    memory.delete(oldestKey);
    memoryBytes -= evicted.blob.size;
  }
  return blob;
}

function peekCachedImage(key: string): Blob | null {
  const entry = memory.get(key);
  if (!entry) return null;
  entry.lastUsed = Date.now();
  return entry.blob;
}

/* ------------------- download progress (per key) ------------------- */
// Real byte progress for every engine download, published as an
// immutable snapshot per key so React can subscribe without
// re-render churn: listeners fire only when the integer percent
// moves, the byte count jumps by 16KB+, or the status changes.
export type ImageLoadProgress = {
  loaded: number;
  total: number | null;
  status: "loading" | "done" | "failed";
  attempt: number;
};
const progressByKey = new Map<string, ImageLoadProgress>();
const progressListeners = new Set<(key: string) => void>();

function setProgress(key: string, next: ImageLoadProgress) {
  const prev = progressByKey.get(key);
  if (prev) {
    const prevPct = prev.total ? Math.floor((prev.loaded / prev.total) * 100) : -1;
    const nextPct = next.total ? Math.floor((next.loaded / next.total) * 100) : -1;
    if (
      prev.status === next.status &&
      prev.attempt === next.attempt &&
      prev.total === next.total &&
      prevPct === nextPct &&
      Math.abs(prev.loaded - next.loaded) < 16_384
    ) {
      // Still record the freshest byte count for late subscribers.
      progressByKey.set(key, next);
      return;
    }
  }
  progressByKey.set(key, next);
  for (const listener of [...progressListeners]) listener(key);
}

export function getImageLoadProgress(key: string): ImageLoadProgress | null {
  return progressByKey.get(key) ?? null;
}

export function useImageLoadProgress(key: string | null | undefined): ImageLoadProgress | null {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!key) return () => {};
      const listener = (changed: string) => {
        if (changed === key) onStoreChange();
      };
      progressListeners.add(listener);
      return () => {
        progressListeners.delete(listener);
      };
    },
    [key],
  );
  const getSnapshot = useCallback(
    () => (key ? (progressByKey.get(key) ?? null) : null),
    [key],
  );
  return useSyncExternalStore(subscribe, getSnapshot);
}

/* --------------------- resumable download engine --------------------- */
// Partial bytes per key, retained across attempts and across
// resolve calls (a viewer closed mid-download reopens onto the
// resume, not a restart). Chunks are copied into fresh
// ArrayBuffer-backed arrays so the final Blob assembly is exact.
type PartialDownload = {
  chunks: Uint8Array<ArrayBuffer>[];
  loaded: number;
  total: number | null;
  type: string;
  lastTouched: number;
};
const partials = new Map<string, PartialDownload>();
const activePartialKeys = new Set<string>();
let partialBytes = 0;
// Live attempt controllers per key, so abortCachedImageFetch can
// stop a download whose bytes a rescue path already delivered.
const activeControllers = new Map<string, Set<AbortController>>();
// Keys a caller deliberately cancelled (viewer rescue): the
// resolve task then settles null WITHOUT recording a failure.
const cancelledKeys = new Set<string>();

class PreemptedError extends Error {
  constructor() {
    super("preempted");
  }
}
class FatalHttpError extends Error {
  constructor(status: number) {
    super(`image fetch ${status}`);
  }
}

function getPartial(key: string): PartialDownload {
  let partial = partials.get(key);
  if (!partial) {
    partial = { chunks: [], loaded: 0, total: null, type: "", lastTouched: Date.now() };
    partials.set(key, partial);
  }
  partial.lastTouched = Date.now();
  return partial;
}

function resetPartial(key: string, partial: PartialDownload) {
  partialBytes -= partial.loaded;
  partial.chunks = [];
  partial.loaded = 0;
  partial.total = null;
  partial.type = "";
  partial.lastTouched = Date.now();
}

function dropPartial(key: string) {
  const partial = partials.get(key);
  if (!partial) return;
  partialBytes -= partial.loaded;
  partials.delete(key);
}

function evictPartialsIfNeeded() {
  if (partialBytes <= MAX_PARTIAL_BYTES) return;
  const candidates = [...partials.entries()]
    .filter(([key]) => !activePartialKeys.has(key))
    .sort((a, b) => a[1].lastTouched - b[1].lastTouched);
  for (const [key, partial] of candidates) {
    if (partialBytes <= MAX_PARTIAL_BYTES) break;
    partialBytes -= partial.loaded;
    partials.delete(key);
  }
}

function registerController(key: string, controller: AbortController) {
  let set = activeControllers.get(key);
  if (!set) {
    set = new Set();
    activeControllers.set(key, set);
  }
  set.add(controller);
}

function unregisterController(key: string, controller: AbortController) {
  const set = activeControllers.get(key);
  if (!set) return;
  set.delete(controller);
  if (set.size === 0) activeControllers.delete(key);
}

/**
 * Stops the in-flight download for `key` (the viewer's direct
 * <img> rescue already delivered the bytes). The resolve task
 * settles null without a failure record; partial bytes are kept,
 * so a later open still resumes from them.
 */
export function abortCachedImageFetch(key: string) {
  cancelledKeys.add(key);
  const set = activeControllers.get(key);
  if (set) {
    for (const controller of [...set]) {
      try {
        controller.abort();
      } catch {
        // already settled
      }
    }
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new PreemptedError());
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new PreemptedError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Downloads `url` into a Blob, resuming across interruptions.
 * `outerSignal` is the priority scheduler's preemption signal: an
 * abort there throws PreemptedError immediately (no retry budget
 * consumed — the scheduler re-runs the whole download later, and
 * the partial makes that re-run a resume). Internal failures —
 * network errors, HTTP 5xx/408/429, a stream that ends short of
 * the known total, or a stall (no bytes for `stallMs`) — retry
 * with backoff up to `maxAttempts`, each retry sending
 * `Range: bytes=<loaded>-` when partial bytes exist.
 */
async function downloadResumable(opts: {
  key: string;
  url: string;
  outerSignal?: AbortSignal;
  maxAttempts: number;
  stallMs: number;
}): Promise<Blob> {
  const { key, url, outerSignal, maxAttempts, stallMs } = opts;
  const partial = getPartial(key);
  activePartialKeys.add(key);
  let lastError: unknown = null;
  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (outerSignal?.aborted) throw new PreemptedError();
      if (cancelledKeys.has(key)) throw new PreemptedError();
      setProgress(key, {
        loaded: partial.loaded,
        total: partial.total,
        status: "loading",
        attempt,
      });
      const attemptCtl = new AbortController();
      registerController(key, attemptCtl);
      let stalled = false;
      let stallTimer: number | null = null;
      const armStall = () => {
        if (stallTimer != null) window.clearTimeout(stallTimer);
        stallTimer = window.setTimeout(() => {
          stalled = true;
          try {
            attemptCtl.abort();
          } catch {
            // already settled
          }
        }, stallMs);
      };
      const onOuterAbort = () => {
        try {
          attemptCtl.abort();
        } catch {
          // already settled
        }
      };
      outerSignal?.addEventListener("abort", onOuterAbort);
      try {
        const headers: Record<string, string> = {};
        if (partial.loaded > 0) headers.Range = `bytes=${partial.loaded}-`;
        armStall();
        const res = await fetch(url, { signal: attemptCtl.signal, headers });
        if (res.status === 416) {
          // Range not satisfiable: either the partial is already
          // the whole file, or it is stale — reset and retry fresh.
          if (partial.total != null && partial.loaded >= partial.total && partial.loaded > 0) {
            const blob = new Blob(partial.chunks as BlobPart[], {
              type: partial.type || "application/octet-stream",
            });
            dropPartial(key);
            setProgress(key, { loaded: blob.size, total: blob.size, status: "done", attempt });
            return blob;
          }
          resetPartial(key, partial);
          throw new Error("range not satisfiable");
        }
        if (!res.ok) {
          // 4xx (other than 408/429) will not heal by retrying.
          if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
            throw new FatalHttpError(res.status);
          }
          throw new Error(`image fetch ${res.status}`);
        }
        const contentType = res.headers.get("content-type") || "";
        if (res.status === 206) {
          const range = /bytes (\d+)-(\d+)\/(\d+|\*)/.exec(res.headers.get("content-range") || "");
          const start = range ? Number(range[1]) : NaN;
          if (!range || start !== partial.loaded) {
            // A 206 that does not continue exactly where the
            // partial ends cannot be appended safely — restart.
            resetPartial(key, partial);
            throw new Error("range mismatch");
          }
          if (range[3] !== "*") partial.total = Number(range[3]);
          if (contentType) partial.type = contentType;
        } else {
          // 200: a Range request was ignored (or none was sent) —
          // this response is the whole file from byte zero.
          if (partial.loaded > 0) resetPartial(key, partial);
          const length = Number(res.headers.get("content-length"));
          partial.total = Number.isFinite(length) && length > 0 ? length : null;
          if (contentType) partial.type = contentType;
        }
        setProgress(key, {
          loaded: partial.loaded,
          total: partial.total,
          status: "loading",
          attempt,
        });
        if (!res.body) {
          // No streaming reader (exotic WebView): one-shot body.
          // A partial cannot be combined with it, but a 200 body
          // IS the whole file, so it still completes the download.
          const blob = await res.blob();
          if (blob.size === 0) throw new Error("empty body");
          dropPartial(key);
          setProgress(key, { loaded: blob.size, total: blob.size, status: "done", attempt });
          return blob;
        }
        const reader = res.body.getReader();
        for (;;) {
          armStall();
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;
          const copy = new Uint8Array(value.byteLength);
          copy.set(value);
          partial.chunks.push(copy);
          partial.loaded += copy.byteLength;
          partialBytes += copy.byteLength;
          partial.lastTouched = Date.now();
          setProgress(key, {
            loaded: partial.loaded,
            total: partial.total,
            status: "loading",
            attempt,
          });
        }
        if (partial.total != null && partial.loaded < partial.total) {
          // The stream closed cleanly short of the known total
          // (a proxy truncating the body): resume, don't accept a
          // truncated file as complete.
          throw new Error("stream ended early");
        }
        const blob = new Blob(partial.chunks as BlobPart[], {
          type: partial.type || contentType || "application/octet-stream",
        });
        if (blob.size === 0) throw new Error("empty body");
        dropPartial(key);
        setProgress(key, { loaded: blob.size, total: blob.size, status: "done", attempt });
        return blob;
      } catch (e) {
        if (e instanceof FatalHttpError) throw e;
        if (outerSignal?.aborted || cancelledKeys.has(key)) throw new PreemptedError();
        lastError = stalled ? new Error("download stalled") : e;
      } finally {
        if (stallTimer != null) window.clearTimeout(stallTimer);
        outerSignal?.removeEventListener("abort", onOuterAbort);
        unregisterController(key, attemptCtl);
      }
      evictPartialsIfNeeded();
      if (attempt < maxAttempts) {
        const backoff = Math.min(8_000, 500 * 2 ** (attempt - 1)) + Math.random() * 300;
        await sleep(backoff, outerSignal);
        if (cancelledKeys.has(key)) throw new PreemptedError();
      }
    }
    throw lastError instanceof Error ? lastError : new Error("download failed");
  } catch (e) {
    if (!(e instanceof PreemptedError)) {
      setProgress(key, {
        loaded: partial.loaded,
        total: partial.total,
        status: "failed",
        attempt: maxAttempts,
      });
    }
    throw e;
  } finally {
    activePartialKeys.delete(key);
  }
}

/**
 * Resumable download for plain files (document preview, file
 * download): the same engine, keyed by URL, without the image
 * caches. Progress is reported through the callback (and the
 * shared per-key progress store under `file:<url>`).
 */
export async function fetchFileResumable(
  url: string,
  opts?: {
    onProgress?: (loaded: number, total: number | null) => void;
    signal?: AbortSignal;
  },
): Promise<Blob> {
  const key = `file:${url}`;
  const unsubscribe = opts?.onProgress
    ? (() => {
        const listener = (changed: string) => {
          if (changed !== key) return;
          const progress = progressByKey.get(key);
          if (progress) opts.onProgress!(progress.loaded, progress.total);
        };
        progressListeners.add(listener);
        return () => {
          progressListeners.delete(listener);
        };
      })()
    : null;
  try {
    return await downloadResumable({
      key,
      url,
      outerSignal: opts?.signal,
      maxAttempts: 5,
      stallMs: 12_000,
    });
  } finally {
    unsubscribe?.();
  }
}

// Only bytes are shared. A null result lets each caller use its own
// current signed URL, including callers sharing a failed fetch.
export function resolveCachedImage(
  key: string,
  url: string,
  priority: ImageLoadPriority = "background",
): Promise<Blob | null> {
  const hit = peekCachedImage(key);
  if (hit) return Promise.resolve(hit);
  const pending = inflight.get(key);
  if (pending) {
    // A viewer request for a key a background/prefetch fetch is
    // already warming upgrades that fetch in place.
    const current = inflightPriority.get(key);
    if (!current || PRIORITY_RANK[priority] > PRIORITY_RANK[current]) {
      inflightPriority.set(key, priority);
      if (priority === "foreground") abortBelowForeground();
      else if (priority === "neighbour") abortBelowNeighbour();
      else if (priority === "visible") abortBackgroundFetches();
      pokeScheduler();
    }
    return pending;
  }
  const failed = failedAt.get(key);
  if (failed && Date.now() - failed < FAILED_RETRY_MS) {
    return Promise.resolve(null);
  }
  cancelledKeys.delete(key);
  inflightPriority.set(key, priority);
  const effectivePriority = (): ImageLoadPriority =>
    inflightPriority.get(key) ?? priority;
  // The network leg, gated by the priority scheduler above. A
  // lower-tier fetch preempted by a higher-tier request is aborted
  // and transparently re-run once the higher tiers drain — its
  // caller never sees a spurious failure, and (unlike resolving
  // null) the component does not fall back to an uncontrolled
  // direct-URL load that would compete with the foreground anyway.
  // The re-run RESUMES from the partial bytes the aborted attempt
  // already pulled down, so preemption no longer wastes bandwidth.
  const fetchWithPriority = async (): Promise<Blob> => {
    let preemptions = 0;
    for (;;) {
      const tier = effectivePriority();
      if (tier === "foreground") {
        foregroundCount++;
        abortBelowForeground();
        try {
          return await downloadResumable({
            key,
            url,
            maxAttempts: 6,
            stallMs: 12_000,
          });
        } finally {
          foregroundCount--;
          pokeScheduler();
        }
      }
      // Tier start conditions: neighbour waits only for foreground;
      // visible also waits for neighbours and is concurrency-capped;
      // background also waits for visible and is capped tighter;
      // prefetch waits for everyone. Re-checked after every
      // scheduler poke, and the tier itself is re-read — an upgrade
      // mid-wait (a neighbour slide becoming current) re-enters at
      // the higher tier.
      await waitUntil(() => {
        const t = effectivePriority();
        if (t === "foreground") return true;
        if (t === "neighbour") return foregroundCount === 0;
        if (t === "visible") {
          return foregroundCount === 0 && neighbourCount === 0 && visibleCount < MAX_VISIBLE_CONCURRENT;
        }
        if (t === "background") {
          return (
            foregroundCount === 0 &&
            neighbourCount === 0 &&
            visibleCount === 0 &&
            backgroundCount < MAX_BACKGROUND_CONCURRENT
          );
        }
        return foregroundCount === 0 && neighbourCount === 0 && visibleCount === 0 && backgroundCount === 0;
      });
      if (effectivePriority() !== tier) continue;
      const controller = new AbortController();
      const set =
        tier === "neighbour"
          ? neighbourControllers
          : tier === "visible"
            ? visibleControllers
            : backgroundControllers;
      set.add(controller);
      if (tier === "neighbour") {
        neighbourCount++;
        abortBelowNeighbour();
      } else if (tier === "visible") {
        visibleCount++;
        abortBackgroundFetches();
      } else {
        backgroundCount++;
      }
      try {
        return await downloadResumable({
          key,
          url,
          outerSignal: controller.signal,
          maxAttempts: tier === "prefetch" ? 3 : 5,
          stallMs: 10_000,
        });
      } catch (e) {
        if (e instanceof PreemptedError && preemptions++ < 8) continue;
        throw e;
      } finally {
        set.delete(controller);
        if (tier === "neighbour") neighbourCount--;
        else if (tier === "visible") visibleCount--;
        else backgroundCount--;
        pokeScheduler();
      }
    }
  };
  const task = (async (): Promise<Blob | null> => {
    try {
      const cache = await openCache();
      if (cache) {
        try {
          const stored = await cache.match(requestFor(key));
          if (stored) {
            const blob = await stored.blob();
            // A poisoned entry (non-image bytes filed under an image
            // key — e.g. an error page a past fetch stored) would
            // render as a broken image forever, since the key never
            // changes. Drop it and fall through to the network.
            if (blob.size > 0 && blob.type.startsWith("image/")) {
              touchIndex(key, blob.size);
              setProgress(key, { loaded: blob.size, total: blob.size, status: "done", attempt: 0 });
              return rememberInMemory(key, blob);
            }
            try {
              await cache.delete(requestFor(key));
            } catch {
              // best-effort; the network result below still renders
            }
          }
        } catch {
          // corrupt/unreadable entry — fall through to network
        }
      }
      const blob = await fetchWithPriority();
      // Never cache (or render) non-image bytes as an image: an
      // error page served with 200 would poison the key. Throwing
      // lands in the fallback below — the plain signed URL as
      // <img src>, which needs no fetch and displays in-document.
      if (!blob.type.startsWith("image/")) {
        throw new Error(`non-image response ${blob.type || "unknown"}`);
      }
      if (cache && blob.size <= MAX_ENTRY_BYTES) {
        // Persist in the background (2026-12-15): the render must
        // not wait on a storage write of the full multi-MB blob —
        // on storage-constrained WebViews a large cache.put can
        // stall for a very long time, which left the viewer sitting
        // on 「原图加载中」 even though the bytes had already
        // arrived over the network. The in-memory blob below
        // renders now; this write only warms the next open.
        void (async () => {
          try {
            await cache.put(
              requestFor(key),
              new Response(blob, {
                headers: {
                  "content-type": blob.type || "application/octet-stream",
                  "x-cached-at": String(Date.now()),
                },
              }),
            );
            touchIndex(key, blob.size);
          } catch {
            // storage full/blocked — memory cache still applies
          }
        })();
      }
      failedAt.delete(key);
      return rememberInMemory(key, blob);
    } catch {
      if (cancelledKeys.has(key)) {
        cancelledKeys.delete(key);
        return null;
      }
      failedAt.set(key, Date.now());
      return null;
    } finally {
      inflight.delete(key);
      inflightPriority.delete(key);
    }
  })();
  inflight.set(key, task);
  return task;
}

/**
 * Raises the priority of a fetch already in flight for `key`
 * (no-op when nothing is in flight or the rank would not rise).
 * The viewer calls this when a neighbour slide becomes the current
 * one: its original may already be downloading at neighbour tier,
 * and it must jump to foreground in place rather than restart.
 */
export function boostCachedImagePriority(key: string, priority: ImageLoadPriority) {
  if (!inflight.has(key)) return;
  const current = inflightPriority.get(key);
  if (current && PRIORITY_RANK[priority] <= PRIORITY_RANK[current]) return;
  inflightPriority.set(key, priority);
  if (priority === "foreground") abortBelowForeground();
  else if (priority === "neighbour") abortBelowNeighbour();
  else if (priority === "visible") abortBackgroundFetches();
  pokeScheduler();
}

/* ------------------- idle original prefetch (opt-in) ------------------- */
// 预加载原图 (CEO, 2026-12-15): an archived settings switch, default
// OFF. While on, when a chat image's thumbnail is on screen the app
// warms that image's ORIGINAL bytes in the background — scheduled
// on idle time and fetched at "prefetch" priority, so it never
// competes with bubble thumbnails, and a viewer opening the image
// upgrades the same fetch to foreground instead of starting over.
// The flag lives here (not in React state) because the trigger is
// the timeline's per-item visibility hook; App mirrors the saved
// setting into it whenever the state snapshot changes.
let originalPrefetchEnabled = false;
export function setOriginalPrefetchEnabled(enabled: boolean) {
  originalPrefetchEnabled = enabled;
}

export function prefetchOriginalImage(
  key: string | null | undefined,
  url: string | null | undefined,
) {
  if (!originalPrefetchEnabled || !key || !url) return;
  if (peekCachedImage(key) || inflight.has(key)) return;
  const warm = () => {
    void resolveCachedImage(key, url, "prefetch");
  };
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(warm, { timeout: 4000 });
  } else {
    window.setTimeout(warm, 1200);
  }
}

export async function discardCachedImage(key: string, blob: Blob) {
  const entry = memory.get(key);
  if (entry && entry.blob !== blob) return;
  if (entry) {
    memory.delete(key);
    memoryBytes -= blob.size;
  }
  // Poisoned bytes may also sit in the partial buffer (a truncated
  // or placeholder download): drop them too, or the next open would
  // resume onto the same bad bytes.
  dropPartial(key);
  progressByKey.delete(key);
  try {
    await (await openCache())?.delete(requestFor(key));
  } catch {
    // A blocked persistent store must not delay recovery.
  }
}

// Share an object URL while any mounted consumer still needs it.
// Eviction only removes the Blob from the LRU, never this lease.
const urls = new WeakMap<Blob, { src: string; refs: number }>();
export function acquireImage(blob: Blob) {
  let entry = urls.get(blob);
  if (!entry) {
    entry = { src: URL.createObjectURL(blob), refs: 0 };
    urls.set(blob, entry);
  }
  const held = entry;
  held.refs++;
  return {
    src: held.src,
    release() {
      if (--held.refs === 0) {
        urls.delete(blob);
        URL.revokeObjectURL(held.src);
      }
    },
  };
}

export function useCachedImageSrc(
  key: string | null | undefined,
  url: string | null | undefined,
  priority: ImageLoadPriority = "background",
): string | null {
  const [result, setResult] = useState<{ key: string; blob: Blob | null } | null>(null);
  const blob = key && url && result?.key === key ? result.blob : null;
  const [src, setSrc] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!key || !url || blob) return;
    const hit = peekCachedImage(key);
    if (hit) {
      setResult({ key, blob: hit });
      return;
    }
    let cancelled = false;
    void resolveCachedImage(key, url, priority).then((bytes) => {
      if (!cancelled) setResult({ key, blob: bytes });
    });
    return () => { cancelled = true; };
    // Priority is handled separately below (an in-flight fetch is
    // boosted in place); re-running this effect on a priority change
    // would only re-subscribe to the same shared promise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, url, blob]);

  // A fetch that started at a lower tier (a thumbnail queued while
  // off-screen) jumps the queue when its consumer's priority rises
  // (the thumbnail scrolled into the viewport).
  useLayoutEffect(() => {
    if (key) boostCachedImagePriority(key, priority);
  }, [key, priority]);

  useLayoutEffect(() => {
    const held = blob && acquireImage(blob);
    setSrc(held?.src ?? null);
    return held?.release;
  }, [blob]);

  if (!key || !url || (result?.key === key && !blob)) return url ?? null;
  return blob ? src : null;
}
