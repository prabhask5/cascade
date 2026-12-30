// Everything the app can show is in a journey of the demo: every text, message and error of its source,
// and every movement. They are played one after another as a visitor would have them play, only quicker,
// and what comes by is written down. What is excused has its reason beside it (support/unshown.ts).
import type { Page } from "@playwright/test";
import { tokens } from "@cascade/ui-tokens";
import { EASE } from "../../apps/web/lib/motion.ts";
import { keyframes, movements, texts } from "../support/shown.ts";
import { ELSEWHERE, PHONE, UNSEEN, WIDE } from "../support/unshown.ts";
import { expect, test } from "./support/app.ts";

/** Runs in every page before its own scripts, and says what is new to it. */
function watchAll(): void {
  const said = new Set<string>();
  const say = (kind: string, what: string) => {
    if (!what || said.has(kind + what)) return;
    said.add(kind + what);
    (window as unknown as { __saw: (kind: string, what: string) => void }).__saw(kind, what);
  };
  const READ = ["aria-label", "aria-valuetext", "title", "placeholder", "alt"];
  const read = (node: Node) => {
    if (node instanceof Text) {
      say("text", node.data.trim());
      // Words that are set letter by letter, or with a part of them in another type.
      for (let up = node.parentElement, i = 0; up && i < 3; up = up.parentElement, i++)
        if ((up.textContent ?? "").length < 500) say("text", (up.textContent ?? "").trim());
    }
    if (node instanceof Element) {
      if (
        node.closest(
          ".demo-bar, .demo-sign, .demo-dot, .demo-list, .demo-card, .demo-pane, script, style",
        )
      )
        return;
      for (const name of READ) say("text", node.getAttribute(name) ?? "");
      for (const child of node.childNodes) read(child);
    }
  };
  new MutationObserver((all) => {
    for (const each of all) {
      if (each.type === "childList") each.addedNodes.forEach(read);
      else read(each.target);
    }
  }).observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: READ,
  });
  addEventListener(
    "animationstart",
    (event) => say("style", (event as AnimationEvent).animationName),
    true,
  );
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (frames, options) {
    const { duration = 0, easing = "" } = options as KeyframeAnimationOptions;
    const names = new Set([frames ?? []].flat().flatMap((each) => Object.keys(each)));
    const what = [...names].filter((name) => name !== "offset" && name !== "easing").sort();
    say("movement", JSON.stringify([Number(duration), easing, what.join(" ")]));
    return animate.call(this, frames, options);
  };
}

/** So many journeys there are; one that is new is in the list of journeys.spec.ts as well. */
const MANY = 15;
const play = async (page: Page) => {
  const seen = { text: new Set<string>(), movement: new Set<string>(), style: new Set<string>() };
  await page.exposeFunction("__saw", (kind: keyof typeof seen, what: string) => {
    seen[kind].add(what.replace(/\s+/g, " "));
  });
  await page.addInitScript(watchAll);
  await page.goto("/demo");
  await expect(page.locator(".card").first()).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("cr-demo-quick", "0.1"));
  await page.getByRole("button", { name: "Journeys" }).click();
  await page.getByRole("button", { name: "Play all" }).click();
  for (let i = 0; i < MANY; i++) {
    const over = () => page.evaluate((key) => sessionStorage.getItem(key), `cr-demo-over-${i}`);
    await expect.poll(over, { timeout: 240_000, intervals: [500] }).not.toBeNull();
    const { missed, covered } = JSON.parse((await over()) as string);
    expect
      .soft({ missed, covered: [...new Set(covered as string[])] })
      .toEqual({ missed: [], covered: [] });
  }
  return seen;
};

test("everything the app can show is in a journey", async ({ page, browserName }, info) => {
  test.skip(
    browserName !== "chromium",
    "In the others they are played one by one: journeys.spec.ts",
  );
  test.setTimeout(1_500_000);
  const seen = await play(page);
  // After the last there is the list again, on a page to look around on.
  await expect(page.getByRole("dialog", { name: "Journeys" })).toBeVisible();
  const read = [...seen.text];
  const moved = [...seen.movement].map((each) => JSON.parse(each) as [number, string, string]);
  await info.attach("seen", {
    body: JSON.stringify({ read, moved, styles: [...seen.style] }),
    contentType: "application/json",
  });

  const isWide = (page.viewportSize()?.width ?? 0) >= 900;
  const elsewhere = { ...UNSEEN, ...(isWide ? PHONE : WIDE) };
  const all = texts();
  const words = all.filter(({ words, isIn }) => !(words in elsewhere) && !read.some(isIn));
  expect.soft(words.map(({ words, file }) => `${file}: ${words}`)).toEqual([]);

  // Nothing is excused that is not there any longer.
  const known = new Set(all.map(({ words }) => words));
  for (const { of } of movements({}, EASE)) known.add(of);
  expect
    .soft(Object.keys({ ...UNSEEN, ...PHONE, ...WIDE }).filter((each) => !known.has(each)))
    .toEqual([]);

  const ms = Object.fromEntries(Object.entries(tokens.motion).map(([name, { ms }]) => [name, ms]));
  const still = movements(ms, EASE).filter(
    (each) =>
      !(each.of in ELSEWHERE) &&
      !(isWide && each.of in PHONE) &&
      !moved.some(
        ([took, curve, moves]) =>
          (each.ms === undefined || each.ms === took) &&
          (each.curve === undefined || each.curve === curve) &&
          (each.moves === undefined || each.moves === moves),
      ),
  );
  expect.soft(still).toEqual([]);
  expect
    .soft(keyframes().filter((each) => !(each in ELSEWHERE) && !seen.style.has(each)))
    .toEqual([]);
});
