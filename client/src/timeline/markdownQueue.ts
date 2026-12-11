// Yield between groups of edited bubbles. Parsing, sanitizing and inserting
// a single bubble is synchronous, so a large replacement must span frames.
const pending = new Set<() => void>();
let frame: number | undefined;

function flush() {
  frame = undefined;
  const deadline = performance.now() + 6;
  for (const job of pending) {
    pending.delete(job);
    job();
    if (performance.now() >= deadline) break;
  }
  if (pending.size) frame = requestAnimationFrame(flush);
}

export function scheduleMarkdown(job: () => void) {
  pending.add(job);
  frame ??= requestAnimationFrame(flush);
  return () => {
    pending.delete(job);
    if (!pending.size && frame !== undefined) {
      cancelAnimationFrame(frame);
      frame = undefined;
    }
  };
}
