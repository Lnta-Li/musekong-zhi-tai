import { describe, expect, test } from "bun:test";
import type { ApiResponse, api } from "../../client/src/api";
import { advanceWindow, mergeMessages } from "../../client/src/timeline/messages";
import { firstMatching } from "../../client/src/timeline/viewport";

type Message = ApiResponse<typeof api, "getState">["messages"][number];
function message(id: number, body = String(id), epoch = Math.abs(id)): Message {
  return {
    id, body, kind: "chat", createdAt: new Date(epoch * 1000).toISOString(),
    senderId: 1, assistantNo: null, taskId: null, replyTo: null, media: null,
    batchKey: null,
    mentions: { all: false, ids: [] },
  };
}

describe("timeline message merge", () => {
  test("advances the latest window in one result with no missing row", () => {
    const previous = Array.from({ length: 50 }, (_, i) => message(i + 51));
    const latest = [...previous.slice(1), message(101)];
    const rows = mergeMessages(advanceWindow(previous, latest, true), latest, []).rows;
    expect(rows.map((row) => row.id)).toEqual(Array.from({ length: 51 }, (_, i) => i + 51));
  });
  test("deduplicates overlapping pages and uses refreshed card placement", () => {
    const assignment = { ...message(40), kind: "assignment" as const, taskId: 7 };
    const updated = { ...assignment, createdAt: message(80).createdAt };
    const rows = mergeMessages([message(39), assignment], [message(70), updated], []).rows;
    expect(rows.map((row) => row.id)).toEqual([39, 70, 40]);
    expect(rows.at(-1)).toBe(updated);
  });
  test("keeps local rows through polling, explicit confirmation and handoff", () => {
    const local = message(-1, "test", 60);
    const confirmed = message(61, local.body);
    const initial = [message(50, local.body)];
    expect(mergeMessages([], initial, [{ row: local }], 1, 50).rows).toEqual([...initial, local]);
    const pollFirst = mergeMessages([], [...initial, confirmed], [{ row: local }], 1, 50);
    expect(pollFirst.rows).toEqual([...initial, confirmed]);
    expect(pollFirst.keys.get(61)).toBe(-1);
    const replyFirst = mergeMessages([], initial, [{ row: local, confirmedId: 61 }], 1, 50);
    expect(replyFirst.rows.map((row) => row.id)).toEqual([50, 61]);
    expect(replyFirst.keys.get(61)).toBe(-1);
  });
  test("holds an in-flight batch on its local previews until the whole batch confirms at once", () => {
    const image = (id: number, name: string, batchKey: string | null): Message => ({
      ...message(id, "", 60),
      batchKey,
      media: { kind: "image", name, mime: "image/png", url: `blob:synthetic-${id}` },
    });
    const key = "b-test";
    const local = [
      { row: image(-1, "a.png", key) },
      { row: image(-2, "b.png", key) },
      { row: image(-3, "c.png", key) },
      { row: image(-4, "d.png", key) },
    ];
    // First chunk landed (two server rows): the strip must stay the
    // four local previews — no progressive swap, no server rows of
    // the batch in the stream, no duplicates.
    const midFlight = mergeMessages([], [image(61, "a.png", key), image(62, "b.png", key)], local, 1, 50);
    expect(midFlight.rows.map((row) => row.id)).toEqual([-1, -2, -3, -4]);
    expect(midFlight.keys.size).toBe(0);
    // Whole batch landed: still held while no confirmed ids are set
    // (the send response has not settled yet).
    const landed = [image(61, "a.png", key), image(62, "b.png", key), image(63, "c.png", key), image(64, "d.png", key)];
    const held = mergeMessages([], landed, local, 1, 50);
    expect(held.rows.map((row) => row.id)).toEqual([-1, -2, -3, -4]);
    // Settle: every local row gets its confirmed id in one commit —
    // the server rows take over under the temp rows' keys, in order.
    const settled = mergeMessages([], landed, [
      { row: local[0]!.row, confirmedId: 61 },
      { row: local[1]!.row, confirmedId: 62 },
      { row: local[2]!.row, confirmedId: 63 },
      { row: local[3]!.row, confirmedId: 64 },
    ], 1, 50);
    expect(settled.rows.map((row) => row.id)).toEqual([61, 62, 63, 64]);
    expect([...settled.keys]).toEqual([[61, -1], [62, -2], [63, -3], [64, -4]]);
    // A batch with no local rows (the page reloaded mid-send) is not
    // held: its landed rows show as the batch they are.
    const orphaned = mergeMessages([], landed.slice(0, 2), [], 1, 50);
    expect(orphaned.rows.map((row) => row.id)).toEqual([61, 62]);
    // An unrelated sender's rows are never held by someone else's
    // batch: a server row without the pending key stays visible.
    const mixed = mergeMessages([], [image(61, "a.png", key), message(70, "别人的消息")], local, 1, 50);
    expect(mixed.rows.map((row) => row.id)).toEqual([-1, -2, -3, -4, 70]);
  });
  test("keeps attachment order at equal timestamps and matches duplicate filenames once each", () => {
    const attachment = (id: number): Message => ({
      ...message(id, "", 60),
      media: { kind: "image", name: "same.png", mime: "image/png", url: `blob:synthetic-${id}` },
    });
    const local = [{ row: attachment(-1) }, { row: attachment(-2) }];
    expect(mergeMessages([], [], local).rows.map((row) => row.id)).toEqual([-1, -2]);
    const result = mergeMessages([], [attachment(61), attachment(62)], local, 1, 50);
    expect([...result.keys]).toEqual([[61, -1], [62, -2]]);
  });
});

test("below-fold lookup uses a logarithmic number of row measurements", () => {
  let measurements = 0;
  const count = 1024;
  const firstBelow = firstMatching(count, (index) => {
    measurements++;
    return index >= 814;
  });
  expect(count - firstBelow).toBe(210);
  expect(measurements).toBeLessThanOrEqual(11);
  expect(firstMatching(count, () => false)).toBe(count);
});
