// The narrowest iPhone, which is also one that shows everything larger; and words that come from outside:
// one without an end, and those that are written from the right.
import type { Page } from "@playwright/test";
import { card, cut, expect, settings, tab, test } from "./support/app.ts";

test.use({ serviceWorkers: "block" });
const LONG = "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft";
const RIGHT = "مدينة تحت البحر ولم يجدها أحد منذ ذلك الحين";

/** Text that goes past the box it is in, where nothing says that there is more of it. */
const past = (page: Page, within: string) =>
  page.evaluate((within) => {
    const found: string[] = [];
    for (const box of document.querySelectorAll(within)) {
      const { left, right } = box.getBoundingClientRect();
      const words = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      while (words.nextNode()) {
        const { parentElement } = words.currentNode;
        if (parentElement && getComputedStyle(parentElement).textOverflow === "ellipsis") continue;
        const range = document.createRange();
        range.selectNodeContents(words.currentNode);
        const at = range.getBoundingClientRect();
        if (at.width && (at.left < left - 1 || at.right > right + 1))
          found.push(words.currentNode.textContent ?? "");
      }
    }
    return found;
  }, within);
const say = (page: Page, where: string, what: string) =>
  page
    .locator(where)
    .filter({ visible: true })
    .first()
    .evaluate((el, what) => (el.textContent = what), what);

for (const width of [320, 375])
  test(`nothing is cut off on a screen of ${width}`, async ({ page, isMobile }) => {
    test.skip(!isMobile, "a phone's");
    await page.setViewportSize({ width, height: 640 });
    await page.goto("/demo");
    await expect(card(page, "Blood Falls")).toBeVisible();
    await say(page, ".card .card-title", LONG);
    await say(page, ".card .card-blurb", `${LONG} ${LONG}`);
    expect(await past(page, ".app .card, .app .carry")).toEqual([]);
    await tab(page, "Listen");
    await page.locator(".episode-open").first().click();
    await say(page, ".player-sheet h1", LONG);
    expect(await past(page, ".player-sheet")).toEqual([]);
    await page.goto("/demo");
    await settings(page, "Sources");
    await page.waitForTimeout(500);
    expect(await past(page, ".panel .row, .mix > div")).toEqual([]);
    expect(await cut(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });

test("words that are written from the right begin at the right", async ({ page }) => {
  await page.goto("/demo");
  await expect(card(page, "Blood Falls")).toBeVisible();
  await say(page, ".card .card-title", `${RIGHT}.`);
  /** Where its last sign is, a full stop, which only stands at the left when the words go there. */
  const stop = await page
    .locator(".card .card-title")
    .first()
    .evaluate((el) => {
      const text = el.firstChild as Text;
      const at = (from: number) => {
        const range = document.createRange();
        range.setStart(text, from);
        range.setEnd(text, from + 1);
        return range.getBoundingClientRect();
      };
      return { stop: at(text.length - 1).left, before: at(text.length - 2).left };
    });
  expect(stop.stop).toBeLessThan(stop.before);
});

for (const [width, height] of [
  [844, 390],
  [667, 375],
  [568, 320],
] as const)
  test(`on its side, at ${width} by ${height}, every key of the passcode is there`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "a phone's");
    await page.setViewportSize({ width, height });
    await page.goto("/demo/signin");
    await expect(page.locator(".code[data-ready]")).toBeVisible();
    for (const key of ["1", "9", "0", "Delete"])
      await expect(
        page.locator(".keys").getByRole("button", { name: key, exact: true }),
      ).toBeInViewport({ ratio: 1 });
  });

test("the strip at an iPhone's clock is as dark as the page under a question", async ({ page }) => {
  const colour = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.goto("/demo");
  await expect(page.locator(".card").first()).toBeVisible();
  await settings(page, "Devices");
  const before = await colour();
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  expect(await colour()).not.toBe(before);
  await page.getByRole("button", { name: "Stay" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await colour()).toBe(before);
});
