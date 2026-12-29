import { isDemo, note, PICTURES } from "./device";

/** Takes everything of the owner's off this device. */
export async function forgetDevice(): Promise<void> {
  // What is here is the owner's, and not the demo's to take.
  if (isDemo()) return;
  indexedDB.deleteDatabase("cascade");
  if (typeof caches !== "undefined") await caches.delete(PICTURES);
  for (const name of ["wants", "pinned", "dealt", "counts", "lock", "lock-seen"]) note(name, null);
  await navigator.storage
    ?.getDirectory?.()
    .then((dir) => dir.removeEntry("episodes", { recursive: true }))
    .catch(() => {});
}
