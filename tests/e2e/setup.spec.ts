import { asNew, expect, PIN, SUPABASE, tab, test } from "./support/app.ts";

/** What a browser would fill with a password it knows, or offer to keep. */
const passwords = 'input[type="password"]';

test("a key is judged when its field is left, and never while it is typed or pasted", async ({
  page,
}) => {
  await asNew();
  await page.goto("/setup");
  const address = page.getByLabel("Address");
  const anon = page.getByLabel("Anon key");
  const service = page.getByLabel("Service role key");
  const answer = () => page.waitForResponse("**/api/v1/setup/connect");
  const says = page.locator(".fields small");
  const ticks = page.locator(".fields label svg");

  // The address is right, and the keys were asked about with it while they were empty.
  await address.fill(SUPABASE.url);
  let checked = answer();
  await anon.focus();
  await checked;
  await expect(ticks).toHaveCount(1);
  await expect(says).toHaveCount(0);

  // Pasted, and another window comes to the front to copy the next one: not left yet.
  let asked = 0;
  page.on("request", (r) => void (r.url().endsWith("/setup/connect") && asked++));
  await anon.fill("not a key");
  await anon.evaluate((e) => e.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
  await page.waitForTimeout(400);
  expect(asked).toBe(0);
  await expect(says).toHaveCount(0);

  checked = answer();
  await service.focus();
  await checked;
  await expect(page.locator("#anon_key-says")).toBeVisible();
  await expect(says).toHaveCount(1);
  // Pasted into a field that was asked about while it was empty.
  await service.fill(SUPABASE.service);
  await expect(page.locator("#service_role_key-says")).toHaveCount(0);

  // As soon as it is corrected, what was said of the old one is gone.
  await anon.fill(SUPABASE.anon);
  await expect(says).toHaveCount(0);
  checked = answer();
  await address.focus();
  await checked;
  await expect(ticks).toHaveCount(3);
  await expect(says).toHaveCount(0);

  await expect(page.locator(passwords)).toHaveCount(0);
  await expect(anon).toHaveCSS("-webkit-text-security", "disc");
});

test("from nothing to a full table, by the wizard alone", async ({ page }) => {
  test.setTimeout(150_000);
  await asNew();
  await page.goto("/");
  await expect(page).toHaveURL("/setup");
  await expect(page.getByRole("heading", { name: "Connect your Supabase" })).toBeVisible();

  // A wrong address is said at its field, as soon as it is left.
  await page.getByLabel("Address").fill("http://127.0.0.1:9");
  await page.getByLabel("Anon key").focus();
  await expect(page.locator("#supabase_url-says")).toContainText("Could not reach");

  await page.getByLabel("Address").fill(SUPABASE.url);
  await page.getByLabel("Anon key").fill(SUPABASE.anon);
  await page.getByLabel("Service role key").fill(SUPABASE.service);
  await page.getByRole("button", { name: "Set up the database" }).click();
  await expect(page.getByText("Tables made")).toBeVisible();

  await expect(page.getByRole("heading", { name: "Choose a PIN" })).toBeVisible({
    timeout: 30_000,
  });
  const type = async (digits: string) => {
    for (const d of digits)
      await page.locator(".keys").getByRole("button", { name: d, exact: true }).click();
  };
  const dots = page.locator(".dots [data-on]");
  const next = page.getByRole("button", { name: "Continue" });
  await expect(page.locator(".pin[data-ready]")).toBeVisible();
  await expect(dots).toHaveCount(0);
  await expect(page.locator("input")).toHaveCount(0);
  await expect(next).toBeDisabled();
  // The keys of the page and those of a keyboard, one after the other.
  await type(PIN.slice(0, 2));
  await page.keyboard.type(`${PIN.slice(2)}9`);
  await expect(dots).toHaveCount(PIN.length + 1);
  await page.keyboard.press("Backspace");
  await page.locator(".keys").getByRole("button", { name: "Delete" }).click();
  await expect(dots).toHaveCount(PIN.length - 1);
  await page.keyboard.type(PIN.slice(-1));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Enter it again" })).toBeVisible();
  await expect(dots).toHaveCount(0);
  // Back, and once more.
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Choose a PIN" })).toBeVisible();
  await type(PIN);
  await next.click();
  // Not the same: it is chosen again.
  await type("111111");
  await page.getByRole("button", { name: "Set the PIN" }).click();
  await expect(page.getByText("Those didn’t match. Start again.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Choose a PIN" })).toBeVisible();
  await type(PIN);
  await expect(page.getByText("Those didn’t match")).toHaveCount(0);
  await next.click();
  await type(PIN);
  await page.getByRole("button", { name: "Set the PIN" }).click();

  await expect(page.getByRole("heading", { name: "What do you like?" })).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole("button", { name: /Your feeds/ }).click();
  await page.getByLabel(/Addresses of feeds/).fill("https://slow.example");
  await page.getByRole("button", { name: "Fill my table" }).click();
  await expect(page.getByRole("heading", { name: "Setting the table" })).toBeVisible();
  await expect(page.locator(".card").first()).toBeVisible({ timeout: 90_000 });
  await tab(page, "Listen");
  await expect(page.locator(".episode").first()).toBeVisible({ timeout: 30_000 });

  // Setup is over: its address leads nowhere for whoever is not signed in.
  await page.context().clearCookies();
  await page.goto("/setup");
  await expect(page).toHaveURL("/signin");

  // A keyboard alone signs in, with no field for a browser to fill.
  await expect(page.locator(".pin[data-ready]")).toBeVisible();
  await expect(page.locator("input")).toHaveCount(0);
  await page.keyboard.type("111111");
  await expect(page.getByText("That PIN didn’t work. Try again.")).toBeVisible();
  await expect(dots).toHaveCount(0);
  await expect(page.locator(".dots i")).toHaveCount(PIN.length);
  await page.keyboard.type(PIN);
  await expect(page).toHaveURL("/");
});
