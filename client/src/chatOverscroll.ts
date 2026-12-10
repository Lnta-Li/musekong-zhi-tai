export function attachChatOverscroll(scroller: HTMLElement, content: HTMLElement) {
  let gesture: {
    x: number;
    y: number;
    lastY: number;
    vertical: boolean;
  } | null = null;
  let pull = 0;
  let offset = 0;
  let rebound: Animation | undefined;

  const paint = (distance: number) => {
    pull = distance;
    offset = 72 * distance / (160 + Math.abs(distance));
    if (offset) content.style.translate = `0 ${offset}px`;
    else content.style.removeProperty("translate");
  };

  const finish = () => {
    gesture = null;
    if (offset && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      rebound = content.animate(
        [{ translate: `0 ${offset}px` }, { translate: "0 0" }],
        { duration: 320, easing: "cubic-bezier(.22,.85,.32,1.04)" },
      );
    }
    paint(0);
  };

  const start = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (event.touches.length !== 1 || !touch) {
      finish();
      return;
    }
    // A gesture that starts inside a nested scroller (e.g. the
    // prompt-archive boxes inside a sheet, task 107) belongs to that
    // box: painting the outer pull would translate the whole sheet
    // content while the box itself scrolls, and at the outer edge the
    // bounce would fight the box's own scrolling.
    if (
      event.target instanceof Element &&
      event.target.closest("[data-nested-scroller]")
    ) {
      gesture = null;
      return;
    }
    rebound?.cancel();
    gesture = { x: touch.clientX, y: touch.clientY, lastY: touch.clientY, vertical: false };
  };

  const move = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (!gesture || event.touches.length !== 1 || !touch) return;

    if (!gesture.vertical) {
      const dx = Math.abs(touch.clientX - gesture.x);
      const dy = Math.abs(touch.clientY - gesture.y);
      if (Math.max(dx, dy) < 10) return;
      if (dy <= dx) {
        gesture = null;
        return;
      }
      gesture.vertical = true;
    }

    const delta = touch.clientY - gesture.lastY;
    gesture.lastY = touch.clientY;
    const next = pull + delta;
    const atTop = scroller.scrollTop <= 1;
    const atBottom = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 1;
    if (next > 0 && atTop) paint(next);
    else if (next < 0 && atBottom) paint(next);
    else if (pull) paint(0);
  };

  // Observe native scrolling so an inward move clears the visual pull as
  // soon as the browser moves away from the edge.
  const scroll = () => {
    if (
      (pull > 0 && scroller.scrollTop > 1) ||
      (pull < 0 && scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop > 1)
    ) {
      paint(0);
    }
  };

  const listeners = new AbortController();
  const options = { passive: true, signal: listeners.signal };
  scroller.addEventListener("touchstart", start, options);
  scroller.addEventListener("touchmove", move, options);
  scroller.addEventListener("touchend", finish, options);
  scroller.addEventListener("touchcancel", finish, options);
  scroller.addEventListener("scroll", scroll, options);

  return () => {
    listeners.abort();
    rebound?.cancel();
    paint(0);
  };
}
