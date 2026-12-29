"use client";
// The one hidden owner is let in by the passcode.
import type { Instance } from "@cascade/shared/api";
import { useCallback, useEffect, useState } from "react";
import { hop } from "@/lib/client/hop";
import { ask, Refused } from "@/lib/client/api";
import { keepPasscode } from "@/lib/client/keep-passcode";
import { deviceName, home, installed, note, recall } from "@/lib/client/device";
import { PasscodePad, PasscodeSays, waitWords } from "./pad";
import { warm } from "@/lib/client/verifier";
import { Ashore } from "./sea";

export function SignIn() {
  const [passcode, setPasscode] = useState("");
  const [wrong, setWrong] = useState(0);
  const [length, setLength] = useState<number | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [until, setUntil] = useState(0);
  const [, tick] = useState(0);
  const look = useCallback(
    () =>
      ask<Instance>("GET", "/instance").then((i) => {
        setLength(i.passcode?.length ?? null);
        note("passcode-length", i.passcode?.length ?? null);
      }),
    [],
  );
  useEffect(() => {
    warm();
    setLength(recall<number | null>("passcode-length", null));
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
      await ask("POST", "/auth/passcode", {
        passcode: value,
        device: { name: deviceName(), kind: installed() ? "pwa" : "web" },
      });
      await keepPasscode(value);
      hop(home(), true);
    } catch (error) {
      setPasscode("");
      setWrong((n) => n + 1);
      setTrouble((error as Error).message);
      if (error instanceof Refused) {
        if (error.retryAfter) setUntil(Date.now() + error.retryAfter * 1000);
        // The passcode may have been changed on another device, to one that is longer or shorter: until
        // that is known, no digit is the last one.
        setLength(null);
        void look().catch(() => {});
      }
      setBusy(false);
    }
  };
  return (
    <Ashore>
      <PasscodeSays trouble={wait ? waitWords(wait) : trouble}>Your passcode</PasscodeSays>
      <PasscodePad
        label="Your passcode"
        value={passcode}
        change={(value) => {
          setPasscode(value);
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
