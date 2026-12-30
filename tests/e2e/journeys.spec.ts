// The journeys of the demo, and the bar they are played with. What they show is held against all that
// the app can show beside this, in Chromium (shown.spec.ts); the other browsers play them here.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import lengths from "../../apps/web/components/demo/lengths.json" with { type: "json" };
import { expect, test } from "./support/app.ts";

const NAMES = [
  "Setting it up",
  "A morning at the table",
  "Reading",
  "On the subway",
  "Something to listen to",
  "On the way home",
  "What you keep",
  "Making it yours",
  "Keys to the door",
  "Behind the lock",
  "The connection",
  "When something goes wrong",
  "Off the map",
  "By night",
  "Another server, by night",
];
/** What the ones that are gone to here begin with. */
const FIRST = ["Cascade keeps everything", "You start Cascade", "The card grows"];
const isWide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 900;
const sign = (page: Page) => page.getByRole("region", { name: "The demo" });
const bar = (page: Page) => page.getByRole("region", { name: "The journey" });
const key = (page: Page, name: string) => bar(page).getByRole("button", { name, exact: true });
const line = (page: Page) => bar(page).getByRole("slider");
const part = (page: Page) => line(page).getAttribute("aria-valuetext", { timeout: 30_000 });
const pane = (page: Page) => page.locator(".demo-pane").click({ position: { x: 200, y: 420 } });
/** What the sign and the bar are folded into, by how wide it is to be seen. */
const dot = (page: Page) => page.locator(".demo-dot");
const DOT = { phone: 12, computer: 20 };
const list = async (page: Page) => {
  await expect(sign(page).or(dot(page))).toBeVisible();
  if ((await sign(page).count()) === 0) await dot(page).click();
  await sign(page).getByRole("button", { name: "Journeys" }).click();
  return page.getByRole("dialog", { name: "Journeys" });
};
const start = async (page: Page, name: string, quick = 1) => {
  await page.evaluate((by) => sessionStorage.setItem("cr-demo-quick", String(by)), quick);
  await (
    await list(page)
  )
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) })
    .getByRole("button")
    .click();
};
/** The card with a name has gone, and what is under it can be seen. */
const arrived = (page: Page) =>
  expect(page.locator(".demo-card:not([data-gone])")).toHaveCount(0, { timeout: 60_000 });
const kept = <T>(page: Page, name: string): Promise<T | null> =>
  page.evaluate((of) => JSON.parse(sessionStorage.getItem(of) ?? "null"), `cr-demo-${name}`);
/** What a journey writes down, once it is there. */
async function written<T>(page: Page, name: string, timeout: number): Promise<T> {
  await expect.poll(() => kept(page, name), { timeout, intervals: [250] }).not.toBeNull();
  return (await kept<T>(page, name)) as T;
}

test.beforeEach(async ({ page }) => {
  await page.goto("/demo");
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(sign(page)).toBeVisible();
});

test("the list has all of them, and each is tested here", async ({ page }) => {
  await expect((await list(page)).locator("ol strong")).toHaveText(NAMES);
});

for (const [i, name] of NAMES.entries())
  test(`${i + 1}, ${name}, plays from its beginning to its end`, async ({ page, browserName }) => {
    test.skip(browserName === "chromium", "There all are played at once: shown.spec.ts");
    test.setTimeout(300_000);
    await start(page, name, 0.1);
    const { missed, covered } = await written<{ missed: string[]; covered: string[] }>(
      page,
      `over-${i}`,
      280_000,
    );
    expect(missed).toEqual([]);
    expect(covered).toEqual([]);
  });

