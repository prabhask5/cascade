// Pull down for new things: three sheets of water come down from under the header with the
// boat on the last, as far as the finger pulls; let go far enough, and new things are dealt.
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { EASE, move, ms } from "@/lib/motion";
import { Boat } from "./paper";

const ENOUGH = 78;
const MOST = 150;
/** Pulling gets heavier the further it goes. */
const eased = (d: number) => MOST * (1 - Math.exp(-d / 170));
const LAYERS = [
  ["var(--lil)", 150],
  ["var(--peri)", 118],
  ["#8FA8E6", 84],
] as const;

export function usePull(
  scroller: RefObject<HTMLElement | null>,
  act: () => Promise<void>,
): { water: ReactNode; moved: RefObject<HTMLDivElement | null>; active: boolean } {
  const moved = useRef<HTMLDivElement>(null);
  const water = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const run = useRef(act);
  useEffect(() => {
    run.current = act;
  });

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let from: { x: number; y: number } | null = null;
    let pulled = 0;
    const put = (d: number) => {
      pulled = d;
      if (moved.current) moved.current.style.transform = d ? `translateY(${d}px)` : "";
      const layers = water.current?.children ?? [];
      LAYERS.forEach(([, reach], i) => {
        const layer = layers[i] as HTMLElement | undefined;
        if (layer) layer.style.transform = `translateY(${-190 + (d / 120) * (reach + 30)}px)`;
      });
    };
    const start = (e: TouchEvent) => {
      const touch = e.touches[0];
      from =
        touch && e.touches.length === 1 && el.scrollTop <= 0
          ? { x: touch.clientX, y: touch.clientY }
          : null;
    };
    const drag = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!from || !touch) return;
      const dy = touch.clientY - from.y;
      if (!pulled && (dy < 8 || Math.abs(touch.clientX - from.x) > dy)) {
        if (dy < -4) from = null;
        return;
      }
      if (e.cancelable) e.preventDefault();
      if (!pulled) setActive(true);
      put(Math.max(0.01, eased(Math.max(0, dy - 8))));
    };
    const end = () => {
      if (!from || !pulled) return void (from = null);
      from = null;
      const d = pulled;
      const go = d >= ENOUGH;
      const options = { duration: ms("settle"), easing: EASE.lively, calm: [{}, {}] as Keyframe[] };
      const layers = [...(water.current?.children ?? [])] as HTMLElement[];
      const before = layers.map((l) => l.style.transform);
      put(0);
      move(moved.current, [{ transform: `translateY(${d}px)` }, { transform: "none" }], {
        ...options,
        delay: go ? 120 : 0,
      });
      layers.forEach((layer, i) =>
        move(layer, [{ transform: before[i] as string }, { transform: "translateY(-190px)" }], {
          ...options,
          delay: go ? 120 + i * 30 : 0,
        }),
      );
      setTimeout(() => setActive(false), ms("settle") + 200);
      if (go) void run.current();
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", drag, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", drag);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [scroller]);

  return {
    moved,
    active,
    water: (
      <div className="pull" ref={water} aria-hidden>
        {LAYERS.map(([fill], i) => (
          <div key={fill}>
            <svg viewBox="0 0 390 190" height="190" preserveAspectRatio="none">
              <path
                d={`M0 0 H390 V${160 + i * 3} C340 ${188 - i * 6} 290 ${150 + i * 8} 240 168 S140 ${190 - i * 8} 90 164 S20 150 0 172Z`}
                fill={fill}
              />
            </svg>
            {i === 2 && <Boat />}
          </div>
        ))}
      </div>
    ),
  };
}
