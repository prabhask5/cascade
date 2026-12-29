// The service worker: keeps the shell of the app, its code, fonts and icons on the device, so
// that it opens with no signal, and answers for the pictures the app has put by. It never
// touches data (that is in IndexedDB) or sound (that is in the origin's own files): iOS plays
// neither through a service worker well.
/// <reference lib="webworker" />
const worker = self as unknown as ServiceWorkerGlobalScope;
/** Written in by scripts/build-sw.mjs. */
declare const __BUILD__: string;
declare const __SHELLS__: string[];
declare const __FILES__: string[];

const CACHE = `cascade-v2-${__BUILD__}`;
/** Kept by the app itself (lib/client/app.ts), for as long as what they belong to is here. */
const PICTURES = "cr-pictures";
/** There while the demo is on (lib/client/demo-switch.ts): the server leads to it then. */
const DEMO = "cr-demo";
/** Kept when something in front of the server asked for its own sign-in. */
const DOOR = "/door";
const own = (r: Response) => r.ok && !r.redirected;

worker.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(__FILES__);
      // A page that leads elsewhere is not kept: where to depends on who asks.
      await Promise.all(
        __SHELLS__.map(async (path) => {
          const response = await fetch(`${path}?own`, { credentials: "same-origin" });
          if (own(response)) await cache.put(path, response);
        }),
      );
    })(),
  );
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // The last edition's stay: a window of it may be open still, and ask for a part of itself.
      const old = (await caches.keys()).filter((n) => n.startsWith("cascade-") && n !== CACHE);
      for (const name of old.slice(0, -1)) await caches.delete(name);
      await worker.clients.claim();
    })(),
  );
});

// A new edition waits until a page says that it can be exchanged (lib/client/edition.ts).
worker.addEventListener("message", (event) => {
  if (event.data === "take over") event.waitUntil(worker.skipWaiting());
});

worker.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== worker.location.origin) return;
  const picture = /^\/api\/v1\/(pictures|art)\//.test(url.pathname);
  if (url.pathname.startsWith("/api/") && !picture) return;
  const navigating = request.mode === "navigate";
  // The demo is never kept, and never needs to be.
  if (navigating && /^\/demo(\/|$)/.test(url.pathname)) return;

  event.respondWith(
    (async () => {
      if (picture) {
        const kept = await caches.match(url.pathname, { cacheName: PICTURES });
        return kept ?? answer(request);
      }
      const cache = await caches.open(CACHE);
      // To the demo while it is on, or past the sign-in page in front of the server. With no signal
      // it is the owner's own app that opens, either way.
      // To sign in it is asked too: whoever is signed in already is led on to the app.
      const asks = url.pathname === "/signin" || (await caches.has(DEMO));
      if (navigating && (asks || (await cache.delete(DOOR)))) {
        const response = await answer(request);
        if (response.status !== 504) return response;
      }
      const kept = navigating
        ? await cache.match(url.pathname, { ignoreSearch: true })
        : ((await cache.match(request)) ?? (await caches.match(request)));
      if (kept) {
        if (navigating) event.waitUntil(knock(cache));
        return kept;
      }
      const response = await answer(request);
      // With no signal an address of nothing opens the app too, which says so.
      if (navigating && response.status === 504)
        return (await cache.match("/")) ?? response;
      // The first time, before anyone had signed in, the app's page could not be kept yet.
      if (navigating && own(response) && __SHELLS__.includes(url.pathname))
        event.waitUntil(cache.put(url.pathname, response.clone()));
      return response;
    })(),
  );
});

/**
 * The owner's proxy may ask for a sign-in of its own, for a month at a time say. The app opens from
 * this device and its data comes through the API, so nobody would notice that it ran out, and no new
 * edition would come any more. So the next time the app is opened, the page is asked for out there.
 */
async function knock(cache: Cache): Promise<void> {
  const answer = await fetch("/sw.js", { redirect: "manual", cache: "no-store" }).catch(() => null);
  if (answer?.type === "opaqueredirect") await cache.put(DOOR, new Response());
}

async function answer(request: Request): Promise<Response> {
  try {
    return await fetch(request);
  } catch {
    // Not kept, and no network: an answer that says so, not an error thrown at the page.
    return new Response(null, { status: 504, statusText: "Offline" });
  }
}
