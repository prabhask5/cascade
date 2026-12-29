"use client";
// Demo mode: the whole app with made-up things, in this page alone; the notice at the top that
// says so, and the guide: journeys through all of it, played by a hand that can be seen, and every
// single screen, state and movement there is.
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { App } from "@/lib/client/app";
import { type Begin, demoApp } from "@/lib/client/demo";
import { DEMO_PASSCODE, reset, standIn, world } from "@/lib/client/demo-server";
import { forgetful, home, recall } from "@/lib/client/device";
import { again, late } from "@/lib/client/again";
import { onHop } from "@/lib/client/hop";
import { stampSeen, writeLock } from "@/lib/client/lock";
import { applyTheme } from "@/lib/client/theme";
import { makeVerifier } from "@/lib/client/verifier";
import type { Scene, SCENES, Stage } from "./demo-scenes";
import type { Tour, Where } from "./demo-tour";

import { Shell } from "./shell";

const Setup = late(() => import("./setup"), "Setup");
const SignIn = late(() => import("./sign-in"), "SignIn");
const Guide = late(() => import("./demo-guide"), "Guide");
type Groups = typeof SCENES;
type Theme = Parameters<typeof applyTheme>[0];
let verifier = "";

export function Demo() {
  const [ready, setReady] = useState(false);
  // Pictures of the app alone, for the comparison with the board.
  const [plain, setPlain] = useState(false);
  useEffect(() => {
    // Before anything of the app is made: from here on it keeps nothing, and asks nobody.
    forgetful();
    standIn();
    const html = document.documentElement;
    delete html.dataset.lock;
    delete html.dataset.theme;
    const bare = new URLSearchParams(location.search).has("plain");
    setPlain(bare);
    setReady(true);
    void makeVerifier(DEMO_PASSCODE).then((v) => {
      verifier = v;
      lockable();
    });
  }, []);
  return ready ? <Stand plain={plain} /> : null;
}
/** The device can check the demo's passcode, as one that is signed in can. */
function lockable(): void {
  writeLock({
    verifier,
    length: DEMO_PASSCODE.length,
    after: null,
    version: 1,
    stale: false,
    fails: 0,
    until: 0,
  });
  stampSeen();
}

