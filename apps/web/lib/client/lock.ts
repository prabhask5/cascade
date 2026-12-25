// The lock: what the device keeps so that it can lock and open by itself, and the rule for when
// it is locked. Nothing here waits on the network: the PIN opens it underground too. It keeps
// other people's eyes off the app, and encrypts nothing.
import { note, recall } from "./device";

export interface LockState {
  /** argon2id of the PIN with a salt of this device's, as an encoded string. */
  verifier: string;
  /** How many digits the PIN has. */
  length: number;
  /** Seconds out of sight before the PIN is asked for. 0: at once. Null: never. */
  after: number | null;
  /** Which PIN the verifier was made from, as the server numbers them. */
  version: number;
  /** The server has a newer PIN: with signal, it is asked there, and a new verifier is made. */
  stale: boolean;
  /** Wrong PINs in a row on this device, and until when it takes no other. */
  fails: number;
  until: number;
  /** The id of this device's passkey (Face ID, Touch ID), when it has one. */
  passkey: string | null;
}

/** Whether it is locked now, given what the device keeps and when it was last in sight. */
export function shouldLock(
  state: Pick<LockState, "after"> | null,
  seen: number | null,
  now: number,
): boolean {
  if (!state || state.after === null) return false;
  return seen === null || now - seen >= state.after * 1000;
}

/**
 * The same rule as a script that runs before the page is painted, so that what is behind the
 * lock is never shown, not even for a frame. A unit test holds the two together.
 */
export const LOCK_SCRIPT = `try{var l=JSON.parse(localStorage.getItem("cr-lock")),n=Number(localStorage.getItem("cr-lock-seen"));if(location.pathname==="/"&&l&&l.after!==null&&(!n||Date.now()-n>=l.after*1000))document.documentElement.dataset.lock="locked"}catch(e){}`;

export function readLock(): LockState | null {
  const state = recall<LockState | null>("lock", null);
  return state && typeof state.verifier === "string" ? state : null;
}
export const writeLock = (state: LockState): void => note("lock", state);
export function updateLock(patch: Partial<LockState>): void {
  const now = readLock();
  if (now) writeLock({ ...now, ...patch });
}

/** The app is in sight now. */
export const stampSeen = (now = Date.now()): void => note("lock-seen", now);
export const isLocked = (now = Date.now()): boolean =>
  shouldLock(readLock(), recall<number | null>("lock-seen", null) || null, now);

// The server's own rule for wrong PINs, kept by the device: four are free, the fifth costs 30
// seconds, and each one after that twice as long, up to an hour.
const FREE = 5;
export const waitAfter = (fails: number): number =>
  fails < FREE ? 0 : Math.min(30_000 * 2 ** Math.min(fails - FREE, 20), 3_600_000);

/** Counts a wrong PIN. Gives how long the device now waits, in milliseconds. */
export function countFailure(now = Date.now()): number {
  const fails = (readLock()?.fails ?? 0) + 1;
  const wait = waitAfter(fails);
  updateLock({ fails, until: wait ? now + wait : 0 });
  return wait;
}
