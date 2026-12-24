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

const CACHE = `cascade-${__BUILD__}`;
/** Kept by the app itself (lib/client/app.ts), for as long as what they belong to is here. */
const PICTURES = "cr-pictures";

worker.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(__FILES__);
      // A page that leads elsewhere is not kept: where to depends on who asks.
      await Promise.all(
        __SHELLS__.map(async (path) => {
          const response = await fetch(path, { credentials: "same-origin" });
          if (response.ok && !response.redirected) await cache.put(path, response);
        }),
      );
    })(),
  );
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("cascade-") && name !== CACHE) await caches.delete(name);
      // Safe to take the pages open now: a new edition waits until no page of the last is left.
      await worker.clients.claim();
    })(),
  );
});

worker.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== worker.location.origin) return;
  const picture = url.pathname.startsWith("/api/v1/pictures/") || url.pathname.startsWith("/art/");
  if (url.pathname.startsWith("/api/") && !picture) return;

  event.respondWith(
    (async () => {
      if (picture) {
        const kept = await caches.match(url.pathname, { cacheName: PICTURES });
        return kept ?? answer(request);
      }
      const cache = await caches.open(CACHE);
      const navigating = request.mode === "navigate";
      const kept = await cache.match(navigating ? url.pathname : request, {
        ignoreSearch: navigating,
      });
      if (kept) return kept;
      const response = await answer(request);
      // The first time, before anyone had signed in, the app's page could not be kept yet.
      if (navigating && response.ok && !response.redirected && __SHELLS__.includes(url.pathname))
        event.waitUntil(cache.put(url.pathname, response.clone()));
      return response;
    })(),
  );
});

async function answer(request: Request): Promise<Response> {
  try {
    return await fetch(request);
  } catch {
    // Not kept, and no network: an answer that says so, not an error thrown at the page.
    return new Response(null, { status: 504, statusText: "Offline" });
  }
}
