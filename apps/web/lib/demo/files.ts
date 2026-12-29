// The episodes on the phone, as the demo has them: only how far each has come. It is asked and answers as
// the worker does that writes the real ones to the device (workers/episodes.worker.ts).
import type { FromWorker, Kept, ToWorker } from "../../workers/episodes.worker";
import { world } from "./world";

export interface Files {
  postMessage: (asked: ToWorker) => void;
  onmessage: ((said: MessageEvent<FromWorker>) => void) | null;
}
/** About as many bytes as an episode has. */
export const bytesOf = (number: number) => 38e6 + ((number * 7919) % 23) * 1e6;

let kept = new Map<number, Kept>();
let turn = 0;
const type = "audio/mpeg";
/** One that was on its way as the demo began takes its time. */
const slow = new Set<number>();
/** `here`: those that are on it; one with a part of it is on its way. Left out: as it was. */
export function files(here?: readonly (number | readonly [number, number])[]): Files {
  // What the app before this one was bringing does not go on.
  const mine = ++turn;
  if (here) {
    slow.clear();
    kept = new Map(
      here.map((each) => {
        const [number, part] = typeof each === "number" ? [each, 1] : each;
        if (part < 1) slow.add(number);
        const size = bytesOf(number);
        return [number, { number, size, type, have: size * part, done: part === 1 }];
      }),
    );
  }
  const coming = new Map<number, ReturnType<typeof setTimeout>>();
  const say = (data: FromWorker) => self.onmessage?.({ data } as MessageEvent<FromWorker>);
  const bring = (number: number) => {
    if (mine !== turn) return;
    const size = bytesOf(number);
    if (world.answers === "no") return say({ is: "stopped", number, why: "away" });
    if (world.sound === "no room") return say({ is: "stopped", number, why: "full" });
    const have = Math.min(
      size,
      (kept.get(number)?.have ?? 0) + size / (slow.has(number) ? 900 : 26),
    );
    const now = { number, size, type, have, done: have >= size };
    kept.set(number, now);
    say({ is: "at", kept: now });
    if (!now.done)
      coming.set(
        number,
        setTimeout(() => bring(number), 130),
      );
  };
  const self: Files = {
    onmessage: null,
    postMessage: (asked) => {
      if (asked.do === "list")
        return void setTimeout(() => say({ is: "list", kept: [...kept.values()] }));
      clearTimeout(coming.get(asked.number));
      if (asked.do === "get") bring(asked.number);
      else if (asked.do === "drop") kept.delete(asked.number);
    },
  };
  return self;
}
export const isHere = (number: number) => kept.get(number)?.done === true;