for (const [i, name] of NAMES.entries())
  test(`${i + 1}, ${name}, is taken to each of its parts at once`, async ({
    page,
    browserName,
  }, info) => {
    test.skip(browserName !== "chromium", "It is the same in the others, and takes long");
    test.setTimeout(300_000);
    await start(page, name);
    await expect(line(page)).toBeVisible({ timeout: 30_000 });
    const many = Number(await line(page).getAttribute("aria-valuemax"));
    const took: number[] = [];
    // From the last to the first: each of them is a way through everything before it. Then on from
    // each to the next: what one began is still going on.
    const back = Array.from({ length: many - 1 }, (_, i) => many - i);
    for (const to of [...back, ...back.toReversed().slice(1)]) {
      const before = (await kept<unknown[]>(page, "jumps"))?.length ?? 0;
      // (Where the part is on the line, which is cut by how long each takes.)
      const place = await page.evaluate((nth) => {
        const all = [...document.querySelectorAll(".demo-bar .line path:not(.done)")];
        const box = (all[nth - 1] as Element).getBoundingClientRect();
        const along = document.querySelector(".demo-bar .along") as Element;
        return box.left + box.width / 2 - along.getBoundingClientRect().left;
      }, to);
      await line(page).click({ position: { x: place, y: 9 } });
      await expect
        .poll(async () => (await kept<unknown[]>(page, "jumps"))?.length ?? 0, { timeout: 60_000 })
        .toBeGreaterThan(before);
      took.push((await kept<{ ms: number }[]>(page, "jumps"))?.at(-1)?.ms ?? 0);
      expect(await line(page).getAttribute("aria-valuenow")).toBe(String(to));
      await arrived(page);
      expect((await kept<{ missed: string[] }>(page, "now"))?.missed ?? []).toEqual([]);
    }
    info.annotations.push({ type: "jumps", description: took.join(", ") });
    console.info(`${name}: ${took.join(", ")} ms`);
  });

test("a touch has it stand still, and the space bar is one", async ({ page }) => {
  test.setTimeout(120_000);
  await start(page, "Reading");
  await expect(bar(page)).toContainText(FIRST[2] as string, { timeout: 30_000 });
  await arrived(page);
  await pane(page);
  await expect(page.getByText("Touch to go on")).toHaveCSS("opacity", "1");
  const far = () => bar(page).locator(".done").first().getAttribute("d");
  await page.waitForTimeout(600);
  const was = await far();
  const cards = await page.locator(".demo-stage").innerText();
  await page.waitForTimeout(5000);
  // It stands still, and pressed nothing.
  expect(await far()).toBe(was);
  expect(await page.locator(".demo-stage").innerText()).toBe(cards);
  await page.keyboard.press(" ");
  await expect(page.getByText("Touch to go on")).toHaveCSS("opacity", "0");
  await expect(page.locator(".reader")).toBeVisible({ timeout: 30_000 });
});

test("the keys go back and on as in a music player", async ({ page }) => {
  test.setTimeout(180_000);
  const fresh = isWide(page) ? "More of them" : "New ones";
  await (await list(page)).getByRole("button", { name: "Play all" }).click();
  await expect(bar(page)).toContainText(FIRST[0] as string, { timeout: 30_000 });
  // There is nothing before the beginning.
  await expect(key(page, "The part before")).toBeDisabled();
  await expect(key(page, "The journey before")).toBeDisabled();
  await arrived(page);
  await expect(key(page, "The journey before")).toBeEnabled({ timeout: 10_000 });
  await key(page, "The next journey").click();
  await expect(bar(page)).toContainText(FIRST[1] as string, { timeout: 30_000 });
  // Right after its beginning, back is the one before.
  await key(page, "The journey before").click();
  await expect(bar(page)).toContainText(FIRST[0] as string, { timeout: 30_000 });
  await key(page, "The next journey").click();
  await expect(bar(page)).toContainText(FIRST[1] as string, { timeout: 30_000 });
  await arrived(page);
  await key(page, "The next part").click();
  await arrived(page);
  expect(await part(page)).toBe("Only one kind");
  await key(page, "The next part").click();
  await arrived(page);
  expect(await part(page)).toBe(fresh);
  // Later than that it is this one again.
  await page.waitForTimeout(3500);
  await key(page, "The part before").click();
  await arrived(page);
  expect(await part(page)).toBe(fresh);
  await key(page, "The part before").click();
  await arrived(page);
  expect(await part(page)).toBe("Only one kind");
  // The last has none after it, and its last part none either.
  for (let i = 1; i + 1 < NAMES.length; i++) await key(page, "The next journey").click();
  await arrived(page);
  await expect(key(page, "The next journey")).toBeDisabled();
  await line(page).focus();
  const many = Number(await line(page).getAttribute("aria-valuemax"));
  for (let i = 1; i < many; i++) await page.keyboard.press("ArrowRight");
  await arrived(page);
  await expect(key(page, "The next part")).toBeDisabled();
});

