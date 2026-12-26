"use client";
// The one hidden owner is let in by the PIN.
import type { Instance } from "@cascade/shared/api";
import { useCallback, useEffect, useState } from "react";
import { hop } from "@/lib/client/hop";
import { ask, Refused } from "@/lib/client/api";
import { keepPin } from "@/lib/client/keep-pin";
import { deviceName, home, installed, note, recall } from "@/lib/client/device";
import { PinPad, PinSays, waitWords } from "./pin-pad";
import { warm } from "@/lib/client/verifier";
import { Ashore } from "./sea";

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
    warm();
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
      await keepPin(value);
      hop(home(), true);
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
    <Ashore>
      <PinSays trouble={wait ? waitWords(wait) : trouble}>Your PIN</PinSays>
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
    </Ashore>
  );
}
