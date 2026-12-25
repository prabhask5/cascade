// Which page a browser may open, with the demo on and off, and what the demo leaves alone on the
// owner's own device.
import { away, card, expect, holds, setUp, signIn, test } from "./support/app.ts";

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ request }) => {
  test.setTimeout(150_000);
  await setUp(request);
});
const ON = { Cookie: "cr-demo=1" };

test("with the demo on, every page is led to its like under /demo", async ({ request }) => {
  const ways = {
    "/": "/demo",
    "/signin": "/demo/signin",
    "/setup": "/demo/setup",
    "/demo/nowhere": "/demo",
  };
  for (const [from, to] of Object.entries(ways)) {
    const answer = await request.get(from, { headers: ON, maxRedirects: 0 });
    expect(answer.status(), from).toBe(307);
    expect(new URL(answer.headers().location as string, "http://x").pathname, from).toBe(to);
  }
  for (const page of ["/demo", "/demo/signin", "/demo/setup"])
    expect((await request.get(page, { headers: ON, maxRedirects: 0 })).status(), page).toBe(200);
  // Off, there is only its switch.
  for (const page of ["/demo/signin", "/demo/setup", "/demo/app"])
    expect((await request.get(page, { maxRedirects: 0 })).headers().location, page).toMatch(
      /\/demo$/,
    );
});

test("the demo opens pages, never data", async ({ request }) => {
  for (const path of ["sync?since=0", "settings", "export", "tokens", "setup/connection"]) {
    const answer = await request.get(`/api/v1/${path}`, { headers: ON });
    expect(answer.status(), path).toBe(401);
  }
});

test("everything a page loads is under /demo or /api, and the app is found on the home screen", async ({
  request,
}) => {
  const html = await (await request.get("/signin")).text();
  const files = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1] as string);
  expect(files.length).toBeGreaterThan(5);
  expect(files.filter((f) => !/^\/(demo|api)\//.test(f))).toEqual([]);
  const app = await (await request.get("/demo/app.webmanifest")).json();
  expect(app).toMatchObject({ id: "/", start_url: "/", scope: "/" });
  for (const { src } of app.icons) expect((await request.get(src)).status(), src).toBe(200);
  const demo = await (await request.get("/demo/demo.webmanifest")).json();
  expect(demo).toMatchObject({ id: "/demo", start_url: "/demo", scope: "/demo" });
});

test("on the owner's own device the demo shows none of what is theirs, and changes none of it", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signIn(page);
  const mine = await holds(page);
  const first = mine.table[0] as string;
  const settings = page
    .getByRole("button", { name: /^Sources/ })
    .filter({ visible: true })
    .first();
  await settings.click();
  await page.getByRole("button", { name: "Open the demo" }).click();
  await expect(page.locator(".demo-notice")).toBeVisible();
  await expect(page).toHaveURL("/demo");
  await expect(card(page, "Blood Falls")).toBeVisible();
  await expect(page.getByText(first, { exact: true })).toHaveCount(0);

  // The app's own address, the service worker in between: still the demo.
  await page.goto("/");
  await expect(page).toHaveURL("/demo");
  await away(page, "Blood Falls");
  await settings.click();
  const out = page.getByRole("button", { name: "Sign out", exact: true });
  await out.click();
  await page.getByRole("button", { name: /^Sign out\?/ }).click();
  await expect(page).toHaveURL("/demo/signin");
  await expect(page.locator(".pin[data-ready]")).toBeVisible();

  await page.getByRole("button", { name: "Exit" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.locator(".demo-notice")).toHaveCount(0);
  await expect(card(page, first)).toBeVisible();
  const after = await holds(page);
  expect(after.table).toEqual(mine.table);
  expect(after.settings).toEqual(mine.settings);
});

test("when the sign-in page in front of the server asks again, the next opening goes there", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "only Chromium lets a test stand before a service worker");
  await signIn(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  let shut = true;
  // As such a page does it: everything but /api and /demo is sent to another address.
  await context.route(
    (url) => shut && !/^\/(api|demo)(\/|$)/.test(url.pathname),
    (route) =>
      route.fulfill({ status: 302, headers: { Location: "http://door.test/login" }, body: "" }),
  );
  await context.route("http://door.test/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<h1>Who is there?</h1>" }),
  );
  await page.goto("/");
  // This time it opens from the device, with its data, as with no signal.
  await expect(page.locator(".card").first()).toBeVisible();
  await expect
    .poll(() => page.evaluate(async () => !!(await caches.match("/door"))), { timeout: 10_000 })
    .toBe(true);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Who is there?" })).toBeVisible();
  shut = false;
  await page.goto("/");
  await expect(page.locator(".card").first()).toBeVisible();
});
