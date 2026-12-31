// Nothing waits in silence: whatever asks the server for something says so where it was pressed, until
// it has been answered. And two quick presses are one.
import type { Page } from "@playwright/test";
import { expect, settings, setUp, signIn, test } from "./support/app.ts";

test.use({ serviceWorkers: "block" });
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
  /** Presses it, and it is the one that waits, with other words than before; and then nothing does. */
  const waits = async (press: () => Promise<void>, says: string) => {
    await press();
    await expect(waiting).toHaveText(says, { timeout: 700 });
    await expect(waiting).toHaveCount(1);
    expect(
      await waiting.evaluate((el) => getComputedStyle(el, "::before").animationName),
    ).toContain("waits");
    await expect(waiting).toHaveCount(0, { timeout: 15_000 });
  };
  const sure = async (first: string | RegExp, verb: string) => {
    await key(first).click();
    await page.getByRole("alertdialog").getByRole("button", { name: verb, exact: true }).click();
  };
  await settings(page, "API tokens");
  await page.getByPlaceholder("iPhone app").fill("Far away");
  await waits(() => key("Make a token").click(), "Making it");
  await waits(() => sure("Stop it: Far away", "Stop it"), "Stopping");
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
  await expect(waiting).toHaveText("Signing out", { timeout: 700 });
  await page.waitForURL(/signin/);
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
