"use client";
// The one hidden owner is let in by the PIN.
import type { Instance } from "@cascade/shared/api";
import { useCallback, useEffect, useState } from "react";
import { ask, Refused } from "@/lib/client/api";
import { deviceName, installed, note, recall } from "@/lib/client/device";
import { Boat, Edge, Water } from "./paper";
import { PinPad, PinSays } from "./pin-pad";

export function SignIn() {
  const [pin, setPin] = useState("");
  const [wrong, setWrong] = useState(0);
  const [length, setLength] = useState<number | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [until, setUntil] = useState(0);
  const [, tick] = useState(0);
  const look = useCallback(
    () =>
      ask<Instance>("GET", "/instance").then((i) => {
        setLength(i.pin?.length ?? null);
        note("pin-length", i.pin?.length ?? null);
      }),
    [],
  );
  useEffect(() => {
    setLength(recall<number | null>("pin-length", null));
    look().catch(() => setTrouble("The server is not reached."));
  }, [look]);
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => {
      tick((n) => n + 1);
      if (Date.now() >= until) {
        setUntil(0);
        setTrouble(null);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [until]);
  const wait = until ? Math.max(1, Math.ceil((until - Date.now()) / 1000)) : 0;
  const send = async (value: string) => {
    if (busy || wait) return;
    setBusy(true);
    setTrouble(null);
    try {
      await ask("POST", "/auth/pin", {
        pin: value,
        device: { name: deviceName(), kind: installed() ? "pwa" : "web" },
      });
      note("pin-length", value.length);
      location.replace("/");
    } catch (error) {
      setPin("");
      setWrong((n) => n + 1);
      setTrouble((error as Error).message);
      if (error instanceof Refused) {
        if (error.retryAfter) setUntil(Date.now() + error.retryAfter * 1000);
        // The PIN may have been changed on another device, to one that is longer or shorter: until
        // that is known, no digit is the last one.
        setLength(null);
        void look().catch(() => {});
      }
      setBusy(false);
    }
  };
  return (
    <main className="signin">
      <div className="signin-sea art" aria-hidden>
        <Water
          period={390}
          amplitude={16}
          height={400}
          width={2000}
          fill="#D3C4EC"
          seconds={26}
          top={96}
        />
        <Water
          period={195}
          amplitude={13}
          height={400}
          width={2000}
          fill="#B9C8F1"
          seconds={15}
          top={150}
          className="cut"
        />
        <div className="signin-boat">
          <Boat scale={1.25} />
        </div>
        <Water
          period={390}
          amplitude={13}
          height={400}
          width={2000}
          fill="#8FA8E6"
          seconds={10}
          top={204}
          className="cut"
        />
      </div>
      <h1>Cascade</h1>
      <div className="signin-sheet">
        <Edge seed={6} parts={2} fill="var(--ground)" />
        <div>
          <PinSays
            trouble={
              wait
                ? `Too many tries. Again in ${wait > 90 ? `${Math.ceil(wait / 60)} minutes` : `${wait} seconds`}.`
                : trouble
            }
          >
            Your PIN
          </PinSays>
          <PinPad
            label="Your PIN"
            value={pin}
            change={(value) => {
              setPin(value);
              setTrouble(null);
            }}
            send={(value) => void send(value)}
            length={length}
            sender="Open"
            busy={busy || wait > 0}
            wrong={wrong}
          />
        </div>
      </div>
    </main>
  );
}
