import { accessible, asNew, expect, passcode, SUPABASE, tab, test } from "./support/app.ts";

/** What a browser would fill with a password it knows, or offer to keep. */
const passwords = 'input[type="password"]';

test("a field is judged when it is left, and never while it is typed or pasted", async ({
  page,
}) => {
  await asNew();
  await page.goto("/setup");
  const address = page.getByLabel("Supabase address");
  const anon = page.getByLabel("Publishable key");
  const service = page.getByLabel("Secret key");
  const answer = () => page.waitForResponse("**/api/v1/setup/check");
  const says = page.locator(".entry em");
  const ticks = page.locator(".entry .ok");

  await address.fill(SUPABASE.url);
  let checked = answer();
  await anon.focus();
  await checked;
  await expect(ticks).toHaveCount(1);
  await expect(says).toHaveCount(0);

  // Pasted, and another window comes to the front to copy the next one: not left yet.
  let asked = 0;
  page.on("request", (r) => void (r.url().endsWith("/setup/check") && asked++));
  await anon.fill(SUPABASE.service);
  await anon.evaluate((e) => e.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
  await page.waitForTimeout(400);
  expect(asked).toBe(0);
  await expect(says).toHaveCount(0);

  checked = answer();
  await service.focus();
  await checked;
  await expect(says).toHaveText("That is the secret key. The publishable key is the other one.");
  // As soon as it is corrected, what was said of the old one is gone.
  await anon.fill(SUPABASE.anon);
  await expect(says).toHaveCount(0);
  await service.fill(SUPABASE.anon);
  await address.focus();
  await expect(says).toHaveText(
    "That is the publishable key again. The secret key is the other one.",
  );
  await service.fill(SUPABASE.service);
  await address.focus();
  await expect(ticks).toHaveCount(3);
  await expect(says).toHaveCount(0);

  await expect(page.locator(passwords)).toHaveCount(0);
  // Once a key is left, dots lie over it.
  await expect(page.locator("[data-hidden]").filter({ has: anon })).toHaveCount(1);
  await expect(anon).toHaveCSS("color", "rgba(0, 0, 0, 0)");
  await anon.focus();
  await expect(anon).not.toHaveCSS("color", "rgba(0, 0, 0, 0)");
});

test("from nothing to a full table, in three pages", async ({ page }) => {
  test.setTimeout(150_000);
  await asNew();
  await page.goto("/");
  await expect(page).toHaveURL("/setup");
  await expect(page.getByRole("heading", { name: "Where does your table stand?" })).toBeVisible();
  await expect(page.getByText("1 of 3")).toBeVisible();
  await accessible(page);

  // A wrong address is said at its field, as soon as it is left.
  await page.getByLabel("Supabase address").fill("http://127.0.0.1:9");
  await page.getByLabel("Publishable key").focus();
  await expect(page.locator("#supabase_url-said")).toContainText("Nothing answers there");

  await page.getByLabel("Supabase address").fill(SUPABASE.url);
  await page.getByLabel("Publishable key").fill(SUPABASE.anon);
  await page.getByLabel("Secret key").fill(SUPABASE.service);
  await page.getByRole("button", { name: "Connect" }).click();
  // Ticked one after another, as each has really passed.
  const ticked = page.locator(".checks [data-is]");
  await expect(ticked.first()).toContainText("Reached it");

  const heading = (name: string) => page.getByRole("heading", { name, exact: true });
  await expect(heading("Choose a passcode")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("2 of 3")).toBeVisible();
  const type = async (digits: string) => {
    for (const d of digits)
      await page.locator(".keys").getByRole("button", { name: d, exact: true }).click();
  };
  const dots = page.locator(".dots [data-on]");
  await expect(page.locator(".choosing[data-ready]")).toBeVisible();
  await expect(dots).toHaveCount(0);
  await expect(page.locator("input")).toHaveCount(0);
  // The keys of the page and those of a keyboard, one after the other. The last digit sends it.
  await type(passcode.slice(0, 2));
  await page.keyboard.type(passcode.slice(2, 4));
  await page.keyboard.press("Backspace");
  await page.locator(".keys").getByRole("button", { name: "Delete" }).click();
  await expect(dots).toHaveCount(2);
  await page.keyboard.type(passcode.slice(2));
  await expect(heading("Once more")).toBeVisible();
  await expect(dots).toHaveCount(0);
  // Not the same: it is chosen again.
  await type("111111");
  await expect(page.getByText("That was another one. From the start.")).toBeVisible();
  await expect(heading("Choose a passcode")).toBeVisible();
  // Typed without a pause: whatever comes while it still moves is not lost.
  await page.keyboard.type(passcode + passcode);
  await expect(heading("What do you like?")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("3 of 3")).toBeVisible();
  await expect(page.getByText("GOTRUE_DISABLE_SIGNUP=true")).toBeVisible();
  await accessible(page);

  // Back, and another passcode: the one there is goes with it.
  await page.getByRole("button", { name: "Back" }).click();
  await expect(heading("Choose a passcode")).toBeVisible();
  await page.keyboard.type("135791135791");
  await expect(heading("What do you like?")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Back" }).click();
  await expect(heading("Choose a passcode")).toBeVisible();
  await page.keyboard.type(passcode + passcode);
  await expect(heading("What do you like?")).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "Bring your own feeds along?" }).click();
  await page.getByLabel(/Addresses of feeds/).fill("https://slow.example");
  await page.getByRole("button", { name: "Fill my table" }).click();
  await expect(heading("Setting the table")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Working");
  await expect(page.locator(".card").first()).toBeVisible({ timeout: 90_000 });
  await tab(page, "Listen");
  await expect(page.locator(".episode").first()).toBeVisible({ timeout: 30_000 });

  // Setup is over: its address leads nowhere for whoever is not signed in.
  await page.context().clearCookies();
  await page.goto("/setup");
  await expect(page).toHaveURL("/signin");

  // A keyboard alone signs in, with no field for a browser to fill.
  await expect(page.locator(".code[data-ready]")).toBeVisible();
  await expect(page.locator("input")).toHaveCount(0);
  await page.keyboard.type("111111");
  await expect(page.getByText("Not that one.")).toBeVisible();
  await expect(dots).toHaveCount(0);
  await expect(page.locator(".dots i")).toHaveCount(passcode.length);
  await page.keyboard.type(passcode);
  await expect(page).toHaveURL("/");
});

test("going back keeps what was entered, and the keys go to no other address", async ({
  page,
  request,
}) => {
  await asNew();
  await page.goto("/setup");
  await page.getByLabel("Supabase address").fill(SUPABASE.url);
  await page.getByLabel("Publishable key").fill(SUPABASE.anon);
  await page.getByLabel("Secret key").fill(SUPABASE.service);
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByRole("heading", { name: "Choose a passcode" })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByLabel("Supabase address")).toHaveValue(SUPABASE.url);
  await expect(page.getByLabel("Publishable key")).toHaveValue(SUPABASE.anon);
  // Opened again it shows the address, and says of the keys only that they are there.
  await page.reload();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByLabel("Supabase address")).toHaveValue(SUPABASE.url);
  await expect(page.getByLabel("Publishable key")).toHaveValue("");
  await expect(page.getByLabel("Publishable key")).toHaveAttribute("placeholder", /^Saved/);
  // Empty is as it was.
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByRole("heading", { name: "Choose a passcode" })).toBeVisible({
    timeout: 30_000,
  });
  const state = JSON.stringify(await (await request.get("/api/v1/setup/state")).json());
  expect(state).not.toContain(SUPABASE.anon);
  expect(state).not.toContain(SUPABASE.service);
  const elsewhere = await (
    await request.post("/api/v1/setup/connect", {
      data: { supabase_url: `${SUPABASE.url}/other` },
    })
  ).json();
  expect(JSON.stringify(elsewhere)).not.toContain("key works");
});

