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
/** The demo's own page, and its pictures. */
declare const __DEMO__: string[];

/** The demo has a worker of its own beside the app's, and each keeps its own. */
const isDemo = new URL(worker.registration.scope).pathname === "/demo";
const CACHE = `${isDemo ? "cascade-demo" : "cascade-v2"}-${__BUILD__}`;
/** Kept by the app itself (lib/client/app.ts), for as long as what they belong to is here. */
const PICTURES = "cr-pictures";
/** Kept when something in front of the server asked for its own sign-in. */
const DOOR = "/door";
const own = (r: Response) => r.ok && !r.redirected;

worker.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // (One that is named twice would be refused, and all of them with it.)
      await cache.addAll(isDemo ? [...new Set([...__FILES__, ...__DEMO__])] : __FILES__);
      if (isDemo) return;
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
      const old = (await caches.keys()).filter(
        (n) => n.startsWith("cascade-") && n.startsWith("cascade-demo-") === isDemo && n !== CACHE,
      );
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
  // The demo has its own.
  if (navigating && !isDemo && /^\/demo(\/|$)/.test(url.pathname)) return;

  event.respondWith(
    (async () => {
      if (picture) {
        const kept = await caches.match(url.pathname, { cacheName: PICTURES });
        return kept ?? answer(request);
      }
      const cache = await caches.open(CACHE);
      if (navigating && isDemo) return demo(cache, request);
      // Past the sign-in page in front of the server. With no signal the app opens all the same.
      // To sign in it is asked too: whoever is signed in already is led on to the app.
      if (navigating && (url.pathname === "/signin" || (await cache.delete(DOOR)))) {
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
      if (navigating && response.status === 504) return (await cache.match("/")) ?? response;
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

/**
 * The demo is always the newest there is: it has nothing that a change of editions could lose, and is
 * looked at to see what is new. With no signal, or a slow one, it is the one that was kept.
 */
async function demo(cache: Cache, request: Request): Promise<Response> {
  const kept = await cache.match("/demo");
  if (!kept) return answer(request);
  const late = new Promise<Response>((done) => setTimeout(done, 2500, kept));
  const came = await Promise.race([answer(request), late]);
  return came.ok ? came : kept;
}

async function answer(request: Request): Promise<Response> {
  try {
    return await fetch(request);
  } catch {
    // Not kept, and no network: an answer that says so, not an error thrown at the page.
    return new Response(null, { status: 504, statusText: "Offline" });
  }
}
