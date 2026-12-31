// One card: open it, finish it, push it off the table, or hold it for the menu.
import type { CatalogueEntry, Item } from "@cascade/shared/api";
import { memo, useRef } from "react";
import { effects } from "@/lib/client/effects-later";
import { artUrl } from "@/lib/client/art";
import { useApp } from "@/lib/client/go";
import { artHeight, COLOUR, cut } from "@/lib/client/masonry";
import { EASE, move, ms } from "@/lib/motion";
import { Icon } from "./paper";
import { openEntry, openItem } from "./reader-open";

const HOLD = 420;
const SLACK = 9;
/** Pushed this far, or this fast (pixels a millisecond), a card goes. */
const FAR = 0.35;
const FAST = 0.55;

/** `later` alone is how a device that has not caught up still says it. */
export const isSaved = (i: Item): boolean => i.kept || i.state === "later";

/** A picture is here: one that was waited for comes in softly, one that was kept is just there. */
const came = (el: HTMLElement) => {
  const late = el.getAnimations().some((a) => Number(a.currentTime) > 200);
  el.dataset.here = late ? "late" : "";
};

export const cardOf = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`.tab[data-on] [data-item="${CSS.escape(id)}"]`);
/** After the page has drawn what was just changed. */
export const soon = (act: () => void): void =>
  void requestAnimationFrame(() => requestAnimationFrame(act));

/** Finishes an item from wherever its card is, with the fold and the boat; undo brings both back. */
export function useFinish(): (id: string) => void {
  const app = useApp();
  return (id) => {
    // In Saved it stays where it is, and says that it is read.
    if (app.view.value.tab !== "saved") void effects()?.foldAway(cardOf(id));
    app.done(id, () => soon(() => void effects()?.unfold(cardOf(id))));
  };
}

function useGestures(id: string) {
  const app = useApp();
  const hand = useRef<{
    x: number;
    y: number;
    id: number;
    on: boolean;
    timer: ReturnType<typeof setTimeout>;
    last: [number, number][];
    under: HTMLDivElement | null;
  } | null>(null);
  /** A press that became a push or a hold is not a click as well. */
  const spent = useRef(false);

  const end = (el: HTMLElement, event: React.PointerEvent | null) => {
    const h = hand.current;
    hand.current = null;
    if (!h) return;
    clearTimeout(h.timer);
    if (!h.on) return;
    const dx = event ? event.clientX - h.x : 0;
    const [first] = h.last;
    const speed =
      event && first ? (event.clientX - first[0]) / Math.max(1, event.timeStamp - first[1]) : 0;
    const gone =
      event &&
      (Math.abs(dx) > el.offsetWidth * FAR ||
        (Math.abs(speed) > FAST && Math.sign(speed) === Math.sign(dx) && Math.abs(dx) > 24));
    h.under?.remove();
    el.style.translate = el.style.rotate = "";
    delete el.dataset.pushed;
    if (gone) {
      const direction = dx > 0 ? 1 : -1;
      void effects()?.flyOff(el, direction, dx);
      app.remove(id, () => soon(() => effects()?.slideBack(cardOf(id), direction)));
    } else
      move(
        el,
        [{ transform: `translateX(${dx}px) rotate(${dx / 14}deg)` }, { transform: "none" }],
        { duration: ms("remove"), easing: EASE.lively, calm: [{}, {}] },
      );
  };

  return {
    spent,
    handlers: {
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        spent.current = false;
        if (e.button || !e.isPrimary) return;
        const began = performance.now();
        let late = false;
        const held = () => {
          if (hand.current !== h || h.on) return;
          // The clock itself was held up, and so was word of the finger: that comes first.
          if (!late && performance.now() - began > HOLD + 50) {
            late = true;
            h.timer = setTimeout(held, 60);
            return;
          }
          hand.current = null;
          spent.current = true;
          app.view.set({ menu: { item: id } });
        };
        // Once more round: a finger that moved while the page was busy has not held still.
        const h = {
          x: e.clientX,
          y: e.clientY,
          id: e.pointerId,
          on: false,
          last: [] as [number, number][],
          under: null,
          timer: setTimeout(() => (h.timer = setTimeout(held, 40)), HOLD - 40),
        };
        hand.current = h;
      },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        const h = hand.current;
        if (!h || h.id !== e.pointerId) return;
        const [dx, dy] = [e.clientX - h.x, e.clientY - h.y];
        const el = e.currentTarget;
        if (!h.on) {
          if (Math.abs(dy) > SLACK && Math.abs(dy) >= Math.abs(dx)) {
            clearTimeout(h.timer);
            hand.current = null;
            return;
          }
          if (Math.abs(dx) < SLACK) return;
          h.on = spent.current = true;
          clearTimeout(h.timer);
          el.setPointerCapture(e.pointerId);
          el.dataset.pushed = "";
          h.under = effects()?.slip() ?? null;
          if (h.under) {
            if (dx < 0) h.under.dataset.left = "";
            el.before(h.under);
          }
        }
        h.last.push([e.clientX, e.timeStamp]);
        while (h.last.length > 1 && e.timeStamp - (h.last[0]?.[1] ?? 0) > 90) h.last.shift();
        el.style.translate = `${dx}px 0`;
        el.style.rotate = `${dx / 14}deg`;
        if (h.under) h.under.style.opacity = String(Math.min(1, Math.abs(dx) / 50));
      },
      onPointerUp: (e: React.PointerEvent<HTMLElement>) => end(e.currentTarget, e),
      onPointerCancel: (e: React.PointerEvent<HTMLElement>) => end(e.currentTarget, null),
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        // On a phone the hold has its own clock; this is the right button, or the menu key.
        if (hand.current) return;
        app.view.set({ menu: { item: id } });
      },
      onDragStart: (e: React.DragEvent) => e.preventDefault(),
    },
  };
}