test("the bar lies over the page, folds into the dot, and stays as it is", async ({ page }) => {
  test.setTimeout(120_000);
  // Nothing of the page is where it would not be without the demo.
  const places = () =>
    page
      .locator('.tab[data-on="true"], .tab[data-on]')
      .first()
      .evaluate((at) =>
        [at, ...at.querySelectorAll("h1, .head button, .stick button")].map((each) => {
          const { x, y, width, height } = each.getBoundingClientRect();
          return [x, y, width, height].map(Math.round).join(" ");
        }),
      );
  const free = await places();
  await start(page, "Reading");
  await expect(bar(page)).toContainText(FIRST[2] as string, { timeout: 30_000 });
  await pane(page);
  await arrived(page);
  expect(await places()).toEqual(free);
  const box = () =>
    bar(page)
      .locator("rect")
      .evaluate((at) => at.getBoundingClientRect().toJSON() as DOMRect);
  const across = page.viewportSize()?.width ?? 0;
  const open = await box();
  expect([open.width, open.height]).toEqual([isWide(page) ? 420 : Math.min(386, across - 16), 108]);
  await key(page, "Collapse").click();
  const small = DOT[isWide(page) ? "computer" : "phone"];
  await expect.poll(async () => (await box()).width).toBe(small);
  expect((await box()).right).toBe(across - 2);
  // Standing still there is a small sign in it.
  await expect(bar(page).locator(".stands")).toHaveCSS("opacity", "1");
  await pane(page);
  await expect(bar(page).locator(".stands")).toHaveCSS("opacity", "0");
  await expect(page.locator(".reader")).toBeVisible({ timeout: 30_000 });
  expect((await box()).width).toBe(small);
  await key(page, "Open the bar").click();
  await expect.poll(async () => (await box()).width).toBe(open.width);
  // Drawn along the line, a finger is told the name of the part, and let go it goes there.
  const { x, y, width } = (await line(page).boundingBox()) as DOMRect;
  await page.mouse.move(x + 20, y + 9);
  await page.mouse.down();
  await page.mouse.move(x + width - 12, y + 9, { steps: 6 });
  await expect(bar(page).locator("p")).toHaveText("Begun, and left");
  await page.mouse.up();
  await arrived(page);
  expect(await part(page)).toBe("Begun, and left");
});

test("with less motion the bar changes at once, and the journey plays all the same", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await start(page, "Reading", 0.3);
  await expect(bar(page)).toContainText(FIRST[2] as string, { timeout: 30_000 });
  await arrived(page);
  // What faded away is gone without a movement too.
  await expect(page.locator(".demo-card")).toHaveCSS("opacity", "0");
  await key(page, "Collapse").click();
  // (Two frames, and not half a second.)
  const width = await bar(page)
    .locator("rect")
    .evaluate(
      (at) =>
        new Promise<number>((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => done(at.getBoundingClientRect().width)),
          ),
        ),
    );
  expect(width).toBe(DOT[isWide(page) ? "computer" : "phone"]);
  await expect(bar(page)).toContainText("Closed at once", { timeout: 30_000 });
  await expect(bar(page)).toContainText("Two steps larger", { timeout: 60_000 });
});

test("stopped, one is where it was, with everything one's own to press", async ({ page }) => {
  test.setTimeout(120_000);
  await start(page, "Reading");
  await expect(bar(page)).toContainText(FIRST[2] as string, { timeout: 30_000 });
  await expect(page.locator(".reader")).toBeVisible({ timeout: 30_000 });
  await key(page, "Stop the journey").click();
  await expect(dot(page)).toBeVisible();
  // Its hand is gone, in the middle of what it did, and nothing goes on.
  await expect(page.locator(".demo-finger")).toHaveCount(0);
  await expect(page.locator(".reader-copy")).toHaveCount(0);
  await page.waitForTimeout(3000);
  await expect(page.locator(".demo-finger")).toHaveCount(0);
  await page.locator(".reader-top").getByRole("button", { name: "Back" }).click();
  await expect(page.locator(".reader")).toHaveCount(0);
  // It goes on in the part where it was stopped.
  const there = await list(page);
  await there.getByRole("button", { name: "Go on with 3, Reading" }).click();
  await arrived(page);
  expect(await part(page)).toBe("A card opens");
});

