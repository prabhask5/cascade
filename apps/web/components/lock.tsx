// The lock: out of sight for as long as the owner chose, the app asks for the PIN again. The PIN
// is checked on the device, so that it opens with no signal.
import type { SetupState } from "@cascade/shared/api";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ask, forgetSession, Refused } from "@/lib/client/api";
import { deviceName, installed } from "@/lib/client/device";
import { useApp, useStore } from "@/lib/client/go";
import { keepPin } from "@/lib/client/keep-pin";
import { countFailure, isLocked, readLock, stampSeen, updateLock } from "@/lib/client/lock";
import { checkPasskey } from "@/lib/client/passkey";
import { checkVerifier, warm } from "@/lib/client/verifier";
import { EASE, move, over } from "@/lib/motion";
import { PinPad, PinSays, waitWords } from "./pin-pad";
import { Ashore } from "./sea";

const html = () => document.documentElement;
/** `locked` asks for the PIN. `cover` only hides the app from the list of open apps. */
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
        (s) => updateLock({ stale: s.pin_version !== readLock()?.version }),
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
        app.view.set({ signedOut: false });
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
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(0);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [until, setUntil] = useState(state?.until ?? 0);
  const [now, setNow] = useState(Date.now);
  const page = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(warm, []);
  const wait = Math.max(0, Math.ceil((until - now) / 1000));
  const waiting = wait > 0;
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [waiting]);

  const refuse = (said: string, ms: number) => {
    setPin("");
    setWrong((n) => n + 1);
    setTrouble(said);
    setNow(Date.now());
    if (ms) setUntil(Date.now() + ms);
    setBusy(false);
  };
  const open = async () => {
    updateLock({ fails: 0, until: 0 });
    opening();
    // The sheet goes back down, and the sea fades from what was read.
    void move(sheet.current, [{ transform: "none" }, { transform: "translateY(100%)" }], {
      duration: 420,
      easing: EASE.calm,
      fill: "forwards",
      calm: [{}, {}],
    });
    // Whatever becomes of the movement, the way is open.
    const fade = over(
      move(page.current, [{ opacity: 1 }, { opacity: 0 }], {
        duration: 300,
        delay: 140,
        easing: "ease",
        fill: "both",
      }),
    );
    await Promise.race([fade, new Promise((resolve) => setTimeout(resolve, 900))]);
    gone();
  };
  const send = async (value: string) => {
    if (busy || waiting) return;
    setBusy(true);
    setTrouble(null);
    const kept = readLock();
    if (kept?.stale) {
      // Chosen anew on another device: the server knows it, and this device learns it.
      try {
        await ask("POST", "/auth/pin", {
          pin: value,
          device: { name: deviceName(), kind: installed() ? "pwa" : "web" },
        });
        signedIn();
        await keepPin(value);
        return open();
      } catch (error) {
        if (error instanceof Refused) return refuse(error.message, (error.retryAfter ?? 0) * 1000);
        // No signal: underground, the PIN that this device knows is good enough.
        if (await checkVerifier(value, kept.verifier)) return open();
        return refuse(
          "Your PIN was changed. With no signal, use the one before it.",
          countFailure(),
        );
      }
    }
    if (kept && (await checkVerifier(value, kept.verifier))) return open();
    refuse("Not that one.", countFailure());
  };
  const passkey = state?.passkey;
  const face = async () => {
    if (passkey && !busy && (await checkPasskey(passkey))) await open();
  };
  return (
    <div className="lock" ref={page} role="dialog" aria-modal="true" aria-label="Locked">
      <Ashore sheet={sheet}>
        <PinSays trouble={waiting ? waitWords(wait) : trouble}>Your PIN</PinSays>
        <PinPad
          label="Your PIN"
          value={pin}
          change={(value) => {
            setPin(value);
            setTrouble(null);
          }}
          send={(value) => void send(value)}
          length={state?.stale ? null : (state?.length ?? null)}
          sender="Open"
          spare={
            passkey
              ? {
                  name: /iPhone|iPad/.test(navigator.userAgent) ? "Face ID" : "Passkey",
                  label: "Open with Face ID or Touch ID",
                  press: () => void face(),
                }
              : undefined
          }
          busy={busy || waiting}
          wrong={wrong}
        />
      </Ashore>
    </div>
  );
}
