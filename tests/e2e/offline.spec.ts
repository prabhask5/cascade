// On the subway. The app is opened with no signal at all, by its service worker.
import {
  card,
  expect,
  holds,
  opensOffline,
  setUp,
  settings,
  signIn,
  tab,
  test,
} from "./support/app.ts";

test.beforeAll(async ({ request }) => {
  test.setTimeout(150_000);
  await setUp(request);
});
test.skip(
  ({ browserName }) => browserName !== "chromium",
  "only Chromium lets a test cut a service worker's network",
);

test("opened with no signal: everything is there to read, to finish and to hear, and is sent when there is some", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await signIn(page);
  await opensOffline(page);
  await tab(page, "Listen");
  const episode = page.locator(".episode").filter({ hasText: "129 Cars" });
  await episode.getByRole("button", { name: "Download 129 Cars" }).click();
  await expect(episode).toContainText(/on this (phone|computer)/i, { timeout: 45_000 });
  await expect
    .poll(async () => (await holds(page)).texts, { timeout: 30_000 })
    .toBeGreaterThanOrEqual(20);
  // Its paper as well: two pictures for each.
  await expect
    .poll(
      () => page.evaluate(async () => (await (await caches.open("cr-pictures")).keys()).length),
      { timeout: 60_000 },
    )
    .toBeGreaterThanOrEqual(40);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(page.getByText("No signal.")).toBeVisible();
  await expect(
    page.getByText(/20 stories and 1 episode are here|\d+ stories and 1 episode are here/),
  ).toBeVisible();
  // Every picture that is in sight came from the device.
  await expect
    .poll(() =>
      page
        .locator(".card .art")
        .evaluateAll((all) =>
          (all as HTMLImageElement[]).every((i) => i.complete && i.naturalWidth > 0),
        ),
    )
    .toBe(true);

  const titles = (await holds(page)).table.slice(0, 3) as [string, string, string];
  await card(page, titles[0]).locator(".card-open").click();
  await expect(page.locator(".prose p").first()).toBeVisible();
  await page
    .getByRole("dialog", { name: titles[0] })
    .getByRole("button", { name: "Done with it" })
    .click();
  await expect(card(page, titles[0])).toHaveCount(0);

  await tab(page, "Listen");
  await episode.getByRole("button", { name: "Play 129 Cars" }).click();
  await expect
    .poll(async () => (await holds(page)).listens.find((l) => l.number === 513)?.second ?? 0, {
      timeout: 20_000,
    })
    .toBeGreaterThan(2);
  await episode.getByRole("button", { name: "Pause 129 Cars" }).click();

  // Closed and opened again, still with no signal: nothing of it is lost.
  await page.reload();
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(card(page, titles[0])).toHaveCount(0);
  expect((await holds(page)).waiting).toBeGreaterThan(0);
  // The box folds up into a small sign, which counts what waits.
  await expect(page.locator(".no-signal")).toHaveText(/^No signal, \d+ waiting$/, {
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "Search" }).first().click();
  await page.getByRole("searchbox", { name: "Search everything" }).fill("SCP-10");
  await expect(page.locator(".rows li").first()).toBeVisible();

  await context.setOffline(false);
  await expect.poll(async () => (await holds(page)).waiting, { timeout: 30_000 }).toBe(0);
  await expect(page.locator(".message")).toContainText(/Back online\.\d+ sent\./);
  await expect(page.locator(".no-signal")).toHaveCount(0);
});

test("a download that was cut off carries on from where it was", async ({ page, context }) => {
  test.setTimeout(90_000);
  await signIn(page);
  await tab(page, "Listen");
  let pieces = 0;
  const asked: string[] = [];
  await context.route("**/api/v1/episodes/355/audio", async (route) => {
    asked.push(route.request().headers().range ?? "");
    if (++pieces === 2) await route.abort();
    else await route.continue();
  });
  const episode = page.locator(".episode").filter({ hasText: "The Giant Pool of Money" });
  await episode.getByRole("button", { name: /^Download/ }).click();
  await expect(episode).toContainText(/on this (phone|computer)/i, { timeout: 60_000 });
  expect(new Set(asked.filter((r) => r.startsWith("bytes=0-"))).size).toBe(1);
  expect(asked.filter((r) => r.startsWith("bytes=0-"))).toHaveLength(1);
});

test("signed out with no signal: the device is empty at once, and the server is told later", async ({
  page,
  context,
}) => {
  await signIn(page);
  await opensOffline(page);
  await context.setOffline(true);
  await settings(page, "Devices");
  await page.getByRole("button", { name: "Sign out here" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/signin?left");
  await expect(page.getByText("There is no signal to sign in with.")).toBeVisible();
  const names = () => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(await names()).not.toContain("cascade");
  // Whatever its cookie would still open.
  await page.goto("/");
  await expect(page).toHaveURL("/signin?left");
  await context.setOffline(false);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect.poll(() => page.evaluate(() => localStorage.getItem("cr-left"))).toBeNull();
  expect((await page.request.get("/api/v1/auth/session")).status()).toBe(401);
});
