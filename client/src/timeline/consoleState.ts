import { replaceEqualDeep } from "@tanstack/react-query";
import { api, type ApiResponse } from "../api";
import { isDiagEnabled, recordDiagFetch, recordDiagStamp } from "../diagnostics";

type State = ApiResponse<typeof api, "getState">;

/* ---------------- signed-URL stabilization ----------------
 *
 * Every getState re-signs blob URLs, so the same avatar / cover /
 * chat image arrives with a different URL string on every snapshot.
 * That one string defeated structural sharing for the whole row:
 * the message/member object changed identity, the row memo compared
 * props, and all ~50 visible rows re-rendered on every member
 * update (measured: 2 full row passes per change, 0.2.1211-6).
 *
 * The blob KEY is the stable identity (the image byte cache already
 * keys on it). When the key is unchanged we keep the previous URL
 * string, so replaceEqualDeep reuses the previous objects and
 * unchanged rows render zero times. A kept URL is rotated for the
 * fresh signature once it is 25 minutes old, so a long-lived page
 * never holds a signature long enough to expire under it; rotation
 * costs one re-render pass per 25 minutes, not one per change. A
 * changed key (new avatar/cover/media) always takes the new URL.
 */
const URL_ROTATE_MS = 25 * 60_000;
const urlFirstSeenAt = new Map<string, number>();

function stabilizeUrl(
  key: string | null | undefined,
  previousUrl: string | null | undefined,
  nextUrl: string | null,
  now: number,
): string | null {
  if (!key || !nextUrl) return nextUrl;
  if (previousUrl && previousUrl !== nextUrl) {
    const seenAt = urlFirstSeenAt.get(key);
    if (seenAt != null && now - seenAt < URL_ROTATE_MS) return previousUrl;
    urlFirstSeenAt.set(key, now);
    return nextUrl;
  }
  if (!urlFirstSeenAt.has(key)) urlFirstSeenAt.set(key, now);
  return nextUrl;
}

function recordSnapshotUrls(state: State, now: number) {
  if (urlFirstSeenAt.size > 600) urlFirstSeenAt.clear();
  for (const row of state.messages) {
    if (row.media?.blobKey && row.media.url) {
      urlFirstSeenAt.set(row.media.blobKey, now);
    }
    if (row.media?.thumbBlobKey && row.media.thumbUrl) {
      urlFirstSeenAt.set(row.media.thumbBlobKey, now);
    }
  }
  for (const member of state.members) {
    if (member.avatarBlobKey && member.avatarUrl) {
      urlFirstSeenAt.set(member.avatarBlobKey, now);
    }
    if (member.coverBlobKey && member.coverUrl) {
      urlFirstSeenAt.set(member.coverBlobKey, now);
    }
  }
  if (state.assistantAvatarBlobKey && state.assistantAvatarUrl) {
    urlFirstSeenAt.set(state.assistantAvatarBlobKey, now);
  }
}

// The latest window slides and task cards can move. Compare by ID so a
// positional change does not invalidate every surviving message's row props.
export function shareConsoleState(previous: State | undefined, next: State): State {
  const now = Date.now();
  if (!previous) {
    recordSnapshotUrls(next, now);
    return next;
  }
  const previousMessageById = new Map(previous.messages.map((row) => [row.id, row]));
  const messages = next.messages.map((row) => {
    const prev = previousMessageById.get(row.id);
    const media = row.media && prev?.media && row.media.blobKey === prev.media.blobKey
      ? {
          ...row.media,
          url: stabilizeUrl(row.media.blobKey, prev.media.url, row.media.url, now) ?? "",
          // Bubble thumbnail (task 162): same stabilization, keyed by
          // its own blob key, so a re-signed thumbUrl alone never
          // re-renders the row either.
          ...(row.media.thumbBlobKey
            ? {
                thumbUrl:
                  stabilizeUrl(
                    row.media.thumbBlobKey,
                    prev.media.thumbBlobKey === row.media.thumbBlobKey
                      ? prev.media.thumbUrl
                      : null,
                    row.media.thumbUrl ?? null,
                    now,
                  ) ?? "",
              }
            : {}),
        }
      : row.media;
    return replaceEqualDeep(prev, media === row.media ? row : { ...row, media });
  });
  const previousMemberById = new Map(previous.members.map((member) => [member.id, member]));
  const members = next.members.map((member) => {
    const prev = previousMemberById.get(member.id);
    if (!prev) return member;
    const avatarUrl = member.avatarBlobKey === prev.avatarBlobKey
      ? stabilizeUrl(member.avatarBlobKey, prev.avatarUrl, member.avatarUrl, now)
      : member.avatarUrl;
    const coverUrl = member.coverBlobKey === prev.coverBlobKey
      ? stabilizeUrl(member.coverBlobKey, prev.coverUrl, member.coverUrl, now)
      : member.coverUrl;
    return avatarUrl === member.avatarUrl && coverUrl === member.coverUrl
      ? member
      : { ...member, avatarUrl, coverUrl };
  });
  const assistantAvatarUrl = next.assistantAvatarBlobKey === previous.assistantAvatarBlobKey
    ? stabilizeUrl(
        next.assistantAvatarBlobKey,
        previous.assistantAvatarUrl,
        next.assistantAvatarUrl,
        now,
      )
    : next.assistantAvatarUrl;
  const unchanged = messages.length === previous.messages.length &&
    messages.every((row, index) => row === previous.messages[index]);
  const shared = replaceEqualDeep(previous, {
    ...next,
    messages: previous.messages,
    members,
    assistantAvatarUrl,
  });
  return unchanged ? shared : { ...shared, messages };
}

