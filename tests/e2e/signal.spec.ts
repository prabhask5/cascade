// "No signal" is said when nothing answers, and at no other time.
import type { Page } from "@playwright/test";
import { away, card, expect, holds, setUp, signIn, test } from "./support/app.ts";

test.beforeAll(async ({ request }) => {
  test.setTimeout(150_000);
  await setUp(request);
});
// WebKit asks through the service worker, where a test cannot answer in the server's place.
test.use({ serviceWorkers: "block" });

const none = (page: Page) => page.getByText("No signal.");
/** Writes down whether it was ever said, however briefly. */
const listen = (page: Page) =>
  page.addInitScript(() => {
    const id = setInterval(() => {
      const { slips } = (
        window as unknown as { cascade?: { view: { value: { slips: { text: string }[] } } } }
      ).cascade?.view.value ?? { slips: [] };
      if (slips[0]) (window as unknown as { said?: string }).said = slips[0].text;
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
      status: 503,
      json: { error: { code: "upstream_error", message: "Could not reach Supabase." } },
    }),
  );
  await page.reload();
  await expect(page.getByText("Your server isn’t answering.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Nothing is lost. It keeps trying.")).toBeVisible();
  await expect(none(page)).toHaveCount(0);
  await expect(page.locator(".card").first()).toBeVisible();
  // It stays as long as it is so; and what is asked for at once is answered at once.
  await page.unroute("**/api/v1/sync?*");
  await page.getByRole("button", { name: "Try now" }).click();
  await expect(page.getByText("Back online.")).toBeVisible();
});

test("when nothing answers it is said, and so is that it is back", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/v1/**", (r) => r.abort());
  await page.reload();
  await expect(none(page)).toBeVisible({ timeout: 15_000 });
  await page.unroute("**/api/v1/**");
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(page.getByText("Back online.")).toBeVisible();
});

test("a change that the server refuses is kept, and can be tried again or let go", async ({
  page,
}) => {
  await signIn(page);
  await page.route("**/api/v1/notes", async (route) => {
    const { notes } = route.request().postDataJSON() as { notes: { id: string }[] };
    await route.fulfill({
      json: {
        results: notes.map(({ id }) => ({ id, status: "refused", message: "The table is full." })),
      },
    });
  });
  const title = (await holds(page)).table[0] as string;
  await away(page, title);
  const word = page.locator(".message").filter({ hasText: "A change was not taken." });
  await expect(word).toContainText("It is kept here.", { timeout: 15_000 });
  await word.getByRole("button", { name: "Look" }).click();
  const list = page.getByRole("dialog", { name: "Not taken" });
  await expect(list.locator(".row")).toContainText([title]);
  await expect(list.locator(".row")).toContainText(["The table is full."]);
  await page.unroute("**/api/v1/notes");
  await list.getByRole("button", { name: "Try again" }).click();
  await expect(list.locator(".row")).toHaveCount(0);
  await expect.poll(async () => (await holds(page)).waiting).toBe(0);
  await expect(card(page, title)).toHaveCount(0);
});

test("a session that ended leaves everything to read, and what is done waits for the next", async ({
  page,
}) => {
  await signIn(page);
  await page.route("**/api/v1/auth/session", (r) =>
    r.fulfill({
      status: 401,
      json: { error: { code: "unauthorized", message: "The session has ended." } },
    }),
  );
  await page.reload();
  const word = page.locator(".message").filter({ hasText: "You are signed out." });
  await expect(word).toBeVisible({ timeout: 15_000 });
  await expect(word).toContainText("Sign in to go on.");
  await away(page, (await holds(page)).table[0] as string);
  await expect(word).toContainText("Sign in to send 1 thing.", { timeout: 15_000 });
  await expect(word.getByRole("button", { name: "Sign in" })).toBeVisible();
});