test.describe("with a pretend server", () => {
  // WebKit asks through the service worker, where a test cannot answer in the server's place.
  test.use({ serviceWorkers: "block" });
  test("a database that cannot be reached by itself: the SQL is pasted, and looked for", async ({
    page,
  }) => {
    await asNew();
    const state = {
      stage: "database",
      unreadable: false,
      from_env: {
        supabase_url: false,
        anon_key: false,
        service_role_key: false,
        database_url: false,
      },
      has_database_url: false,
      supabase_url: SUPABASE.url,
      secret_from: "file",
      passcode: null,
      passcode_version: 0,
      passkeys: [],
      passcode_reset: false,
      reset_passcode_env: false,
    };
    let run = false;
    await page.route("**/setup/state", (r) => r.fulfill({ json: state }));
    await page.route("**/setup/connect", (r) =>
      r.fulfill({
        json: {
          ok: true,
          checks: ["url", "auth", "rest", "service", "live"].map((id) => ({
            id,
            label: id,
            ok: true,
            message: "",
          })),
          state,
        },
      }),
    );
    await page.route("**/setup/migrate", (r) =>
      r.fulfill({
        contentType: "application/x-ndjson",
        body: `${JSON.stringify({ type: "plan", steps: [{ version: 1, name: "core" }] })}\n${JSON.stringify(
          {
            type: "result",
            ok: run,
            method: "manual",
            applied: [],
            schema_version: run ? 1 : 0,
            latest_version: 1,
            message: "Cascade’s tables were not found.",
            state: run ? { ...state, stage: "passcode" } : state,
          },
        )}\n`,
      }),
    );
    await page.goto("/setup");
    await page.getByRole("button", { name: "Connect" }).click();
    await expect(page.getByLabel("SQL to paste")).toHaveValue(/create table/);
    run = true;
    await page.getByRole("button", { name: "I have run it" }).click();
    await expect(page.getByRole("heading", { name: "Choose a passcode" })).toBeVisible();
  });
});
