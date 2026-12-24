import type { CatalogueEntry } from "@cascade/shared/api";
import type { App } from "@/lib/client/app";
import { open } from "@/lib/client/go";

/** Where the reader grows from: the card that was touched, as it was then. */
export interface Origin {
  box: DOMRect;
  copy: HTMLElement;
}
let origin: Origin | null = null;
export const takeOrigin = (): Origin | null => origin;
const from = (card: Element | null | undefined) => {
  origin =
    card instanceof HTMLElement
      ? { box: card.getBoundingClientRect(), copy: card.cloneNode(true) as HTMLElement }
      : null;
};

export function openItem(app: App, id: string, card?: Element | null): void {
  from(card);
  app.view.set({ reading: { id, item: app.item(id) ?? null, entry: null } });
  open(app, "reader");
}
export function openEntry(app: App, entry: CatalogueEntry, card?: Element | null): void {
  if (entry.item_id && app.store.snapshot.items.has(entry.item_id))
    return openItem(app, entry.item_id, card);
  from(card);
  app.view.set({ reading: { id: null, item: null, entry } });
  open(app, "reader");
}
