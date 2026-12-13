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

// The row entrances (MessageRowShell / TypingIndicator / StageBar)
// open their height on cubic-bezier(0.32, 0.72, 0.24, 1) over
// 300–520ms. The bottom follow uses the same curve and duration
// formula, evaluated per animation frame (see pinBottom).
function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const sampleX = (t: number) =>
    3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const sampleY = (t: number) =>
    3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  const sampleDX = (t: number) =>
    3 * (1 - t) * (1 - t) * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t * t * (1 - x2);
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const error = sampleX(t) - x;
      if (Math.abs(error) < 1e-6) return sampleY(t);
      const slope = sampleDX(t);
      if (Math.abs(slope) < 1e-6) break;
      t -= error / slope;
    }
    let low = 0;
    let high = 1;
    t = x;
    while (high - low > 1e-6) {
      if (sampleX(t) < x) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return sampleY(t);
  };
}
const followEase = cubicBezier(0.32, 0.72, 0.24, 1);
// Same duration formula as the row entrances: 260 + delta * 0.35,
// clamped to 300–520ms.
function followDuration(delta: number) {
  return Math.round(Math.min(520, Math.max(300, 260 + delta * 0.35)));
}
function reducedMotionPreferred() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export class TimelineViewport {
  private element: HTMLDivElement | null = null;
  private content: HTMLElement | null = null;
  private rows: HTMLElement[] = [];
  private byKey = new Map<string, HTMLElement>();
  private anchors: Anchor[] = [];
  private orderByKey = new Map<string, string | undefined>();
  private positionedAt = 0;
  private lastMax = 0;
  private expectedScroll: number | null = null;
  private generation = 0;
  private observer: ResizeObserver | null = null;
  // Smooth bottom follow (task 171 supplement): while a tail row
  // (own message, typing, stage bar) opens its entrance height,
  // the follow pin interpolates scrollTop toward the moving bottom
  // on requestAnimationFrame instead of writing the final max the
  // moment a resize is observed — on the phone WebView the resize
  // notifications arrive in coarse steps, so the per-step write(max)
  // read as an instant teleport even though every row animated.
  private glideRaf = 0;
  private glideFrom = 0;
  private glideStart = 0;
  private glideDuration = 0;
  private glideGeneration = 0;
  // performance.now() stamp of when the glide paused for a fresh
  // away gesture (see pinBottom); 0 = not paused.
  private glidePausedAt = 0;
  // Set by latest()/attach so the next pin lands instantly (an
  // explicit jump and the first paint are not entrances).
  private snapNextPin = false;
  // Bottom-pinning rule (task 171, CEO 2026-12-13): once the stream
  // sits at the very bottom it stays there through ANY geometry
  // change — stage bar appearing/updating/expanding/collapsing, new
  // messages, typing, image/card height changes, composer and
  // window resizes — until the reader deliberately scrolls away.
  // So following mode is only left on an actual upward scroll
  // movement preceded by an away gesture (wheel up, touch drag
  // toward older messages, scrollbar drag up, scroll-up keys):
  // a tap, a press on a control, a programmatic pin's own scroll
  // event, a browser clamp after content shrinks, or a resize
  // notification landing before its scroll event must never read
  // as the reader leaving. awayGestureAt stamps the last gesture
  // that could move the stream away from the bottom.
  private awayGestureAt = 0;
  private touchY: number | null = null;
  private pointerY: number | null = null;
  // Leftover-momentum guard (task 176, CEO 2026-12-13): flicking
  // toward older messages leaves the native scroller coasting
  // upward with no finger on it. Tapping the new-message pill
  // (outside the scroller, so the tap itself never brakes the
  // coast) called latest(), which wrote the bottom — but a
  // programmatic scrollTop write does not cancel native momentum,
  // so the coast kept subtracting from the new position while the
  // follow pin kept pulling back to the bottom: the stream
  // twitched up and down until the momentum decayed. latest()
  // now brakes the coast at the source (overflow toggle, see
  // there) and arms this guard as a fallback for WebViews where
  // the brake does not take: while it is active, upward native
  // movement is read as leftover momentum, not the reader
  // leaving — the pin snaps straight back to the bottom instead
  // of gliding (the glide's slow ease against fast momentum steps
  // was half the twitch), and wheel-up events (trackpad momentum
  // keeps firing them after the click) do not arm away detection.
  // Each upward step extends the guard a little (momentum still
  // alive), capped so it can never fight the reader for long; a
  // deliberate new grab — touchstart, pointerdown, scroll keys —
  // clears it at once, since those are unambiguous intent and a
  // touch on the scroller brakes native momentum by itself.
  private momentumGuardUntil = 0;
  private momentumGuardCap = 0;
  // Pending overflow restore from latest()'s momentum brake.
  private momentumBrakeRestore: (() => void) | null = null;
  mode: ViewportMode = "following";

  get revision() { return this.generation; }

  attach(element: HTMLDivElement, onGesture: () => void, onGeometry: () => void) {
    this.element = element;
    this.content = element.querySelector("[data-message-scroll-content]");
    // A gesture alone never leaves the bottom (see awayGestureAt):
    // it only arms the away detection and, while reading, rebases
    // the anchors before native movement lands. The mode flips in
    // onScroll/reconcile once the stream has actually moved up.
    // A gesture during a quote jump still cancels the jump.
    // pinCapture=false (wheel) skips the at-bottom anchor capture:
    // a wheel delta can already be applied to scrollTop by the
    // time the event reaches the handler (compositor-first
    // scrolling delivers the event after the scroll), so capturing
    // there would record the POST-scroll position as the pinned
    // one — positionedAt would equal the moved scrollTop, the
    // away checks in onScroll/reconcile could never fire, and the
    // follow pin would glide the reader straight back to the
    // bottom. Arming only is enough: the flip's own capture()
    // records the anchors at the reading position it lands on.
    // Touch/pointer/key gestures fire before any movement, so
    // their capture still records the true bottom position.
    const gesture = (away: boolean, pinCapture = true) => {
      this.generation++;
      if (away) this.awayGestureAt = Date.now();
      else this.awayGestureAt = 0;
      if (this.mode === "jumping") {
        this.cancelGlide();
        this.mode = "reading";
        this.capture();
      } else if (this.mode === "reading") {
        this.capture();
      } else if (away && pinCapture) {
        // Following, possibly about to leave: record anchors at the
        // bottom position so reconcile can hold the reading spot if
        // content also changes while the reader scrolls away.
        this.capture(true);
      }
      onGesture();
    };
    const wheel = (event: WheelEvent) => {
      // deltaY <= 0 covers wheel/trackpad up (and the synthetic
      // zero-delta takeover in tests); wheel down at the bottom is
      // toward the latest message and keeps following. During the
      // leftover-momentum guard a wheel-up is the trackpad coast
      // still firing after the pill tap, not a fresh decision to
      // leave — do not arm away detection for it (task 176).
      gesture(event.deltaY <= 0 && !this.momentumGuardActive(), false);
      if (event.deltaY > 0 && this.gap <= 2 && this.mode !== "jumping") {
        this.mode = "following";
      }
    };
    const touchstart = (event: TouchEvent) => {
      // A finger landing on the scroller is a deliberate grab (and
      // brakes native momentum by itself): the leftover-momentum
      // guard from a pill tap ends here (task 176).
      this.momentumGuardUntil = 0;
      this.touchY = event.touches[0]?.clientY ?? null;
      // Direction unknown yet: a plain tap must neither cancel a
      // glide nor leave the bottom. touchmove arms away detection
      // once the drag direction is known.
      this.awayGestureAt = 0;
      this.generation++;
      if (this.mode === "jumping") {
        this.cancelGlide();
        this.mode = "reading";
        this.capture();
      } else if (this.mode === "reading") {
        this.capture();
      } else {
        this.capture(true);
      }
      onGesture();
    };
    const touchmove = (event: TouchEvent) => {
      const y = event.touches[0]?.clientY;
      if (y == null || this.touchY == null) return;
      // Finger dragging down pulls older messages into view (away
      // from the bottom); finger up heads back to the latest.
      if (y > this.touchY + 1) this.awayGestureAt = Date.now();
      else if (y < this.touchY - 1) this.awayGestureAt = 0;
      this.touchY = y;
    };
    const pointerdown = (event: PointerEvent) => {
      this.momentumGuardUntil = 0;
      this.pointerY = event.clientY;
      // A press alone (tap, stage-bar toggle, long-press menu) is
      // not scrolling away; only a drag that actually moves the
      // stream up is (scrollbar drag, selection auto-scroll), and
      // pointermove arms away detection once direction is known.
      this.awayGestureAt = 0;
      this.generation++;
      if (this.mode === "jumping") {
        this.cancelGlide();
        this.mode = "reading";
        this.capture();
      } else if (this.mode === "reading") {
        this.capture();
      } else {
        this.capture(true);
      }
      onGesture();
    };
    const pointermove = (event: PointerEvent) => {
      if (this.pointerY == null || event.buttons === 0) return;
      // Scrollbar thumb dragged up heads to older messages; dragged
      // down heads to the latest. Content drags that never scroll
      // the stream cannot unpin on their own — onScroll also
      // requires actual upward movement.
      if (event.clientY < this.pointerY - 1) this.awayGestureAt = Date.now();
      else if (event.clientY > this.pointerY + 1) this.awayGestureAt = 0;
      this.pointerY = event.clientY;
    };
    const pointerend = () => {
      this.pointerY = null;
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !scrollKeys.has(event.key) ||
          (event.target instanceof Element && event.target.closest("input, textarea, select, button, [contenteditable]"))) return;
      const away =
        event.key === "ArrowUp" || event.key === "PageUp" || event.key === "Home" ||
        (event.key === " " && event.shiftKey);
      this.momentumGuardUntil = 0;
      gesture(away);
    };
    element.addEventListener("wheel", wheel, { passive: true });
    element.addEventListener("touchstart", touchstart, { passive: true });
    element.addEventListener("touchmove", touchmove, { passive: true });
    element.addEventListener("pointerdown", pointerdown);
    element.addEventListener("pointermove", pointermove, { passive: true });
    element.addEventListener("pointerup", pointerend);
    element.addEventListener("pointercancel", pointerend);
    element.addEventListener("keydown", keydown);
    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(() => {
        this.reconcile();
        onGeometry();
      });
      this.observer.observe(element);
      if (this.content) this.observer.observe(this.content);
    }
    // The first paint lands on the bottom instantly — it is not an
    // entrance and must not glide up from wherever the host left
    // the scroll position.
    this.snapNextPin = true;
    this.commit();
    return () => {
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("touchstart", touchstart);
      element.removeEventListener("touchmove", touchmove);
      element.removeEventListener("pointerdown", pointerdown);
      element.removeEventListener("pointermove", pointermove);
      element.removeEventListener("pointerup", pointerend);
      element.removeEventListener("pointercancel", pointerend);
      element.removeEventListener("keydown", keydown);
      this.cancelGlide();
      this.observer?.disconnect();
      this.observer = null;
      this.element = null;
      this.content = null;
      this.rows = [];
      this.byKey.clear();
      this.orderByKey.clear();
      this.anchors = [];
      this.lastMax = 0;
      this.expectedScroll = null;
      this.awayGestureAt = 0;
      this.touchY = null;
      this.pointerY = null;
      this.momentumGuardUntil = 0;
      this.momentumGuardCap = 0;
      this.momentumBrakeRestore?.();
      this.momentumBrakeRestore = null;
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

  // True while an away gesture is fresh enough that upward native
  // movement can be the reader leaving the bottom. Momentum keeps
  // firing wheel/touchmove while it lasts, and the first real
  // movement already flips the mode, so a short window suffices;
  // a stale stamp must never let a later layout shift unpin.
  private awayGestureFresh() {
    return this.awayGestureAt > 0 && Date.now() - this.awayGestureAt <= 1500;
  }

  private momentumGuardActive() {
    return Date.now() < this.momentumGuardUntil;
  }

  // An upward native step landed while the guard is active: the
  // coast is still alive, so keep guarding a little longer — but
  // never past the cap armed in latest(), so a reader who really
  // is fighting the pin (repeated wheel-up) still gets out.
  private extendMomentumGuard() {
    if (!this.momentumGuardActive()) return;
    this.momentumGuardUntil = Math.min(
      this.momentumGuardCap,
      Date.now() + 400,
    );
  }

  onScroll() {
    const el = this.element;
    if (!el) return;
    const max = Math.max(0, el.scrollHeight - el.clientHeight);
    if (this.mode === "jumping") {
      // A real scroll during a quote jump cancels it; our own
      // writes and clamps do not.
      const expected = this.expectedScroll;
      if (expected != null && Math.abs(el.scrollTop - expected) < 1) return;
      if (Math.abs(el.scrollTop - this.positionedAt) < 1) return;
      if (this.positionedAt > max && Math.abs(el.scrollTop - max) < 1) return;
      ++this.generation;
      this.mode = this.gap <= 2 ? "following" : "reading";
      this.capture();
      return;
    }
    if (this.gap <= 2) {
      // At the bottom (overscroll bounce included): following,
      // whatever brought us here. Rebase so later geometry changes
      // measure from this bottom.
      if (this.mode !== "following") this.mode = "following";
      this.capture();
      return;
    }
    if (this.mode === "following") {
      // Away from the bottom while following. Only the reader can
      // end following: an away gesture plus actual upward movement
      // from the position we had pinned. Everything else — the
      // scroll event of an earlier pin/glide frame delivered after
      // the content grew again, a browser clamp after a shrink of
      // any size (stage fold, typing exit, deleted message) with
      // regrowth before the event landed, scroll anchoring, focus
      // shifts — is layout, not intent: re-pin and stay following
      // (task 171 bottom-pinning rule; the earlier 16px clamp
      // tolerance only covered the stage bar's few-pixel regrow).
      if (
        this.awayGestureFresh() &&
        !this.momentumGuardActive() &&
        el.scrollTop < this.positionedAt - 1
      ) {
        this.cancelGlide();
        this.mode = "reading";
        this.capture();
        return;
      }
      if (this.momentumGuardActive() && el.scrollTop < this.positionedAt - 1) {
        // Leftover momentum step (task 176): snap straight back —
        // gliding back on the entrance ease while momentum keeps
        // stepping up is exactly the up/down twitch reported.
        this.extendMomentumGuard();
        this.snapNextPin = true;
      }
      this.pinBottom();
      return;
    }
    // Reading: our own anchor writes must not rebase the fractional
    // anchor offset; genuine reader movement does.
    const expected = this.expectedScroll;
    if (expected != null && Math.abs(el.scrollTop - expected) < 1) return;
    if (Math.abs(el.scrollTop - this.positionedAt) < 1) return;
    this.capture();
  }

  beginJump() {
    this.awayGestureAt = 0;
    this.momentumGuardUntil = 0;
    this.cancelGlide();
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
    this.awayGestureAt = 0;
    this.cancelGlide();
    this.mode = "following";
    this.capture();
    // An explicit jump to the latest message lands instantly; the
    // glide is only for growth that arrives while already following.
    this.snapNextPin = true;
    // Brake leftover native momentum before writing the bottom
    // (task 176): if the reader flicked toward older messages and
    // tapped the pill while the scroller was still coasting, the
    // coast would otherwise keep subtracting from the bottom
    // position while the follow pin pulls back — repeated
    // up/down twitching. A programmatic scrollTop write does not
    // cancel momentum on iOS/WebKit, but making the element
    // momentarily non-scrollable does; restore on the next frame
    // and re-pin in case a step landed in between. The guard
    // covers WebViews where the brake does not take.
    const now = Date.now();
    this.momentumGuardUntil = now + 1000;
    this.momentumGuardCap = now + 2500;
    const el = this.element;
    if (el && typeof requestAnimationFrame === "function") {
      this.momentumBrakeRestore?.();
      const previousOverflowY = el.style.overflowY;
      el.style.overflowY = "hidden";
      // Force the style/layout pass that actually stops the coast
      // before the bottom write below.
      void el.offsetHeight;
      let restored = false;
      const restore = () => {
        if (restored) return;
        restored = true;
        if (this.momentumBrakeRestore === restore) {
          this.momentumBrakeRestore = null;
        }
        el.style.overflowY = previousOverflowY;
      };
      this.momentumBrakeRestore = restore;
      requestAnimationFrame(() => {
        restore();
        if (this.element === el && this.mode === "following") {
          // Snap only a leftover-momentum displacement (moved up
          // from the pinned spot); plain growth since the jump —
          // e.g. the just-sent row's entrance — keeps its glide.
          if (el.scrollTop < this.positionedAt - 1) {
            this.extendMomentumGuard();
            this.snapNextPin = true;
          }
          this.reconcile();
        }
      });
    }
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

  private capture(forceAnchors = false) {
    if (!this.element) return;
    this.positionedAt = this.element.scrollTop;
    this.lastMax = Math.max(
      0,
      this.element.scrollHeight - this.element.clientHeight,
    );
    this.anchors = [];
    if (this.mode === "following" && !forceAnchors) return;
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
    if (this.mode !== "following") this.cancelGlide();
    // Native movement can land before its scroll event. Carry that
    // delta into the adjustment. Exclude clamping after content
    // shrinks: scrollTop clamped down to a shorter bottom is not
    // movement (positionedAt beyond the new max, delta measured
    // from the clamp point).
    const max = Math.max(0, el.scrollHeight - el.clientHeight);
    const nativeDelta = el.scrollTop - Math.min(this.positionedAt, max);
    if (this.mode === "following") {
      // Bottom-pinning rule: geometry changes never leave the
      // bottom. The one exit is the reader actually scrolling up
      // (away gesture + upward movement landing before its scroll
      // event); then fall through to the anchor logic with the
      // anchors recorded at the gesture. Clamps after a shrink of
      // any size, regrowth in the same commit, resize steps during
      // an entrance/fold animation, composer/keyboard/window
      // resizes — all re-pin (gliding where pinBottom glides).
      if (
        this.awayGestureFresh() &&
        !this.momentumGuardActive() &&
        nativeDelta < -1 &&
        el.scrollTop < this.positionedAt - 1 &&
        this.gap > 2
      ) {
        this.cancelGlide();
        this.mode = "reading";
      } else {
        if (
          this.momentumGuardActive() &&
          nativeDelta < -1 &&
          el.scrollTop < this.positionedAt - 1
        ) {
          // Leftover momentum landed before its scroll event
          // (task 176): snap back, never glide against the coast.
          this.extendMomentumGuard();
          this.snapNextPin = true;
        }
        this.pinBottom();
        return;
      }
    }
    if (this.mode === "jumping" && Math.abs(nativeDelta) >= 1) {
      ++this.generation;
      this.mode = this.gap <= 2 ? "following" : "reading";
      if (this.mode === "following") {
        this.pinBottom();
        return;
      }
    }
    // At the bottom in reading mode — the reader scrolled back
    // down to it, or a shrink (stage fold, typing exit, deleted
    // message) brought the bottom to the reader: following
    // resumes and any further geometry change keeps the pin.
    // Likewise a reading position that was at the old bottom with
    // no native movement away stays pinned through growth AND
    // shrink alike (task 166 covered growth only).
    if (
      this.mode === "reading" &&
      (this.gap <= 2 ||
        (Math.abs(nativeDelta) < 1 && this.positionedAt >= this.lastMax - 2))
    ) {
      this.mode = "following";
      this.pinBottom();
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
    else {
      this.positionedAt = el.scrollTop;
      this.lastMax = max;
    }
  }

  private maxScroll() {
    const el = this.element;
    return el ? Math.max(0, el.scrollHeight - el.clientHeight) : 0;
  }

  private cancelGlide() {
    if (this.glideRaf) cancelAnimationFrame(this.glideRaf);
    this.glideRaf = 0;
    this.glidePausedAt = 0;
  }

  // Pin to the bottom. Small growth while following (a tail row's
  // entrance: own message, typing, stage bar — often stacked back
  // to back right after a send, when the composer also shrinks)
  // glides: scrollTop is interpolated toward the live bottom on
  // requestAnimationFrame with the entrances' own easing curve and
  // duration formula, so the stream rolls up smoothly to make room
  // instead of teleporting by the row's height in one commit.
  // Anything else — an explicit snap request (latest()/attach), a
  // shrink (typing collapsing, composer growth), a jump larger
  // than the viewport (first load, catch-up), reduced motion —
  // writes the bottom directly, exactly as before.
  private pinBottom() {
    const el = this.element;
    if (!el) return;
    const snap = this.snapNextPin;
    this.snapNextPin = false;
    const max = this.maxScroll();
    const delta = max - el.scrollTop;
    if (
      snap ||
      delta <= 0.5 ||
      delta > el.clientHeight ||
      reducedMotionPreferred() ||
      typeof requestAnimationFrame !== "function"
    ) {
      this.cancelGlide();
      this.write(max);
      this.capture();
      return;
    }
    if (this.glideRaf) {
      // Already gliding: the loop re-reads the live bottom every
      // frame, so stacked growth (stage bar, then typing) is
      // picked up without restarting the interpolation.
      this.capture();
      return;
    }
    this.glideFrom = el.scrollTop;
    this.glideStart = performance.now();
    this.glideDuration = followDuration(delta);
    this.glideGeneration = this.generation;
    this.glidePausedAt = 0;
    const step = (now: number) => {
      this.glideRaf = 0;
      if (!this.element || this.mode !== "following") {
        this.glidePausedAt = 0;
        return;
      }
      // A gesture mid-glide (tap, touch, wheel toward the bottom,
      // a press on a control) bumps the generation to invalidate
      // pending jumps — it must not strand the follow halfway to
      // the bottom (task 171, CEO report 2026-12-13: task card +
      // reply landed together, the stream stayed offset above the
      // bottom). While still following, adopt the new generation
      // and keep gliding on the original curve. The exception is a
      // fresh away gesture (wheel up, drag toward older messages):
      // pause without writing so the reader's own movement can
      // flip the mode to reading in onScroll/reconcile (which
      // cancels this loop) instead of the glide dragging them
      // back; if no flip comes — the gesture never actually left
      // the bottom, e.g. a pull-down bounce — resume the glide
      // from wherever the stream sits.
      if (this.awayGestureFresh()) {
        // The reader has actually moved up from the pinned
        // position: the glide is done, full stop. Writing or
        // capturing here would rebase positionedAt onto the
        // reader's new spot and erase the very movement
        // onScroll needs to flip to reading.
        if (this.element.scrollTop < this.positionedAt - 1) {
          this.glidePausedAt = 0;
          return;
        }
        if (!this.glidePausedAt) this.glidePausedAt = now;
        if (now - this.glidePausedAt < 250) {
          this.glideRaf = requestAnimationFrame(step);
          return;
        }
        this.glidePausedAt = 0;
        this.glideFrom = this.element.scrollTop;
        this.glideStart = now;
        this.glideDuration = followDuration(
          Math.max(0, this.maxScroll() - this.element.scrollTop),
        );
      }
      if (this.generation !== this.glideGeneration) {
        this.glideGeneration = this.generation;
      }
      const target = this.maxScroll();
      const progress = Math.min(1, (now - this.glideStart) / this.glideDuration);
      this.write(this.glideFrom + (target - this.glideFrom) * followEase(progress));
      this.capture();
      if (progress < 1) {
        this.glideRaf = requestAnimationFrame(step);
        return;
      }
      // Landed on the curve's end: if the bottom is still moving
      // (a taller row still opening, a second entrance stacked
      // behind it), chase the remaining gap with a fresh glide
      // from the current position; otherwise settle exactly.
      const remaining = target - this.element.scrollTop;
      if (remaining > 0.5 && remaining <= this.element.clientHeight) {
        this.glideFrom = this.element.scrollTop;
        this.glideStart = performance.now();
        this.glideDuration = followDuration(remaining);
        this.glideRaf = requestAnimationFrame(step);
        return;
      }
      this.write(target);
      this.capture();
      this.glidePausedAt = 0;
    };
    this.glideRaf = requestAnimationFrame(step);
    this.capture();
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
