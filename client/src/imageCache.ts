import { useLayoutEffect, useState } from "react";
import { subscribeTransfer, type Transfer, type Progress, type Priority, type StreamConsumer } from "./mediaTransfer";

// Signed URLs are transport details. Only immutable keys persist between sessions.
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
type MemoryEntry = { blob: Blob; lastUsed: number };
const memory = new Map<string, MemoryEntry>();
let memoryBytes = 0;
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

const index = readIndex();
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
      if (index[key] !== entry) continue;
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

const reads = new Map<string, Promise<Blob | null>>();
async function bounded<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

async function validateImage(blob: Blob, legacy = false) {
  if (!blob.size || (blob.type && !blob.type.startsWith("image/") && blob.type !== "application/octet-stream"))
    throw new Error("not an image");
  const held = acquireImage(blob);
  try {
    const image = new Image();
    image.src = held.src;
    await bounded(image.decode(), 12_000);
    // Old builds cached a transparent 2x2 placeholder. Revalidate suspect
    // legacy entries against the origin once, preserving genuine tiny images.
    if (!image.naturalWidth || !image.naturalHeight ||
        (legacy && Math.min(image.naturalWidth, image.naturalHeight) < 16)) throw new Error("invalid image");
  } finally {
    held.release();
  }
}
async function readPersistent(key: string) {
  const cache = await openCache();
  const request = requestFor(key);
  const hit = await cache?.match(request);
  if (!hit) return null;
  try {
    const blob = await hit.blob();
    await validateImage(blob, !hit.headers.has("x-verified-image"));
    touchIndex(key, blob.size);
    return rememberInMemory(key, blob);
  } catch {
    await cache?.delete(request);
    return null;
  }
}
export function lookup(source: Transfer) {
  const { key } = source;
  const cached = peekCachedImage(key);
  if (cached || !source.image || key === source.url) return Promise.resolve(cached);
  let read = reads.get(key);
  if (!read) {
    read = bounded(readPersistent(key), 2500).catch(() => null).finally(() => reads.delete(key));
    reads.set(key, read);
  }
  return read;
}
async function storeImage(key: string, blob: Blob) {
  if (blob.size > MAX_PERSIST_BYTES) return;
  const cache = await openCache();
  if (!cache) return;
  await cache.put(requestFor(key), new Response(blob, { headers: {
    "content-type": blob.type, "x-verified-image": "1",
  }}));
  touchIndex(key, blob.size);
}
const observers = new Map<string, Set<(blob: Blob) => void>>();
function keep(source: Transfer, blob: Blob) {
  if (source.image && !memory.has(source.key) && source.key !== source.url) {
    void storeImage(source.key, blob).catch(() => {});
  }
  if (blob.size <= MAX_MEMORY_BYTES) rememberInMemory(source.key, blob);
  for (const receive of observers.get(source.key) ?? []) receive(blob);
}

// Older videos have no server poster. Reuse a decoded bubble frame in the
// viewer and on later opens, with the same ownership and LRU as thumbnails.
export function videoPoster(key: string) {
  return { key: "poster:" + key, url: "local-frame", image: true };
}
export function rememberVideoFrame(key: string, video: HTMLVideoElement) {
  const source = videoPoster(key);
  if (memory.has(source.key) || !video.videoWidth || !video.videoHeight) return;
  const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => { if (blob?.size) keep(source, blob); }, "image/jpeg", 0.75);
  } catch {
    // Cross-origin videos may play while disallowing canvas readback.
  }
}

type Result = { key: string; url: string; blob?: Blob; progress: Progress };
export function useMedia(source: Transfer, priority: Priority | "cached" | null, stream?: StreamConsumer) {
  const { key, url, size, image, mime } = source;
  const [state, setState] = useState<Result>();
  const [attempt, retry] = useState(0);
  const result = state?.key === key ? state : undefined;
  const blob = result?.blob;
  const failed = result?.progress.status === "failed" && result.url === url;
  useLayoutEffect(() => {
    if (!priority || !url || blob) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    const request = { key, url, size, image, mime };
    const start = (cached: Blob | null) => {
      if (disposed) return;
      if (cached && (!size || size === cached.size)) {
        rememberInMemory(key, cached);
        setState({ key, url, blob: cached, progress: {
          loaded: cached.size, total: cached.size, status: "done", attempt: 0,
        } });
        return;
      }
      if (cached) forget(key);
      if (priority === "cached" || failed) return;
      stop = subscribeTransfer(request, priority, (progress, bytes) => {
        if (bytes) keep(request, bytes);
        setState({ key, url, progress, blob: bytes });
      }, image ? validateImage : undefined, stream);
    };
    const watch = failed || priority === "cached";
    if (watch) {
      if (!observers.has(key)) observers.set(key, new Set());
      observers.get(key)!.add(start);
    }
    const cached = peekCachedImage(key);
    if (cached) start(cached);
    else if (!failed) void lookup(request).then(start);
    return () => {
      disposed = true;
      stop?.();
      if (watch) {
        const listeners = observers.get(key);
        listeners?.delete(start);
        if (!listeners?.size) observers.delete(key);
      }
    };
  }, [key, url, size, image, mime, priority, attempt, blob, failed, stream]);

  const [lease, setLease] = useState<{ blob: Blob; src: string }>();
  useLayoutEffect(() => {
    if (!blob) { setLease(undefined); return; }
    const held = acquireImage(blob);
    setLease({ blob, src: held.src });
    return held.release;
  }, [blob]);

  return {
    blob, src: lease && lease.blob === blob ? lease.src : null,
    progress: result?.progress, failed,
    fail: () => {
      if (!result) return;
      forget(key);
      setState({ key, url, progress: { ...result.progress, status: "failed" } });
    },
    retry: () => {
      setState(undefined);
      retry(n => n + 1);
    },
  };
}
function forget(key: string) {
  const entry = memory.get(key);
  if (entry) memoryBytes -= entry.blob.size;
  memory.delete(key);
  void openCache().then(cache => cache?.delete(requestFor(key))).catch(() => {});
}
export function useCachedImageSrc(key?: string | null, url?: string | null, priority: Priority | null = "background") {
  return useMedia({ key: key || url || "", url: url || "", image: true }, priority).src;
}

let originalPrefetchEnabled = false;
export function setOriginalPrefetchEnabled(enabled: boolean) {
  originalPrefetchEnabled = enabled;
}
export function prefetchOriginalImage(source: Transfer) {
  if (!originalPrefetchEnabled || !source.url || memory.has(source.key)) return;
  let disposed = false;
  let stop: (() => void) | undefined;
  const timer = setTimeout(async () => {
    const cached = await lookup(source);
    if (disposed || !originalPrefetchEnabled || cached) return;
    stop = subscribeTransfer(source, "prefetch", (_, blob) => {
      if (blob) keep(source, blob);
    }, validateImage);
  }, 1200);
  return () => { disposed = true; clearTimeout(timer); stop?.(); };
}
