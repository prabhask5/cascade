"use client";
// The whole app with sample things in it, in the browser alone: to look at, and to test.
import { useEffect, useState } from "react";
import { demoApp } from "@/lib/client/demo";
import { Shell } from "./shell";

export function Demo() {
  // Not on the server: its things are made in the browser.
  const [here, setHere] = useState(false);
  useEffect(() => setHere(true), []);
  return here ? <Shell make={demoApp} /> : null;
}
