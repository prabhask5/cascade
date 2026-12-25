"use client";
// The app on the screen: three tabs that stay as they were left, and layers over them.
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { App, type Tab } from "@/lib/client/app";
import { AppContext, close, followHistory, open, useApp, useStore, useView } from "@/lib/client/go";
import { useLive } from "@/lib/client/live";
import { fetchEffects } from "@/lib/client/effects-later";
import { EASE, move } from "@/lib/motion";
import { Block, Browse } from "./browse";
import { Mini } from "./mini";
import { Boat, Edge, Icon, type IconName } from "./paper";

// What lies over the tabs is fetched just after the first paint: by the time a card is touched
// it is here, and the first paint did not wait for it.
const PARTS = [
  () => import("./reader"),
  () => import("./player"),
  () => import("./saved"),
  () => import("./search"),
  () => import("./sources"),
  () => import("./listen"),
  () => import("./menu"),
  () => import("./overlays"),
  () => import("./lock"),
] as const;
const Reader = lazy(() => PARTS[0]().then((m) => ({ default: m.Reader })));
const PlayerSheet = lazy(() => PARTS[1]().then((m) => ({ default: m.PlayerSheet })));
const DeskPlayer = lazy(() => PARTS[1]().then((m) => ({ default: m.DeskPlayer })));
const Saved = lazy(() => PARTS[2]().then((m) => ({ default: m.Saved })));
const Listen = lazy(() => PARTS[5]().then((m) => ({ default: m.Listen })));
const Menu = lazy(() => PARTS[6]().then((m) => ({ default: m.Menu })));
const Toast = lazy(() => PARTS[7]().then((m) => ({ default: m.Toast })));
const SignalStrip = lazy(() => PARTS[7]().then((m) => ({ default: m.SignalStrip })));
const Lock = lazy(() => PARTS[8]().then((m) => ({ default: m.Lock })));
const FirstOpen = lazy(() => import("./first").then((m) => ({ default: m.FirstOpen })));
const Search = lazy(() => PARTS[3]().then((m) => ({ default: m.Search })));
const Sources = lazy(() => PARTS[4]().then((m) => ({ default: m.Sources })));

const TABS: readonly [Tab, IconName, string][] = [
  ["browse", "cards", "Browse"],
  ["listen", "ear", "Listen"],
  ["saved", "save", "Saved"],
];

export function Shell({ make }: { make?: () => App }) {
  const [app] = useState(() => (make ? make() : new App()));
  const [on, setOn] = useState(false);
  useEffect(() => {
    const stop = followHistory(app);
    setOn(true);
    void app.start();
    for (const part of PARTS) void part().catch(() => {});
    void fetchEffects().catch(() => {});
    // For the tests and for whoever looks for trouble: what the page works with.
    (window as { cascade?: App }).cascade = app;
    return () => {
      stop();
      app.stop();
    };
  }, [app]);
  return (
    <AppContext value={app}>
      <Screen />
      {on && !app.backend.demo && (
        <Suspense>
          <Lock />
        </Suspense>
      )}
    </AppContext>
  );
}

function Screen() {
  const app = useApp();
  const tab = useView((v) => v.tab);
  const layers = useView((v) => v.layers);
  const signal = useView((v) => v.signal);
  const signedOut = useView((v) => v.signedOut);
  const held = useView((v) => v.menu !== null);
  const [first, setFirst] = useState(false);
  const opening = useView((v) => v.first !== null);
  useEffect(() => {
    if (opening) setFirst(true);
  }, [opening]);
  const demo = app.backend.demo;
  const playing = useLive(app.player.live, (p) => p.episode !== null);
  const top = layers.at(-1);
  const panel = layers.findLast((l) => l === "search" || l === "sources");
  const under = top === "reader" || top === "player" || held;
  // A tab is made when it is first wanted, and then stays as it was left.
  const [made, setMade] = useState<readonly Tab[]>(["browse"]);
  useEffect(() => setMade((m) => (m.includes(tab) ? m : [...m, tab])), [tab]);
  useEffect(() => {
    const id = setTimeout(() => setMade(["browse", "listen", "saved"]), 1500);
    return () => clearTimeout(id);
  }, []);
  useKeys();
  return (
    <div
      className="app"
      data-signal={signal ? "on" : "off"}
      data-top={top}
      data-player={playing || undefined}
    >
      <div className="stage" inert={under}>
        <SideBar />
        <main inert={panel !== undefined}>
          {TABS.map(([id]) =>
            made.includes(id) || id === tab ? <TabPage key={id} id={id} on={id === tab} /> : null,
          )}
        </main>
        {/* These two leave the bar in sight; the reader and the player lie over everything. */}
        <Suspense>{layers.includes("search") && <Search />}</Suspense>
        <Suspense>{layers.includes("sources") && <Sources />}</Suspense>
        <Bar />
      </div>
      <div className="scrim" aria-hidden />
      {layers.includes("reader") && (
        <Layer on={top === "reader"}>
          <Reader />
        </Layer>
      )}
      {layers.includes("player") && (
        <Layer on={top === "player"}>
          <PlayerSheet />
        </Layer>
      )}
      <div className="desk-strip">
        <Suspense>
          <DeskPlayer openPlayer={() => open(app, "player")} />
        </Suspense>
      </div>
      <div className="lower">
        <Suspense>
          <SignalStrip />
          <Toast />
        </Suspense>
      </div>
      <Suspense>{held && <Menu />}</Suspense>
      <div id="above" aria-hidden />
      {first && (
        <Suspense>
          <FirstOpen />
        </Suspense>
      )}
      {signedOut && !demo && <SignedOut />}
    </div>
  );
}
const Layer = ({ on, children }: { on: boolean; children: React.ReactNode }) => (
  <div className="layer" inert={!on}>
    <Suspense>{children}</Suspense>
  </div>
);

