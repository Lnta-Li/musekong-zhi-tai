import { describe, expect, test } from "bun:test";
import type { ApiResponse, api } from "../../client/src/api";
import { advanceWindow, mergeMessages } from "../../client/src/timeline/messages";
import { firstMatching } from "../../client/src/timeline/viewport";

type Message = ApiResponse<typeof api, "getState">["messages"][number];
function message(id: number, body = String(id), epoch = Math.abs(id)): Message {
  return {
    id, body, kind: "chat", createdAt: new Date(epoch * 1000).toISOString(),
    senderId: 1, assistantNo: null, taskId: null, replyTo: null, media: null,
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
