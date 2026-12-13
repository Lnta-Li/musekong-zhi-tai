// Image byte cache keyed by the STABLE blob key, not the signed URL.
//
// Why this exists (2026-12-11): every getState re-signs blob URLs
// (ctx.blobs.getUrl), so the URL of the same avatar / cover / chat
// image differs on every load. The browser HTTP cache matches by
// URL, so it can never hit — every app open re-downloaded every
// image. The server now also ships the stable blob key alongside
// each signed URL; this module caches the bytes under that key:
//
//   memory (objectURL, LRU) -> Cache Storage (persistent) -> network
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

import { useEffect, useState } from "react";

const CACHE_NAME = "console-image-cache-v1";
const INDEX_KEY = "console-image-cache-index-v1";
// Synthetic origin for Cache Storage request keys: the real signed
// URL changes every load, so entries are filed under the blob key.
const KEY_ORIGIN = "https://console-image-cache.invalid/";

// Capacity: persistent store pruned to ~150MB / 400 entries (LRU by
// last use); memory objectURLs capped tighter so a long session
// scrolling history cannot hold unbounded decoded blobs.
const MAX_PERSIST_BYTES = 150 * 1024 * 1024;
const MAX_PERSIST_ENTRIES = 400;
const MAX_MEMORY_BYTES = 64 * 1024 * 1024;
const MAX_MEMORY_ENTRIES = 160;
// Don't persist absurdly large single files (a huge chat original
// still renders, it just isn't kept).
const MAX_ENTRY_BYTES = 16 * 1024 * 1024;

type MemoryEntry = { objectUrl: string; bytes: number; lastUsed: number };
const memory = new Map<string, MemoryEntry>();
let memoryBytes = 0;
const inflight = new Map<string, Promise<string>>();
// Keys whose fetch failed recently: render via signed URL and don't
// hammer the network on every re-render.
const failedAt = new Map<string, number>();
// First signed URL seen per key: when byte fetch fails (e.g. CORS on
// the blob host), keep rendering this URL instead of swapping src to
// each poll's freshly signed URL, which would re-download and
// re-decode the image on every state update.
const fallbackUrl = new Map<string, string>();
const FAILED_RETRY_MS = 60_000;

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

function rememberInMemory(key: string, blob: Blob): string {
  const existing = memory.get(key);
  if (existing) {
    existing.lastUsed = Date.now();
    return existing.objectUrl;
  }
  const objectUrl = URL.createObjectURL(blob);
  memory.set(key, { objectUrl, bytes: blob.size, lastUsed: Date.now() });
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
    memoryBytes -= evicted.bytes;
    URL.revokeObjectURL(evicted.objectUrl);
  }
  return objectUrl;
}

/** Synchronous memory hit for first paint (no placeholder flash). */
export function peekCachedImage(key: string | null | undefined): string | null {
  if (!key) return null;
  const entry = memory.get(key);
  if (!entry) return null;
  entry.lastUsed = Date.now();
  return entry.objectUrl;
}

/**
 * Resolve a renderable src for (stableKey, signedUrl): memory ->
 * Cache Storage -> one network fetch (stored for next time).
 * Always resolves to something renderable; on any failure it
 * resolves to the signed URL itself.
 */
export function resolveCachedImage(
  key: string | null | undefined,
  url: string | null | undefined,
): Promise<string | null> {
  if (!url) return Promise.resolve(null);
  if (!key) return Promise.resolve(url);
  const hit = peekCachedImage(key);
  if (hit) return Promise.resolve(hit);
  const pending = inflight.get(key);
  if (pending) return pending;
  if (!fallbackUrl.has(key)) fallbackUrl.set(key, url);
  const failed = failedAt.get(key);
  if (failed && Date.now() - failed < FAILED_RETRY_MS) {
    return Promise.resolve(fallbackUrl.get(key) ?? url);
  }
  const task = (async (): Promise<string> => {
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
      const res = await fetch(url);
      if (!res.ok) throw new Error(`image fetch ${res.status}`);
      const blob = await res.blob();
      if (blob.size === 0) throw new Error("empty image");
      // Never cache (or render) non-image bytes as an image: an
      // error page served with 200 would poison the key. Throwing
      // lands in the fallback below — the plain signed URL as
      // <img src>, which needs no fetch and displays in-document.
      if (!blob.type.startsWith("image/")) {
        throw new Error(`non-image response ${blob.type || "unknown"}`);
      }
      if (cache && blob.size <= MAX_ENTRY_BYTES) {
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
      }
      failedAt.delete(key);
      return rememberInMemory(key, blob);
    } catch {
      failedAt.set(key, Date.now());
      return fallbackUrl.get(key) ?? url;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, task);
  return task;
}

/**
 * React hook: src for an image identified by its stable blob key.
 * Returns the memory-cached objectURL synchronously when present;
 * otherwise null while the persistent cache / network resolves
 * (callers render their placeholder box meanwhile — layout is
 * already sized, so no shift), then the objectURL. Without a key
 * (optimistic local uploads, bundled assets) the URL passes through.
 */
export function useCachedImageSrc(
  key: string | null | undefined,
  url: string | null | undefined,
): string | null {
  const [src, setSrc] = useState<string | null>(() =>
    key ? peekCachedImage(key) : (url ?? null),
  );
  useEffect(() => {
    if (!url) {
      setSrc(null);
      return;
    }
    if (!key) {
      setSrc(url);
      return;
    }
    const hit = peekCachedImage(key);
    if (hit) {
      setSrc(hit);
      return;
    }
    let cancelled = false;
    setSrc(null);
    void resolveCachedImage(key, url).then((resolved) => {
      if (!cancelled) setSrc(resolved);
    });
    return () => {
      cancelled = true;
    };
  }, [key, url]);
  return src;
}
