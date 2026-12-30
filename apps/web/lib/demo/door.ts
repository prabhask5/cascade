// The way into demo mode and out of it. The demo is one page, `/demo`: the real app on invented things,
// which live in that page alone. It is open to anybody, asks the owner's server for nothing
// (server.ts), and keeps nothing on the device (lib/client/device.ts). It lasts until its tab is closed
// or left by Exit: until then every other page of the app leads back to it, in that tab.

import type { Settings } from "@cascade/shared/api";
import { isDemo } from "../client/device";

const KEY = "cr-demo";
/** Runs before anything else of any page. */
export const DEMO_SCRIPT = `(function(){try{var p=location.pathname,s=sessionStorage;if(/^\\/demo(\\/|$)/.test(p))s.setItem("${KEY}","on");else if(s.getItem("${KEY}"))location.replace("/demo"+(/^\\/(signin|setup)$/.test(p)?p:""))}catch(e){}})()`;

/** Asked for in the demo itself, it is the demo's sign that opens. */
export const SIGN = "cr-demo-sign";
/** A page of its own on purpose: nothing of the owner's is in it. */
export const enterDemo = (): void =>
  isDemo() ? void dispatchEvent(new Event(SIGN)) : location.assign("/demo");

/** Day or night, as whoever looks at it has it: as the app has it here, until it is changed in the demo. */
const THEME = `${KEY}-theme`;
export function viewersTheme(): Settings["theme"] {
  try {
    const kept = sessionStorage.getItem(THEME) ?? localStorage.getItem("cr-theme");
    const theme = JSON.parse(kept ?? "null") as unknown;
    return theme === "day" || theme === "night" ? theme : "system";
  } catch {
    return "system";
  }
}
export const keepTheme = (as: string): void => sessionStorage.setItem(THEME, as);

export function exitDemo(): void {
  for (const key of Object.keys(sessionStorage))
    if (key.startsWith(KEY)) sessionStorage.removeItem(key);
  // Whoever it was shown to has the device in their hand: a lock that is on asks at once.
  localStorage.removeItem("cr-lock-seen");
  location.assign("/");
}

/** So that it opens from a Home Screen with no signal: with a worker of its own, beside the app's. */
export async function keepDemo(): Promise<void> {
  const workers = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (!workers || process.env.NODE_ENV !== "production") return;
  const own = await workers.register("/demo/sw.js", { scope: "/demo", updateViaCache: "none" });
  // There is nothing in it that could be lost.
  own.waiting?.postMessage("take over");
}
