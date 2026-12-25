"use client";
// Demo mode: the whole app with made-up things, in this page alone; the notice at the top that
// says so, and the guide, which goes through every screen, state and movement there is.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { App } from "@/lib/client/app";
import { type Begin, demoApp } from "@/lib/client/demo";
import { DEMO_PIN, reset, standIn } from "@/lib/client/demo-server";
import { exitDemo } from "@/lib/client/demo-switch";
import { forgetful, home } from "@/lib/client/device";
import { stampSeen, writeLock } from "@/lib/client/lock";
import { makeVerifier } from "@/lib/client/verifier";
import type { Scene, SCENES, Stage } from "./demo-scenes";
import { Icon } from "./paper";
import { Shell } from "./shell";

const Setup = lazy(() => import("./setup").then((m) => ({ default: m.Setup })));
const SignIn = lazy(() => import("./sign-in").then((m) => ({ default: m.SignIn })));
const Sheet = lazy(() => import("./menu").then((m) => ({ default: m.Sheet })));
type Groups = typeof SCENES;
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
  const [listed, setListed] = useState(false);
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
    setListed(false);
    reset();
    if (verifier) lockable();
    delete document.documentElement.dataset.lock;
    history.replaceState(null, "", home(next?.on && next.on !== "app" ? next.on : ""));
    next?.before?.();
    setNow((s) => ({ at: n, turn: s.turn + 1 }));
  };
  const enter = useRef(begin);
  const go = (by: number) => begin(((at ?? (by > 0 ? -1 : 0)) + by + all.length) % all.length);
  const on = scene?.on ?? "app";
  return (
    <>
      <Playing key={turn} scene={scene}>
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
          {aside ? (
            <button type="button" className="demo-tab" onClick={() => setAside(false)}>
              Demo
            </button>
          ) : (
            <>
              <div className="demo-notice" role="status">
                <span>
                  <strong>Demo</strong>
                  {scene ? scene.name : "Sample things, nothing is saved"}
                </span>
                <button type="button" onClick={() => void exitDemo()}>
                  Exit
                </button>
              </div>
              <nav
                className="demo-guide"
                aria-label="Every screen and movement"
                data-on={scene ? "" : undefined}
              >
                <button
                  type="button"
                  aria-label="Every screen"
                  title="Every screen"
                  onClick={() => setListed(true)}
                >
                  <Icon name="list" size={20} />
                </button>
                {scene && (
                  <>
                    <button type="button" aria-label="The one before" onClick={() => go(-1)}>
                      <Icon name="back" size={20} />
                    </button>
                    <button type="button" aria-label="Once more" onClick={() => begin(at)}>
                      <Icon name="undo" size={20} />
                    </button>
                    <button
                      type="button"
                      aria-label="The next one"
                      className="turned"
                      onClick={() => go(1)}
                    >
                      <Icon name="back" size={20} />
                    </button>
                    <small aria-hidden>
                      {(at as number) + 1}/{all.length}
                    </small>
                  </>
                )}
                <button
                  type="button"
                  aria-label="Put this aside"
                  title="Put this aside"
                  onClick={() => setAside(true)}
                >
                  <Icon name="x" size={20} />
                </button>
              </nav>
            </>
          )}
          <Suspense>
            {listed && (
              <List groups={groups} at={at} begin={begin} close={() => setListed(false)} />
            )}
          </Suspense>
        </div>
      )}
    </>
  );
}

const Opened = ({ begin }: { begin?: Begin }) => <Shell make={() => demoApp(begin)} />;

/** Plays one scene over what is on the page, and stops when another begins. */
function Playing({ scene, children }: { scene: Scene | null; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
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
  }, [scene]);
  return (
    <div ref={box} className="demo-stage">
      {children}
    </div>
  );
}

function List({
  groups: all,
  at,
  begin,
  close,
}: {
  groups: Groups;
  at: number | null;
  begin: (n: number | null) => void;
  close: () => void;
}) {
  const shut = useCallback(close, [close]);
  const groups = useMemo(() => {
    let n = 0;
    return all.map(([name, scenes]) => ({
      name,
      scenes: scenes.map((scene) => ({ ...scene, n: n++ })),
    }));
  }, [all]);
  const now = useRef<HTMLButtonElement>(null);
  useEffect(() => void now.current?.scrollIntoView({ block: "center" }), []);
  return (
    <Sheet title="Every screen and movement" close={shut}>
      <div className="demo-list">
        <button type="button" onClick={() => begin(null)}>
          <strong>Just the app</strong>
          <small>From the beginning, to use as you like</small>
        </button>
        {groups.map(({ name, scenes }) => (
          <section key={name}>
            <h3>{name}</h3>
            {scenes.map((scene) => (
              <button
                key={scene.n}
                type="button"
                ref={scene.n === at ? now : undefined}
                aria-current={scene.n === at || undefined}
                onClick={() => begin(scene.n)}
              >
                <strong>{scene.name}</strong>
                {scene.says && <small>{scene.says}</small>}
              </button>
            ))}
          </section>
        ))}
      </div>
    </Sheet>
  );
}
