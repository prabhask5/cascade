// What passes between this device and the server, counted for Connection: plain state, a few
// assignments for each request. Connection reads it, and only while it is on the screen.
export interface Asked {
  /** Which one it is: several can begin in the same moment. */
  nth?: number;
  at: number;
  method: string;
  path: string;
  /** 0 when nothing answered; null for a change that was told live. */
  status: number | null;
  ms: number;
  /** How many things it was about: notes that were sent. */
  about?: number;
  /** It was not the server that answered, but what stands in front of it. */
  proxy?: true;
}
export const watch = {
  requests: 0,
  failed: 0,
  sent: 0,
  received: 0,
  /** Every request, and every change that was told: the last ones, oldest first. */
  log: [] as Asked[],
  live: { on: false, heard: 0, last: 0 },
  notes: { sent: 0, last: 0 },
};
let nth = 0;
export const log = (one: Asked): void => {
  one.nth = ++nth;
  if (watch.log.push(one) > 120) watch.log.shift();
};