/* ---------------- single-flight state fetching ----------------
 *
 * One server change used to fetch getState twice: the host bridge
 * invalidates every query the moment an action writes, and the 1.5s
 * change-stamp poll then noticed the same change and invalidated
 * again. Six members replying in sequence meant 24 full snapshots
 * and 24 whole-timeline render passes.
 *
 * The snapshot now carries the change stamp it was read at
 * (State.changeStamp). Three mechanisms collapse the triggers:
 *
 * 1. The stamp poll compares against the applied snapshot's stamp
 *    (App.tsx): a change the bridge already delivered is not
 *    refetched when the poll sees it.
 * 2. This fetcher is single-flight with a coalescing window:
 *    invalidations during a fetch join it instead of queueing a
 *    second RPC behind it (the old code waited for the in-flight
 *    RPC, then always ran another), and invalidations landing
 *    within the window after a fetch starts share one trailing
 *    fetch at the window's end (≤250ms added latency).
 * 3. A trailing fetch is skipped only when the stamp proves the
 *    snapshot current: the latest observed stamp equals the
 *    snapshot's stamp AND that stamp value was first observed
 *    after the last invalidation call. A stamp that merely stayed
 *    the same proves nothing about stamp-invisible changes
 *    (settings, member edits), so those still fetch.
 *
 * If a newer stamp was observed while a fetch was in flight and the
 * snapshot predates it, exactly one trailing fetch runs.
 */
