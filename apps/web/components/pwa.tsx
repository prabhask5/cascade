"use client";
// Installs the service worker, which opens the app with no signal.
import { useEffect } from "react";

export function Pwa() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    // The demo has a worker of its own (lib/demo/door.ts).
    if (location.pathname.startsWith("/demo")) return;
    void import("@/lib/client/edition")
      .then((m) => m.editions())
      .catch((error) => console.warn("[pwa]", error));
  }, []);
  return null;
}
