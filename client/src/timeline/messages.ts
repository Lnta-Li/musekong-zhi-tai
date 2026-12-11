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
  const known = new Map(history.map((row) => [row.id, row]));
  for (const row of latest) known.set(row.id, row);
  const keys = new Map<number, number>();
  const claimed = new Set(local.flatMap(({ confirmedId }) => confirmedId == null ? [] : [confirmedId]));

  for (const { row, confirmedId } of local) {
    // A poll can beat the send response. Consider only newly observed
    // server rows from the same sender and consume each match once.
    const match = confirmedId ?? latest.find((candidate) =>
      candidate.id > previousMax && candidate.senderId === senderId &&
      !claimed.has(candidate.id) && candidate.body === row.body &&
      (candidate.media?.name ?? "") === (row.media?.name ?? ""),
    )?.id;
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
