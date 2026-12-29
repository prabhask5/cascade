// Day turns to night, or back, with a wave that rises over the page.
import { hash } from "@cascade/paper";
import { ms } from "../motion";

/** The page's outline with a wavy top edge at `y`: the same number of points at every height. */
function rising(y: number, width: number, height: number): string {
  const top = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    return `${(t * width).toFixed(1)}px ${(y + Math.sin(t * Math.PI * 3 + (hash("night") % 7)) * 14).toFixed(1)}px`;
  });
  return `polygon(${[...top, `${width}px ${height + 60}px`, `0px ${height + 60}px`].join(", ")})`;
}

export function wave(turn: () => void): void {
  const [w, h] = [innerWidth, innerHeight];
  const change = document.startViewTransition(() => turn());
  void change.ready.then(
    () => {
      document.documentElement.animate(
        { clipPath: [rising(h + 20, w, h), rising(-34, w, h)] },
        {
          duration: ms("night"),
          easing: "cubic-bezier(0.5, 0, 0.2, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    },
    () => {},
  );
}
