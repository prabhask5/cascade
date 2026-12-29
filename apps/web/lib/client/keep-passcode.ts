// The passcode was right, or was just chosen: this device makes what it checks the passcode with
// later, by itself. The passcode is not kept.
import type { SetupState } from "@cascade/shared/api";
import { ask } from "./api";
import { note } from "./device";
import { readLock, stampSeen, writeLock } from "./lock";
import { makeVerifier } from "./verifier";

/**
 * Never throws: without it the device cannot lock itself, and all the rest works. Signed in with a
 * passkey (`null`) the device has not seen the passcode, and learns it when it is first asked for.
 */
export async function keepPasscode(passcode: string | null): Promise<void> {
  try {
    const [verifier, state] = await Promise.all([
      passcode === null ? "" : makeVerifier(passcode),
      ask<SetupState>("GET", "/setup/state"),
    ]);
    const length = passcode?.length ?? state.passcode?.length ?? 6;
    note("passcode-length", length);
    writeLock({
      verifier,
      length,
      after: readLock()?.after ?? null,
      version: state.passcode_version,
      // (A browser that could not make one asks the server each time.)
      stale: !verifier,
      passkeys: state.passkeys,
      fails: 0,
      until: 0,
    });
    stampSeen();
  } catch {
    // It is said by whoever needs it: Settings asks for the passcode once more.
  }
}
