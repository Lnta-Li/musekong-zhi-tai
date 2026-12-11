export type ViewportMode = "following" | "reading" | "jumping";

export function firstMatching(count: number, matches: (index: number) => boolean): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (matches(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}

type Anchor = { key: string; offset: number };
const scrollKeys = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);

export class TimelineViewport {
  private element: HTMLDivElement | null = null;
  private content: HTMLElement | null = null;
  private rows: HTMLElement[] = [];
  private byKey = new Map<string, HTMLElement>();
  private anchors: Anchor[] = [];
  private orderByKey = new Map<string, string | undefined>();
  private positionedAt = 0;
  private expectedScroll: number | null = null;
  private generation = 0;
  private observer: ResizeObserver | null = null;
  mode: ViewportMode = "following";

  get revision() { return this.generation; }

  attach(element: HTMLDivElement, onGesture: () => void, onGeometry: () => void) {
    this.element = element;
    this.content = element.querySelector("[data-message-scroll-content]");
    const gesture = (event: Event) => {
      this.generation++;
      const controlPress = (event.type === "pointerdown" || event.type === "touchstart") &&
        event.target instanceof Element && event.target.closest("button, a");
      const towardLatest = event instanceof WheelEvent && event.deltaY > 0 && this.gap <= 2;
      if (towardLatest) this.mode = "following";
      else if (this.mode !== "following" || !controlPress) this.mode = "reading";
      this.expectedScroll = null;
      this.capture();
      onGesture();
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !scrollKeys.has(event.key) ||
          (event.target instanceof Element && event.target.closest("input, textarea, select, button, [contenteditable]"))) return;
      gesture(event);
    };
    const touchmove = (event: TouchEvent) => {
      if (this.mode !== "reading") gesture(event);
    };
    element.addEventListener("wheel", gesture, { passive: true });
    element.addEventListener("touchstart", gesture, { passive: true });
    element.addEventListener("touchmove", touchmove, { passive: true });
    element.addEventListener("pointerdown", gesture);
    element.addEventListener("keydown", keydown);
    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(() => {
        this.reconcile();
        onGeometry();
      });
      this.observer.observe(element);
      if (this.content) this.observer.observe(this.content);
    }
    this.commit();
    return () => {
      element.removeEventListener("wheel", gesture);
      element.removeEventListener("touchstart", gesture);
      element.removeEventListener("touchmove", touchmove);
      element.removeEventListener("pointerdown", gesture);
      element.removeEventListener("keydown", keydown);
      this.observer?.disconnect();
      this.observer = null;
      this.element = null;
      this.content = null;
      this.rows = [];
      this.byKey.clear();
      this.orderByKey.clear();
      this.anchors = [];
      this.expectedScroll = null;
    };
  }

  commit() {
    if (!this.content) return;
    const rows = Array.from(this.content.children).filter(
      (row): row is HTMLElement => row instanceof HTMLElement && row.dataset.rowId != null,
    );
    if (rows.some((row, index) => row !== this.rows[index]) || rows.length !== this.rows.length) {
      const next = new Set(rows);
      for (const row of this.rows) if (!next.has(row)) this.observer?.unobserve(row);
      const previous = new Set(this.rows);
      for (const row of rows) if (!previous.has(row)) this.observer?.observe(row);
      this.rows = rows;
      this.byKey = new Map(rows.map((row) => [row.dataset.rowId!, row]));
    }
    const nextOrder = new Map(rows.map((row) => [row.dataset.rowId!, row.dataset.messageOrder]));
    this.anchors = this.anchors.filter(({ key }) =>
      this.orderByKey.get(key) === nextOrder.get(key),
    );
    this.orderByKey = nextOrder;
    this.reconcile();
  }

  get gap() {
    const el = this.element;
    return el ? Math.max(0, el.scrollHeight - el.clientHeight - el.scrollTop) : 0;
  }

  onScroll() {
    const el = this.element;
    if (!el) return;
    const expected = this.expectedScroll;
    this.expectedScroll = null;
    if (expected != null && Math.abs(el.scrollTop - expected) < 1) return;
    if (Math.abs(el.scrollTop - this.positionedAt) < 1) return;
    const max = Math.max(0, el.scrollHeight - el.clientHeight);
    if (this.positionedAt > max && Math.abs(el.scrollTop - max) < 1) return;
    if (this.mode === "jumping") ++this.generation;
    this.mode = this.gap <= 2 ? "following" : "reading";
    this.capture();
  }

  beginJump() {
    this.mode = "jumping";
    this.capture();
    return ++this.generation;
  }

  finishJump(revision: number, target?: HTMLElement) {
    if (revision !== this.generation) return false;
    this.onScroll();
    if (revision !== this.generation || this.mode !== "jumping") return false;
    const el = this.element;
    this.mode = "reading";
    if (el && target && el.contains(target)) {
      const rect = target.getBoundingClientRect();
      this.write(el.scrollTop + rect.top - this.viewportTop() - (el.clientHeight - rect.height) / 2);
    }
    this.capture();
    return Boolean(el && target && el.contains(target));
  }

  latest() {
    ++this.generation;
    this.mode = "following";
    this.capture();
    this.reconcile();
  }

  belowFoldCount() {
    if (!this.element) return 0;
    const bottom = this.viewportTop() + this.element.clientHeight;
    return this.rows.length - firstMatching(this.rows.length,
      (index) => this.rows[index]!.getBoundingClientRect().top >= bottom);
  }

  private viewportTop() {
    return this.element!.getBoundingClientRect().top + this.element!.clientTop;
  }

  private capture() {
    if (!this.element) return;
    this.positionedAt = this.element.scrollTop;
    this.anchors = [];
    if (this.mode === "following") return;
    const top = this.viewportTop();
    const first = firstMatching(this.rows.length,
      (index) => this.rows[index]!.getBoundingClientRect().bottom > top);
    for (const row of this.rows.slice(first, first + 6)) {
      this.anchors.push({ key: row.dataset.rowId!, offset: row.getBoundingClientRect().top - top });
    }
  }

  private reconcile() {
    const el = this.element;
    if (!el) return;
    // Native movement can land before its scroll event. Carry that delta
    // into the adjustment. Exclude clamping after content shrinks.
    const max = Math.max(0, el.scrollHeight - el.clientHeight);
    const nativeDelta = el.scrollTop - Math.min(this.positionedAt, max);
    if (Math.abs(nativeDelta) >= 1) {
      if (this.mode === "jumping") ++this.generation;
      this.mode = this.gap <= 2 ? "following" : "reading";
    }
    if (this.mode === "following") {
      this.write(max);
      this.capture();
      return;
    }
    const saved = this.anchors.find(({ key }) => this.byKey.has(key));
    if (!saved) {
      this.capture();
      return;
    }
    const row = this.byKey.get(saved.key)!;
    const delta = row.getBoundingClientRect().top - this.viewportTop() - saved.offset;
    const target = el.scrollTop + delta + nativeDelta;
    this.write(target);
    // Keep the original fractional offset across repeated size changes.
    // Rebase only after native movement or when anchoring hits an edge.
    if (Math.abs(nativeDelta) >= 1 || target < -0.5 || target > max + 0.5) this.capture();
    else this.positionedAt = el.scrollTop;
  }

  private write(top: number) {
    const el = this.element;
    if (!el) return;
    const clamped = Math.max(0, Math.min(top, el.scrollHeight - el.clientHeight));
    if (Math.abs(el.scrollTop - clamped) < 0.5) return;
    el.scrollTop = clamped;
    this.expectedScroll = el.scrollTop;
  }
}
