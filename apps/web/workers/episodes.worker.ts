// Keeps episodes on the device. Runs apart from the page, so that saving never costs a frame:
// an episode is taken from this app's server in pieces of 1 MB and written to the origin's
// private storage, each where it belongs. What is here is counted from the file itself, so a
// download stopped at any moment (the phone locked, the app closed, no signal) carries on from
// where it was, and never from the start.
/// <reference lib="webworker" />
export interface Kept {
  number: number;
  have: number;
  size: number;
  type: string;
  done: boolean;
}
export type ToWorker =
  | { do: "list" }
  | { do: "get"; number: number }
  | { do: "stop"; number: number }
  | { do: "drop"; number: number };
export type FromWorker =
  | { is: "list"; kept: Kept[] }
  | { is: "at"; kept: Kept }
  /**
   * `gone`: the server no longer has the file. `full`: no room. `away`: not reached. `closed`:
   * this browser lets nothing be kept, as in a private window.
   */
  | { is: "stopped"; number: number; why: "asked" | "gone" | "full" | "away" | "closed" };

interface About {
  size: number;
  type: string;
}
const worker = self as unknown as DedicatedWorkerGlobalScope;
const say = (message: FromWorker) => worker.postMessage(message);
const PIECE = 1024 * 1024;
const TRIES = 4;

const folder = async () =>
  (await navigator.storage.getDirectory()).getDirectoryHandle("episodes", { create: true });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function about(dir: FileSystemDirectoryHandle, number: number): Promise<About | null> {
  try {
    return JSON.parse(
      await (await (await dir.getFileHandle(`${number}.json`)).getFile()).text(),
    ) as About;
  } catch {
    return null;
  }
}
async function write(
  file: FileSystemFileHandle,
  bytes: Uint8Array<ArrayBuffer>,
  at: number,
  cut = false,
): Promise<void> {
  const access = await file.createSyncAccessHandle();
  try {
    if (cut) access.truncate(at);
    access.write(bytes, { at });
    access.flush();
  } finally {
    access.close();
  }
}

async function list(): Promise<void> {
  const dir = await folder();
  const kept: Kept[] = [];
  for await (const name of (dir as unknown as { keys: () => AsyncIterable<string> }).keys()) {
    const number = Number(/^(\d+)\.audio$/.exec(name)?.[1]);
    const said = number ? await about(dir, number) : null;
    if (!said) continue;
    const have = (await (await dir.getFileHandle(name)).getFile()).size;
    kept.push({ number, have, ...said, done: have >= said.size });
  }
  say({ is: "list", kept });
}

const stopping = new Set<number>();
async function get(number: number): Promise<void> {
  stopping.delete(number);
  const dir = await folder();
  const file = await dir.getFileHandle(`${number}.audio`, { create: true });
  let known = await about(dir, number);
  let have = known ? (await file.getFile()).size : 0;
  if (!known) await write(file, new Uint8Array(0), 0, true);
  for (let failures = 0; !known || have < known.size;) {
    if (stopping.delete(number)) return say({ is: "stopped", number, why: "asked" });
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      const answer = await fetch(`/api/v1/episodes/${number}/audio`, {
        headers: { Range: `bytes=${have}-${have + PIECE - 1}` },
        cache: "no-store",
        signal: AbortSignal.timeout(60_000),
      });
      if (answer.status === 404 || answer.status === 409)
        return say({ is: "stopped", number, why: "gone" });
      const size = Number(/\/(\d+)$/.exec(answer.headers.get("content-range") ?? "")?.[1]);
      if (answer.status !== 206 || !size) throw new Error(String(answer.status));
      bytes = new Uint8Array(await answer.arrayBuffer());
      if (known && known.size !== size) {
        // The server fetched another copy meanwhile: the two do not fit together.
        have = 0;
        await write(file, new Uint8Array(0), 0, true);
        known = null;
        continue;
      }
      if (!known) {
        known = { size, type: answer.headers.get("content-type") ?? "audio/mpeg" };
        const json = await dir.getFileHandle(`${number}.json`, { create: true });
        await write(json, new TextEncoder().encode(JSON.stringify(known)), 0, true);
      }
    } catch {
      if (++failures >= TRIES) return say({ is: "stopped", number, why: "away" });
      await wait(700 * 2 ** failures);
      continue;
    }
    failures = 0;
    try {
      await write(file, bytes, have);
    } catch {
      return say({ is: "stopped", number, why: "full" });
    }
    have += bytes.length;
    say({ is: "at", kept: { number, have, ...known, done: have >= known.size } });
  }
}

async function drop(number: number): Promise<void> {
  stopping.add(number);
  const dir = await folder();
  for (const name of [`${number}.json`, `${number}.audio`])
    await dir.removeEntry(name).catch(() => {});
}

/** One at a time, in the order asked for. */
let line: Promise<unknown> = Promise.resolve();
worker.onmessage = ({ data }: MessageEvent<ToWorker>) => {
  if (data.do === "stop") return void stopping.add(data.number);
  if (data.do === "drop") stopping.add(data.number);
  line = line
    .then(() =>
      data.do === "list" ? list() : data.do === "get" ? get(data.number) : drop(data.number),
    )
    .catch((error) => {
      console.warn("[episodes]", error);
      // Another tab has the file open: it is tried again with the next one.
      const busy = error instanceof DOMException && error.name === "NoModificationAllowedError";
      if (data.do === "get")
        say({ is: "stopped", number: data.number, why: busy ? "away" : "closed" });
      if (data.do === "list") say({ is: "list", kept: [] });
    });
};
