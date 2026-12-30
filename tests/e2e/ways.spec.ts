// Which page a browser may open, in the demo and outside it, and what the demo leaves alone on the
// owner's own device.
import {
  away,
  card,
  expect,
  holds,
  opensOffline,
  setUp,
  settings,
  signIn,
  test,
} from "./support/app.ts";

test.beforeAll(async ({ request }) => {
  test.setTimeout(150_000);
  await setUp(request);
});
test("anybody may open the demo, whatever is asked for of it", async ({ request }) => {
  for (const page of ["/demo", "/demo/signin", "/demo/setup", "/demo/sw.js"])
    expect((await request.get(page, { maxRedirects: 0 })).status(), page).toBe(200);
  for (const page of ["/demo/nowhere", "/demo/app"])
    expect((await request.get(page, { maxRedirects: 0 })).headers().location, page).toMatch(
      /\/demo$/,
    );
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
  expect(app.icons.map(({ purpose }: { purpose: string }) => purpose)).toEqual([
    "any",
    "any",
    "maskable",
  ]);
  for (const { src } of app.icons) expect((await request.get(src)).status(), src).toBe(200);
  // The tab has the boat by day or by night, as the device is; the Home Screen has the one on black.
  const links = [...html.matchAll(/<link rel="(icon|apple-touch-icon)"[^>]*>/g)].map(
    ([tag]) => tag,
  );
  expect(links).toHaveLength(3);
  for (const [name, scheme] of [
    ["day", "light"],
    ["night", "dark"],
  ])
    expect(links.find((tag) => tag.includes(`boat-tab-${name}.png`))).toContain(
      `media="(prefers-color-scheme: ${scheme})"`,
    );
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
  await settings(page);
  await page.getByRole("button", { name: "Open the demo" }).click();
  await expect(page.locator(".demo-sign")).toBeVisible();
  await expect(page).toHaveURL("/demo");
  await expect(card(page, "Blood Falls")).toBeVisible();
  await expect(page.getByText(first, { exact: true })).toHaveCount(0);

  // The app's own address, in this tab: still the demo. In another it is the app.
  const other = await page.context().newPage();
  await other.goto("/");
  await expect(card(other, first)).toBeVisible();
  await expect(other.locator(".demo-sign")).toHaveCount(0);
  await other.close();
  await page.goto("/");
  await expect(page).toHaveURL("/demo");
  await away(page, "Blood Falls");
  await settings(page, "Devices");
  await page.getByRole("button", { name: "Sign out here" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/demo/signin");
  await expect(page.locator(".code[data-ready]")).toBeVisible();

  await page.getByRole("button", { name: "Exit" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.locator(".demo-sign")).toHaveCount(0);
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
  await opensOffline(page);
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
