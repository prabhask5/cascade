// A new edition reaches a device that has the last one: by itself while the app is being opened, and
// after a word at the bottom once somebody is using it. Without that, whoever only loads the page
// again would go on seeing the old one.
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
      if (worker) for (const name of ["if-none-match", "if-modified-since"]) delete headers[name];
      if (worker) headers["accept-encoding"] = "identity";
      const { method = "GET" } = asked;
      const behind = http.request(
        new URL(asked.url ?? "/", baseURL),
        { method, headers },
        (got) => {
          if (!worker || !released)
            return void got.pipe(answer.writeHead(got.statusCode ?? 502, got.headers));
          let body = "";
          got.on("data", (part) => (body += part));
          got.on("end", () =>
            answer
              .writeHead(200, { "content-type": "text/javascript", "cache-control": "no-cache" })
              .end(body.replace("cascade-v2-", "cascade-v2-next-")),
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
  await page.locator(".passcode[data-ready]").waitFor();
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

test("it is said to whoever is using the app, and taken as it is opened the next time", async ({
  page,
}) => {
  await inUse(page);
  await release(page);
  const word = page.locator(".toast").filter({ hasText: "There is a new version" });
  await expect(word).toBeVisible({ timeout: 30_000 });
  // It stays until it is answered.
  await page.waitForTimeout(6000);
  await expect(word).toBeVisible();
  await page.reload();
  await isNew(page);
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(word).toHaveCount(0);
});

test("and its button takes it at once", async ({ page, context }) => {
  await inUse(page);
  await release(page);
  await page.getByRole("button", { name: "Reload" }).click({ timeout: 30_000 });
  await isNew(page);
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(page.locator(".toast").filter({ hasText: "new version" })).toHaveCount(0);
  // And it opens with no signal, as the one before it did.
  await opensOffline(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".card").first()).toBeVisible();
});
