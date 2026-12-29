// What follows a pull: the texts of what is on the table, and the library's titles.
import type { Store } from "./store.ts";
import { type SyncOptions, type Transport, TransportError } from "./sync.ts";

export async function bringTexts(
  store: Store,
  transport: Transport,
  { onDropped, onTexts }: SyncOptions,
  stopped: () => boolean,
): Promise<void> {
  const drop = store.unneeded();
  await store.dropTexts(drop);
  if (drop.length) onDropped?.(drop);
  const tried = new Set<string>();
  for (;;) {
    const ids = store.wanting().filter((id) => !tried.has(id));
    if (!ids.length || stopped()) return;
    for (const id of ids) tried.add(id);
    const { bodies, missing } = await transport.bodies(ids);
    await store.keepTexts(bodies);
    if (bodies.length) onTexts?.(bodies);
    for (const id of missing.slice(0, 10)) {
      try {
        const body = await transport.body(id);
        await store.keepTexts([body]);
        onTexts?.([body]);
      } catch (error) {
        if (!(error instanceof TransportError) || error.kind !== "refused") throw error;
        // Its page is gone. It says so when it is opened.
      }
    }
  }
}

export async function bringTitles(store: Store, transport: Transport): Promise<void> {
  const have = await store.titles();
  const got = await transport.titles(have?.version ?? null);
  if (got.titles.length) await store.keepTitles(got);
}
