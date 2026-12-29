import { ask } from "./api";
import { note, recall } from "./device";
import { LEFT } from "./lock";

/** Tells the server that this device has signed out, if it has not been told yet. */
export async function tellLeft(): Promise<void> {
  if (!recall(LEFT, false)) return;
  await ask("POST", "/auth/logout");
  note(LEFT, null);
}
