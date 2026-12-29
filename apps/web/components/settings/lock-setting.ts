import type { Settings } from "@cascade/shared/api";
import type { App } from "@/lib/client/app";
import { keepPasscode } from "@/lib/client/keep-passcode";
import { readLock, updateLock } from "@/lib/client/lock";

/** How soon the app asks for the passcode; null: never. It goes to the other devices too. */
export async function setLock(app: App, lock_after_s: Settings["lock_after_s"]): Promise<void> {
  app.settings({ lock_after_s });
  // A device that keeps nothing to check the passcode with asks the server, the first time.
  if (!readLock()) await keepPasscode(null);
  updateLock({ after: lock_after_s });
}
