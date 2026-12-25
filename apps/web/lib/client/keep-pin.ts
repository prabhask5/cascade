// The PIN was right, or was just chosen: this device makes what it checks the PIN with later, by
// itself. The PIN is not kept.
import type { SetupState } from "@cascade/shared/api";
import { ask } from "./api";
import { note } from "./device";
import { readLock, stampSeen, writeLock } from "./lock";
import { makeVerifier } from "./verifier";

/** Never throws: without it the device cannot lock itself, and all the rest works. */
export async function keepPin(pin: string): Promise<boolean> {
  note("pin-length", pin.length);
  try {
    const [verifier, state] = await Promise.all([
      makeVerifier(pin),
      ask<SetupState>("GET", "/setup/state"),
    ]);
    if (!verifier) return false;
    const was = readLock();
    writeLock({
      verifier,
      length: pin.length,
      after: was?.after ?? null,
      version: state.pin_version,
      stale: false,
      fails: 0,
      until: 0,
      passkey: was?.passkey ?? null,
    });
    stampSeen();
    return true;
  } catch {
    return false;
  }
}
