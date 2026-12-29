"use client";
// Demo mode: the whole app with made-up things, in this page alone, and a sign at the top that leads out.
import { Suspense, useEffect, useState } from "react";
import { late } from "@/lib/client/again";
import { type Begin, demoApp } from "@/lib/client/demo";
import { DEMO_PASSCODE, standIn } from "@/lib/client/demo-server";
import { exitDemo } from "@/lib/client/demo-switch";
import { forgetful } from "@/lib/client/device";
import { onHop } from "@/lib/client/hop";
import { stampSeen, writeLock } from "@/lib/client/lock";
import { makeVerifier } from "@/lib/client/verifier";
import { Shell } from "./shell";

const Setup = late(() => import("./setup"), "Setup");
const SignIn = late(() => import("./sign-in"), "SignIn");
type On = "app" | "setup" | "signin";

export function Demo() {
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState<{ on: On; begin: Begin; turn: number }>({
    on: "app",
    begin: {},
    turn: 0,
  });
  useEffect(() => {
    // Before anything of the app is made: from here on it keeps nothing, and asks nobody.
    forgetful();
    standIn();
    const html = document.documentElement;
    delete html.dataset.lock;
    delete html.dataset.theme;
    const named = /\/(signin|setup)$/.exec(location.pathname)?.[1] as On | undefined;
    if (named) setPage((p) => ({ ...p, on: named }));
    setReady(true);
    void makeVerifier(DEMO_PASSCODE).then((verifier) => {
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
    });
    // From setup or signing in to the app, and back: in this page, with the server as it is.
    onHop((to) => {
      const on = (/\/(signin|setup)$/.exec(to)?.[1] ?? "app") as On;
      delete html.dataset.lock;
      history.replaceState(null, "", to);
      setPage((p) => ({ on, begin: p.on === "setup" ? { first: true } : {}, turn: p.turn + 1 }));
    });
    return () => onHop(null);
  }, []);
  if (!ready) return null;
  return (
    <>
      <div className="demo-stage" key={page.turn}>
        <Suspense>
          {page.on === "setup" ? (
            <Setup />
          ) : page.on === "signin" ? (
            <SignIn />
          ) : (
            <Shell make={() => demoApp(page.begin)} />
          )}
        </Suspense>
      </div>
      {/* `?plain`: without it, for the comparison with the board. */}
      {!location.search.includes("plain") && (
        <div className="demo-sign">
          Demo
          <button type="button" onClick={() => void exitDemo()}>
            Exit
          </button>
        </div>
      )}
    </>
  );
}
