// The movements that styles name. A name counts in the whole app, whatever file it is in: with two of one
// name the later is taken for both. (The boats once bobbed as the dots of the passcode did, and snapped back.)
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const web = path.resolve(import.meta.dirname, "../../apps/web");
const styles = ["app", "components"]
  .flatMap((at) =>
    readdirSync(path.join(web, at), { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".css"))
      .map((name) => path.join(web, at, name)),
  )
  .map((file) => readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, ""));
const named = styles.flatMap((style) =>
  [...style.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)/g)].map(
    ([, name, steps]) => ({ name: name as string, steps: steps as string }),
  ),
);

/** Endless ones that end elsewhere than they begin, and why nobody sees it. */
const ELSEWHERE: Record<string, string> = {
  slide: "one wave further, where the water looks the same",
  waits: "one wave further",
  goby: "from beyond one edge of the page to beyond the other",
  far: "from beyond one edge of the sea to beyond the other",
};

/** The drawings of the app move by styles of their own. */
const drawings = path.join(web, "public/demo/pictures");
const drawn = readdirSync(drawings)
  .filter((name) => name.endsWith(".svg"))
  .map((name) => ({ name, text: readFileSync(path.join(drawings, name), "utf8") }));

describe("movements", () => {
  it("each has a name of its own", () => {
    const names = named.map(({ name }) => name);
    expect(names.length).toBeGreaterThan(15);
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });

  it("an endless one goes back the way it came, or ends where it began", () => {
    const endless = styles.flatMap((style) =>
      [...style.matchAll(/animation:\s*([^;]+);/g)].flatMap(([, all]) =>
        (all as string).split(/,(?![^(]*\))/).filter((one) => /\binfinite\b/.test(one)),
      ),
    );
    expect(endless.length).toBeGreaterThan(8);
    const jumps = endless.flatMap((one) => {
      const its = named.find(({ name }) => new RegExp(`(^|\\s)${name}(\\s|$)`).test(one));
      if (!its) return [`${one.trim()}: of no name`];
      if (/\balternate\b/.test(one) || its.name in ELSEWHERE) return [];
      // The first and the last step are one and the same.
      return /(^|[\s,{}])0%[^{}]*100%\s*\{/.test(its.steps) ? [] : [its.name];
    });
    expect(jumps).toEqual([]);
  });

  it("a drawn boat goes over its wave without a halt at each step", () => {
    const halts = drawn.flatMap(({ name, text }) =>
      [...text.matchAll(/@keyframes\s+([\w-]+)\{((?:[^{}]*\{[^{}]*\})*)\}/g)].flatMap(
        ([, is, steps]) => {
          const turns = (steps as string).match(/%\{transform:translateY\([^)]*\) rotate/g) ?? [];
          const eased = new RegExp(`animation:${is} [\\d.]+s ease`).test(text);
          return turns.length > 2 && eased ? [`${name}: ${is}`] : [];
        },
      ),
    );
    expect(halts).toEqual([]);
  });

  it("rain falls on where it began: each drop ends where another starts", () => {
    const rain = drawn.find(({ text }) => text.includes("@keyframes p-crn"))?.text as string;
    const [, dx, dy] =
      /@keyframes p-crn\{to\{transform:translate\((-?\d+)px,(\d+)px\)/.exec(rain) ?? [];
    const [, drops] = /<g class="p-crain">([\s\S]*?)<\/g>/.exec(rain) ?? [];
    const all = [...(drops as string).matchAll(/M(-?\d+) (-?\d+)l-5 17/g)].map(([, x, y]) => [
      Number(x),
      Number(y),
    ]) as [number, number][];
    const at = new Set(all.map(([x, y]) => `${x} ${y}`));
    // 190 high: what is in sight once it has fallen has to be there when it begins again.
    const missing = all
      .map(([x, y]) => [x + Number(dx), y + Number(dy)] as const)
      .filter(([, y]) => y > -17 && y < 190)
      .filter(([x, y]) => !at.has(`${x} ${y}`));
    expect(all.length).toBeGreaterThan(300);
    expect(missing).toEqual([]);
  });
});
