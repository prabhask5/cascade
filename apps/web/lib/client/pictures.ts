// The pictures that are kept on this device: of everything on the table, and in every text.
// Fetched after the first paint, like all that only matters later.
import { keeps } from "@cascade/local";
import type { App } from "./app";
import { artUrl, episodeArt } from "./art";
import { PICTURES } from "./device";

const inText = (html: string): string[] =>
  [...html.matchAll(/\/api\/v1\/pictures\/[0-9a-f]+/g)].map((m) => m[0]);

async function keep(app: App, urls: string[]): Promise<void> {
  if (typeof caches === "undefined") return;
  const cache = await caches.open(PICTURES);
  const line = [...new Set(urls)];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let url = line.shift(); url && app.view.value.signal; url = line.shift()) {
        try {
          if (await cache.match(url)) continue;
          const response = await fetch(url);
          if (response.ok) await cache.put(url, response);
        } catch {
          // One picture less; the text says what it can without it.
        }
      }
    }),
  );
}

export const keepIn = (app: App, texts: string[]): Promise<void> =>
  keep(app, texts.flatMap(inText));

/** The paper of everything on the table, and none of what has gone. */
export async function keepArt(app: App): Promise<void> {
  if (typeof caches === "undefined") return;
  const wanted = [...app.store.snapshot.items.values()]
    .filter(keeps)
    .flatMap((i) => [artUrl(i.art, "card"), artUrl(i.art, "wide")]);
  for (const number of app.shelf.live.value.all.keys()) wanted.push(episodeArt(number));
  await keep(app, wanted);
  const cache = await caches.open(PICTURES);
  const wants = new Set(wanted);
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (/^(\/api\/v1)?\/art\//.test(pathname) && !wants.has(pathname)) await cache.delete(request);
  }
}