test("a field brings no keyboard up in a journey, and its own kind of it afterwards", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const label = "Address of a feed or a website";
  // The journey is stopped by the page itself, in the moment the field is gone to: that is too short
  // to be seen from outside.
  await page.evaluate((of) => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    document.addEventListener("focusin", (e) => {
      const field = e.target;
      if (!(field instanceof HTMLInputElement)) return;
      const name = field.getAttribute("aria-label");
      seen.push(`${name}: ${field.inputMode}`);
      if (name !== of) return;
      setTimeout(() =>
        document.querySelector<HTMLElement>('.demo-bar [aria-label="Stop the journey"]')?.click(),
      );
    });
  }, label);
  await start(page, "Making it yours", 0.1);
  const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  await expect.poll(seen, { timeout: 90_000 }).toContain(`${label}: none`);
  expect((await seen()).filter((each) => !each.endsWith(": none"))).toEqual([]);
  await expect(dot(page)).toBeVisible();
  await expect(page.getByLabel(label)).not.toBeFocused();
  await expect(page.getByLabel(label)).toHaveAttribute("inputmode", "url");
});

test("nothing of a journey makes the page longer than the screen", async ({ page }) => {
  test.setTimeout(300_000);
  await page.evaluate(() => {
    const seen = { most: 0, at: "" };
    Object.assign(window, { seen });
    const look = () => {
      const { scrollHeight, scrollWidth, clientHeight, clientWidth } = document.documentElement;
      const over = Math.max(scrollHeight - clientHeight, scrollWidth - clientWidth, scrollY);
      if (over > seen.most)
        Object.assign(seen, { most: over, at: document.querySelector(".demo-bar p")?.textContent });
      requestAnimationFrame(look);
    };
    look();
  });
  // (It is by a frame of the browser's own, which the clock of a journey does not hold.)
  await start(page, "Setting it up", 0.3);
  await written(page, "over-0", 280_000);
  expect(
    await page.evaluate(() => (window as unknown as { seen: { most: number; at: string } }).seen),
  ).toEqual({ most: 0, at: "" });
});

test("each part of the line is as long as it takes", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "They were measured with it");
  test.setTimeout(300_000);
  await start(page, "By night");
  const { took } = await written<{ took: number[] }>(
    page,
    `over-${NAMES.indexOf("By night")}`,
    280_000,
  );
  const known = lengths[isWide(page) ? "computer" : "phone"]["By night"];
  const all = (each: number[]) => each.reduce((sum, ms) => sum + ms, 0);
  // (A slower machine takes longer for all of it, and the parts are of the same share.)
  const shares = (each: number[]) => each.map((ms) => ms / all(each));
  shares(took).forEach((share, i) => expect(share).toBeCloseTo(shares(known)[i] as number, 1));
});

test("what is said of it fits its two lines on a phone", async ({ page }) => {
  const told = readFileSync(
    path.join(import.meta.dirname, "../../apps/web/components/demo/journeys.ts"),
    "utf8",
  );
  const words = [...told.matchAll(/\bsays:\s*"((?:[^"\\]|\\.)+)"/g)].map((each) => each[1]);
  expect(words.length).toBeGreaterThan(100);
  await page.setViewportSize({ width: 402, height: 812 });
  await start(page, "Reading");
  await expect(bar(page).locator("p")).toBeVisible({ timeout: 30_000 });
  await key(page, "Stand still").click();
  const long = await bar(page)
    .locator("p")
    .evaluate((at, all) => {
      const span = at.firstElementChild as HTMLElement;
      const height = Number.parseFloat(getComputedStyle(at).lineHeight);
      return all.filter((each) => {
        span.textContent = each as string;
        return span.getBoundingClientRect().height > height * 2 + 2;
      });
    }, words);
  expect(long).toEqual([]);
});
