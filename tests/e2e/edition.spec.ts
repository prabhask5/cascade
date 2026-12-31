// A new version is said, always, also in an app that is open and in front the whole time; and it never
// comes in by itself.
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Page } from "@playwright/test";
import { expect, opensOffline, passcode, setUp, test } from "./support/app.ts";

/** Stands before the server, and has another edition of the app once `released`. */
let released = false;
let door: http.Server;
let at = "";
test.beforeAll(async ({ request, baseURL }) => {
  test.setTimeout(150_000);
  await setUp(request);
  door = http
    .createServer((asked, answer) => {
      const headers = { ...asked.headers };
      const worker = asked.url === "/sw.js";
      const demo = asked.url === "/demo";
      if (worker || demo) {
        for (const name of ["if-none-match", "if-modified-since"]) delete headers[name];
        headers["accept-encoding"] = "identity";
      }
      const { method = "GET" } = asked;
      const behind = http.request(
        new URL(asked.url ?? "/", baseURL),
        { method, headers },
        (got) => {
          if (!(worker || demo) || !released) {
            // The server that has the new one says so with every answer.
            if (released) got.headers["cascade-build"] = "next";
            return void got.pipe(answer.writeHead(got.statusCode ?? 502, got.headers));
          }
          let body = "";
          got.on("data", (part) => (body += part));
          got.on("end", () =>
            answer
              .writeHead(200, {
                "content-type": demo ? "text/html" : "text/javascript",
                "cache-control": "no-cache",
              })
              .end(
                demo
                  ? body.replace("<head>", '<head><meta name="edition" content="next">')
                  : body.replace(/cascade-v2[^-]*-/, "$&next-"),
              ),
          );
        },
      );
      behind.on("error", () => answer.destroy());
      asked.pipe(behind);
    })
    .listen(0);
  await new Promise((up) => door.once("listening", up));
  at = `http://localhost:${(door.address() as AddressInfo).port}`;
});
test.afterAll(() => void (door.closeAllConnections(), door.close()));

/** Signed in, kept on this device, and somebody is reading. */
const inUse = async (page: Page) => {
  released = false;
  await page.goto(`${at}/signin`);
  await page.locator(".code[data-ready]").waitFor();
  await page.keyboard.type(passcode);
  await page.waitForURL(`${at}/`);
  await opensOffline(page);
  await page.reload();
  await expect(page.locator(".card").first()).toBeVisible();
  await page.locator(".card .card-open").first().click();
  await expect(page.locator(".reader")).toBeVisible();
};
const release = async (page: Page) => {
  released = true;
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
};
/** The new edition has the page, and nothing waits. */
const isNew = (page: Page) =>
  expect
    .poll(
      () =>
        page
          .evaluate(async () => {
            const own = await navigator.serviceWorker.getRegistration();
            if (own?.waiting || own?.installing) return "waits";
            return (
              (await caches.keys()).some((name) => name.includes("-next-")) && own?.active?.state
            );
          })
          // It is loaded again just then.
          .catch(() => "loads"),
      { timeout: 30_000 },
    )
    .toBe("activated");

const word = (page: Page) =>
  page.locator(".message").filter({ hasText: "A new version is ready." });

test("it is said in an app that is open the whole time, and waits for its button", async ({
  page,
}) => {
  await inUse(page);
  // Nobody looks for it: the next answer of the server is enough.
  released = true;
  await expect(word(page)).toBeVisible({ timeout: 45_000 });
  await page.waitForTimeout(6000);
  await expect(word(page)).toBeVisible();
  // Opened again it is still the one that is here, and says it once more.
  await page.reload();
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(word(page)).toBeVisible({ timeout: 30_000 });
  expect(
    await page.evaluate(
      async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state,
    ),
  ).toBe("installed");
  // Put away, it is said the next time the app is looked at.
  await word(page).getByRole("button", { name: "Put this away" }).click();
  await expect(word(page)).toHaveCount(0);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(word(page)).toBeVisible();
});

test("and its button takes it at once", async ({ page, context }) => {
  await inUse(page);
  await release(page);
  await page.getByRole("button", { name: "Reload" }).click({ timeout: 30_000 });
  await isNew(page);
  await expect(page.locator(".card").first()).toBeVisible();
  // And it opens with no signal, as the one before it did.
  await opensOffline(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".card").first()).toBeVisible();
});

test("the first window there ever was hears of one that another window took", async ({ page }) => {
  released = false;
  await page.goto(`${at}/signin`);
  await page.locator(".code[data-ready]").waitFor();
  await page.keyboard.type(passcode);
  await expect(page.locator(".card").first()).toBeVisible();
  await opensOffline(page);
  const other = await page.context().newPage();
  await other.goto(`${at}/`);
  await expect(other.locator(".card").first()).toBeVisible();
  await release(other);
  await other.getByRole("button", { name: "Reload" }).click({ timeout: 30_000 });
  await isNew(other);
  // It has been taken, so only the change itself can tell this one.
  await expect(word(page)).toBeVisible();
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(page.locator(".card").first()).toBeVisible();
});

test("the demo is the newest at once: it is opened to see what is new", async ({ page }) => {
  released = false;
  await page.goto(`${at}/demo`);
  const kept = () =>
    page.evaluate(async () => {
      const own = await navigator.serviceWorker.getRegistration("/demo");
      return own?.active?.state === "activated" && navigator.serviceWorker.controller !== null;
    });
  await expect.poll(kept, { timeout: 30_000 }).toBe(true);
  const next = page.locator('meta[name="edition"]');
  await expect(next).toHaveCount(0);
  released = true;
  await page.reload();
  await expect(next).toHaveCount(1);
  await expect(page.locator(".card").first()).toBeVisible();
});
