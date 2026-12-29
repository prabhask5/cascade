// Asking the server for more to read: new things for the table, something of the library, a text.
import type { Body, DealResponse, Item, ItemKind } from "@cascade/shared/api";
import { Refused } from "./api";
import type { App } from "./app";
import { note } from "./device";

let asked = 0;
export async function deal(
  app: App,
  {
    count = 12,
    below = false,
    quiet = false,
  }: { count?: number; below?: boolean; quiet?: boolean },
): Promise<void> {
  if (app.view.value.dealing) return;
  if (!app.view.value.signal && (quiet || !(await app.sync.kick()))) {
    if (!quiet) void app.tell((w) => w.lost(app));
    return;
  }
  const mine = ++asked;
  const { filter, part } = app.view.value;
  const kind: ItemKind | undefined =
    filter === "all" ? undefined : filter === "scp" ? part : filter;
  app.mine++;
  app.view.set({ dealing: true });
  try {
    const { dealt } = await app.backend.call<DealResponse>("POST", "/table/deal", {
      count,
      below,
      ...(kind ? { kind } : {}),
    });
    note("dealt", Date.now());
    await app.sync.kick();
    // A run that was under way may have looked before the deal: it goes once more by itself.
    if (dealt) app.keepArt();
    else if (!quiet) app.say("Nothing new is ready yet. More is being fetched.");
  } catch (error) {
    if (!quiet)
      app.say(
        error instanceof Refused
          ? error.message
          : "The server was not reached. What you have is all here.",
      );
  } finally {
    app.mine--;
    if (mine === asked) app.view.set({ dealing: false });
  }
}

export async function fetchEntry(app: App, key: string): Promise<{ item: Item; body: Body }> {
  const got = await app.backend.call<{ item: Item; body: Body }>("POST", "/catalogue/fetch", {
    key,
  });
  app.fetched.set(key, got.item.id);
  await app.store.keepTexts([got.body]);
  void app.sync.kick();
  return got;
}
export async function textOf(app: App, id: string): Promise<Body> {
  const here = await app.store.text(id);
  if (here) return here;
  const { body } = await app.backend.call<{ body: Body }>("GET", `/items/${id}`);
  await app.store.keepTexts([body]);
  app.keepPictures([body.html]);
  return body;
}
