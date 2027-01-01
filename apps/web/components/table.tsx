// The table: cards laid out in columns, each at a place of its own. When one leaves, the
// others move to where they go. Only the cards near the window are in the page.
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useView } from "@/lib/client/go";
import { gridFor, type Laid, lay, remeasure } from "@/lib/client/masonry";
import { move, ms } from "@/lib/motion";
import { keepsPlace, onSide } from "@/lib/client/side";

import { Card, PlainCard } from "./card";
import { Bones } from "./paper";

const NEAR = 700;
const STEP = 350;

export const isWide = (): boolean =>
  typeof matchMedia === "function" && matchMedia("(min-width: 900px)").matches;

/** What lies under the reader and the player, beside the menu. */
export const under = (): Element | null =>
  [...document.querySelectorAll(".panel")].at(-1) ?? document.querySelector("main");

export function Table({
  cards,
  scroller,
  done = true,
  dealing = false,
  bones = 0,
}: {
  cards: readonly Laid[];
  scroller: RefObject<HTMLElement | null>;
  done?: boolean;
  dealing?: boolean;
  bones?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [, redraw] = useState(0);
  const [span, setSpan] = useState<readonly [number, number]>([0, 1600]);
  const measured = useRef(new Map<string, number>());
  const held = useView((v) => (v.menu && "item" in v.menu ? v.menu.item : null));

  // ── how wide, and where the window is ────────────────────────────────────
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const see = () => {
      // (On its side nobody sees it: it stays as it was, and so does the place.)
      if (el.clientWidth)
        setWidth((was) => {
          if (was && onSide()) return was;
          if (was !== el.clientWidth) measured.current.clear();
          return el.clientWidth;
        });
    };
    see();
    const watch = new ResizeObserver(see);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    let live = true;
    void document.fonts?.ready.then(() => {
      if (!live) return;
      remeasure();
      measured.current.clear();
      redraw((n) => n + 1);
    });
    return () => void (live = false);
  }, []);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const see = () => {
      frame = 0;
      const top = Math.floor((el.scrollTop - NEAR) / STEP) * STEP;
      const end = top + Math.ceil((el.clientHeight + 2 * NEAR) / STEP + 1) * STEP;
      setSpan((was) => (was[0] === top && was[1] === end ? was : [top, end]));
    };
    const moved = () => (frame ||= requestAnimationFrame(see));
    see();
    el.addEventListener("scroll", moved, { passive: true });
    const forgets = keepsPlace(el);
    return () => {
      forgets();
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", moved);
    };
  }, [scroller]);

  const grid = useMemo(() => gridFor(width || 358, isWide()), [width]);
  const { places, height } = lay(cards, grid, measured.current);
  const near = cards.filter((card) => {
    const p = places.get(card.key);
    return p && p.y + p.height > span[0] - 200 && p.y < span[1];
  });

  // ── what is new is dealt; what was here moves ────────────────────────────
  const seen = useRef<Set<string> | null>(null);
  const cells = useRef(new Map<string, HTMLDivElement>());
  const [settled, setSettled] = useState(false);
  useLayoutEffect(() => {
    if (!width) return;
    // The first paint lays cards out; only a change after it moves them.
    let changed = false;
    for (const [key, cell] of cells.current) {
      const real = (cell.firstElementChild as HTMLElement | null)?.offsetHeight;
      const place = places.get(key);
      if (real && place && Math.abs(real - place.height) > 1) {
        measured.current.set(key, real);
        changed = true;
      }
    }
    const before = seen.current;
    const fresh = near.filter((card) => !before?.has(card.key));
    if (fresh.length) {
      const order = fresh
        .map((card) => ({ key: card.key, at: places.get(card.key) }))
        .sort(
          (a, b) => (a.at?.y ?? 0) + (a.at?.x ?? 0) / 10 - (b.at?.y ?? 0) - (b.at?.x ?? 0) / 10,
        );
      order.forEach(({ key }, i) => {
        // Far down, or scrolled to: it is just there.
        const card = cells.current.get(key)?.firstElementChild as HTMLElement | null;
        const box = card?.getBoundingClientRect();
        if (card && box && box.top < innerHeight && box.bottom > 0) dealt(card, i);
      });
    }
    seen.current = new Set([...(before ?? []), ...cards.map((c) => c.key)]);
    if (changed) redraw((n) => n + 1);
  }, [width, near, cards, places]);
  useEffect(() => {
    if (!width || !cards.length) return;
    const id = setTimeout(() => setSettled(true), 60);
    return () => clearTimeout(id);
  }, [width, cards.length]);
  // Turning the phone lays everything out anew, with no journey.
  useEffect(() => setSettled(false), [width]);

  const keep = useCallback((key: string, el: HTMLDivElement | null) => {
    if (el) cells.current.set(key, el);
    else cells.current.delete(key);
  }, []);

  const blanks = bones
    ? Array.from({ length: bones }, (_, i) => ({
        x: (i % grid.columns) * (grid.width + grid.gap),
        i,
      }))
    : [];
  return (
    <div
      ref={box}
      className="table"
      data-settled={settled || undefined}
      data-held={held ? "" : undefined}
      data-dealing={dealing || undefined}
      style={{ height: bones ? "100vh" : height }}
    >
      {!bones &&
        width > 0 &&
        near.map((card) => {
          const p = places.get(card.key);
          return (
            <div
              key={card.key}
              ref={(el) => keep(card.key, el)}
              className="cell"
              data-held={held !== null && card.item?.id === held ? "" : undefined}
              style={{ width: grid.width, transform: `translate3d(${p?.x}px, ${p?.y}px, 0)` }}
            >
              {card.item ? (
                <Card item={card.item} width={grid.width} done={done} />
              ) : (
                <PlainCard entry={card.entry} />
              )}
            </div>
          );
        })}
      {blanks.map(({ x, i }) => {
        const [colour, art, tall] = SHAPES[i % SHAPES.length] as (typeof SHAPES)[number];
        const row = Math.floor(i / grid.columns);
        const y = Array.from(
          { length: row },
          (_, r) =>
            (
              SHAPES[
                (r * grid.columns + (i % grid.columns)) % SHAPES.length
              ] as (typeof SHAPES)[number]
            )[2] + grid.gap,
        ).reduce((a, b) => a + b, 0);
        return (
          <div
            key={i}
            className="cell bone"
            aria-hidden
            style={{ width: grid.width, height: tall, transform: `translate3d(${x}px, ${y}px, 0)` }}
          >
            <Bones colour={colour} height={art} width={grid.width} delay={i} />
            <span style={{ width: "52%", height: 9 }} />
            <span style={{ width: "80%", height: 17, background: `var(--${colour})` }} />
            <span style={{ width: "85%", height: 9 }} />
            <span style={{ width: "64%", height: 9 }} />
          </div>
        );
      })}
    </div>
  );
}
/** The blank sheets: colour, height of the picture, height of the whole. */
const SHAPES = [
  ["peri", 118, 270],
  ["rose", 84, 236],
  ["lil", 150, 262],
  ["peri", 96, 267],
  ["pis", 88, 222],
  ["peri", 132, 284],
] as const;

/** Dealt onto the table: a small overshoot, each after the one before. */
function dealt(card: HTMLElement | null, order: number): void {
  move(
    card,
    [
      { opacity: 0, transform: `translateY(46px) rotate(${order % 2 ? -3 : 3}deg) scale(0.96)` },
      { opacity: 1, offset: 0.25 },
      { opacity: 1, transform: "none" },
    ],
    { duration: ms("deal"), delay: Math.min(order, 14) * 40 },
  );
}
