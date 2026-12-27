// The journeys of the demo: the whole app, used by a hand that can be seen, from setup to the last
// page. The owner judges every design by them, so each has to come to its end with nothing amiss,
// and the hand may touch only what a finger could.
import type { Page } from "@playwright/test";
import { expect, test } from "./support/app.ts";

test.use({ serviceWorkers: "block" });
interface Tour {
  now: { journey: number | null; step: number; paused: boolean; cover: unknown };
  trouble: string[];
  covered: string[];
  pace: (of: number) => void;
  play: (n: number, from?: number) => Promise<void>;
  stop: () => void;
}
type Win = Window & { tour: Tour };
/** What it is like now. */
const ask = (page: Page) =>
  page.evaluate(() => {
    const { now, trouble, covered } = (window as unknown as Win).tour;
    return { now: { ...now }, trouble, covered: [...new Set(covered)] };
  });
const play = (page: Page, n: number, from = 0, pace = 1) =>
  page.evaluate(
    ([a, b, c]) => {
      const { tour } = window as unknown as Win;
      tour.pace(c);
      void tour.play(a, b);
    },
    [n, from, pace] as const,
  );
const COUNT = 14;

test.beforeEach(async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: "Open the demo" }).click();
  await expect(page.locator(".card").first()).toBeVisible();
  await page.waitForFunction(() => "tour" in window);
});

for (let n = 0; n < COUNT; n++)
  test(`journey ${n + 1} comes to its end, and the hand reaches everything`, async ({
    page,
  }, info) => {
    test.skip(!/chromium/.test(info.project.name), "played on one phone and one computer");
    test.setTimeout(240_000);
    await play(page, n, 0, 0.12);
    await expect.poll(async () => (await ask(page)).now.journey).toBe(n);
    const seen = new Set<number>();
    for (;;) {
      const { now } = await ask(page);
      if (now.journey !== n) break;
      seen.add(now.step);
      await page.waitForTimeout(60);
    }
    await page.evaluate(() => (window as unknown as Win).tour.stop());
    const { trouble, covered } = await ask(page);
    expect(trouble).toEqual([]);
    expect(covered).toEqual([]);
    expect(seen.size).toBeGreaterThan(4);
  });

test("there are no more journeys than are tested here", async ({ page }) => {
  await page.getByRole("button", { name: "Journeys and screens" }).click();
  await expect(page.locator(".demo-list section").first().getByRole("button")).toHaveCount(COUNT);
});

test("a touch stops a journey, and it waits for whoever touched it", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.getByRole("button", { name: "Play every journey" }).click();
  const bar = page.getByRole("region", { name: "Journey" });
  await expect(bar).toContainText("It begins by the water");
  // By day, whatever the phone says: the nights have journeys of their own.
  await expect(page.locator("html")).toHaveAttribute("data-theme", "day");
  await expect(page.locator(".demo-cover")).toBeHidden();

  await page.mouse.click(60, 300);
  await expect(bar.getByRole("button", { name: "Go on" })).toBeVisible();
  const { step } = (await ask(page)).now;
  await page.waitForTimeout(6000);
  // Neither the touch nor the time did anything.
  expect((await ask(page)).now).toMatchObject({ step, paused: true });
  await expect(page.locator(".setup")).toHaveCount(0);

  await bar.getByRole("button", { name: "Go on" }).click();
  await expect(bar).toContainText("Get started");
  await expect(page.locator(".setup")).toBeVisible();
});

test("a step back shows it again, and the app can be tried from where the journey is", async ({
  page,
}) => {
  await play(page, 2, 4);
  const bar = page.getByRole("region", { name: "Journey" });
  await expect(bar).toContainText("The bookmark saves it", { timeout: 30_000 });
  await expect(page.locator(".demo-cover")).toBeHidden({ timeout: 30_000 });
  await expect(page.locator(".reader")).toBeVisible();
  await bar.getByRole("button", { name: "Stop here" }).click();
  await bar.getByRole("button", { name: "Step back" }).click();
  await expect(bar).toContainText("And as they were");
  await expect(page.locator(".demo-cover")).toBeHidden({ timeout: 30_000 });
  // What came before it was gone through: the letters are still large.
  await expect(page.locator(".sizes")).toBeVisible();

  await bar.getByRole("button", { name: "Stop here" }).click();
  await bar.getByRole("button", { name: "Try it here" }).click();
  await expect(bar).toHaveCount(0);
  await expect(page.locator(".sizes")).toBeVisible();
  await page.goBack();
  await expect(page.locator(".reader")).toHaveCount(0);
});
