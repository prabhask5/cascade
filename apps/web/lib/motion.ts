// How things move. Springs are worked out once into a CSS `linear()` curve and played by the
// browser's own animations, off the main thread, so that a busy page never makes one stutter.
// Position, scale and opacity only.
import { type Motion, tokens } from "@cascade/ui-tokens";

/** A spring that takes `bounce` (0: none, 1: a lot) and is still by the end. */
function spring(bounce: number): string {
  const damping = 1 - bounce;
  const omega = damping < 1 ? 6.2 / Math.max(damping, 0.35) : 7.5;
  const steps = 28;
  const values = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    if (i === steps) return 1;
    if (damping >= 1) return 1 - Math.exp(-omega * t) * (1 + omega * t);
    const w = omega * Math.sqrt(1 - damping * damping);
    return (
      1 -
      Math.exp(-damping * omega * t) * (Math.cos(w * t) + ((damping * omega) / w) * Math.sin(w * t))
    );
  });
  return `linear(${values.map((v) => v.toFixed(4)).join(", ")})`;
}

export const EASE = {
  /** Settles without passing: pages, sheets. */
  calm: spring(0),
  /** Passes a little and comes back: cards, buttons, toasts. */
  lively: spring(0.3),
  out: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  inOut: "cubic-bezier(0.5, 0, 0.2, 1)",
} as const;

export const ms = (name: Motion): number => tokens.motion[name].ms;

export const still = (): boolean =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface Move {
  duration?: number;
  delay?: number;
  easing?: string;
  /** What Reduce Motion shows in its place; a short fade when left out. */
  calm?: Keyframe[];
  fill?: FillMode;
  pseudo?: string;
}

/** Plays a movement. With Reduce Motion it is a short fade, or what `calm` says. */
export function move(
  el: Element | null | undefined,
  frames: Keyframe[],
  options: Move = {},
): Animation | null {
  if (!el || typeof el.animate !== "function") return null;
  const calm = still();
  const last = frames.at(-1) as Keyframe;
  const shown = calm
    ? (options.calm ?? [{ opacity: frames[0]?.opacity ?? 0 }, { opacity: last.opacity ?? 1 }])
    : frames;
  return el.animate(shown, {
    duration: calm ? ms("still") : (options.duration ?? ms("settle")),
    delay: calm ? 0 : (options.delay ?? 0),
    easing: calm ? "linear" : (options.easing ?? EASE.lively),
    fill: options.fill ?? "backwards",
    ...(options.pseudo ? { pseudoElement: options.pseudo } : {}),
  });
}

/** Resolves when it is over, or was stopped. */
export const over = (animation: Animation | null): Promise<void> =>
  animation
    ? animation.finished.then(
        () => {},
        () => {},
      )
    : Promise.resolve();

/** Eases an endless movement to a stop or back to speed, instead of cutting it. */
export function ease(animation: Animation, to: number, duration = ms("play")): void {
  if (still()) {
    animation.updatePlaybackRate(0);
    return;
  }
  const from = animation.playbackRate;
  const began = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - began) / duration);
    animation.updatePlaybackRate(from + (to - from) * (1 - (1 - t) ** 3));
    if (t < 1 && animation.playState !== "idle") requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
