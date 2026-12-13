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
// Explicit pill tap (task 178, CEO 2026-12-13): clicking the
// 最新消息 capsule fast-smooth-scrolls to the bottom instead of
// teleporting. The distance can be many viewports, so the
// duration scales with screens travelled but caps hard — the
// whole trip stays quick (240–480ms) however far up the reader
// was, on the same ease-out curve as the follow glide (fast
// start, gentle landing exactly on the bottom).
function latestDuration(delta: number, viewportHeight: number) {
  const screens = delta / Math.max(1, viewportHeight);
  return Math.round(Math.min(480, Math.max(240, 200 + screens * 90)));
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
  // Explicit pill-tap glide (task 178): latest(true) brakes any
  // leftover momentum for one frame, then glides to the bottom
  // on the follow curve. While this is set (brake frame pending
  // or glide running) the pin must not snap or restart the
  // interpolation, and residual momentum steps must not snap
  // back either — the glide writes absolute curve positions
  // every frame, so a coast step cannot accumulate, and the
  // landing is exact. A deliberate grab on the scroller
  // (touch/pointer/scroll-up key) cancels it into reading,
  // like interrupting a native smooth scroll.
  private latestGlide = false;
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
  // Stage-bar fold/unfold scroll sync (task 182, CEO 2026-12-13):
  // while a fold animation is tracked (trackAnimatedHeight), this
  // holds its stop function. The track owns scrollTop for the
  // fold's duration: pinBottom must not start a competing follow
  // glide from a coarse resize step, and reconcile must not run
  // its reading-mode anchor adjustment — the glide's curve and
  // duration never matched the region's own height animation, so
  // mid-fold the growth outran the follow, the bottom gaped open,
  // and the pin then yanked the stream back down (the visible
  // bounce on tapping 展开 while pinned).
  private heightTrackStop: (() => void) | null = null;
  mode: ViewportMode = "following";

  get revision() { return this.generation; }

  attach(element: HTMLDivElement, onGesture: () => void, onGeometry: () => void) {
    this.element = element;
    activeTimelineViewport = this;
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
      // guard from a pill tap ends here (task 176). It also
      // interrupts a pill-tap glide mid-flight (task 178) — the
      // reader is taking over the stream.
      this.momentumGuardUntil = 0;
      this.interruptLatestGlide();
      this.touchY = event.touches[0]?.clientY ?? null;
      // Direction unknown yet: a plain tap must neither cancel a
      // follow glide nor leave the bottom (a pill-tap glide is
      // the exception, interrupted above). touchmove arms away
      // detection once the drag direction is known.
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
      this.interruptLatestGlide();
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
      if (away) this.interruptLatestGlide();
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
      this.releaseHeightTrack();
      if (activeTimelineViewport === this) activeTimelineViewport = null;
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
      this.latestGlide = false;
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
      if (
        this.momentumGuardActive() &&
        !this.latestGlide &&
        el.scrollTop < this.positionedAt - 1
      ) {
        // Leftover momentum step (task 176): snap straight back —
        // gliding back on the entrance ease while momentum keeps
        // stepping up is exactly the up/down twitch reported.
        // During a pill-tap glide (task 178) there is no snap:
        // the glide's absolute per-frame writes override the
        // coast step and land exactly, so nothing accumulates.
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
    this.releaseHeightTrack();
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

  // Jump to the latest message. By default this lands instantly
  // (sending your own message, first paint catch-up). With
  // smooth=true — the 最新消息 capsule tap (task 178) — it
  // fast-smooth-scrolls to the bottom instead: brake any
  // leftover momentum first (below), then glide on the follow
  // curve over latestDuration, landing exactly on the bottom.
  // Reduced motion, no rAF, or already at the bottom fall back
  // to the instant write.
  latest(smooth = false) {
    ++this.generation;
    this.awayGestureAt = 0;
    this.cancelGlide();
    this.releaseHeightTrack();
    this.mode = "following";
    this.capture();
    const el = this.element;
    const delta = el ? this.maxScroll() - el.scrollTop : 0;
    const wantSmooth =
      smooth &&
      el != null &&
      delta > 0.5 &&
      !reducedMotionPreferred() &&
      typeof requestAnimationFrame === "function";
    this.snapNextPin = !wantSmooth;
    // Set before the brake frame so reconcile/onScroll during
    // that frame neither snap nor start a follow glide; the
    // brake-restore frame starts the pill glide (pinBottom is
    // the fallback if that frame never lands).
    this.latestGlide = wantSmooth;
    // Brake leftover native momentum before writing the bottom
    // (task 176): if the reader flicked toward older messages and
    // tapped the pill while the scroller was still coasting, the
    // coast would otherwise keep subtracting from the bottom
    // position while the follow pin pulls back — repeated
    // up/down twitching. A programmatic scrollTop write does not
    // cancel momentum on iOS/WebKit, but making the element
    // momentarily non-scrollable does; restore on the next frame
    // and re-pin in case a step landed in between. The guard
    // covers WebViews where the brake does not take. The smooth
    // path brakes the same way, then glides from wherever the
    // stream sits once the coast is stopped (task 178).
    const now = Date.now();
    this.momentumGuardUntil = now + 1000;
    this.momentumGuardCap = now + 2500;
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
        // A newer latest() already restored this brake and armed
        // its own; this stale frame must not re-pin (it could
        // snap a smooth glide the newer tap just started).
        const wasCurrent = this.momentumBrakeRestore === restore;
        restore();
        if (!wasCurrent) return;
        if (this.element === el && this.mode === "following") {
          if (this.latestGlide) {
            // Coast braked: start the fast smooth scroll from
            // the current position to the live bottom.
            this.startGlide(
              latestDuration(this.maxScroll() - el.scrollTop, el.clientHeight),
            );
            return;
          }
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
    if (!wantSmooth) this.reconcile();
  }

  belowFoldCount() {
    if (!this.element) return 0;
    const bottom = this.viewportTop() + this.element.clientHeight;
    return this.rows.length - firstMatching(this.rows.length,
      (index) => this.rows[index]!.getBoundingClientRect().top >= bottom);
  }

  // Track a running height animation (the stage bar's fold/unfold,
  // task 182): `measure` returns the animated element's current
  // height, read live every frame. Two modes, decided by where the
  // stream sits when the animation starts:
  // - Following (pinned to the bottom): a rAF loop writes
  //   scrollTop = startScroll + (measured height − start height)
  //   every frame, so the scroll position follows the growth on
  //   the animation's OWN curve — the bottom never moves, the
  //   stream rolls up exactly as fast as the region opens (and
  //   back down as it folds). No second easing, no coarse resize
  //   step, no yank back at the end.
  // - Reading (scrolled up into history): nothing is written at
  //   all — scrollTop stays frozen for the fold's whole duration
  //   and the region simply extends downward, pushing the content
  //   below it down; reconcile's anchor adjustment stands down
  //   while the track is held (see there), and stop() rebases the
  //   anchors at the landed geometry.
  // The caller (the stage bar) stops the track when its animation
  // lands, or when a reverse tap supersedes it; stop() settles a
  // following stream exactly on the bottom and rebases anchors.
  // If the reader scrolls away mid-fold, the loop notices the mode
  // flip and releases silently — their scroll is never fought.
  trackAnimatedHeight(measure: () => number, followingOnly = false): () => void {
    const el = this.element;
    if (!el) return () => {};
    // followingOnly (stage-bar entrance): the track exists to keep a
    // pinned stream glued to the bottom while the height animates.
    // In reading mode there is nothing to glue — registering the
    // track would only stand the anchor adjustment down and let
    // growth above the reader shift their view, so don't register.
    if (followingOnly && this.mode !== "following") return () => {};
    this.releaseHeightTrack();
    this.cancelGlide();
    const startScroll = el.scrollTop;
    const startHeight = measure();
    let raf = 0;
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (this.heightTrackStop === stop) this.heightTrackStop = null;
      if (!this.element) return;
      if (this.mode === "following") this.write(this.maxScroll());
      this.capture();
    };
    this.heightTrackStop = stop;
    if (this.mode === "following" && typeof requestAnimationFrame === "function") {
      const step = () => {
        raf = 0;
        if (stopped) return;
        if (!this.element || this.mode !== "following") {
          // The reader took over mid-fold (or the view went
          // away): release without a settle write against them.
          stopped = true;
          if (this.heightTrackStop === stop) this.heightTrackStop = null;
          return;
        }
        this.write(startScroll + (measure() - startHeight));
        this.capture();
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }
    return stop;
  }

  // Arm a one-shot instant pin for the next pinBottom, only while
  // following. A stage bar that mounts SETTLED (its stages are
  // history — the first snapshot after opening the chat, a history
  // page, the 显示状态条 switch flipped back on) grows its row by
  // the bar's full height inside one commit. The follow glide is
  // built to chase growth that is itself spread over an entrance
  // animation; against instant growth it just lags — the bottom
  // gaps open by the bar's height, then the glide (or a clamp)
  // yanks the stream back: the visible bounce on a late-appearing
  // stage bar. Snapping in the same commit keeps the gap at 0 on
  // every painted frame. The flag is consumed by the first
  // pinBottom that runs, which the app-level commit layout effect
  // issues in this very commit (child layout effects run first),
  // so it can never linger into an unrelated later entrance; in
  // reading mode nothing is armed and the anchor logic owns the
  // position, as before.
  snapNextPinIfFollowing() {
    if (this.mode === "following") this.snapNextPin = true;
  }

  private releaseHeightTrack() {
    const stop = this.heightTrackStop;
    this.heightTrackStop = null;
    stop?.();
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
          !this.latestGlide &&
          nativeDelta < -1 &&
          el.scrollTop < this.positionedAt - 1
        ) {
          // Leftover momentum landed before its scroll event
          // (task 176): snap back, never glide against the coast.
          // A pill-tap glide (task 178) is exempt: its absolute
          // per-frame writes override the step (see onScroll).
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
    if (this.heightTrackStop) {
      // A stage-bar fold is animating in reading mode (task 182):
      // scrollTop is frozen for its duration — the region extends
      // downward and pushes the content below it down, so no
      // anchor adjustment may compensate the growth (growth above
      // the anchor rows would otherwise be written straight into
      // scrollTop). The track's stop() rebases the anchors at the
      // landed geometry.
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
    this.latestGlide = false;
  }

  // The reader grabbed the stream during a pill-tap glide
  // (task 178): stop where they caught it and hand control
  // back — reading, unless the glide had effectively arrived.
  // The caller's own capture() then records the anchors.
  private interruptLatestGlide() {
    if (!this.latestGlide) return;
    this.cancelGlide();
    this.mode = this.gap <= 2 ? "following" : "reading";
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
  // writes the bottom directly, exactly as before. The one
  // exception is a pill-tap glide (task 178): however large the
  // gap, it smooth-scrolls (fast, capped duration) and the pin
  // never snaps or restarts it mid-flight.
  private pinBottom() {
    const el = this.element;
    if (!el) return;
    if (this.latestGlide) {
      this.snapNextPin = false;
      if (this.glideRaf) {
        this.capture();
        return;
      }
      // Brake frame still pending: its restore starts the glide.
      if (this.momentumBrakeRestore) return;
      // The brake frame never landed (hidden tab): start here
      // rather than strand the stream away from the bottom.
      this.startGlide(
        latestDuration(this.maxScroll() - el.scrollTop, el.clientHeight),
      );
      return;
    }
    const snap = this.snapNextPin;
    this.snapNextPin = false;
    if (this.heightTrackStop) {
      // A stage-bar fold owns the bottom right now (task 182):
      // its track loop writes the exact position every frame on
      // the fold's own curve. The pin must not start a competing
      // glide from a coarse resize step — that fight (growth
      // outrunning the glide, then the yank back) was the bounce.
      this.capture();
      return;
    }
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
    this.startGlide(followDuration(delta));
  }

  // The shared glide loop: follow growth (pinBottom) and the
  // pill-tap smooth scroll (latest(true), task 178) both
  // interpolate scrollTop toward the live bottom on
  // requestAnimationFrame; they differ only in duration and in
  // how large a gap may glide instead of snapping.
  private startGlide(duration: number) {
    const el = this.element;
    if (!el) return;
    if (this.maxScroll() - el.scrollTop <= 0.5) {
      this.latestGlide = false;
      this.write(this.maxScroll());
      this.capture();
      return;
    }
    this.glideFrom = el.scrollTop;
    this.glideStart = performance.now();
    this.glideDuration = duration;
    this.glideGeneration = this.generation;
    this.glidePausedAt = 0;
    const step = (now: number) => {
      this.glideRaf = 0;
      if (!this.element || this.mode !== "following") {
        this.glidePausedAt = 0;
        this.latestGlide = false;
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
          this.latestGlide = false;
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
        const resumeDelta = Math.max(
          0,
          this.maxScroll() - this.element.scrollTop,
        );
        this.glideDuration = this.latestGlide
          ? latestDuration(resumeDelta, this.element.clientHeight)
          : followDuration(resumeDelta);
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
      // from the current position; otherwise settle exactly. A
      // pill-tap glide chases however far the bottom moved
      // while it travelled — it never snaps the last stretch.
      const remaining = target - this.element.scrollTop;
      if (
        remaining > 0.5 &&
        (this.latestGlide || remaining <= this.element.clientHeight)
      ) {
        this.glideFrom = this.element.scrollTop;
        this.glideStart = performance.now();
        this.glideDuration = this.latestGlide
          ? latestDuration(remaining, this.element.clientHeight)
          : followDuration(remaining);
        this.glideRaf = requestAnimationFrame(step);
        return;
      }
      this.latestGlide = false;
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

// The app mounts exactly one timeline viewport; attach() registers
// it here so a deeply nested row (the stage bar, several memoized
// components below the screen that owns the instance) can hand its
// fold/unfold height animation to the viewport's scroll sync
// without threading the instance through every row in between.
// Returns the track's stop function, or null when no viewport is
// attached (the fold then animates unsynced, as before).
let activeTimelineViewport: TimelineViewport | null = null;

export function trackTimelineHeight(
  measure: () => number,
  followingOnly = false,
): (() => void) | null {
  return activeTimelineViewport
    ? activeTimelineViewport.trackAnimatedHeight(measure, followingOnly)
    : null;
}

// Companion for a SETTLED stage bar mounting (see
// snapNextPinIfFollowing): arm the one-shot instant pin so the
// growth lands in the same commit as the pin. No-op when no
// viewport is attached or the reader is up in history.
export function snapTimelineToBottom(): void {
  activeTimelineViewport?.snapNextPinIfFollowing();
}
