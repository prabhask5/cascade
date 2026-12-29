"use client";
// Demo mode: the whole app with invented things, in this page alone. A sign at the top says so and leads
// out of it, and the journeys are all of Cascade as walks through it that go by themselves.
import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import { again, late } from "@/lib/client/again";
import { forgetful } from "@/lib/client/device";
import { onHop } from "@/lib/client/hop";
import { exitDemo, keepDemo } from "@/lib/demo/door";
import { move, over } from "@/lib/motion";
import { Keeps } from "../keeps";
import { Shell } from "../shell";
import type { Card, Page } from "./player";
import type * as Playing from "./player";
import "./demo.css";

const Setup = late(() => import("../setup"), "Setup");
const SignIn = late(() => import("../sign-in"), "SignIn");
const Journeys = late(() => import("./journeys-list"), "Journeys");
const Bar = late(() => import("./bar"), "Bar");
/** The invented things, and what plays the journeys, come after the page. */
const playing = () => again(() => import("./player"));

export function Demo() {
  const [page, setPage] = useState<{ on: Page; turn: number } | null>(null);
  const [card, setCard] = useState<(Card & { gone?: boolean }) | null>(null);
  const [m, setModule] = useState<typeof Playing | null>(null);
  useEffect(() => {
    // Before anything of the app is made: from here on it keeps nothing, and asks nobody.
    forgetful();
    const open = (on: Page) =>
      flushSync(() => setPage((was) => ({ on, turn: (was?.turn ?? 0) + 1 })));
    let is = true;
    void playing().then(async (found) => {
      if (!is) return;
      found.standIn();
      found.onStage({
        open,
        card: (next) => setCard((was) => (next ? next : was && { ...was, gone: true })),
      });
      setModule(found);
      const named = /\/(signin|setup)$/.exec(location.pathname)?.[1] as Page | undefined;
      await found.opens(named ?? "app", {
        before: () => {
          if (named === "setup") found.world.setup = { stage: "connect" };
          if (named === "signin") found.world.signedIn = false;
        },
      });
    });
    // From setup or signing in to the app, and back: in this page, with the server as it is.
    onHop((to) => {
      history.replaceState(null, "", to);
      const on = (/\/(signin|setup)(\?|$)/.exec(to)?.[1] ?? "app") as Page;
      void playing().then((found) => found.leads(on));
    });
    void keepDemo().catch(() => {});
    return () => {
      is = false;
      onHop(null);
    };
  }, []);
  return (
    <div className="demo-root">
      {page && m && (
        <div className="demo-stage" key={page.turn}>
          <Suspense>
            {page.on === "setup" ? (
              <Keeps>
                <Setup />
              </Keeps>
            ) : page.on === "signin" ? (
              <Keeps>
                <SignIn />
              </Keeps>
            ) : (
              <Shell make={m.demoApp} lost={page.on === "lost"} />
            )}
          </Suspense>
        </div>
      )}
      {/* `?plain`: the app alone, for the comparison with the board. */}
      {m && page && !location.search.includes("plain") && <Over m={m} />}
      {card && (
        <div
          className="demo-card"
          data-journey
          data-gone={card.gone || undefined}
          onAnimationEnd={() => card.gone && setCard(null)}
          role="status"
        >
          <div>
            <strong>{card.name}</strong>
            <p>{card.about}</p>
          </div>
        </div>
      )}
    </div>
  );
}

/** What lies over the app: the sign with the list, or the bar of the journey that plays. */
function Over({ m: { player, ENDED, world } }: { m: typeof Playing }) {
  const now = useSyncExternalStore(player.listen, player.now, () => undefined);
  const [open, setOpen] = useState(false);
  const [asks, setAsks] = useState(false);
  const sign = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLElement>(null);
  const isPlaying = now !== undefined;
  // Before it is painted, or it would be seen in its place for a frame first.
  useLayoutEffect(() => {
    if (!isPlaying)
      move(sign.current, [{ transform: "translateY(-70px)" }, { transform: "none" }], {
        duration: 340,
        easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
      });
  }, [isPlaying]);
  useEffect(() => {
    const show = () => setOpen(true);
    addEventListener(ENDED, show);
    // Where a passcode is asked for, the sign says it.
    const look = () => setAsks(document.querySelector(".demo-stage .code") !== null);
    look();
    const watching = new MutationObserver(look);
    watching.observe(document.querySelector(".demo-root") as Element, {
      childList: true,
      subtree: true,
    });
    return () => {
      removeEventListener(ENDED, show);
      watching.disconnect();
      player.leave();
    };
  }, [ENDED, player]);
  // What is typed meanwhile is not for the app: the space bar is a touch, and nothing else is anything.
  useEffect(() => {
    if (!isPlaying) return;
    const typed = (event: KeyboardEvent) => {
      if (!event.isTrusted || event.metaKey || event.ctrlKey || event.altKey) return;
      if ((event.target as Element).closest(".demo-bar") || event.key === "Tab") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === " " && !event.repeat) player.stand(!player.now()?.held);
    };
    // (The pane ends just above the foot of the page, which Safari has to see. A touch there is one, too.)
    const touched = (event: Event) => {
      if (!event.isTrusted || !(event.target as Element).closest(".demo-stage")) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.type === "click") player.stand(!player.now()?.held);
    };
    addEventListener("keydown", typed, true);
    addEventListener("pointerdown", touched, true);
    addEventListener("click", touched, true);
    return () => {
      removeEventListener("keydown", typed, true);
      removeEventListener("pointerdown", touched, true);
      removeEventListener("click", touched, true);
    };
  }, [isPlaying, player]);

  if (now)
    return (
      <>
        {/* Lies over the app while a journey plays: touched, everything stands still. */}
        <button
          type="button"
          className="demo-pane"
          data-journey
          aria-label={now.held ? "Go on, on the page" : "Stand still, on the page"}
          tabIndex={-1}
          onClick={() => player.stand(!now.held)}
        >
          <span data-on={now.held || undefined}>Touch to go on</span>
        </button>
        <Suspense>
          <Bar playing={now} />
        </Suspense>
      </>
    );
  const close = async () => {
    await over(
      move(list.current, [{ opacity: 1 }, { opacity: 0, transform: "translateY(-14px)" }], {
        duration: 160,
        easing: "ease-in",
        fill: "forwards",
      }),
    );
    setOpen(false);
  };
  return (
    <>
      {open && (
        <Suspense>
          <Journeys
            ref_={list}
            start={(...which) => {
              setOpen(false);
              player.start(...which);
            }}
            close={() => void close()}
          />
        </Suspense>
      )}
      <div className="demo-sign" ref={sign} role="region" aria-label="The demo">
        <p>{asks ? `Code: ${world.passcode}` : "Demo"}</p>
        <button
          type="button"
          className="show"
          aria-expanded={open}
          onClick={() => (open ? void close() : setOpen(true))}
        >
          {open ? "Close" : "Journeys"}
        </button>
        <button type="button" className="out" onClick={exitDemo}>
          Exit
        </button>
      </div>
    </>
  );
}