/** What is on the page: the app, or one of the pages before it. */
interface Page extends Where {
  /** Which scene it is, when it is one. */
  at: number | null;
  turn: number;
}
function Stand({ plain }: { plain: boolean }) {
  // Each time something begins, everything is made anew.
  const [page, setPage] = useState<Page>({ at: null, turn: 0 });
  const { at, turn } = page;
  /** The colours that were there before a scene, or a journey, asked for its own. */
  const own = useRef<Theme | null>(null);
  // Out of the way: the app is then as it is without the demo, to the pixel.
  const [aside, setAside] = useState(plain);
  useEffect(() => {
    if (aside) delete document.documentElement.dataset.demo;
    else document.documentElement.dataset.demo = "";
  }, [aside]);
  const make = useRef((where: Where, theme: Theme | null, n: number | null) => {
    const { hurry } = world;
    reset();
    world.hurry = hurry;
    if (theme) {
      own.current ??= recall<Theme>("theme", "system");
      applyTheme(theme);
    } else if (own.current) {
      applyTheme(own.current);
      own.current = null;
    }
    if (verifier) lockable();
    delete document.documentElement.dataset.lock;
    // Whatever lies over the tabs goes with the app it was opened in.
    history.replaceState(null, "", home(where.on && where.on !== "app" ? where.on : ""));
    where.before?.();
    setPage((p) => ({ ...where, at: n, turn: p.turn + 1 }));
  }).current;
  // From setup or signing in to the app, and back: in this page, with the server as it is.
  useEffect(() => {
    onHop((to) => {
      const on = /\/(signin|setup)$/.exec(to)?.[1] as Where["on"];
      delete document.documentElement.dataset.lock;
      history.replaceState(null, "", to);
      setPage((p) => ({
        on: on ?? "app",
        begin: p.on === "setup" ? { first: true } : {},
        at: null,
        turn: p.turn + 1,
      }));
    });
    return () => onHop(null);
  }, []);

  const box = useRef<HTMLDivElement>(null);
  // The scenes and the journeys come after the app: nobody waits for them who only wants to look
  // around.
  const [groups, setGroups] = useState<Groups>([]);
  const [tour, setTour] = useState<Tour | null>(null);
  useEffect(() => {
    void again(() => Promise.all([import("./demo-scenes"), import("./demo-tour")])).then(
      ([m, t]) => {
        setGroups(m.SCENES);
        const mine = new t.Tour(
          (where, theme) => make(where, theme, null),
          () => box.current as HTMLElement,
        );
        setTour(mine);
        // From one page to the next with no wait for it.
        void import("./setup");
        void import("./sign-in");
        (window as { tour?: Tour }).tour = mine;
        // `/demo/signin` and `/demo/setup` begin with theirs.
        const on = /^\/demo\/(signin|setup)$/.exec(location.pathname)?.[1];
        const all = m.SCENES.flatMap(([, scenes]) => scenes);
        const first = all.findIndex((s) => s.on === on);
        if (on && first >= 0) make(all[first] as Scene, null, first);
      },
    );
  }, [make]);
  useEffect(() => {
    if (!tour) return;
    const hidden = () => document.visibilityState === "hidden" && tour.pause();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      tour.stop();
    };
  }, [tour]);
  const all = useMemo(() => groups.flatMap(([, scenes]) => scenes), [groups]);
  const scene = at === null ? null : (all[at] as Scene);
  const begin = (n: number | null) => {
    const next = n === null ? undefined : all[n];
    make(next ?? {}, next?.theme ?? null, n);
  };
  const go = (by: number) => begin(((at ?? (by > 0 ? -1 : 0)) + by + all.length) % all.length);
  const on = page.on ?? "app";
  return (
    <>
      <Playing key={turn} scene={scene} box={box}>
        <Suspense>
          {on === "setup" ? (
            <Setup />
          ) : on === "signin" ? (
            <SignIn />
          ) : (
            <Opened {...(page.begin ? { begin: page.begin } : {})} />
          )}
        </Suspense>
      </Playing>
      {!plain && (
        <div className="demo-over">
          <Suspense>
            <Guide {...{ groups, all, at, scene, tour, aside, setAside, begin, go }} />
          </Suspense>
        </div>
      )}
    </>
  );
}

const Opened = ({ begin }: { begin?: Begin }) => <Shell make={() => demoApp(begin)} />;

/** Plays one scene over what is on the page, and stops when another begins. */
function Playing({
  scene,
  box,
  children,
}: {
  scene: Scene | null;
  box: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const html = document.documentElement;
    if (!scene) return void delete html.dataset.scene;
    html.dataset.scene = "playing";
    let on = true;
    const stopped = new Error("Another scene began.");
    const wait = (ms: number) =>
      new Promise<void>((resolve, reject) =>
        setTimeout(() => (on ? resolve() : reject(stopped)), ms),
      );
    const find = async (selector: string, text?: string | RegExp) => {
      for (let i = 0; i < 100; i++) {
        const found = [...(box.current?.querySelectorAll<HTMLElement>(selector) ?? [])].find(
          (el) =>
            text === undefined ||
            (typeof text === "string"
              ? el.textContent?.trim() === text
              : text.test(el.textContent ?? "")),
        );
        if (found) return found;
        await wait(80);
      }
      throw new Error(`There is no ${selector} ${text ?? ""} on the page.`);
    };
    const stage: Omit<Stage, "app"> = {
      wait,
      see: (selector) => find(selector),
      press: async (selector, text) => (await find(selector, text)).click(),
      type: async (label, value) => {
        const input =
          box.current?.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`) ??
          (await find("label", new RegExp(`^${label}`))).querySelector("input");
        if (!input) return;
        input.focus();
        // As a hand does it: the page hears of it, and then the field is left.
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
          input,
          value,
        );
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await wait(250);
        if (input.closest(".fields")) input.blur();
        await wait(250);
      },
    };
    void (async () => {
      await wait(scene.on && scene.on !== "app" ? 900 : 700);
      const app = (window as { cascade?: App }).cascade as App;
      await scene.play?.({ ...stage, app });
      if (on) html.dataset.scene = "over";
    })().catch((error) => {
      if (error === stopped) return;
      html.dataset.scene = "failed";
      console.error("[demo]", scene.name, error);
    });
    return () => void (on = false);
  }, [scene, box]);
  return (
    <div ref={box} className="demo-stage">
      {children}
    </div>
  );
}
