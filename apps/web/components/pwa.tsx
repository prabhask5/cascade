"use client";
// Installs the service worker, which opens the app with no signal.
import { useEffect } from "react";

export function Pwa() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    // The demo has nothing to open with no signal.
    if (document.cookie.includes("cr-demo=1")) return;
    navigator.serviceWorker.register("/sw.js").catch((error) => console.warn("[pwa]", error));
    // A window left open for days still hears of a new edition; it is in place the next time.
    const look = () =>
      document.visibilityState === "visible" &&
      void navigator.serviceWorker
        .getRegistration()
        .then((r) => r?.update())
        .catch(() => {});
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
  return null;
}
