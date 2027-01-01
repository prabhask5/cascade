/** A phone on its side asks to be turned (globals.css, upright.ts). */
export const onSide = () =>
  matchMedia(
    "(orientation: landscape) and (min-width: 540px) and (max-height: 500px) and (pointer: coarse)",
  ).matches;

/** What is scrolled is laid out anew when a phone is turned, and again when it is turned back. It is there again then. */
export function keepsPlace(el: HTMLElement): () => void {
  let was = el.scrollTop;
  let frame = 0;
  const scrolled = () => {
    if (!frame && !onSide()) was = el.scrollTop;
  };
  const sized = () => {
    if (onSide()) {
      frame ||= 1;
      return;
    }
    if (!frame) return;
    cancelAnimationFrame(frame);
    const back = () => {
      el.scrollTop = was;
    };
    frame = requestAnimationFrame(() => {
      back();
      frame = requestAnimationFrame(() => {
        back();
        frame = 0;
      });
    });
  };
  el.addEventListener("scroll", scrolled, { passive: true });
  addEventListener("resize", sized);
  return () => {
    cancelAnimationFrame(frame);
    el.removeEventListener("scroll", scrolled);
    removeEventListener("resize", sized);
  };
}
