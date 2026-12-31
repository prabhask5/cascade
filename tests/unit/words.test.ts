// What the app says, and in which order; and the names it goes by.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { queued, type Slip, words } from "@web/lib/client/messages";
import {
  dayInWords,
  devicesInWords,
  sourcesInWords,
  waitWords,
  whenInWords,
} from "@web/lib/client/words";
import type { Device, Source } from "@cascade/shared/api";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const nothing = () => {};
const ever = () => new Promise<never>(nothing);

describe("messages", () => {
  const abouts = (slips: Slip[]) => slips.map((slip) => slip.about);
  const after = (...slips: Slip[]) => slips.reduce<Slip[]>(queued, []);
  it("come one after another: what was just done first, how things are last", () => {
    expect(
      abouts(
        after(
          words.signedOut(nothing),
          words.version(ever, nothing),
          words.undo("Removed.", nothing),
        ),
      ),
    ).toEqual(["said", "version", "signed out"]);
  });
  it("a newer one about the same takes the place of the older", () => {
    const slips = after(words.server(ever), words.back(2));
    expect(slips.map((s) => [s.text, s.more])).toEqual([["Back online.", "2 sent."]]);
  });
  it("stay for four seconds, or for six when something can be undone", () => {
    expect(words.said("x").stays).toBe(4000);
    expect(words.undo("x", nothing).stays).toBe(6000);
    // Until it is answered, or is so no longer.
    for (const slip of [
      words.version(ever, nothing),
      words.server(ever),
      words.signedOut(nothing),
      words.refused(nothing),
      words.home(),
    ])
      expect(slip.stays).toBeUndefined();
  });
  it("count what waits", () => {
    const more = words.signedOut(nothing).more as (n: number) => string;
    expect([0, 1, 2].map(more)).toEqual([
      "Sign in to go on.",
      "Sign in to send 1 thing.",
      "Sign in to send 2 things.",
    ]);
  });
});

it("says how long there is to wait, to the second", () => {
  expect([400, 12_000, 60_000, 65_000, 3_600_000].map(waitWords)).toEqual([
    "a second",
    "12 seconds",
    "1:00 minutes",
    "1:05 minutes",
    "60:00 minutes",
  ]);
});

it("says when something was", () => {
  const now = new Date(2026, 11, 28, 15, 0);
  const at = (...t: [number, number, number, number]) => new Date(2026, ...t).toISOString();
  expect(whenInWords(at(11, 28, 14, 59), now)).toBe("a minute ago");
  expect(whenInWords(at(11, 28, 13, 0), now)).toBe("2 hours ago");
  expect(whenInWords(at(11, 27, 23, 0), now)).toBe("yesterday");
  expect(dayInWords(at(11, 3, 9, 0), now)).toBe("3 December");
  expect(dayInWords(new Date(2025, 5, 3).toISOString(), now)).toBe("3 June 2025");
});

it("says what is switched on, and where you are signed in", () => {
  const source = (kind: Source["kind"], enabled = true) =>
    ({ kind, enabled, removed: false }) as Source;
  expect(
    sourcesInWords([
      source("wiki-best"),
      source("scp-page"),
      source("scp-tale" as Source["kind"]),
      source("feed"),
      source("feed"),
    ]),
  ).toBe("Wikipedia, SCP, tales and 2 feeds");
  expect(sourcesInWords([source("feed"), source("wiki-best", false)])).toBe("1 feed");
  expect(sourcesInWords([])).toBe("Nothing is switched on");
  const [one, two] = [{ current: true }, { current: false }] as [Device, Device];
  expect(devicesInWords([one])).toBe("Only this one");
  expect(devicesInWords([one, two])).toBe("This one and one other");
  expect(devicesInWords([one, two, two])).toBe("This one and 2 others");
});

it("is called Cascade, and what opens it a passcode, wherever somebody can see it", () => {
  const files = [
    "apps/web/components",
    "apps/web/lib",
    "apps/web/app",
    "packages/shared/src",
    "docs",
  ]
    .flatMap((dir) =>
      readdirSync(path.join(root, dir), { recursive: true }).map((f) => path.join(dir, String(f))),
    )
    .concat("README.md", ".env.example", "docker-compose.yml")
    .filter((f) => /\.(tsx?|css|md|yml|example)$/.test(f));
  const found = files.flatMap((f) =>
    readFileSync(path.join(root, f), "utf8")
      .split("\n")
      .filter((line) => /Cascade Reader|\bPINs?\b|RESET_PIN/.test(line))
      // An export from before still comes in, and the saved settings of before are still read.
      .filter((line) => !/z\.enum|called a PIN/.test(line))
      .map((line) => `${f}: ${line.trim()}`),
  );
  expect(found).toEqual([]);
});
