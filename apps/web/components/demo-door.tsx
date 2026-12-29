"use client";
// The way into the demo, open to anyone: there is nothing to press.
import { useEffect } from "react";
import { enterDemo } from "@/lib/client/demo-switch";

export function DemoDoor() {
  useEffect(() => void enterDemo(), []);
  return <main aria-busy="true" aria-label="Opening the demo" />;
}
