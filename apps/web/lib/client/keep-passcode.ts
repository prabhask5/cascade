// The passcode was right, or was just chosen: this device makes what it checks the passcode with later, by
// itself. The passcode is not kept.
import type { SetupState } from "@cascade/shared/api";
import { ask } from "./api";
import { note } from "./device";
import { readLock, stampSeen, writeLock } from "./lock";
import { makeVerifier } from "./verifier";

/** Never throws: without it the device cannot lock itself, and all the rest works. */
export async function keepPasscode(passcode: string): Promise<boolean> {
  note("passcode-length", passcode.length);
  try {
    const [verifier, state] = await Promise.all([
      makeVerifier(passcode),
      ask<SetupState>("GET", "/setup/state"),
    ]);
    if (!verifier) return false;
    const was = readLock();
    writeLock({
      verifier,
      length: passcode.length,
      after: was?.after ?? null,
      version: state.passcode_version,
      stale: false,
      fails: 0,
      until: 0,
    });
    stampSeen();
    return true;
  } catch {
    return false;
  }
}
