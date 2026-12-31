// Nothing waits in silence: whatever asks the server for something says so where it was pressed, until
// it has been answered. And two quick presses are one.
import type { Locator, Page } from "@playwright/test";
import { expect, settings, setUp, signIn, test } from "./support/app.ts";

test.use({ serviceWorkers: "block" });

/** As a finger does it on a phone, and a mouse on a computer. */
const press = (page: Page, [x, y]: readonly [number, number], touch: boolean | undefined) =>
  touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
const middle = async (of: Locator): Promise<[number, number]> => {
  const { x, y, width, height } = (await of.boundingBox())!;
  return [x + width / 2, y + height / 2];
};
test.beforeEach(async ({ request }) => {
  await setUp(request);
});

/** Everything that changes something takes a while, as with a server far away. */
const farAway = (page: Page) =>
  page.route("**/api/v1/**", async (route) => {
    const asked = route.request();
    if (asked.method() !== "GET" && !/\/(notes|auth\/refresh)/.test(asked.url()))
      await new Promise((later) => setTimeout(later, 900));
    await route.continue().catch(() => {});
  });

test("whatever asks the server for something says so until it has answered", async ({ page }) => {
  test.slow();
  await signIn(page);
  await farAway(page);
  const key = (name: string | RegExp) =>
    page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
  const waiting = page.locator("[data-waits]");
  /** Presses it, and it is the one that waits, as it is and where it is; and then nothing does. */
  const waits = async (press: () => Promise<void>, says: string) => {
    await press();
    // All that waits, with its sign, at one moment: it may be over at the next.
    const seen = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("[data-waits]")].map((el) => [
          el.getAttribute("aria-label"),
          el.getAttribute("aria-busy"),
          getComputedStyle(el, "::before").animationName.includes("waits"),
        ]),
      );
    await expect
      .poll(seen, { timeout: 3000, intervals: [20, 40, 40, 40, 40, 100] })
      .toEqual([[says, "true", true]]);
    await expect(waiting).toHaveCount(0, { timeout: 15_000 });
  };
  const sure = async (first: string | RegExp, verb: string) => {
    await key(first).click();
    await page.getByRole("alertdialog").getByRole("button", { name: verb, exact: true }).click();
  };
  await settings(page, "API tokens");
  await page.getByPlaceholder("iPhone app").fill("Far away");
  await waits(() => key("Make a token").click(), "Making it");
  const row = page.locator(".set-list li").filter({ hasText: "Far away" });
  await waits(async () => {
    await sure("Stop it: Far away", "Stop it");
    // Struck through until it is gone; it is not taken out before.
    await expect(row.locator("strong")).toHaveCSS("text-decoration-line", "line-through");
  }, "Stopping");
  await expect(row).toHaveCount(0);
  await page.goto("/");
  await settings(page, "Sources");
  await key("Add a feed or a website").click();
  await page.getByLabel("Address of a feed or a website").fill("https://slow.example");
  await waits(() => key("Add").click(), "Looking");
  await page.getByPlaceholder("550, 513, 355").fill("550");
  await waits(() => key("Put them on My list").click(), "Looking them up");
  await page.goto("/");
  await settings(page, "Connection");
  await waits(() => key("Test it").click(), "Asking it");
  await page.goto("/");
  await settings(page, /^On this/);
  await waits(() => key("Fetch now for a ride").click(), "Fetching");
  await page.goto("/");
  await settings(page, "Devices");
  // The last of all: it leads to the page where one signs in.
  await sure("Sign out here", "Sign out");
  await expect(waiting).toHaveAttribute("aria-label", "Signing out", { timeout: 3000 });
  await page.waitForURL(/signin/);
});

test("pressed again while it waits it asks once, and what is there at once shows nothing", async ({
  page,
}) => {
  await signIn(page);
  await settings(page, "API tokens");
  const make = page.getByRole("button", { name: /Make a token|Making it/ });
  let asked = 0;
  await page.route("**/api/v1/tokens", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    asked++;
    await new Promise((later) => setTimeout(later, 800));
    await route.continue();
  });
  await page.getByPlaceholder("iPhone app").fill("Pressed twice");
  const { width } = (await make.boundingBox())!;
  await make.click();
  await page.waitForTimeout(500);
  expect((await make.boundingBox())!.width).toBe(width);
  await make.click({ force: true });
  await expect(page.locator("[data-waits]")).toHaveCount(0, { timeout: 15_000 });
  expect(asked).toBe(1);
});

