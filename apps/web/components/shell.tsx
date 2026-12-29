"use client";
// The app on the screen: three tabs that stay as they were left, and layers over them.
import { Suspense, useEffect, useRef, useState } from "react";
import { again, late } from "@/lib/client/again";
import { App, type Layer, type Tab } from "@/lib/client/app";
import {
  AppContext,
  closeAll,
  followHistory,
  open,
  useApp,
  useStore,
  useView,
} from "@/lib/client/go";
import { useLive } from "@/lib/client/live";
import { home } from "@/lib/client/device";
import { fetchEffects } from "@/lib/client/effects-later";
import { EASE, move } from "@/lib/motion";
import { Browse } from "./browse";
import { Keeps } from "./keeps";
import { Boat, Edge, Icon, type IconName } from "./paper";

// What lies over the tabs is fetched just after the first paint: by the time a card is touched
// it is here, and the first paint did not wait for it.
const PARTS = [
  () => import("./reader"),
  () => import("./player"),
  () => import("./saved"),
  () => import("./search"),
  () => import("./settings/all"),
  () => import("./listen"),
  () => import("./menu"),
  () => import("./overlays"),
  () => import("./lock"),
  () => import("./ask"),
] as const;
/** What the app itself brings in when it is needed: here before the signal goes. */
const LATER = [
  () => import("@/lib/client/messages"),
  () => import("@/lib/client/deal"),
  () => import("@/lib/client/news"),
  () => import("@/lib/client/wave"),
  () => import("@/lib/client/lock-screen"),
  () => import("@cascade/local/bring"),
];
const Reader = late(PARTS[0], "Reader");
const PlayerSheet = late(PARTS[1], "PlayerSheet");
const DeskPlayer = late(PARTS[1], "DeskPlayer");
const Saved = late(PARTS[2], "Saved");
const Listen = late(PARTS[5], "Listen");
const Menu = late(PARTS[6], "Menu");
const Messages = late(PARTS[7], "Messages");
const Mini = late(PARTS[7], "Mini");
const Keys = late(PARTS[7], "Keys");
const NoSources = late(PARTS[7], "NoSources");
const Lock = late(PARTS[8], "Lock");
const FirstOpen = late(() => import("./first"), "FirstOpen");
const Search = late(PARTS[3], "Search");
const Lost = late(() => import("./trouble"), "Lost");
const Ask = late(PARTS[9], "Ask");
/** Settings and the pages behind it: each lies over the one it was opened from. */
const SetLayers = late(PARTS[4], "SetLayers");
const isSet = (layer: Layer) => !["reader", "player", "search"].includes(layer);

const TABS: readonly [Tab, IconName, string][] = [
  ["browse", "cards", "Browse"],
  ["listen", "ear", "Listen"],
  ["saved", "save", "Saved"],
];

/** Should it all break, that is said in its place. */
export const Shell = (props: { make?: () => App; lost?: boolean }) => (
  <Keeps>
    <Whole {...props} />
  </Keeps>
);
function Whole({ make, lost = false }: { make?: () => App; lost?: boolean }) {
  const [app] = useState(() => {
    const app = make ? make() : new App();
    if (lost) app.view.set({ lost });
    return app;
  });
  const [on, setOn] = useState(false);
  useEffect(() => {
    // The app is here (lib/client/opening.ts).
    delete document.documentElement.dataset.coming;
    const stop = followHistory(app);
    setOn(true);
    void app.start();
    for (const part of [...PARTS, ...LATER, fetchEffects]) void again<unknown>(part);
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
  const held = useView((v) => v.menu !== null);
  const [first, setFirst] = useState(false);
  const opening = useView((v) => v.first !== null);
  useEffect(() => {
    if (opening) setFirst(true);
  }, [opening]);
  const nowhere = useView((v) => v.lost);
  const playing = useLive(app.player.live, (p) => p.episode !== null);
  const top = layers.at(-1);
  const panel = layers.findLast((l) => l === "search" || isSet(l));
  const asked = useView((v) => v.asked !== null);
  const under = top === "reader" || top === "player";
  // It takes Safari a moment to follow, so that is told as they begin to leave.
  const deep = useView((v) => under && !v.leaving);
  // A tab is made when it is first wanted, and then stays as it was left.
  const [made, setMade] = useState<readonly Tab[]>(["browse"]);
  useEffect(() => setMade((m) => [...m, tab]), [tab]);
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
      <div className="stage" inert={held || asked}>
        <SideBar />
        <main inert={panel !== undefined || under}>
          {TABS.map(([id]) =>
            (made.includes(id) || id === tab) && !nowhere ? (
              <TabPage key={id} id={id} on={id === tab} />
            ) : null,
          )}
          <Suspense>{nowhere && <Lost />}</Suspense>
        </main>
        {/* These two leave the bar in sight; the reader and the player lie over everything. */}
        <div inert={under}>
          {layers.includes("search") && (
            <Keeps layer="search">
              <Suspense>
                <Search />
              </Suspense>
            </Keeps>
          )}
          <Suspense>{layers.some(isSet) && <SetLayers />}</Suspense>
          <Bar />
        </div>
      </div>
      <div className="scrim" aria-hidden />
      {layers.includes("reader") && (
        <Layer id="reader" on={top === "reader"}>
          <Reader />
        </Layer>
      )}
      {layers.includes("player") && (
        <Layer id="player" on={top === "player"}>
          <PlayerSheet />
        </Layer>
      )}
      {/* Over them: Safari finds nothing where a page lies on it. And another one for each colour, which
          it looks at again. */}
      <i key={deep ? "deep" : "sheet"} className="foot" data-deep={deep || undefined} aria-hidden />
      <div className="desk-strip" inert={top === "player"}>
        <Suspense>
          <DeskPlayer openPlayer={() => open(app, "player")} />
        </Suspense>
      </div>
      <div className="lower">
        <Suspense>
          <Messages />
        </Suspense>
      </div>
      <Suspense>{held && <Menu />}</Suspense>
      <Suspense>{asked && <Ask />}</Suspense>
      <div id="above" aria-hidden />
      {first && (
        <Suspense>
          <FirstOpen />
        </Suspense>
      )}
      <Suspense>
        <Keys />
      </Suspense>
    </div>
  );
}
const Layer = ({ id, on, children }: { id: Layer; on: boolean; children: React.ReactNode }) => (
  <div className="layer" inert={!on}>
    <Keeps layer={id}>
      <Suspense>{children}</Suspense>
    </Keeps>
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
      <Keeps>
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
      </Keeps>
    </div>
  );
}

/** From an address of nothing to the app, with no page to load. */
export function leaveNowhere(app: App): void {
  if (!app.view.value.lost) return;
  history.replaceState(history.state, "", home());
  app.view.set({ lost: false });
}
const go = (app: App, tab: Tab) => {
  leaveNowhere(app);
  if (app.view.value.layers.length) {
    // From whatever lies over the tabs: away with it, and to the tab.
    app.view.set({ tab });
    return closeAll(app);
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
  const at = layers.includes("search") ? "search" : layers.some(isSet) ? "settings" : tab;
  const panel = (layer: Layer) => closeAll(app, () => open(app, layer));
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
      {item("settings", "gear", "Settings", () => panel("settings"))}
    </nav>
  );
}
