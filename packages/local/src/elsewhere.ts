// What the screens need now and then, and the first page does not: what was done on other devices, and
// what is to become of a change that the server refused.
import type { Changes, Listen } from "@cascade/shared/api";
import { unheard } from "./rules.ts";
import type { NewNote, Refused, Snapshot, Store } from "./store.ts";

/** What was done on another device, as it comes. */
export interface Elsewhere {
  /** Stories that were here, and are others now. */
  items: string[];
  /** Those that have come to the table. */
  come: string[];
  listens: Listen[];
  sources: string[];
}

/**
 * What is done on this device is shown at once, so what a page of the server's changes on the screen
 * was done elsewhere. Null: nothing was.
 */
export function elsewhere(page: Changes, was: Snapshot, now: Snapshot): Elsewhere | null {
  const news: Elsewhere = { items: [], come: [], listens: [], sources: [] };
  for (const { id } of page.items ?? []) {
    const [a, b] = [was.items.get(id), now.items.get(id)];
    if (!a) {
      if (b?.state === "table") news.come.push(id);
    } else if (b && (a.state !== b.state || a.kept !== b.kept || b.place - a.place > 0.01))
      news.items.push(id);
  }
  for (const { number } of page.listens ?? []) {
    const [a, b] = [was.listens.get(number) ?? unheard(number), now.listens.get(number)];
    if (b && (a.second !== b.second || a.heard !== b.heard || a.on_list !== b.on_list))
      news.listens.push(b);
  }
  for (const { id, enabled, removed } of page.sources ?? []) {
    const a = was.sources.find((s) => s.id === id);
    if (a && (a.enabled !== enabled || a.removed !== removed)) news.sources.push(id);
  }
  return Object.values(news).some((list) => list.length) ? news : null;
}

/** One that was refused is sent once more, as if it were done now, or let go. */
export async function decide(store: Store, { note }: Refused, again: boolean): Promise<void> {
  const { id, at: _at, ...what } = note;
  const left = store.snapshot.refused.filter((each) => each.note.id !== id);
  if (again) await store.act(what as NewNote);
  await store.keepRefused(left);
}
