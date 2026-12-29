// The lock: off until it is switched on, and then it asks for the passcode, with signal and without.
import type { Page } from "@playwright/test";
import {
  accessible,
  expect,
  holds,
  opensOffline,
  passcode,
  settings,
  setUp,
  signIn,
  test,
} from "./support/app.ts";

test.beforeAll(async ({ request }) => {
  test.setTimeout(150_000);
  await setUp(request);
});
/** As if it was out of sight for this many minutes. */
const away = (page: Page, minutes: number) =>
  page.addInitScript((ms) => {
    if (sessionStorage.getItem("away") !== "1") return;
    sessionStorage.removeItem("away");
    localStorage.setItem("cr-lock-seen", String(Date.now() - ms));
  }, minutes * 60_000);
const comeBack = async (page: Page) => {
  await page.evaluate(() => sessionStorage.setItem("away", "1"));
  await page.reload();
};
/** Typed as soon as the pad is there. */
const type = async (page: Page, passcode: string) => {
  await expect(locked(page).locator(".code[data-ready]")).toBeVisible();
  await page.keyboard.type(passcode);
};
/** Chosen here, so that a test needs no other before it. */
const lockAtOnce = async (page: Page) => {
  await page.evaluate(() =>
    (
      window as unknown as { cascade: { store: { act: (note: object) => Promise<void> } } }
    ).cascade.store.act({ kind: "settings", changes: { lock_after_s: 0 } }),
  );
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("cr-lock") ?? "{}").after))
    .toBe(0);
};
const locked = (page: Page) => page.getByRole("dialog", { name: "Locked" });

test("off, until it is switched on; then only the passcode opens it, and what was open is still there", async ({
  page,
}) => {
  await signIn(page);
  await away(page, 6);
  await comeBack(page);
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(locked(page)).toHaveCount(0);

  await settings(page);
  const lock = page.getByRole("switch", { name: "Lock" });
  await expect(lock).toHaveAttribute("aria-checked", "false");
  await lock.click();
  await expect(lock).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Asks for your passcode after five minutes away.")).toBeVisible();

  await comeBack(page);
  await expect(locked(page)).toBeVisible();
  await accessible(page);
  // Nothing under it is seen, or reached.
  await expect(page.locator(".app")).toHaveCSS("opacity", "0");
  await expect(page.locator(".app")).toHaveAttribute("inert", "");
  await expect(page.getByRole("button", { name: "Search" })).toHaveCount(0);
  await expect(page.locator("input:visible")).toHaveCount(0);
  // It has no words: only the sea, the dots and the keys.
  await expect(locked(page)).toHaveText(/^1234567890Delete$/);
  await page.keyboard.press("/");
  await type(page, "111111");
  await expect(page.getByText("Not that one.")).toBeVisible();
  await expect(page.locator(".dots [data-on]")).toHaveCount(0);
  await type(page, passcode);
  await expect(locked(page)).toHaveCount(0);
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(page.getByRole("searchbox")).toHaveCount(0);

  // Out of sight and back while it is open, and not for long: nothing is asked.
  await page.reload();
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(locked(page)).toHaveCount(0);

  // Hidden from the list of open apps.
  const hide = (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  // What was chosen just before the app was closed is still chosen.
  expect((await holds(page)).settings.lock_after_s).toBe(300);
  // It listens once the parts behind the first page are here.
  await expect(async () => {
    await hide(true);
    await expect(page.locator(".app")).toHaveCSS("opacity", "0", { timeout: 300 });
  }).toPass();
  await hide(false);
  await expect(page.locator(".app")).toHaveCSS("opacity", "1");
  await expect(locked(page)).toHaveCount(0);

  // At once.
  await settings(page, "Passcode");
  await page.getByLabel("Ask for it when you come back after").selectOption("At once");
  await hide(true);
  await hide(false);
  await expect(locked(page)).toBeVisible();
  await type(page, passcode);
  await expect(locked(page)).toHaveCount(0);
  // Where it was left.
  await expect(page.getByRole("dialog", { name: "Passcode" })).toBeVisible();
});

test("wrong again and again: it waits, also after it was closed", async ({ page }) => {
  await signIn(page);
  await lockAtOnce(page);
  await comeBack(page);
  await expect(locked(page)).toBeVisible();
  for (let i = 1; i <= 5; i++) {
    await type(page, "111111");
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("cr-lock") ?? "{}").fails))
      .toBe(i);
    await expect(page.locator(".dots [data-on]")).toHaveCount(0);
  }
  await expect(page.locator(".code-said")).toHaveText(/^Too many tries\. Again in \d+ seconds\.$/);
  await page.reload();
  await expect(page.locator(".code-said")).toHaveText(/^Too many tries\. Again in \d+ seconds\.$/);
  await type(page, passcode);
  await expect(page.locator(".dots [data-on]")).toHaveCount(0);
  await expect(locked(page)).toBeVisible();
});

test("a passcode that was changed on another device: the new one opens it, and is learned", async ({
  page,
  context,
  browserName,
}) => {
  const other = "135791";
  await signIn(page);
  await lockAtOnce(page);
  const change = (current: string, passcode: string) =>
    page.evaluate(
      async ({ current, passcode }) => {
        const app = (
          window as unknown as {
            cascade: { backend: { call: (...a: unknown[]) => Promise<unknown> } };
          }
        ).cascade;
        await app.backend.call("POST", "/auth/passcode/change", {
          current,
          passcode,
          confirm: passcode,
        });
      },
      { current, passcode },
    );
  const stale = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("cr-lock") ?? "{}").stale as boolean);
  await change(passcode, other);
  await comeBack(page);
  await expect(locked(page)).toBeVisible();
  await expect.poll(stale).toBe(true);
  if (browserName === "chromium") {
    // No signal: the passcode that this device knows still opens it.
    await context.setOffline(true);
    await type(page, passcode);
    await expect(locked(page)).toHaveCount(0);
    await context.setOffline(false);
    await comeBack(page);
    await expect(locked(page)).toBeVisible();
    await expect.poll(stale).toBe(true);
  }
  await page.reload();
  await expect(locked(page)).toBeVisible();
  await type(page, other);
  await expect(locked(page)).toHaveCount(0);
  await expect.poll(stale).toBe(false);
  await change(other, passcode);
});

test("underground: locked and opened with no signal at all", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "only Chromium lets a test cut a service worker's network");
  await signIn(page);
  await opensOffline(page);
  await lockAtOnce(page);
  await context.setOffline(true);
  await page.reload();
  await expect(locked(page)).toBeVisible();
  await type(page, passcode);
  await expect(locked(page)).toHaveCount(0);
  await expect(page.locator(".card").first()).toBeVisible();
});

test("a device that has the lock of before the update goes on, with no signal too", async ({
  page,
}) => {
  await signIn(page);
  await lockAtOnce(page);
  // As it was kept until then: no passkeys, and the length under another name.
  await page.evaluate(() => {
    const { passkeys: _, ...before } = JSON.parse(localStorage.getItem("cr-lock") ?? "{}");
    localStorage.setItem("cr-lock", JSON.stringify(before));
    localStorage.removeItem("cr-passcode-length");
  });
  await page.route("**/api/v1/**", (route) => route.abort());
  await comeBack(page);
  await expect(locked(page)).toBeVisible();
  await expect(locked(page).getByRole("button", { name: "Use a passkey" })).toHaveCount(0);
  await type(page, passcode);
  await expect(locked(page)).toHaveCount(0);
});
