"use client";
// Demo mode: the whole app with invented things, in this page alone. The app is the live one to the last
// pixel; what the demo has of its own lies over it, and folds into a dot (sign.tsx, bar.tsx). The journeys
// are all of Cascade as walks through it that go by themselves.
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { again, late } from "@/lib/client/again";
import { forgetful } from "@/lib/client/device";
import { onHop } from "@/lib/client/hop";
import { keepDemo } from "@/lib/demo/door";
import { Keeps } from "../keeps";
import { Shell } from "../shell";
import type { Card, Page } from "./player";
import type * as Playing from "./player";
import { Sign } from "./sign";
import "./demo.css";

const Setup = late(() => import("../setup"), "Setup");
const SignIn = late(() => import("../sign-in"), "SignIn");
const Journeys = late(() => import("./journeys-list"), "Journeys");
const Bar = late(() => import("./bar"), "Bar");
/** The invented things, and what plays the journeys, come after the page. */
const playing = () => again(() => import("./player"));

const NO_BOX = { display: "contents" } as const;

export function Demo() {
  const [page, setPage] = useState<{ on: Page; turn: number } | null>(null);
  const [card, setCard] = useState<(Card & { gone?: boolean }) | null>(null);
  const [m, setModule] = useState<typeof Playing | null>(null);
  useEffect(() => {
    // Before anything of the app is made: from here on it keeps nothing, and asks nobody.
    let told: (typeof Playing)["remembers"] | undefined;
    forgetful((key, value) => told?.(key, value));
    const open = (on: Page) =>
      flushSync(() => setPage((was) => ({ on, turn: (was?.turn ?? 0) + 1 })));
    let is = true;
    void playing().then(async (found) => {
      if (!is) return;
      told = found.remembers;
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
    // (Neither of the two has a box: the app is where the page itself would have it.)
    <div className="demo-root" style={NO_BOX}>
      {page && m && (
        <div className="demo-stage" style={NO_BOX} key={page.turn}>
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
          <i className="demo-foot" aria-hidden />
        </div>
      )}
    </div>
  );
}

/** What lies over the app: the sign, the list, or the bar of the journey that plays. */
function Over({ m: { player, ENDED, world } }: { m: typeof Playing }) {
  const now = useSyncExternalStore(player.listen, player.now, () => undefined);
  const [isListed, setListed] = useState(false);
  const isPlaying = now !== undefined;
  useEffect(() => {
    const show = () => setListed(true);
    addEventListener(ENDED, show);
    return () => {
      removeEventListener(ENDED, show);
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
  return (
    <>
      {isListed && (
        <Suspense>
          <Journeys
            start={(...which) => {
              setListed(false);
              player.start(...which);
            }}
            close={() => setListed(false)}
          />
        </Suspense>
      )}
      <Sign passcode={() => world.passcode} isCovered={isListed} openList={() => setListed(true)} />
    </>
  );
}
