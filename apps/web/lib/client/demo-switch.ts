// Demo mode: the real app on made-up things that live in this page alone.
//
// What switches it on is one cookie. While it is there `/demo` is the app itself, every other page leads there
// (proxy.ts), and that page never asks the server for anything: every request for data is answered
// in the page (demo-server.ts), and what the app remembers is kept in memory (device.ts).
import { DEMO_COOKIE } from "@/lib/server/cookies";

/** Tells the service worker, which would open the owner's app from this device. */
const FLAG = "cr-demo";
/** Where Exit goes: back to the app, if the demo was opened from it. */
const FROM = "cr-demo-from";

export async function enterDemo(): Promise<void> {
  document.cookie = `${DEMO_COOKIE}=1; path=/; max-age=86400; samesite=lax`;
  if (!location.pathname.startsWith("/demo")) sessionStorage.setItem(FROM, "/");
  if (typeof caches !== "undefined") {
    await caches.open(FLAG);
    // A service worker from before there was this switch knows nothing of it.
    if ((await caches.keys()).some((k) => k.startsWith("cascade-") && !k.startsWith("cascade-v2-")))
      await navigator.serviceWorker?.getRegistration().then((r) => r?.unregister());
  }
  // A full load: the server must see the cookie, and the app must start clean.
  location.assign("/demo");
}
export async function exitDemo(): Promise<void> {
  document.cookie = `${DEMO_COOKIE}=; path=/; max-age=0; samesite=lax`;
  if (typeof caches !== "undefined") await caches.delete(FLAG);
  const to = sessionStorage.getItem(FROM) ?? "/demo";
  sessionStorage.removeItem(FROM);
  location.assign(to);
}
