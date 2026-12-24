import { asNew, expect, PIN, SUPABASE, tab, test } from "./support/app.ts";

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
  await type(PIN);
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(page.getByRole("heading", { name: "Once more" })).toBeVisible();
  // Not the same: it is chosen again.
  await type("111111");
  await expect(page.getByRole("heading", { name: "Choose a PIN" })).toBeVisible();
  await type(PIN);
  await page.getByRole("button", { name: "Go on" }).click();
  await type(PIN);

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
});
