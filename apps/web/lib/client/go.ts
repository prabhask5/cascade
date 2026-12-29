// Moving about: layers over the tabs, each with an entry in the browser's history, so that
// Back (a button, a swipe from the edge, a key) takes away the top one.
import { useContext, createContext, useCallback, useSyncExternalStore } from "react";
import type { Snapshot } from "@cascade/local";
import type { App, Layer, View } from "./app";
import { useLive } from "./live";

export const AppContext = createContext<App | null>(null);
export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error("There is no app here.");
  return app;
}
export const useView = <S>(pick: (view: View) => S): S => useLive(useApp().view, pick);
export function useStore<S>(pick: (snapshot: Snapshot) => S): S {
  const { store } = useApp();
  const read = useCallback(() => pick(store.snapshot), [store, pick]);
  return useSyncExternalStore(store.subscribe, read, read);
}

/** How a layer leaves, when its screen wants a say in it: the reader shrinks back to its card. */
const leaving = new Map<Layer, () => Promise<void> | void>();
export const onLeave = (layer: Layer, act: () => Promise<void> | void): (() => void) => {
  leaving.set(layer, act);
  return () => {
    if (leaving.get(layer) === act) leaving.delete(layer);
  };
};

export function open(app: App, layer: Layer): void {
  const { layers } = app.view.value;
  if (layers.at(-1) === layer) return;
  const next = [...layers.filter((l) => l !== layer), layer];
  app.view.set({ layers: next });
  history.pushState({ ...history.state, crLayers: next }, "");
}
/** One step back at a time: a second touch while a layer is leaving must not leave the app. */
let leavingNow = false;
let after: (() => void) | undefined;
/** Takes the top layer away, as Back does; then, once it has left, does something. */
export function closeThen(then?: () => void): void {
  if (leavingNow) return;
  leavingNow = true;
  after = then;
  history.back();
}
export const close = (): void => closeThen();
/** Takes away whatever is open, once what is leaving has left; then does something. */
export function closeAll(app: App, then?: () => void): void {
  const { length } = app.view.value.layers;
  if (leavingNow) after = () => closeAll(app, then);
  else if (length) {
    leavingNow = true;
    after = then;
    history.go(-length);
  } else then?.();
}

/** Follows the browser's history. */
export function followHistory(app: App): () => void {
  history.replaceState({ ...history.state, crLayers: [] }, "");
  app.view.set({ layers: [] });
  leavingNow = false;
  const moved = async (event: PopStateEvent) => {
    const next = ((event.state as { crLayers?: Layer[] } | null)?.crLayers ?? []) as Layer[];
    const now = app.view.value.layers;
    const gone = now.filter((l) => !next.includes(l));
    // What was being asked was about what is left.
    app.view.value.asked?.answer(false);
    app.view.set({ asked: null, leaving: gone.length > 0 });
    // The browser's own Back as well: until it is gone, a touch elsewhere must wait.
    leavingNow = gone.length > 0;
    // A browser that slides the page away itself has shown the movement already.
    if (!(event as { hasUAVisualTransition?: boolean }).hasUAVisualTransition)
      for (const layer of [...gone].reverse()) await leaving.get(layer)?.();
    // A layer opened forward again has lost what it showed: it stays closed.
    app.view.set({
      layers: app.view.value.layers.filter((l) => next.includes(l)),
      leaving: false,
    });
    leavingNow = false;
    const then = after;
    after = undefined;
    // Not before it is off the page: what is opened next would be drawn in the one that has left.
    if (then) setTimeout(then);
  };
  const listener = (event: PopStateEvent) => void moved(event);
  addEventListener("popstate", listener);
  return () => removeEventListener("popstate", listener);
}
