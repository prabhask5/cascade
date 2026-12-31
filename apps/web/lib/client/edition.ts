// New versions of the app. The one that is open goes on until its owner takes the new one: it never
// comes in by itself. That there is one is said every time, also in an app that is open the whole
// time: it looks as it opens, as it comes back to the screen, and as soon as the server is another.
import { served } from "./api";
import type { App } from "./app";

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

/** Without a worker the page is all there is, and it is loaded again. */
let take = (): void => location.reload();
/** Put away: it is said again the next time the app is looked at. */
let away = false;
function say(): void {
  const app = (window as { cascade?: App }).cascade;
  if (away) return;
  void app?.tell((w) =>
    w.version(
      // (Until the page is another.)
      () => new Promise(() => take()),
      () => (away = true),
    ),
  );
}
const onLook = (look: () => void) =>
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    away = false;
    look();
  });

export async function editions(): Promise<void> {
  const workers = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (!workers) {
    served.another = say;
    return onLook(() => {});
  }
  /** The first worker there ever was is no new version of anything. */
  let had = workers.controller !== null;
  let taking = false;
  workers.addEventListener("controllerchange", () => {
    if (!had && !taking) {
      // From here on there is one, and the next is a new version for this window too.
      had = true;
      return;
    }
    const load = () => settled(() => location.reload());
    if (taking) return load();
    // Taken in another window: this one goes on as it is, and says so as that one did. The worker
    // keeps the code it is made of.
    take = load;
    say();
  });

  const registration = await workers.register("/sw.js", { updateViaCache: "none" });
  const look = () => {
    const { waiting } = registration;
    // One that waits while another is at work is a new version.
    if (!waiting || !registration.active) return;
    take = () => {
      taking = true;
      waiting.postMessage("take over");
      // Should the browser hold it back, the page is loaded again as it is.
      setTimeout(() => location.reload(), 8000);
    };
    say();
  };
  // It may be on its way already.
  const coming = () => registration.installing?.addEventListener("statechange", look);
  registration.addEventListener("updatefound", coming);
  coming();
  let asked = 0;
  const ask = () => {
    look();
    // Every answer of the new server says that it is one: it is asked for once in a while.
    if (Date.now() - asked < 5000) return;
    asked = Date.now();
    void registration.update().catch(() => {});
  };
  served.another = ask;
  onLook(ask);
  // Asked while the page is still fetching its own parts, Chromium lets the new one wait for minutes.
  if (document.readyState !== "complete")
    await new Promise((loaded) => addEventListener("load", loaded, { once: true }));
  setTimeout(look, 700);
}
