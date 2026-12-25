"use client";
// The app on the screen: three tabs that stay as they were left, and layers over them.
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { App, type Layer, type Tab } from "@/lib/client/app";
import { AppContext, close, followHistory, open, useApp, useStore, useView } from "@/lib/client/go";
import { useLive } from "@/lib/client/live";
import { fetchEffects } from "@/lib/client/effects-later";
import { EASE, move } from "@/lib/motion";
import { Browse } from "./browse";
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
  () => import("./connection"),
] as const;
const Reader = lazy(() => PARTS[0]().then((m) => ({ default: m.Reader })));
const PlayerSheet = lazy(() => PARTS[1]().then((m) => ({ default: m.PlayerSheet })));
const DeskPlayer = lazy(() => PARTS[1]().then((m) => ({ default: m.DeskPlayer })));
const Saved = lazy(() => PARTS[2]().then((m) => ({ default: m.Saved })));
const Listen = lazy(() => PARTS[5]().then((m) => ({ default: m.Listen })));
const Menu = lazy(() => PARTS[6]().then((m) => ({ default: m.Menu })));
const Toast = lazy(() => PARTS[7]().then((m) => ({ default: m.Toast })));
const SignalStrip = lazy(() => PARTS[7]().then((m) => ({ default: m.SignalStrip })));
const Mini = lazy(() => PARTS[7]().then((m) => ({ default: m.Mini })));
const Keys = lazy(() => PARTS[7]().then((m) => ({ default: m.Keys })));
const NoSources = lazy(() => PARTS[7]().then((m) => ({ default: m.NoSources })));
const SignedOut = lazy(() => PARTS[7]().then((m) => ({ default: m.SignedOut })));
const Lock = lazy(() => PARTS[8]().then((m) => ({ default: m.Lock })));
const FirstOpen = lazy(() => import("./first").then((m) => ({ default: m.FirstOpen })));
const Search = lazy(() => PARTS[3]().then((m) => ({ default: m.Search })));
const Sources = lazy(() => PARTS[4]().then((m) => ({ default: m.Sources })));

const Connection = lazy(() => PARTS[9]().then((m) => ({ default: m.Connection })));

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
      {on && (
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
  const playing = useLive(app.player.live, (p) => p.episode !== null);
  const top = layers.at(-1);
  const panel = layers.findLast((l) => l === "search" || l === "sources" || l === "connection");
  const under = top === "reader" || top === "player";
  // A tab is made when it is first wanted, and then stays as it was left.
  const [made, setMade] = useState<readonly Tab[]>(["browse"]);
  useEffect(() => setMade((m) => (m.includes(tab) ? m : [...m, tab])), [tab]);
  useEffect(() => {
    const id = setTimeout(() => setMade(["browse", "listen", "saved"]), 1500);
    return () => clearTimeout(id);
  }, []);
  return (
    <div
      className="app"
      data-signal={signal ? "on" : "off"}
      data-top={top}
      data-player={playing || undefined}
    >
      {/* The menu of a wide window stays in reach: choosing from it folds up what is open. */}
      <div className="stage" inert={held}>
        <SideBar />
        <main inert={panel !== undefined || under}>
          {TABS.map(([id]) =>
            made.includes(id) || id === tab ? <TabPage key={id} id={id} on={id === tab} /> : null,
          )}
        </main>
        {/* These two leave the bar in sight; the reader and the player lie over everything. */}
        <div inert={under}>
          <Suspense>{layers.includes("search") && <Search />}</Suspense>
          <Suspense>{layers.includes("sources") && <Sources />}</Suspense>
          <Suspense>{layers.includes("connection") && <Connection />}</Suspense>
          <Bar />
        </div>
      </div>
      <Suspense>
        <Keys />
      </Suspense>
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
      <div className="desk-strip" inert={top === "player"}>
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
      <Suspense>{signedOut && <SignedOut />}</Suspense>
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
  // Setup was left before anything was chosen.
  const bare = useStore((s) => s.filled && s.sources.length === 0);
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
          <Suspense>{bare && <NoSources />}</Suspense>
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

const go = (app: App, tab: Tab) => {
  const { length } = app.view.value.layers;
  if (length) {
    // From whatever lies over the tabs: away with it, and to the tab.
    app.view.set({ tab });
    return close(length);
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
      <Suspense>
        <Mini />
      </Suspense>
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
  const panel = (layer: Layer) => {
    if (layers.length) close(layers.length, () => open(app, layer));
    else open(app, layer);
  };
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
      {item("search", "search", "Search", () => panel("search"))}
      {item("sources", "gear", "Sources", () => panel("sources"))}
    </nav>
  );
}
