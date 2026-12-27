// What the demo's server says of the connection: numbers like those of a real one, that go on.
import type { Traffic } from "@cascade/shared/api";
import { world } from "./demo-server";
import { log, watch } from "./watch";

/** What the board shows of the last forty answers: how long each took, and one that did not come. */
const TOOK =
  "85 78 142 72 102 82 75 95 80 176 98 255 72 79 122 96 85 412 71 168 85 78 70 96 72 74 160 84 71 199 104 88 121 70 72 118 75 104 71 96";
const answers = (scale: number) =>
  TOOK.split(" ").map((ms) => ({ ms: Math.round(Number(ms) * scale), ok: true }));
const DAY = 864e5;
let began = 0;
let passed = 1204;
/** As if it had been open for a while: what went over before the page was looked at. */
function seen(): void {
  world.seen = true;
  watch.log.length = 0;
  began = Date.now();
  const at = (seconds: number) => began - seconds * 1000;
  for (const [i, { ms, ok }] of answers(1).entries())
    if (i < 33)
      log({ at: at(600 - i), method: "GET", path: "/connection", status: ok ? 200 : 503, ms });
  log({ at: at(204), method: "GET", path: "/sync", status: 503, ms: 4000 });
  log({ at: at(195), method: "GET", path: "/connection", status: 200, ms: 88 });
  log({ at: at(111), method: "GET", path: "/catalogue/titles", status: 200, ms: 141 });
  log({ at: at(33), method: "GET", path: "/sync", status: 200, ms: 58 });
  log({ at: at(19), method: "POST", path: "/notes", status: 200, ms: 96, about: 3 });
  log({ at: at(1), method: "LIVE", path: "cr_states finished ", status: null, ms: 0 });
  log({ at: at(0), method: "GET", path: "/sync", status: 200, ms: 62 });
  Object.assign(watch, {
    requests: 184,
    failed: 1,
    sent: 42_000,
    received: 3.1e6,
    live: { on: true, heard: 212, last: at(4) },
    notes: { sent: 31, last: at(120) },
  });
}
export function traffic(state: "well" | "slow" | "no answer"): Traffic {
  if (!world.seen) seen();
  const now = Date.now();
  passed += 3;
  const no = state === "no answer";
  const recent = answers(0.35).map(({ ms, ok }, i) => ({ at: now - (40 - i) * 3000, ms, ok }));
  recent.push({ at: now, ms: no ? 0 : 18 + (passed % 4) * 3, ok: !no });
  return {
    now,
    since: now - 3 * DAY,
    supabase: {
      answers: !no,
      requests: passed,
      failed: 2,
      sent: 310_000,
      received: 24.6e6,
      recent: recent.slice(-40),
      trouble: {
        at: no ? now - 9000 : began - 200_000,
        message: "Supabase did not answer in time",
        over: no ? null : began - 195_000,
      },
    },
    jobs: [
      { name: "feeds", at: now - 14 * 60_000, next: now + 6 * 60_000, ok: true },
      { name: "tidy", at: new Date().setHours(2, 0, 0, 0), next: now + DAY / 2, ok: true },
    ],
    listening: 1,
    devices: { signed_in: 2, in_step: 2 },
    tables: { version: 7, latest: 7 },
  };
}