/** Stamp components are monotonic counters/timestamps; compare numerically. */
function isNewerStamp(a: string, b: string): boolean {
  const left = a.split(":");
  const right = b.split(":");
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = Number(left[i] ?? 0) - Number(right[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

export type ConsoleStateFetcher = {
  fetchState: (signal?: AbortSignal) => Promise<State>;
  fetchStamp: () => Promise<{ stamp: string }>;
  noteChangeStamp: (stamp: string) => void;
};

export function createConsoleStateFetcher(deps: {
  fetchState: () => Promise<State>;
  fetchStamp: () => Promise<{ stamp: string }>;
  now?: () => number;
  coalesceMs?: number;
}): ConsoleStateFetcher {
  const now = deps.now ?? (() => performance.now());
  const coalesceMs = deps.coalesceMs ?? 250;
  let inFlight: Promise<State> | null = null;
  let stampInFlight: Promise<{ stamp: string }> | null = null;
  let snapshot: State | null = null;
  let lastStartAt = -Infinity;
  let lastCallAt = -Infinity;
  let knownStamp: string | null = null;
  let knownStampAt = -Infinity;
  let knownStampChangedAt = -Infinity;
  let scheduled: Promise<State> | null = null;

  const noteChangeStamp = (stamp: string) => {
    const at = now();
    if (stamp !== knownStamp) knownStampChangedAt = at;
    knownStamp = stamp;
    knownStampAt = at;
  };

  const stampProvesCurrent = (snap: State) =>
    knownStamp != null &&
    snap.changeStamp === knownStamp &&
    knownStampChangedAt >= lastCallAt;

  async function cycle(iteration: number): Promise<State> {
    const fetchStartAt = now();
    lastStartAt = fetchStartAt;
    const callAtStart = lastCallAt;
    const snap = await deps.fetchState();
    snapshot = snap;
    const callsDuringFetch = lastCallAt > callAtStart;
    // Only a stamp NEWER than the snapshot's proves a missed
    // change. An older stamp observed mid-fetch is just a poll
    // that started before the write and resolved late; treating
    // it as "ahead" reintroduced the duplicate fetch (measured
    // in the perf fixture: 1 of 12 multi-member steps doubled).
    const stampAheadOfSnapshot =
      knownStamp != null &&
      snap.changeStamp != null &&
      isNewerStamp(knownStamp, snap.changeStamp) &&
      knownStampAt >= fetchStartAt;
    if (
      (callsDuringFetch || stampAheadOfSnapshot) &&
      !stampProvesCurrent(snap) &&
      iteration < 3
    ) {
      // Wait out the coalescing window, then for a short quiet
      // period after the last invalidation (capped, so a continuous
      // burst still refreshes within ~300ms of the fetch ending):
      // twelve invalidations 35ms apart collapse into this one
      // trailing fetch instead of one per window.
      const quietMs = Math.min(100, coalesceMs);
      const waitStartedAt = now();
      while (true) {
        const windowRemaining = lastStartAt + coalesceMs - now();
        const quietRemaining = lastCallAt + quietMs - now();
        const waitMs = Math.max(windowRemaining, quietRemaining);
        if (waitMs <= 0 || now() - waitStartedAt >= 300) break;
        await new Promise<void>((resolve) =>
          setTimeout(resolve, Math.min(waitMs, 300 - (now() - waitStartedAt))),
        );
        // A stamp observed during the wait may now prove this
        // snapshot current after all.
        if (stampProvesCurrent(snap)) return snap;
      }
      if (stampProvesCurrent(snap)) return snap;
      return cycle(iteration + 1);
    }
    return snap;
  }

  function startCycle(): Promise<State> {
    const promise = cycle(0).finally(() => {
      if (inFlight === promise) inFlight = null;
    });
    inFlight = promise;
    return promise;
  }

  const fetchState = (_signal?: AbortSignal): Promise<State> => {
    // The abort signal is deliberately not honoured: React Query
    // cancels the previous queryFn when a bridge invalidation lands
    // mid-fetch and immediately starts a new one, and both callers
    // must share the single RPC. Cancelling the shared request
    // would just force the second full fetch this module exists
    // to eliminate.
    lastCallAt = now();
    if (inFlight) return inFlight;
    if (snapshot && now() - lastStartAt < coalesceMs) {
      if (stampProvesCurrent(snapshot)) return Promise.resolve(snapshot);
      if (!scheduled) {
        const waitMs = lastStartAt + coalesceMs - now();
        scheduled = new Promise<State>((resolve, reject) => {
          setTimeout(() => {
            scheduled = null;
            if (snapshot && stampProvesCurrent(snapshot)) {
              resolve(snapshot);
            } else if (inFlight) {
              inFlight.then(resolve, reject);
            } else {
              startCycle().then(resolve, reject);
            }
          }, Math.max(0, waitMs));
        });
      }
      return scheduled;
    }
    return startCycle();
  };

  const fetchStamp = (): Promise<{ stamp: string }> => {
    if (stampInFlight) return stampInFlight;
    const promise = deps
      .fetchStamp()
      .then((result) => {
        noteChangeStamp(result.stamp);
        return result;
      })
      .finally(() => {
        if (stampInFlight === promise) stampInFlight = null;
      });
    stampInFlight = promise;
    return promise;
  };

  return { fetchState, fetchStamp, noteChangeStamp };
}

const defaultFetcher = createConsoleStateFetcher({
  // 诊断埋点（任务 166）：只计次与耗时；载荷估算仅诊断开启时做，
  // 关闭时不付 JSON.stringify 的主线程成本。
  fetchState: async () => {
    const startedAt = performance.now();
    const snapshot = await api.getState({ compact: true });
    let bytes: number | null = null;
    if (isDiagEnabled()) {
      try {
        bytes = JSON.stringify(snapshot).length;
      } catch {
        bytes = null;
      }
    }
    recordDiagFetch(performance.now() - startedAt, bytes);
    return snapshot;
  },
  fetchStamp: async () => {
    // 戳询问往返耗时埋点：请求前后 performance.now() 打点，耗时
    // 喂给诊断统计（最近/平均/p95/最长），供定轮询间隔下限。
    const startedAt = performance.now();
    const result = await api.getChangeStamp({});
    recordDiagStamp(result.stamp, performance.now() - startedAt);
    return result;
  },
});

export function fetchConsoleState(signal: AbortSignal): Promise<State> {
  return defaultFetcher.fetchState(signal);
}

export function fetchChangeStamp(): Promise<{ stamp: string }> {
  return defaultFetcher.fetchStamp();
}

export function noteChangeStamp(stamp: string): void {
  defaultFetcher.noteChangeStamp(stamp);
}
