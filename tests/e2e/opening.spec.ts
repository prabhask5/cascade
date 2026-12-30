// The film as the app is started, what there is while the whole of it is on its way, and the first
// time on a device.
import { expect, passcode, setUp, signIn, test } from "./support/app.ts";

test.beforeAll(async ({ request }) => {
  test.setTimeout(150_000);
  await setUp(request);
});

test("it opens with a film when it is started, which holds nothing up and is over with a touch", async ({
  page,
  context,
}) => {
  await signIn(page);
  // Loaded again, it was open before.
  await page.reload();
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(page.locator(".opening")).toHaveCount(0);

  const started = await context.newPage();
  await started.goto("/");
  const film = started.locator(".opening[data-drawn]");
  await expect(film).toBeVisible();
  // The app is there under it.
  await expect(started.locator(".card").first()).toBeAttached();
  await film.click();
  await expect(started.locator(".opening")).toHaveCount(0);
  await expect(started.locator(".reader")).toHaveCount(0);

  // By itself it takes less than three seconds, and a slow machine draws it late.
  const again = await context.newPage();
  await again.goto("/");
  await expect(again.locator(".opening[data-drawn]")).toBeVisible();
  await expect(again.locator(".opening")).toHaveCount(0, { timeout: 8000 });

  const calm = await context.newPage();
  await calm.emulateMedia({ reducedMotion: "reduce" });
  await calm.goto("/");
  await expect(calm.locator(".opening")).toHaveCount(0);
  await expect(calm.locator(".card").first()).toBeVisible();
});

test("signed out and in the demo it opens so too, over the whole window and from its middle", async ({
  browser,
}) => {
  for (const [at, there] of [
    ["/", ".code[data-ready]"],
    ["/demo", ".app .card"],
    ["/demo/signin", ".code[data-ready]"],
  ] as const) {
    const fresh = await browser.newContext();
    const page = await fresh.newPage();
    await page.goto(at);
    const film = page.locator("body > .opening[data-drawn]");
    await expect(film, at).toBeVisible();
    const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
    expect(await film.boundingBox(), at).toEqual({ x: 0, y: 0, width, height });
    // The demo's own sign comes after it.
    await expect(page.locator(there).first()).toBeAttached();
    await expect(page.locator(".demo-sign, .demo-dot")).toHaveCount(0);
    await expect(page.locator(".opening")).toHaveCount(0, { timeout: 8000 });
    await expect(page.locator(there).first()).toBeVisible();
    await expect(page.locator(".demo-sign")).toHaveCount(at === "/" ? 0 : 1);
    // Loaded again it was open before.
    await page.reload();
    await expect(page.locator(there).first()).toBeVisible();
    await expect(page.locator(".opening")).toHaveCount(0);
    await fresh.close();
  }
});

test.describe("on a slow line", () => {
  test.use({ serviceWorkers: "block" });
  test("a boat goes by until the app is there, and no film is waited for", async ({ page }) => {
    await signIn(page);
    await page.evaluate(() => sessionStorage.clear());
    let isSlow = true;
    await page.route("**/*.js", async (route) => {
      while (isSlow) await new Promise((r) => setTimeout(r, 50));
      await route.continue().catch(() => {});
    });
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.locator(".on-the-way svg")).toBeVisible();
    await expect(page.locator(".opening")).toHaveCount(0);
    isSlow = false;
    await expect(page.locator(".card").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".on-the-way")).toHaveCount(0);
  });

  test("the first time on a device it says how much has come, and of how much", async ({
    page,
  }) => {
    let isSlow = true;
    await page.route("**/api/v1/sync?*", async (route) => {
      // The second page of it waits.
      const isFirst = route.request().url().includes("after=0");
      while (!isFirst && isSlow) await new Promise((r) => setTimeout(r, 50));
      const answer = await route.fetch();
      const body = (await answer.json()) as { more: boolean; total?: number };
      if (isFirst) {
        expect(body.total).toBeGreaterThan(0);
        await route.fulfill({ response: answer, json: { ...body, more: true } });
      } else await route.fulfill({ response: answer });
    });
    await page.goto("/signin");
    await page.locator(".code[data-ready]").waitFor();
    await page.keyboard.type(passcode);
    await expect(page.getByText(/^\d[\d,]* of \d[\d,]*$/)).toBeVisible({ timeout: 20_000 });
    isSlow = false;
    await expect(page.locator(".card").first()).toBeVisible({ timeout: 30_000 });
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });
});