test("“Try now” stays in sight, and waves, for as long as the server does not answer", async ({
  page,
}) => {
  await signIn(page);
  let well = false;
  await page.route("**/api/v1/sync**", (route) =>
    well ? route.continue() : route.fulfill({ status: 503, json: { error: { code: "x" } } }),
  );
  await page.route("**/api/v1/health", (route) => (well ? route.continue() : route.abort()));
  await page.route("**/api/v1/health", (route) => route.fulfill({ status: 503, json: {} }));
  const kick = () =>
    page.evaluate(() =>
      (
        window as unknown as { cascade: { sync: { kick(): Promise<boolean> } } }
      ).cascade.sync.kick(),
    );
  await kick();
  await kick();
  const again = page.getByRole("button", { name: "Try now" });
  await expect(again).toBeVisible({ timeout: 20_000 });
  await again.click();
  await page.waitForTimeout(1500);
  await expect(again).toBeVisible();
  well = true;
  await again.click();
  await expect(again).toHaveCount(0, { timeout: 15_000 });
});

test("a list that could not be reached comes by itself once there is a signal", async ({
  page,
  context,
}) => {
  await signIn(page);
  await context.setOffline(true);
  await settings(page, "Devices");
  await expect(page.getByText("Your server knows them, and it can’t be reached")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("This one", { exact: true })).toBeVisible({ timeout: 20_000 });
});

test("a second quick press does not hit what has come to the place of the first", async ({
  page,
}) => {
  await page.goto("/demo");
  const tick = page.locator(".tab[data-on] .card-done").first();
  await expect(tick).toBeVisible();
  await page.waitForTimeout(1200);
  const { x, y, width, height } = (await tick.boundingBox())!;
  const at = [x + width / 2, y + height / 2] as const;
  await page.mouse.click(...at);
  await page.waitForTimeout(410);
  await page.mouse.click(...at);
  await page.waitForTimeout(700);
  await expect(page.locator(".reader")).toHaveCount(0);
});

test("a file can be chosen, and again at once, and a menu is under the finger", async ({
  page,
  hasTouch,
}) => {
  await page.goto("/demo");
  await expect(page.locator(".card").first()).toBeVisible();
  // The guard comes a moment after the page.
  await page.waitForTimeout(1200);
  await settings(page, "Bring in and take out");
  const files = page.locator("label.file");
  await expect(files).toHaveCount(2);
  // Playwright's Chromium loses about one picker in six after the first, on an empty page with nothing but
  // a file field as well (161, Playwright 1.66). So the picker is waited for once, and of every press it is
  // asked whether it came to the field and nobody took it away, which is all that a page has a say in.
  await page.evaluate(() => {
    for (const field of document.querySelectorAll<HTMLElement>("label.file input"))
      addEventListener("click", (event) => {
        if (event.target === field && !event.defaultPrevented)
          field.dataset.came = String(Number(field.dataset.came ?? 0) + 1);
      });
  });
  const first = page.waitForEvent("filechooser", { timeout: 5000 });
  for (const label of await files.all()) {
    await label.scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    const at = await middle(label);
    // On the word itself, and once more before a double press is over.
    for (const times of ["1", "2"]) {
      await press(page, at, hasTouch);
      await expect(label.locator("input")).toHaveAttribute("data-came", times);
    }
  }
  await first;
  await page.goto("/demo");
  await expect(page.locator(".card").first()).toBeVisible();
  await settings(page, "Passcode");
  const menu = page.locator("label:has(select)");
  await expect(menu).toBeVisible();
  await page.waitForTimeout(700);
  // One that is only focused by its label does not open.
  expect(
    await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, await middle(menu)),
  ).toBe("SELECT");
});

test("a label's own second click reaches its field, and a stranger's does not", async ({
  page,
  hasTouch,
}) => {
  await page.goto("/demo");
  await expect(page.locator(".card").first()).toBeVisible();
  await page.waitForTimeout(1200);
  // A choice in a label, as a browser makes it; and a key that comes to its place once it is chosen.
  await page.evaluate(() => {
    const label = document.createElement("label");
    label.id = "choice";
    label.style.cssText = "position:fixed;left:40px;top:40px;width:160px;height:60px;z-index:9999";
    label.innerHTML =
      "<b>Choose this</b><input type='checkbox' style='position:absolute;left:-999px'>";
    document.body.append(label);
    const key = document.createElement("button");
    key.id = "stranger";
    key.style.cssText = label.style.cssText + ";z-index:10000;display:none";
    key.onclick = () => (key.dataset.hit = "yes");
    document.body.append(key);
    label.querySelector("input")!.onchange = () => (key.style.display = "block");
  });
  await press(page, [70, 50], hasTouch);
  await expect(page.locator("#choice input")).toBeChecked();
  await page.waitForTimeout(150);
  await press(page, [70, 50], hasTouch);
  await page.waitForTimeout(100);
  await expect(page.locator("#stranger")).not.toHaveAttribute("data-hit");
  await page.waitForTimeout(500);
  await press(page, [70, 50], hasTouch);
  await expect(page.locator("#stranger")).toHaveAttribute("data-hit", "yes");
});
