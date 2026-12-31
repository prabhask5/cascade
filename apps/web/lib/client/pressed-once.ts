// Two quick presses are one. Where the first takes something away, the second would hit what has just
// come to its place, and nobody meant that. The same key pressed quickly counts each time.
const QUICK_MS = 450;
const NEAR = 14;

const keyOf = (target: Element | null): Element | null =>
  target?.closest("button, a, label, input, select, [role=slider]") ?? target;

export function pressedOnce(): void {
  let last = { key: null as Element | null, x: 0, y: 0, at: -QUICK_MS };
  document.addEventListener(
    "click",
    (event) => {
      // One without a count is from a keyboard, and one that is not trusted from the demo's hand.
      if (!event.detail || !event.isTrusted) return;
      const { clientX: x, clientY: y, timeStamp: at } = event;
      const key = keyOf(event.target as Element | null);
      const again = at - last.at < QUICK_MS && Math.hypot(x - last.x, y - last.y) < NEAR;
      if (again && key !== last.key) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      last = { key, x, y, at };
    },
    true,
  );
}
