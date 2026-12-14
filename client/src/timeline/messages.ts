import type { ApiResponse, api } from "../api";

type Message = ApiResponse<typeof api, "getState">["messages"][number];

export function advanceWindow(previous: Message[], latest: Message[], hasMore: boolean) {
  if (latest.length === 0 || (!hasMore && latest.length < 50)) return [];
  const floor = latest.reduce((min, row) => Math.min(min, row.id), Infinity);
  return previous.filter((row) => row.id < floor);
}

export type LocalMessage = { row: Message; confirmedId?: number };

export function mergeMessages(
  history: Message[],
  latest: Message[],
  local: LocalMessage[],
  senderId?: number,
  previousMax = 0,
) {
  if (!history.length && !local.length) return { rows: latest, keys: new Map<number, number>() };
  // In-flight batch hold (CEO, 2026-12-14 rework): while a batched
  // send is still uploading, its server rows land chunk by chunk.
  // Matching them progressively swapped the strip's cells from the
  // local previews to server rows two at a time and re-sorted the
  // strip on every chunk — the CEO watched images appear, vanish
  // and reorder, and the batch did not read as one send. So server
  // rows belonging to a batch that still has unconfirmed local rows
  // stay OUT of the stream: the local previews hold the whole strip,
  // in send order, until the send settles and every local row gets
  // its confirmed id in one commit — the swap is then atomic, same
  // batch, same order, same keys. A batch whose send died with the
  // page (no local rows survive a reload) is not held: its landed
  // rows show as the batch they are.
  const pendingBatchKeys = new Set(
    local.flatMap(({ row, confirmedId }) =>
      confirmedId == null && row.batchKey != null ? [row.batchKey] : [],
    ),
  );
  const serverRowVisible = (row: Message) =>
    row.batchKey == null || !pendingBatchKeys.has(row.batchKey);
  const known = new Map(
    history.filter(serverRowVisible).map((row) => [row.id, row]),
  );
  for (const row of latest) if (serverRowVisible(row)) known.set(row.id, row);
  const keys = new Map<number, number>();
  const claimed = new Set(local.flatMap(({ confirmedId }) => confirmedId == null ? [] : [confirmedId]));

  for (const { row, confirmedId } of local) {
    // A poll can beat the send response. Consider only newly observed
    // server rows from the same sender and consume each match once.
    // A row of a still-uploading batch never matches progressively —
    // the batch hold above keeps it a local preview until settle.
    const match = confirmedId ?? (row.batchKey != null && pendingBatchKeys.has(row.batchKey)
      ? undefined
      : latest.find((candidate) =>
        candidate.id > previousMax && candidate.senderId === senderId &&
        !claimed.has(candidate.id) && candidate.body === row.body &&
        (candidate.media?.name ?? "") === (row.media?.name ?? ""),
      )?.id);
    if (match == null) known.set(row.id, row);
    else {
      claimed.add(match);
      keys.set(match, row.id);
      if (!known.has(match)) known.set(match, { ...row, id: match });
    }
  }
  const rows = [...known.values()].sort((a, b) =>
    Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
    (a.id < 0 && b.id < 0 ? b.id - a.id : a.id - b.id),
  );
  return { rows, keys };
}
