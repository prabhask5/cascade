import {
  clip,
  folded,
  clock,
  deal,
  groupOf,
  minutesOf,
  moveEdge,
  shares,
  squash,
} from "@cascade/shared";
import type { Kind, Ready } from "@cascade/shared/mix";
import { random } from "@cascade/paper";
import { describe, expect, it } from "vitest";

const WIDTHS = { wiki: 34, scp: 22, tale: 20, feed: 24 };
const ready = (n: Record<Kind, number>): Ready[] =>
  Object.entries(n).flatMap(([kind, count]) =>
    Array.from({ length: count }, (_, i) => ({
      id: `${kind}${i}`,
      kind: kind as Kind,
      minutes: i % 2 ? 14 : 4,
    })),
  );
const plenty = ready({ wiki: 40, scp: 40, tale: 30, group: 10, feed: 40 });

describe("a deal", () => {
  it("follows the widths", () => {
    const got = shares(50, WIDTHS, { wiki: 99, scp: 99, tale: 99, feed: 99 });
    expect(got.wiki + got.scp + got.tale + got.feed).toBe(50);
    expect(Math.abs(got.wiki - 17)).toBeLessThanOrEqual(1);
    expect(Math.abs(got.scp - 11)).toBeLessThanOrEqual(1);
  });
  it("fills up with the others when one runs out, and leaves out what has no width", () => {
    const got = shares(20, { ...WIDTHS, feed: 0 }, { wiki: 2, scp: 99, tale: 99, feed: 99 });
    expect(got).toMatchObject({ wiki: 2, feed: 0 });
    expect(got.scp + got.tale).toBe(18);
  });
  it("never puts more than two alike in a row, while there is anything else", () => {
    for (let seed = 1; seed < 200; seed++) {
      const hand = deal(plenty, 20, WIDTHS, random(seed));
      expect(hand).toHaveLength(20);
      expect(new Set(hand.map((h) => h.id)).size).toBe(20);
      const last = hand.map((h) => groupOf(h.kind));
      for (let i = 2; i < last.length; i++)
        if (last[i] === last[i - 1] && last[i] === last[i - 2])
          expect(new Set(last.slice(i)).size).toBe(1);
    }
  });
  it("gives what there is when there is less", () =>
    expect(
      deal(ready({ wiki: 2, scp: 0, tale: 0, group: 0, feed: 1 }), 20, WIDTHS, random(1)),
    ).toHaveLength(3));
});

describe("dragging an edge", () => {
  it("moves width from one to its neighbour, and never loses any", () => {
    let w = { ...WIDTHS };
    for (const [edge, by] of [
      [0, 500],
      [1, -30],
      [2, 7.4],
      [0, -500],
      [9, 3],
    ] as const) {
      w = moveEdge(w, edge, by);
      expect(w.wiki + w.scp + w.tale + w.feed).toBe(100);
      for (const v of Object.values(w)) expect(v).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("words and numbers", () => {
  it("tell time", () => {
    expect(clock(1390)).toBe("23:10");
    expect(clock(3725)).toBe("1:02:05");
    expect(clock(-4)).toBe("0:00");
    expect([minutesOf(0), minutesOf(230 * 6)]).toEqual([1, 6]);
  });
  it("cut at a word", () => {
    expect(clip("one two three four", 10)).toBe("one two…");
    // An iPhone types curly quotation marks.
    expect(folded("There’s a “Word”")).toBe(folded('there\'s a "word"'));
    expect(clip("  short \n text ", 40)).toBe("short text");
    expect(squash(null)).toBe("");
  });
});
