// New editions of the app. The service worker opens the one that is kept on this device, so a new one
// has to be taken: by itself while the app is being opened, and with a word at the bottom once
// somebody is using it.
import type { App } from "./app";

/** For this long after it was opened, an app nobody has touched can still be exchanged. */
const OPENING = 10_000;

/**
 * Waits until the worker in charge has done what it does on taking over, and not for long. In
 * WebKit a page that is loaded again before that now and then does not come back.
 */
function settled(then: () => void): void {
  const worker = navigator.serviceWorker.controller;
  const go = () => {
    clearTimeout(late);
    worker?.removeEventListener("statechange", look);
    then();
  };
  const look = () => worker?.state === "activated" && go();
  const late = setTimeout(go, 3000);
  worker?.addEventListener("statechange", look);
  look();
}

export async function editions(): Promise<void> {
  const workers = navigator.serviceWorker;
  /** The first worker there ever was is no new edition of anything. */
  const had = workers.controller !== null;
  let opened = performance.now();
  let touched = false;
  let taking = false;
  const app = () => (window as { cascade?: App }).cascade;
  // Nothing is open over the tabs, and nothing is being heard.
  const idle = () => {
    const a = app();
    return !a || (!a.view.value.layers.length && !a.player.live.value.playing);
  };
  for (const type of ["pointerdown", "keydown"])
    addEventListener(type, () => (touched = true), { capture: true, passive: true });

  workers.addEventListener("controllerchange", () => {
    if (!had && !taking) return;
    if (taking || document.hidden) return settled(() => location.reload());
    // Another window took it. This one is of the last edition, and is the new one when next seen.
    document.addEventListener("visibilitychange", () => location.reload(), { once: true });
  });

  const registration = await workers.register("/sw.js", { updateViaCache: "none" });
  const look = () => {
    const { waiting } = registration;
    // One that waits while another is at work is a new edition. Whether that other one has this page
    // says nothing: a page that was loading just as it began is left alone until the next time.
    if (!waiting || !registration.active || taking) return;
    const take = () => {
      taking = true;
      waiting.postMessage("take over");
      // Should the browser hold it back, it is asked for again: by whoever is there, this time.
      setTimeout(() => {
        taking = false;
        touched = true;
        look();
      }, 8000);
    };
    if (!touched && performance.now() - opened < OPENING && idle()) take();
    else app()?.say("There is a new version", take, "Reload");
  };
  // It may be on its way already.
  const coming = () => registration.installing?.addEventListener("statechange", look);
  registration.addEventListener("updatefound", coming);
  coming();
  // Asked while the page is still fetching its own parts, Chromium lets the new one wait for minutes.
  if (document.readyState !== "complete")
    await new Promise((loaded) => addEventListener("load", loaded, { once: true }));
  setTimeout(look, 700);
  // An app that is never closed asks for itself, each time it comes back to the screen.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    opened = performance.now();
    touched = false;
    look();
    void registration.update().catch(() => {});
  });
}
