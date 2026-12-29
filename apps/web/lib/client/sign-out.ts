// Leaving this device: it is cleared at once, with a signal or without, and the server is told when
// it can be. Until it has been, the device is kept out by its own word (`cr-left`), whatever its
// cookie would still open.
import { forgetSession } from "./api";
import type { App } from "./app";
import { home, isDemo, note, recall } from "./device";
import { forgetDevice } from "./forget";
import { hop } from "./hop";
import { tellLeft } from "./left";
import { LEFT } from "./lock";

export async function signOutHere(app: App): Promise<void> {
  // By its cookie, which goes with it: a token would only end the session.
  forgetSession();
  note(LEFT, true);
  await clear(app);
  await tellLeft().catch(() => {});
  hop(`${home("signin")}${recall(LEFT, false) ? "?left" : ""}`);
}

/** The server knows it already: this device goes with all the others. */
export async function signOutEverywhere(app: App): Promise<void> {
  await app.backend.call("POST", "/auth/logout-everywhere");
  forgetSession();
  await clear(app);
  hop(home("signin"));
}

async function clear(app: App): Promise<void> {
  app.stop();
  app.backend.forget?.();
  if (isDemo()) return;
  app.store.close();
  await forgetDevice();
}