function TabPage({ id, on }: { id: Tab; on: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const was = useRef(on);
  useEffect(() => {
    if (on && !was.current)
      move(
        box.current,
        [
          { opacity: 0, transform: "translateY(10px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 240, easing: EASE.out },
      );
    was.current = on;
  }, [on]);
  return (
    <div className="tab" data-on={on || undefined} inert={!on} ref={box}>
      {id === "browse" ? (
        <>
          <NoSources />
          <Browse />
        </>
      ) : id === "listen" ? (
        <Suspense>
          <Listen />
        </Suspense>
      ) : (
        <Suspense>
          <Saved />
        </Suspense>
      )}
    </div>
  );
}

/** Setup was left before anything was chosen. */
function NoSources() {
  const none = useStore((s) => s.filled && s.sources.length === 0);
  if (!none) return null;
  return (
    <div className="no-sources">
      <Block
        colour="aqua"
        title="What do you like?"
        text="Nothing is switched on yet, so there is nothing to put on the table."
        act="Choose"
        onAct={() => location.assign("/setup")}
      >
        <Boat scale={1.1} style={{ position: "absolute", left: "60%", top: 18 }} />
      </Block>
    </div>
  );
}

const go = (app: App, tab: Tab) => {
  if (app.view.value.layers.length) {
    // From Search or Sources: away with it, and to the tab.
    app.view.set({ tab });
    close();
    return;
  }
  if (app.view.value.tab === tab) {
    // Touched again: back to the top.
    document.querySelector(".tab[data-on] .page")?.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  app.view.set({ tab });
};

/** The bar is the front sheet of paper: a cut, wavy edge with everything else under it. */
function Bar() {
  const app = useApp();
  const tab = useView((v) => v.tab);
  return (
    <>
      <Mini />
      <nav className="bar" aria-label="Main">
        <Edge seed={5} height={26} />
        <div>
          {TABS.map(([id, icon, name]) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? "page" : undefined}
              onClick={() => go(app, id)}
            >
              <Icon name={icon} size={22} width={tab === id ? 2.1 : 1.7} />
              {name}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}

function SideBar() {
  const app = useApp();
  const tab = useView((v) => v.tab);
  const layers = useView((v) => v.layers);
  const at = layers.includes("search") ? "search" : layers.includes("sources") ? "sources" : tab;
  const item = (id: string, icon: IconName, name: string, act: () => void) => (
    <button key={id} type="button" aria-current={at === id ? "page" : undefined} onClick={act}>
      <Icon name={icon} />
      {name}
    </button>
  );
  return (
    <nav className="side" aria-label="Main">
      <p>
        <Boat scale={0.62} bob={false} />
        Cascade
      </p>
      {TABS.map(([id, icon, name]) => item(id, icon, name, () => go(app, id)))}
      {item("search", "search", "Search", () => open(app, "search"))}
      {item("sources", "gear", "Sources", () => open(app, "sources"))}
    </nav>
  );
}

function useKeys() {
  const app = useApp();
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as Element | null)?.closest?.("input, textarea, [role=slider]");
      const { layers, menu } = app.view.value;
      if (document.documentElement.dataset.lock) return;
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
}

/** The session is over. What is on the device can still be read. */
function SignedOut() {
  const app = useApp();
  return (
    <div className="signed-out" role="alertdialog" aria-label="Signed out">
      <span>
        This device was signed out. What you did here is kept, and is sent when you are back in.
      </span>
      <button type="button" className="act" onClick={() => location.assign("/signin")}>
        Sign in
      </button>
      <button type="button" className="act" onClick={() => app.view.set({ signedOut: false })}>
        Later
      </button>
    </div>
  );
}
