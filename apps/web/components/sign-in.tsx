"use client";
// The one hidden owner is let in by the passcode, or by a passkey; the server says whether it is
// right. One of the few pages that may wait for the network.
import type { SetupState } from "@cascade/shared/api";
import { useEffect, useRef, useState } from "react";
import { ask, Refused } from "@/lib/client/api";
import { home, recall, thisDevice } from "@/lib/client/device";
import { hop } from "@/lib/client/hop";
import { keepPasscode } from "@/lib/client/keep-passcode";
import { OPENED } from "@/lib/client/opening";
import { signWithPasskey } from "@/lib/client/passkey";
import { tellLeft } from "@/lib/client/left";
import { warm } from "@/lib/client/verifier";
import { NOT_THAT } from "./keys";
import { Pad, type PadHands } from "./pad";

const AWAY = "Your server isn’t answering.";
const NO_SIGNAL = "There is no signal to sign in with.";
/** A server that did not answer is asked again after this. */
const AGAIN_MS = 5000;

export function SignIn() {
  const [state, setState] = useState<SetupState>();
  const [length, setLength] = useState(6);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [until, setUntil] = useState<number>();
  const pad = useRef<PadHands>(null);

  useEffect(() => {
    warm();
    setLength(recall("passcode-length", 6));
    let later: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    const look = async () => {
      clearTimeout(later);
      try {
        // A device that signed out with no signal says so first.
        await tellLeft();
        const now = await ask<SetupState>("GET", "/setup/state");
        if (gone) return;
        if (now.stage !== "complete" && !now.passcode) return hop(home("setup"), true);
        setSaid("");
        setLength(now.passcode?.length ?? 6);
        setState(now);
      } catch {
        if (gone) return;
        setSaid(navigator.onLine ? AWAY : NO_SIGNAL);
        // By itself too: a browser does not always say that there is signal again.
        later = setTimeout(look, AGAIN_MS);
      }
    };
    const again = () => void look();
    again();
    addEventListener("online", again);
    return () => {
      gone = true;
      clearTimeout(later);
      removeEventListener("online", again);
    };
  }, []);

  const enter = async (passcode: string | null) => {
    await Promise.all([keepPasscode(passcode), pad.current?.right()]);
    // Whoever has just come in has seen the boat sail off: it does not open once more.
    sessionStorage.setItem(OPENED, "1");
    hop(home(), true);
  };
  const submit = async (passcode: string) => {
    if (busy) return;
    setBusy(true);
    setSaid("");
    try {
      await ask("POST", "/auth/passcode", { passcode, device: thisDevice() });
      return await enter(passcode);
    } catch (error) {
      await pad.current?.wrong();
      if (!(error instanceof Refused)) setSaid(navigator.onLine ? AWAY : NO_SIGNAL);
      else if (error.retryAfter) setUntil(Date.now() + error.retryAfter * 1000);
      else setSaid(error.code === "unauthorized" ? NOT_THAT : error.message);
    }
    // It may have been changed on another device, to one that is longer or shorter.
    await ask<SetupState>("GET", "/setup/state").then(
      (now) => setLength(now.passcode?.length ?? 6),
      () => {},
    );
    setBusy(false);
  };
  const withPasskey = async () => {
    setBusy(true);
    setSaid("");
    try {
      const response = await signWithPasskey(await ask("POST", "/auth/passkey/options", {}));
      if (response) {
        await ask("POST", "/auth/passkey", { response, device: thisDevice() });
        return await enter(null);
      }
    } catch (error) {
      setSaid(error instanceof Refused ? error.message : navigator.onLine ? AWAY : NO_SIGNAL);
    }
    setBusy(false);
  };
  return (
    <Pad
      hands={pad}
      length={length}
      said={said}
      until={until}
      onWaited={() => setUntil(undefined)}
      resting={busy}
      closed={!state}
      onDone={(passcode) => void submit(passcode)}
      onPasskey={state?.passkeys.length ? () => void withPasskey() : undefined}
    />
  );
}
