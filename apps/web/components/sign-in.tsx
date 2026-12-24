"use client";
// The one hidden owner is let in by the PIN.
import type { Instance } from "@cascade/shared/api";
import { useEffect, useState } from "react";
import { ask, Refused } from "@/lib/client/api";
import { deviceName, installed, note, recall } from "@/lib/client/device";
import { Boat, Edge, Water } from "./paper";
import { PinPad } from "./pin-pad";

export function SignIn() {
  const [length, setLength] = useState<number | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [until, setUntil] = useState(0);
  const [, tick] = useState(0);
  useEffect(() => {
    setLength(recall<number | null>("pin-length", null));
    ask<Instance>("GET", "/instance").then(
      (i) => {
        setLength(i.pin?.length ?? null);
        note("pin-length", i.pin?.length ?? null);
      },
      () => setTrouble("The server is not reached."),
    );
  }, []);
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
          <PinPad
            label="Your PIN"
            length={length}
            busy={busy || wait > 0}
            trouble={
              wait
                ? `Too many tries. Again in ${wait > 90 ? `${Math.ceil(wait / 60)} minutes` : `${wait} seconds`}.`
                : trouble
            }
            done={async (pin) => {
              setBusy(true);
              setTrouble(null);
              try {
                await ask("POST", "/auth/pin", {
                  pin,
                  device: { name: deviceName(), kind: installed() ? "pwa" : "web" },
                });
                location.replace("/");
              } catch (error) {
                setBusy(false);
                if (error instanceof Refused && error.retryAfter)
                  setUntil(Date.now() + error.retryAfter * 1000);
                setTrouble((error as Error).message);
              }
            }}
          />
        </div>
      </div>
    </main>
  );
}
