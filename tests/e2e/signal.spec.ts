// "No signal" is said when nothing answers, and at no other time.
import type { Page } from "@playwright/test";
import { expect, holds, setUp, signIn, test } from "./support/app.ts";

test.beforeAll(async ({ request }) => {
  test.setTimeout(150_000);
  await setUp(request);
});
// WebKit asks through the service worker, where a test cannot answer in the server's place.
test.use({ serviceWorkers: "block" });

const none = (page: Page) => page.getByText("No signal", { exact: true });
/** Writes down whether it was ever said, however briefly. */
const listen = (page: Page) =>
  page.addInitScript(() => {
    const id = setInterval(() => {
      const kind = (
        window as unknown as { cascade?: { view: { value: { strip: { kind: string } | null } } } }
      ).cascade?.view.value.strip?.kind;
      if (kind) (window as unknown as { said?: string }).said = kind;
    }, 20);
    addEventListener("pagehide", () => clearInterval(id));
  });
const said = (page: Page) =>
  page.evaluate(() => (window as unknown as { said?: string }).said ?? null);

test("a browser that wrongly takes itself for offline is not believed", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, "onLine", { get: () => false }),
  );
  await listen(page);
  await signIn(page);
  await page.reload();
  const pulled = page.waitForResponse("**/api/v1/sync?*");
  expect((await pulled).ok()).toBe(true);
  await page.waitForTimeout(2500);
  expect(await said(page)).toBeNull();
  // And more can be asked for.
  const before = (await holds(page)).table.length;
  await page.evaluate(() =>
    (window as unknown as { cascade: { deal: (o: object) => Promise<void> } }).cascade.deal({
      count: 3,
    }),
  );
  await expect.poll(async () => (await holds(page)).table.length).toBeGreaterThan(before);
});

test("one request that is lost while it opens is asked again, and nothing is said", async ({
  page,
}) => {
  await signIn(page);
  await listen(page);
  let lost = 0;
  await page.route("**/api/v1/sync?*", (r) => (lost++ ? r.continue() : r.abort()));
  await page.reload();
  await expect.poll(() => lost, { timeout: 15_000 }).toBeGreaterThan(1);
  await page.waitForTimeout(2500);
  expect(await said(page)).toBeNull();
});

test("a server that has trouble is named, and not taken for no signal", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/v1/sync?*", (r) =>
    r.fulfill({
      status: 502,
      json: { error: { code: "upstream_error", message: "Could not reach Supabase." } },
    }),
  );
  await page.reload();
  await expect(page.getByText("The server has trouble")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Could not reach Supabase\./)).toBeVisible();
  await expect(none(page)).toHaveCount(0);
  await expect(page.locator(".card").first()).toBeVisible();
});

test("when nothing answers it is said, and so is that it is back", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/v1/**", (r) => r.abort());
  await page.reload();
  await expect(none(page)).toBeVisible({ timeout: 15_000 });
  await page.unroute("**/api/v1/**");
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(page.getByText("Back online")).toBeVisible();
});
