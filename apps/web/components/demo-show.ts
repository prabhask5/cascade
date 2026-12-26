// The show: every scene one after the other, by itself, for whoever only wants to watch.

/** How long a scene is looked at once it has played, when it does not say so itself. */
export const LOOK = 1900;

/** What is under the middle of the window and can be scrolled. */
function scroller(): Element | null {
  let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  for (; el; el = el.parentElement)
    if (
      el.scrollHeight > el.clientHeight + 60 &&
      /auto|scroll/.test(getComputedStyle(el).overflowY)
    )
      return el;
  return null;
}
async function glide(el: Element, to: number, time: number, on: () => boolean): Promise<void> {
  const from = el.scrollTop;
  let began: number | null = null;
  while (on()) {
    const now = await new Promise<number>(requestAnimationFrame);
    began ??= now;
    const t = Math.min(1, (now - began) / time);
    // Even in the middle, soft at both ends: it is read while it moves.
    const eased =
      t < 0.1 ? (t * t) / 0.18 : t > 0.9 ? 1 - ((1 - t) * (1 - t)) / 0.18 : (t - 0.05) / 0.9;
    el.scrollTop = from + (to - from) * eased;
    if (t === 1) return;
  }
}
/** Goes down a long page and up again, as slowly as it takes to see it. */
export async function through(on: () => boolean, wait: (ms: number) => Promise<void>) {
  const el = scroller();
  if (!el) return;
  // The table has no end: some of it is enough.
  const far = Math.min(el.scrollHeight - el.clientHeight, innerHeight * 3.5);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const time = (far / innerHeight) * 1500;
  if (calm)
    for (let y = 0; y < far && on(); y += innerHeight * 0.7) {
      el.scrollTop = y + innerHeight * 0.7;
      await wait(1100);
    }
  else await glide(el, far, Math.max(700, time), on);
  await wait(900);
  if (on()) await glide(el, 0, calm ? 1 : 600, on);
}

/** Nobody touches the screen meanwhile: a phone would go dark after half a minute. */
let lamp: WakeLockSentinel | null = null;
export async function awake(on: boolean): Promise<void> {
  if (!on) {
    await lamp?.release().catch(() => {});
    lamp = null;
  } else if (!lamp || lamp.released)
    // Not every browser can, and none does on a battery that is nearly empty.
    lamp = (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
}
