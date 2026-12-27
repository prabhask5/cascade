import {
  along,
  hash,
  LARGE,
  parts,
  point,
  random,
  sheetPath,
  small,
  stretch,
  water,
  wave,
} from "@cascade/paper";
import { cutPaper } from "@cascade/paper/art";
import { cutOut } from "@cascade/paper/cut";
import { describe, expect, it } from "vitest";

const numbers = (d: string) => [...d.matchAll(/-?\d+(\.\d+)?/g)].map((m) => Number(m[0]));

describe("the cut edges", () => {
  it("are those of the board, to the tenth of a pixel", () => {
    // wave(5, 24, 390, 3): the edge of the bar at the bottom of every screen on the board.
    expect(wave(5, 24, 390, 3)).toMatch(/^M0 20\.0 C62\.4 20\.0 67\.6 3\.4 130\.0 3\.4/);
  });
  it("are the same line where a page is cut out along them", () => {
    const line = numbers(cutOut(9, 34, 2).split(", 100% 100%")[0] as string);
    // The ends and the middle, where the edge turns: x in percent, y in pixels.
    const [x0, y0, c0] = numbers(wave(9, 32, 100, 2)) as [number, number, number];
    expect(line[0]).toBe(x0);
    expect(line[1]).toBeCloseTo(y0, 0);
    expect(c0).toBe(24);
    expect(line.slice(-2)[0]).toBe(100);
    expect(line.slice(-1)[0]).toBeCloseTo(numbers(wave(9, 32, 100, 2)).at(-1) as number, 0);
  });
  it("stay within their height, for any number", () => {
    for (let seed = 0; seed < 60; seed++)
      for (const y of numbers(wave(seed, 44, 390, 3)).filter((_, i) => i % 2 === 1)) {
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(44);
      }
  });
  it("close into a sheet", () => expect(sheetPath(4, 30)).toMatch(/ L390 30 L0 30Z$/));
  it("repeat, so that water can slide for ever by one period", () => {
    const ys = numbers(water(780, 195, 8, 60));
    // Begins and ends each period at the same height.
    expect(ys[1]).toBe(8);
    expect(water(780, 195, 8, 60)).toContain("195.0 8");
  });
});

describe("the river", () => {
  it("runs from one bank to the other", () => {
    expect(point(LARGE, 0)[0]).toBe(LARGE.inset);
    expect(point(LARGE, 1)[0]).toBe(LARGE.width - LARGE.inset);
  });
  it("finds the place that was touched", () => {
    for (const t of [0, 0.25, 0.5, 1]) expect(along(LARGE, point(LARGE, t)[0])).toBeCloseTo(t, 5);
    expect(along(LARGE, -50)).toBe(0);
    expect(along(LARGE, 9999)).toBe(1);
  });
  it("gives each part its share, with a gap between them", () => {
    const got = parts([6, 24, 12, 11]);
    expect(got).toHaveLength(4);
    for (const [i, [from, to]] of got.entries()) {
      expect(to).toBeGreaterThan(from);
      if (i) expect(from).toBeGreaterThan(got[i - 1]![1]);
    }
    expect(got[1]![0]).toBeCloseTo(6 / 53 + 0.012, 5);
  });
  it("draws nothing out of its box", () => {
    for (const r of [LARGE, small(84), small(150, 20)])
      for (const [i, n] of numbers(stretch(r, 0, 1)).entries()) {
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(i % 2 ? r.height : r.width);
      }
  });
});

describe("the art maker", () => {
  it("gives the same name the same paper, and another name another", () => {
    const [a, b, c] = [
      cutPaper("wiki", "abc", 96, 84),
      cutPaper("wiki", "abc", 96, 84),
      cutPaper("wiki", "abd", 96, 84),
    ];
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
    expect(Buffer.from(a.data).equals(Buffer.from(c.data))).toBe(false);
    expect(a.data).toHaveLength(96 * 84 * 3);
  });
  it("cuts several sheets, of more than one colour", () => {
    const { data } = cutPaper("scp", "scp-1772", 120, 105);
    const colours = new Set<string>();
    for (let i = 0; i < data.length; i += 3)
      colours.add([data[i]! >> 5, data[i + 1]! >> 5, data[i + 2]! >> 5].join());
    expect(colours.size).toBeGreaterThan(4);
  });
});

it("chance from a name is the same every time", () => {
  const draw = () => Array.from({ length: 5 }, random(hash("Blood Falls")));
  expect(draw()).toEqual(draw());
  for (const n of draw()) {
    expect(n).toBeGreaterThanOrEqual(0);
    expect(n).toBeLessThan(1);
  }
});
