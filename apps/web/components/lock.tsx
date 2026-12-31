// The lock: out of sight for as long as the owner chose, the app asks for the passcode again. The passcode
// is checked on the device, so that it opens with no signal.
import type { SetupState } from "@cascade/shared/api";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ask, forgetSession, Refused } from "@/lib/client/api";
import { thisDevice } from "@/lib/client/device";
import { useApp, useStore } from "@/lib/client/go";
import { keepPasscode } from "@/lib/client/keep-passcode";
import { countFailure, isLocked, readLock, stampSeen, updateLock } from "@/lib/client/lock";
import { hasPasskey } from "@/lib/client/passkey";
import { checkVerifier, warm } from "@/lib/client/verifier";
import { move, over } from "@/lib/motion";
import { NOT_THAT, wait } from "./keys";
import { Pad, type PadHands } from "./pad";

const html = () => document.documentElement;
/** `locked` asks for the passcode. `cover` only hides the app from the list of open apps. */
function hide(how: "locked" | "cover" | null): void {
  if (how) html().dataset.lock = how;
  else delete html().dataset.lock;
  document.querySelector(".app")?.toggleAttribute("inert", how !== null);
}

export function Lock() {
  const app = useApp();
  const after = useStore((s) => (s.filled ? (s.settings.lock_after_s ?? null) : undefined));
  const [locked, setLocked] = useState(false);
  const lock = useCallback(() => {
    hide("locked");
    setLocked(true);
  }, []);
  useLayoutEffect(() => {
    if (html().dataset.lock === "locked") lock();
    else stampSeen();
  }, [lock]);
  // What was chosen on another device is this one's too.
  useEffect(() => {
    if (after !== undefined && readLock()?.after !== after) updateLock({ after });
  }, [after]);
  useEffect(() => {
    const seen = () => html().dataset.lock || document.hidden || stampSeen();
    const turned = () => {
      if (html().dataset.lock === "locked") return;
      if (document.hidden) {
        stampSeen();
        if ((readLock()?.after ?? null) !== null) hide("cover");
      } else if (isLocked()) lock();
      else {
        hide(null);
        stampSeen();
      }
    };
    const newer = () => {
      if (document.hidden || !readLock()) return;
      ask<SetupState>("GET", "/setup/state").then(
        (s) =>
          updateLock({
            passkeys: s.passkeys,
            // One that has not seen the passcode has to learn it, whichever it is.
            stale: !readLock()?.verifier || s.passcode_version !== readLock()?.version,
          }),
        () => {},
      );
    };
    newer();
    const beat = setInterval(seen, 10_000);
    document.addEventListener("visibilitychange", turned);
    document.addEventListener("visibilitychange", newer);
    addEventListener("pagehide", seen);
    return () => {
      clearInterval(beat);
      document.removeEventListener("visibilitychange", turned);
      document.removeEventListener("visibilitychange", newer);
      removeEventListener("pagehide", seen);
    };
  }, [lock]);
  if (!locked) return null;
  return (
    <Asking
      signedIn={() => {
        forgetSession();
        app.unsay("signed out");
        void app.sync.kick();
      }}
      opening={() => {
        stampSeen();
        hide(null);
      }}
      gone={() => setLocked(false)}
    />
  );
}

function Asking({
  signedIn,
  opening,
  gone,
}: {
  signedIn: () => void;
  opening: () => void;
  gone: () => void;
}) {
  const [state] = useState(readLock);
  const [length, setLength] = useState(state?.length ?? 6);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [until, setUntil] = useState(state?.until);
  const page = useRef<HTMLDivElement>(null);
  const pad = useRef<PadHands>(null);
  useEffect(warm, []);
  // Changed on another device, to one that is longer or shorter.
  useEffect(() => {
    if (state?.stale)
      ask<SetupState>("GET", "/setup/state").then(
        (now) => setLength(now.passcode?.length ?? 6),
        () => {},
      );
  }, [state]);

  const refuse = async (words: string, ms: number) => {
    await pad.current?.wrong();
    setBusy(false);
    // Both from the same moment: 30 seconds are never 31.
    if (ms) setUntil(Date.now() + ms);
    else setSaid(words);
  };
  const open = async () => {
    updateLock({ fails: 0, until: 0 });
    // The boat sails off, and the sea fades from what was read.
    await pad.current?.right();
    opening();
    const fade = over(
      move(page.current, [{ opacity: 1 }, { opacity: 0 }], {
        duration: 300,
        easing: "ease",
        fill: "both",
      }),
    );
    // Whatever becomes of the movement, the way is open.
    await Promise.race([fade, wait(700)]);
    gone();
  };
  const submit = async (passcode: string) => {
    if (busy) return;
    setBusy(true);
    setSaid("");
    const kept = readLock();
    if (kept && !kept.stale)
      return (await checkVerifier(passcode, kept.verifier))
        ? open()
        : refuse(NOT_THAT, countFailure());
    // Chosen anew on another device: the server knows it, and this device learns it.
    try {
      await ask("POST", "/auth/passcode", { passcode, device: thisDevice() });
      signedIn();
      await keepPasscode(passcode);
      return open();
    } catch (error) {
      if (error instanceof Refused)
        return refuse(
          error.code === "unauthorized" ? NOT_THAT : error.message,
          (error.retryAfter ?? 0) * 1000,
        );
      if (!kept?.verifier) return refuse("Your passcode needs signal, this once.", 0);
      // Underground, the passcode that this device knows is good enough.
      if (await checkVerifier(passcode, kept.verifier)) return open();
      return refuse("It was changed. With no signal, use the one before it.", countFailure());
    }
  };
  const withPasskey = async () => {
    setBusy(true);
    setSaid("");
    if (await hasPasskey(state?.passkeys ?? [])) return open();
    setBusy(false);
  };
  return (
    <div className="lock" ref={page} role="dialog" aria-modal="true" aria-label="Locked">
      <Pad
        hands={pad}
        length={length}
        said={said}
        until={until}
        onWaited={() => setUntil(undefined)}
        resting={busy}
        onDone={(passcode) => void submit(passcode)}
        onPasskey={state?.passkeys?.length ? () => void withPasskey() : undefined}
      />
    </div>
  );
}
