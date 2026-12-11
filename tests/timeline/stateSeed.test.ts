import { describe, expect, test } from "bun:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";

// Regression: host SDK deletes inactive+invalidated queries on
// mutation success. With enabled:pageActive, backgrounding during a
// send deleted ["state"] and foreground rebuilt it into the
// "正在进入群聊…" screen. Fix: never disable, plus lastKnown seed
// via initialData+placeholderData closure.
describe("state seed survives eviction/reset", () => {
  const seed = { members: [], messages: [], tasks: [] };

  test("evicted query rebuilt with seed is not pending", async () => {
    const qc = new QueryClient();
    let lastKnown: typeof seed | undefined;
    const opts = () => ({
      queryKey: ["state"],
      queryFn: () => new Promise<typeof seed>(() => {}),
      initialData: () => lastKnown,
      placeholderData: () => lastKnown,
      gcTime: Infinity,
    });
    const o1 = new QueryObserver(qc, {
      queryKey: ["state"],
      queryFn: async () => seed,
    });
    const unsub = o1.subscribe(() => {});
    await new Promise((r) => setTimeout(r, 20));
    lastKnown = o1.getCurrentResult().data as typeof seed;
    expect(lastKnown).toBe(seed);
    // Simulate SDK eviction + remount
    qc.removeQueries({ queryKey: ["state"] });
    unsub();
    const o2 = new QueryObserver(qc, opts());
    const unsub2 = o2.subscribe(() => {});
    const res = o2.getCurrentResult();
    expect(res.isPending).toBe(false);
    expect(res.data).toBe(seed);
    unsub2();
  });

  test("reset with placeholder seed is not pending", async () => {
    const qc = new QueryClient();
    const o = new QueryObserver(qc, {
      queryKey: ["state"],
      queryFn: () => new Promise<typeof seed>(() => {}),
      placeholderData: () => seed,
    });
    const unsub = o.subscribe(() => {});
    void qc.resetQueries({ queryKey: ["state"] });
    const res = o.getCurrentResult();
    expect(res.isPending).toBe(false);
    expect(res.data).toBe(seed);
    unsub();
  });

  test("no seed at all is pending (first open)", () => {
    const qc = new QueryClient();
    const o = new QueryObserver(qc, {
      queryKey: ["state"],
      queryFn: () => new Promise<typeof seed>(() => {}),
      placeholderData: () => undefined,
    });
    const unsub = o.subscribe(() => {});
    expect(o.getCurrentResult().isPending).toBe(true);
    unsub();
  });
});