export const Card = memo(function Card({
  item,
  width,
  done = true,
}: {
  item: Item;
  width: number;
  done?: boolean;
}) {
  const app = useApp();
  const finish = useFinish();
  const { spent, handlers } = useGestures(item.id);
  return (
    <article
      className="card"
      data-item={item.id}
      data-saved={isSaved(item) || undefined}
      data-colour={COLOUR[item.kind]}
      style={{ "--colour": `var(--${COLOUR[item.kind]})` } as React.CSSProperties}
      {...handlers}
    >
      <button
        type="button"
        className="card-open"
        aria-haspopup="dialog"
        onClick={(e) => {
          if (spent.current) return void (spent.current = false);
          openItem(app, item.id, e.currentTarget.parentElement);
        }}
      >
        <img
          className="art"
          src={artUrl(item.art, "card")}
          alt=""
          draggable={false}
          decoding="async"
          onLoad={(e) => came(e.currentTarget)}
          onError={(e) => came(e.currentTarget)}
          style={{ height: artHeight(item, width), objectPosition: cut(item).position }}
        />
        <span className="card-text">
          <span className="card-label">{item.label}</span>
          <span className="card-title">{item.title}</span>
          {item.blurb && <span className="card-blurb">{item.blurb}</span>}
          <span className="card-minutes">{item.minutes} min</span>
        </span>
      </button>
      <button
        type="button"
        className="card-x"
        aria-label={`Remove ${item.title}`}
        title="Remove"
        onClick={() => {
          void effects()?.flyOff(cardOf(item.id), 1);
          app.remove(item.id, () => soon(() => effects()?.slideBack(cardOf(item.id), 1)));
        }}
      >
        <span>
          <Icon name="x" size={16} width={2.4} />
        </span>
      </button>
      {item.kept && item.state === "finished" ? (
        <span className="card-read">
          <Icon name="check" size={14} width={2.6} />
          Read
        </span>
      ) : done ? (
        <button
          type="button"
          className="card-done"
          aria-label={`Done with ${item.title}`}
          title="Done with it"
          onClick={() => finish(item.id)}
        >
          <span>
            <Icon name="check" size={16} width={2.4} />
          </span>
        </button>
      ) : null}
    </article>
  );
});

/** Something of the library that is not here yet: only its name, on plain paper. */
export const PlainCard = memo(function PlainCard({ entry }: { entry: CatalogueEntry }) {
  const app = useApp();
  const what = { scp: "SCP page", tale: "SCP tale", group: "SCP group piece", wiki: "Wikipedia" }[
    entry.kind
  ];
  return (
    <article
      className="card plain"
      data-key={entry.key}
      style={{ background: `var(--${entry.class === "Pending" ? "lil" : COLOUR[entry.kind]})` }}
    >
      <button
        type="button"
        className="card-open"
        aria-haspopup="dialog"
        onClick={(e) => openEntry(app, entry, e.currentTarget.parentElement)}
      >
        <span className="card-label">
          {what}
          {entry.class ? `, ${entry.class}` : entry.author ? ` by ${entry.author}` : ""}
        </span>
        <span className="card-title">{entry.title}</span>
        {entry.blurb && <span className="card-blurb">{entry.blurb}</span>}
        <span className="card-minutes">
          {entry.minutes
            ? `${entry.minutes} min`
            : entry.words
              ? `${Math.max(1, Math.round(entry.words / 230))} min`
              : "Fetched when you open it"}
        </span>
      </button>
    </article>
  );
});
