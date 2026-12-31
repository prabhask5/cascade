// What the app says by itself, and what the keys do.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { hop } from "@/lib/client/hop";
import { again } from "@/lib/client/again";
import { home } from "@/lib/client/device";
import { close, open, useApp, useStore, useView } from "@/lib/client/go";
import { useLive } from "@/lib/client/live";
import type { Slip } from "@/lib/client/messages";
import { EASE, move, over } from "@/lib/motion";
import { Block } from "./block";
import { Boat, Icon } from "./paper";
import { useWaits } from "./waits";

export { Mini } from "./mini";

/** What the app says by itself: a box at the foot of the page, one at a time, which moves nothing on
 *  it. And while there is no signal, a small sign that says so. */
export function Messages() {
  const slip = useView((v) => v.slips[0]);
  const signal = useView((v) => v.signal);
  const waiting = useStore((s) => s.waiting);
  const app = useApp();
  // The box about the signal folds up into the sign. Until it does there is no sign.
  const [folding, setFolding] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => {
      void again(() => import("@/lib/client/messages")).then((m) => {
        if (m.wantsHome()) void app.tell((w) => w.home());
      });
    }, 6000);
    return () => clearTimeout(id);
  }, [app]);
  const sign = signal ? "" : `No signal${waiting ? `, ${waiting} waiting` : ""}`;
  const about = slip?.about === "signal";
  useEffect(() => {
    if (!about) setFolding(false);
  }, [about]);
  return (
    <>
      {sign && (!about || folding) && (
        <p className="no-signal" role="status">
          {sign}
        </p>
      )}
      {slip && (
        <Box
          key={slip.about + slip.text}
          slip={slip}
          folds={sign !== "" && about}
          onFold={() => setFolding(true)}
          onGone={() => {
            // Another may have come about the same while this one left.
            if (app.view.value.slips[0] === slip) app.unsay(slip.about);
          }}
        />
      )}
      <News />
    </>
  );
}

function Box({
  slip,
  folds,
  onFold,
  onGone,
}: {
  slip: Slip;
  folds: boolean;
  onFold: () => void;
  onGone: () => void;
}) {
  const waiting = useStore((s) => s.waiting);
  useLive(useApp().shelf.live, (all) => all);
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef({ folds, onFold, onGone });
  useLayoutEffect(() => {
    latest.current = { folds, onFold, onGone };
  });
  const leave = async (isOver = false) => {
    const { folds, onFold } = latest.current;
    if (isOver && folds) onFold();
    await over(
      move(
        box.current,
        isOver && folds
          ? [
              { opacity: 1, transform: "none" },
              { opacity: 0, transform: "scale(0.44, 0.62)" },
            ]
          : [{ opacity: 1 }, { opacity: 0, transform: "translateY(20px)" }],
        {
          duration: isOver && folds ? 360 : 180,
          easing: isOver && folds ? EASE.inOut : "ease-in",
          fill: "forwards",
        },
      ),
    );
    latest.current.onGone();
  };
  useLayoutEffect(
    () =>
      void move(
        box.current,
        [
          { opacity: 0, transform: "translateY(36px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 380 },
      ),
    [],
  );
  useEffect(() => {
    if (slip.stays === undefined) return;
    const timer = setTimeout(() => void leave(true), slip.stays);
    return () => clearTimeout(timer);
  }, [slip]);
  const [waits, wait] = useWaits();
  const more = typeof slip.more === "function" ? slip.more(waiting) : slip.more;
  return (
    <div className="message" ref={box} role="status" data-dot={slip.dot}>
      <span>
        {slip.text}
        {more && <small>{more}</small>}
      </span>
      {slip.action && (
        <button
          type="button"
          data-waits={waits !== null || undefined}
          aria-busy={waits !== null || undefined}
          onClick={() => {
            if (waits) return;
            if (!slip.action?.waits) {
              void leave();
              return void slip.action?.run();
            }
            const { run } = slip.action;
            void wait("it", async () => run()).then((well) => well && leave());
          }}
        >
          {slip.action.name}
        </button>
      )}
      {slip.stays === undefined && !slip.state && (
        <button
          type="button"
          className="away"
          aria-label="Put this away"
          onClick={() => {
            slip.onAway?.();
            void leave();
          }}
        >
          <Icon name="x" size={18} width={2.2} />
        </button>
      )}
      {/* How long there is still for undoing it. */}
      {slip.action && slip.stays !== undefined && (
        <i style={{ animationDuration: `${slip.stays}ms` }} />
      )}
    </div>
  );
}

/** What was done on another device happens in its place, with a line of light around it. */
function News() {
  const app = useApp();
  const news = useView((v) => v.news);
  useEffect(() => {
    if (!news) return;
    const places = [
      ...news.items.map((id) => `[data-item="${id}"]`),
      ...news.listens.map((l) => `[data-number="${l.number}"]`),
      ...news.sources.map((id) => `[data-source="${id}"]`),
    ];
    // Once it is drawn as it is now.
    // (More of it may come meanwhile: each is shown.)
    setTimeout(() => {
      for (const place of places.slice(0, 6))
        for (const at of document.querySelectorAll(`.tab[data-on] ${place}, .panel ${place}`))
          glow(at);
      const table = document.querySelector<HTMLElement>(".tab[data-on] .page");
      // They have come, and are not under the thumb of whoever has scrolled down.
      if (news.come.length && app.view.value.tab === "browse" && (table?.scrollTop ?? 0) > 240)
        void app.tell((w) =>
          w.more(news.come.length, () => table?.scrollTo({ top: 0, behavior: "smooth" })),
        );
    }, 60);
  }, [app, news]);
  return null;
}
function glow(at: Element): void {
  const light = document.createElement("i");
  light.className = "glow";
  light.ariaHidden = "true";
  at.append(light);
  const frames = [
    { opacity: 0, transform: "scale(1.05)" },
    { opacity: 1, transform: "none", offset: 0.18 },
    { opacity: 1, transform: "none", offset: 0.6 },
    { opacity: 0, transform: "none" },
  ];
  move(light, frames, { duration: 1900, easing: "ease-out", fill: "both" });
  // (Without movement it is there, and goes.)
  setTimeout(() => light.remove(), 1950);
}

/** Nothing is switched on. */
export function NoSources() {
  return (
    <div className="no-sources">
      <Block
        colour="aqua"
        title="What do you like?"
        text="Nothing is switched on yet, so there is nothing to put on the table."
        act="Choose"
        onAct={() => hop(home("setup"))}
      >
        <Boat scale={1.1} style={{ position: "absolute", left: "60%", top: 18 }} />
      </Block>
    </div>
  );
}

/** What the keys do, wherever one is. */
export function Keys() {
  const app = useApp();
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as Element | null)?.closest?.("input, textarea, [role=slider]");
      const { layers, menu, asked } = app.view.value;
      // What is asked is answered first, also before its window has come.
      if (document.documentElement.dataset.lock || asked) return;
      if (e.key === "Escape" && !menu && layers.length && !e.defaultPrevented) return close();
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/" && !layers.includes("search")) {
        e.preventDefault();
        open(app, "search");
      } else if (
        e.key === " " &&
        app.player.live.value.episode &&
        !(e.target as Element | null)?.closest?.("button, a, summary")
      ) {
        if (layers.at(-1) === "reader") return;
        e.preventDefault();
        app.player.toggle();
      }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [app]);
  return null;
}
