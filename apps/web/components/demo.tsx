"use client";
// Demo mode: the whole app with made-up things, in this page alone; the notice at the top that
// says so, and the guide, which goes through every screen, state and movement there is.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { App } from "@/lib/client/app";
import { type Begin, demoApp } from "@/lib/client/demo";
import { DEMO_PIN, reset, standIn } from "@/lib/client/demo-server";
import { forgetful, home, recall } from "@/lib/client/device";
import { stampSeen, writeLock } from "@/lib/client/lock";
import { applyTheme } from "@/lib/client/theme";
import { makeVerifier } from "@/lib/client/verifier";
import type { Scene, SCENES, Stage } from "./demo-scenes";

import { Shell } from "./shell";

const Setup = lazy(() => import("./setup").then((m) => ({ default: m.Setup })));
const SignIn = lazy(() => import("./sign-in").then((m) => ({ default: m.SignIn })));
const Guide = lazy(() => import("./demo-guide").then((m) => ({ default: m.Guide })));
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
    void makeVerifier(DEMO_PIN).then((v) => {
      verifier = v;
      lockable();
    });
  }, []);
  return ready ? <Stand plain={plain} /> : null;
}
/** The device can check the demo's PIN, as one that is signed in can. */
function lockable(): void {
  writeLock({
    verifier,
    length: DEMO_PIN.length,
    after: null,
    version: 1,
    stale: false,
    fails: 0,
    until: 0,
  });
  stampSeen();
}

function Stand({ plain }: { plain: boolean }) {
  // Which scene, and how often one was begun: each time everything is made anew.
  const [{ at, turn }, setNow] = useState<{ at: number | null; turn: number }>({
    at: null,
    turn: 0,
  });
  // One after the other, by themselves, until somebody touches the app.
  const [show, setShow] = useState(false);
  const showing = useRef(false);
  const playOn = (on: boolean) => {
    showing.current = on;
    setShow(on);
    void import("./demo-show").then((m) => m.awake(on));
  };
  useEffect(() => {
    const hidden = () => document.hidden && showing.current && playOn(false);
    // A hand, not the scene's own: from here on it is theirs.
    const touched = (e: PointerEvent) => {
      if (e.isTrusted && showing.current && !(e.target as Element).closest?.(".demo-over"))
        playOn(false);
    };
    document.addEventListener("visibilitychange", hidden);
    addEventListener("pointerdown", touched, true);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      removeEventListener("pointerdown", touched, true);
    };
  }, []);
  /** The colours that were there before a scene, or the show, asked for its own. */
  const own = useRef<Theme | null>(null);
  // Out of the way: the app is then as it is without the demo, to the pixel.
  const [aside, setAside] = useState(plain);
  useEffect(() => {
    if (aside) delete document.documentElement.dataset.demo;
    else document.documentElement.dataset.demo = "";
  }, [aside]);
  // The scenes come after the app: nobody waits for them who only wants to look around.
  const [groups, setGroups] = useState<Groups>([]);
  useEffect(() => {
    void import("./demo-scenes").then((m) => {
      setGroups(m.SCENES);
      // `/demo/signin` and `/demo/setup` begin with theirs.
      const page = /^\/demo\/(signin|setup)$/.exec(location.pathname)?.[1];
      const first = m.SCENES.flatMap(([, scenes]) => scenes).findIndex((s) => s.on === page);
      if (page && first >= 0) enter.current(first, m.SCENES);
    });
  }, []);
  const all = useMemo(() => groups.flatMap(([, scenes]) => scenes), [groups]);
  const scene = at === null ? null : (all[at] as Scene);
  const begin = (n: number | null, from = groups) => {
    const next = n === null ? null : (from.flatMap(([, scenes]) => scenes)[n] as Scene);
    reset();
    const theme = next?.theme ?? (showing.current ? "day" : null);
    if (theme) {
      own.current ??= recall<Theme>("theme", "system");
      applyTheme(theme);
    } else if (own.current) {
      applyTheme(own.current);
      own.current = null;
    }
    if (verifier) lockable();
    delete document.documentElement.dataset.lock;
    history.replaceState(null, "", home(next?.on && next.on !== "app" ? next.on : ""));
    next?.before?.();
    setNow((s) => ({ at: n, turn: s.turn + 1 }));
  };
  const enter = useRef(begin);
  const go = (by: number) => begin(((at ?? (by > 0 ? -1 : 0)) + by + all.length) % all.length);
  const over = () => {
    if (at !== null && at < all.length - 1) return go(1);
    playOn(false);
    begin(null);
  };
  const on = scene?.on ?? "app";
  return (
    <>
      <Playing key={turn} scene={scene} showing={showing} over={over}>
        <Suspense>
          {on === "setup" ? (
            <Setup />
          ) : on === "signin" ? (
            <SignIn />
          ) : (
            <Opened {...(scene?.begin ? { begin: scene.begin } : {})} />
          )}
        </Suspense>
      </Playing>
      {!plain && (
        <div className="demo-over">
          <Suspense>
            <Guide
              {...{ groups, all, at, scene, show, aside, setAside, begin, go }}
              play={(from) => {
                playOn(true);
                begin(from);
              }}
              stop={() => playOn(false)}
            />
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
  showing,
  over,
  children,
}: {
  scene: Scene | null;
  showing: React.RefObject<boolean>;
  /** In the show: it was looked at long enough. */
  over: () => void;
  children: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const next = useRef(over);
  next.current = over;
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
      if (!on) return;
      html.dataset.scene = "over";
      if (!showing.current) return;
      const { LOOK, through } = await import("./demo-show");
      await wait(scene.lasts ?? LOOK);
      if (scene.through) await through(() => on && showing.current, wait);
      if (showing.current) next.current();
    })().catch((error) => {
      if (error === stopped) return;
      html.dataset.scene = "failed";
      console.error("[demo]", scene.name, error);
    });
    return () => void (on = false);
  }, [scene, showing]);
  return (
    <div ref={box} className="demo-stage">
      {children}
    </div>
  );
}
