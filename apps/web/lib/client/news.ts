// What comes from other devices, for the screens: which things light up, and what is only said.
import { elsewhere } from "@cascade/local/elsewhere";
import type { OnPage } from "@cascade/local";
import type { Listen } from "@cascade/shared/api";
import type { App } from "./app";

/** `mine`: this device had asked for new things itself, and that they come is no news. A source is changed on
 *  the server first, so what comes of this device's own is none either. */
export function news(app: App, ...[page, was, now, mine]: [...Parameters<OnPage>, boolean]): void {
  const found = elsewhere(page, was, now);
  if (!found) return;
  further(app, found.listens);
  app.view.set({ news: mine ? { ...found, come: [], sources: [] } : found });
}

/** So many seconds further on another device is worth a word. */
const FURTHER = 15;
/** What is being listened to never moves by itself: that there is more of it is said. */
function further(app: App, listens: readonly Listen[]): void {
  const { episode, second } = app.player.live.value;
  const heard = listens.find((l) => l.number === episode?.number);
  if (!heard || heard.heard || heard.device === app.device() || heard.second < second + FURTHER)
    return;
  // "iPhone, Safari x1f": a name, a browser, and which of several it is.
  const device = (heard.device ?? "").replace(/,.*| \w{3}$/g, "") || "other device";
  void app.tell((w) => w.further(device, () => app.player.seek(heard.second)));
}
