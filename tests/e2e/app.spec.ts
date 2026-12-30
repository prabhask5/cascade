import type { Item } from "@cascade/shared/api";
import type { Page } from "@playwright/test";
import {
  accessible,
  card,
  expect,
  holds,
  kick,
  passcode,
  rest,
  settings,
  setUp,
  signIn,
  site,
  SUPABASE,
  tab,
  test,
  search,
} from "./support/app.ts";

interface App {
  store: { snapshot: { items: Map<string, Item> }; act: (note: object) => Promise<void> };
  sync: { kick: () => Promise<boolean> };
}
test.beforeAll(async ({ request }) => {
  test.setTimeout(150_000);
  await setUp(request);
});
test.beforeEach(async ({ page }) => signIn(page));
const first = async (page: Page) =>
  (await page.locator(".tab[data-on] .cell .card-title").first().innerText()).trim();

test("done is gone, undo brings it back, and it stays gone after opening the app again", async ({
  page,
}) => {
  const title = await first(page);
  await card(page, title)
    .getByRole("button", { name: `Done with ${title}` })
    .click();
  await expect(card(page, title)).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(card(page, title)).toBeVisible();
  // While it unfolds the button is not where it will be.
  await rest(page);
  await card(page, title)
    .getByRole("button", { name: `Done with ${title}` })
    .click();
  await expect(card(page, title)).toHaveCount(0);
  await expect.poll(async () => (await holds(page)).waiting).toBe(0);
  await page.reload();
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(card(page, title)).toHaveCount(0);
  await tab(page, "Saved");
  await page.getByRole("button", { name: /^Finished/ }).click();
  await expect(card(page, title)).toBeVisible();
});

test("what was done just before the app was closed is not lost, on a slow device either", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "only Chromium lets a test slow it down");
  const slow = await context.newCDPSession(page);
  await slow.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  await Promise.all([
    page.waitForEvent("load"),
    page.evaluate(() => {
      const { store } = (window as unknown as { cascade: App }).cascade;
      void store.act({ kind: "settings", changes: { text_size: 23 } });
      location.reload();
    }),
  ]);
  await slow.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await expect(page.locator(".card").first()).toBeVisible();
  expect((await holds(page)).settings.text_size).toBe(23);
});

test("reading: it opens with its text, keeps the place, and moves to Carry on", async ({
  page,
}) => {
  const title = await first(page);
  await card(page, title).locator(".card-open").click();
  const reader = page.getByRole("dialog", { name: title });
  await expect(reader.locator(".prose p").first()).toBeVisible();
  await reader
    .locator(".reader-scroll")
    .evaluate((el) => el.scrollTo(0, (el.scrollHeight - el.clientHeight) / 2));
  await expect
    .poll(async () => (await holds(page)).items.find((i) => i.title === title)?.place ?? 0)
    .toBeGreaterThan(0.4);
  await page.goBack();
  await expect(reader).toHaveCount(0);
  const carry = page.locator(".carry-card").filter({ hasText: title });
  await expect(carry).toBeVisible();
  await carry.getByRole("button").first().click();
  await expect
    .poll(() =>
      reader
        .locator(".reader-scroll")
        .evaluate((el) => el.scrollTop / (el.scrollHeight - el.clientHeight)),
    )
    .toBeGreaterThan(0.3);
  await reader.getByRole("button", { name: "Done with it" }).click();
  await expect(carry).toHaveCount(0);
});

test("a card is removed by pushing it, or from its menu, and only search finds it", async ({
  page,
}) => {
  const title = await first(page);
  const box = (await card(page, title).boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + box.height - 30);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + box.height - 29);
  await page.mouse.move(box.x + 180, box.y + box.height - 28, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByText("Removed. Search still finds it.")).toBeVisible();
  await expect(card(page, title)).toHaveCount(0);
  // The push was not a click as well.
  await expect(page.locator(".reader")).toHaveCount(0);

  const second = await first(page);
  await card(page, second).locator(".card-open").click({ button: "right" });
  await page
    .getByRole("dialog", { name: second })
    .getByRole("button", { name: /Save it/ })
    .click();
  await expect(card(page, second)).toHaveCount(0);
  await tab(page, "Saved");
  await expect(card(page, second)).toBeVisible();

  await tab(page, "Browse");
  await search(page, title);
  const row = page
    .locator(".rows li")
    .filter({ hasText: title })
    .filter({ hasText: "removed" })
    .first();
  await row.getByRole("button", { name: "Put back" }).click();
  // Back, as a browser does it: on a computer the page has no button for it.
  await page.goBack();
  await expect(card(page, title)).toBeVisible();
});

test("one touch saves a story: out of Browse, in Saved, and there until it is taken out", async ({
  page,
}) => {
  const title = await first(page);
  await card(page, title).locator(".card-open").click();
  const reader = page.getByRole("dialog", { name: title });
  await reader.getByRole("button", { name: "Save it" }).click();
  await expect(page.getByText("Saved. It stays until you take it out.")).toBeVisible();
  await expect(reader.getByRole("button", { name: "Take it out of Saved" })).toBeVisible();
  await page.goBack();
  await expect(card(page, title)).toHaveCount(0);

  await tab(page, "Saved");
  await card(page, title)
    .getByRole("button", { name: `Done with ${title}` })
    .click();
  await expect(card(page, title)).toContainText("Read");
  await page.getByRole("button", { name: /^Finished/ }).click();
  await expect(card(page, title)).toBeVisible();
  await page.getByRole("button", { name: /^Saved \d/ }).click();
  await card(page, title).locator(".card-open").click({ button: "right" });
  await page.getByRole("button", { name: /Take it out of Saved/ }).click();
  await expect(card(page, title)).toHaveCount(0);
  await kick(page);
  const there = (await holds(page)).items.find((x) => x.title === title);
  expect(there).toMatchObject({ kept: false, state: "finished" });
});

test("the connection is watched from both sides", async ({ page }) => {
  test.setTimeout(150_000);
  await settings(page, "Connection");
  const watched = page.getByRole("dialog", { name: "Connection" });
  await expect(watched.locator(".strait strong").nth(1)).toHaveText(/^\d+\sms$/);
  const dials = watched.locator(".dials");
  await expect(dials).toContainText(/Database.*Answers.*in \d+\sms, usually/s);
  await expect(dials).toContainText(/Devices.*(Only this|\d+ in all)/s);
  await expect(watched.locator(".facts")).toContainText(["As your server’s"]);
  await expect(watched.locator(".tape li").first()).toBeVisible();
  // What is done on this device goes over. Where changes are told live, it is told back.
  const live = (await dials.innerText()).includes("Listening");
  await expect(watched.locator(".say")).toContainText(
    live ? "All is well." : "Live updates are not heard.",
  );
  const save = () =>
    page.evaluate(() => {
      const { store, sync } = (window as unknown as { cascade: App }).cascade;
      const item = [...store.snapshot.items.values()].find((i) => i.state === "table");
      void store.act({ kind: "keep", item: item?.id as string, kept: true });
      void sync.kick();
    });
  await save();
  await expect(watched.locator(".tape")).toContainText("1 thing you did");
  // Realtime looks for new tables once a minute: on a Supabase that is as new as this one it says
  // that it listens, and tells nothing yet. A device pulls twice a minute, whatever it is told.
  if (live)
    await expect(async () => {
      const told = watched.locator(".tape").getByText("A story was saved");
      if (await told.count()) return;
      await save();
      await expect(told.first()).toBeVisible({ timeout: 4000 });
    }).toPass({ timeout: 80_000 });
  await watched.getByRole("button", { name: "Test it" }).click();
  await expect(watched.locator('.checks [data-is="well"]')).toHaveCount(live ? 4 : 3, {
    timeout: 20_000,
  });
  if (live) await expect(watched.getByText("All of it works.")).toBeVisible();
  await watched.getByRole("button", { name: "Update the tables" }).click();
  await expect(watched.getByText("The tables were up to date already.")).toBeVisible();
});

test("a report of the connection has everything but what is secret", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "only Chromium lets a test read what was copied");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await settings(page, "Connection");
  await expect(page.locator(".tape li").first()).toBeVisible();
  await page.getByRole("button", { name: "Copy a report" }).click();
  await expect(page.getByText("The report is copied.")).toBeVisible();
  const report = await page.evaluate(() => navigator.clipboard.readText());
  expect(report).toContain("Tables: version");
  for (const secret of [SUPABASE.anon, SUPABASE.service, passcode, await first(page)])
    expect(report).not.toContain(secret);
});

test("an iPhone finds the colours for above and below the page, by day and by night", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "only a phone's browser asks for them");
  // It follows the page's own ground, and what is fixed at its end and 12 high. Anything fixed over
  // the whole page would hide both from it.
  const edges = () =>
    page.evaluate(() => {
      const fixed = [...document.querySelectorAll("body *")].filter(
        (e) => getComputedStyle(e).position === "fixed",
      );
      const color = (at: string) =>
        getComputedStyle(document.querySelector(at) as Element).backgroundColor;
      return {
        whole: fixed.filter((e) => e.clientHeight >= innerHeight).map((e) => e.className),
        foot: (document.querySelector(".foot") as HTMLElement).offsetHeight,
        same: color(".foot") === color(".bar > div"),
        ground: color("body"),
      };
    });
  const day = await edges();
  expect(day).toMatchObject({ whole: [], foot: 12, same: true });
  await page.emulateMedia({ colorScheme: "dark" });
  const night = await edges();
  expect(night).toMatchObject({ whole: [], foot: 12, same: true });
  expect(night.ground).not.toBe(day.ground);
});

test("an address of nothing says so, and leads to Browse", async ({ page }) => {
  const answer = await page.goto("/no/such/page");
  expect(answer?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Nothing washed up here" })).toBeVisible();
  await expect(page.locator(".trouble-art svg")).toBeVisible();
  await accessible(page);
  await page.getByRole("button", { name: "To Browse" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.locator(".card").first()).toBeVisible();
});

test("a page that breaks takes only itself, and can be tried again", async ({ page }) => {
  // What it draws is broken under it, as a mistake would.
  await page.evaluate(() => {
    const { shelf } = (window as unknown as { cascade: { shelf: { bytes: () => number } } })
      .cascade;
    const bytes = shelf.bytes.bind(shelf);
    let broken = true;
    shelf.bytes = () => {
      if (broken) throw new Error("A mistake.");
      return bytes();
    };
    (window as unknown as { mend: () => void }).mend = () => void (broken = false);
  });
  await page.getByRole("button", { name: "Settings" }).filter({ visible: true }).first().click();
  await expect(page.getByRole("heading", { name: "Rough water" })).toBeVisible();
  // It lies over the tab, whole.
  await rest(page);
  expect(
    await page.locator(".trouble-page").evaluate((e) => {
      const { left, top, width } = e.getBoundingClientRect();
      return [30, 90, 150].every((y) =>
        e.contains(document.elementFromPoint(left + width / 2, top + y)),
      );
    }),
  ).toBe(true);
  // The rest goes on.
  await tab(page, "Listen");
  await expect(page.locator(".episode").first()).toBeVisible();
  await tab(page, "Browse");
  await settings(page);
  await page.evaluate(() => (window as unknown as { mend: () => void }).mend());
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
});

test("more is dealt under the table when it is asked for, and nothing moves away", async ({
  page,
}) => {
  const before = (await holds(page)).table;
  await page.locator(".tab[data-on] .page").evaluate((el) => el.scrollTo(0, el.scrollHeight));
  // The server may have nothing ready just then. There is a button for that, and it is pressed.
  await expect(async () => {
    if ((await holds(page)).table.length > before.length) return;
    await page.locator(".end-more .act").click({ timeout: 2000 });
    await expect
      .poll(async () => (await holds(page)).table.length, { timeout: 4000 })
      .toBeGreaterThan(before.length);
  }).toPass({ timeout: 45_000 });
  const after = (await holds(page)).table;
  for (const title of before) expect(after).toContain(title);
});

test("the SCP library is there by kind and class, and opens what was never fetched", async ({
  page,
}) => {
  await page.getByRole("button", { name: "SCP", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Pages/ })).toContainText(/\d/);
  const plain = page.locator(".card.plain").first();
  // Under what is on the table: only what is near the window is in the page.
  await expect(async () => {
    await page.locator(".tab[data-on] .page").evaluate((el) => el.scrollBy(0, 500));
    await expect(plain).toBeVisible({ timeout: 200 });
  }).toPass();
  await plain.scrollIntoViewIfNeeded();
  const title = (await plain.locator(".card-title").innerText()).trim();
  await plain.locator(".card-open").click();
  await expect(page.getByRole("dialog", { name: title }).locator(".prose p").first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator(".tags")).toContainText("SCP page");
});

test("from SCP the other kinds are where they were, one touch away", async ({ page }) => {
  const kinds = page.getByRole("group", { name: "Show" });
  const scp = kinds.getByRole("button", { name: "SCP", exact: true });
  const at = await scp.boundingBox();
  await scp.click();
  await expect(page.getByRole("group", { name: "Class" })).toBeVisible();
  expect(await scp.boundingBox()).toEqual(at);
  await kinds.getByRole("button", { name: "Wikipedia" }).click();
  await expect(page.getByRole("group", { name: "Class" })).toHaveCount(0);
  await expect(page.locator(".tab[data-on] .card").first()).toContainText("Wikipedia");
  await scp.click();
  await kinds.getByRole("button", { name: "All" }).click();
  await expect(page.getByRole("group", { name: "Kind" })).toHaveCount(0);
});

test("sources: widths, switches, a new feed, and one that does not answer", async ({ page }) => {
  await settings(page, "Sources");
  const edge = page.getByRole("slider", { name: "Between Wikipedia and SCP" });
  await edge.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await holds(page)).settings.widths.wiki).toBe(36);
  await page.getByRole("button", { name: "Add a feed or a website" }).click();
  await page.getByLabel("Address of a feed or a website").fill("notes.example");
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await expect(page.locator(".rows li").filter({ hasText: "Field Notes" })).toBeVisible({
    timeout: 20_000,
  });
  const off = page.getByRole("switch", { name: "Unusual Wikipedia" });
  await off.click();
  await expect(off).toHaveAttribute("aria-checked", "false");

  await site("slow.example", false);
  try {
    const row = page.locator(".rows li").filter({ hasText: "Slow Signals" });
    await row.locator(".row-open").click();
    await row.getByRole("button", { name: "Check now" }).click();
    await expect(row).toContainText("Not answering", { timeout: 20_000 });
    // What cannot be undone is asked first, and nothing happens to whoever stays.
    await row.getByRole("button", { name: "Take it away" }).click();
    const asked = page.getByRole("alertdialog", { name: "Take away Slow Signals?" });
    await expect(asked).toContainText("No new stories come from it. What came stays.");
    await accessible(page);
    await asked.getByRole("button", { name: "Stay" }).click();
    await expect(asked).toHaveCount(0);
    await expect(row).toBeVisible();
  } finally {
    await site("slow.example", true);
  }
});

test("an episode: downloaded, played, its place kept, heard", async ({ page, browserName }) => {
  test.setTimeout(90_000);
  await tab(page, "Listen");
  const row = page.locator(".episode").filter({ hasText: "Three Miles" });
  await row.getByRole("button", { name: "Download Three Miles" }).click();
  // Playwright's WebKit is a private window: nothing can be kept in it, and it is told so.
  if (browserName === "webkit") {
    await expect(row).toContainText("keeps nothing here", { timeout: 45_000 });
    return;
  }
  await expect(row).toContainText(/on this (phone|computer)/i, { timeout: 45_000 });
  await row.locator(".episode-open").click();
  const player = page.getByRole("dialog", { name: "Playing Three Miles" });
  await expect(player.locator(".acts button")).not.toHaveCount(0);
  await player.getByRole("button", { name: "Play", exact: true }).click();
  const pause = player.getByRole("button", { name: "Pause", exact: true });
  if (browserName === "firefox") {
    // It has no pretended speaker: on a machine without one it says that the sound stopped.
    await expect(pause.or(player.getByText("The sound stopped."))).toBeVisible();
    await expect(player.getByText(/^Not on this (phone|computer)/)).toHaveCount(0);
    return;
  }
  await expect(pause).toBeVisible();
  await player.getByRole("button", { name: "Forward 30 seconds" }).click();
  await expect
    .poll(async () => (await holds(page)).listens.find((l) => l.number === 550)?.second ?? 0, {
      timeout: 15_000,
    })
    .toBeGreaterThan(29);
  await player.getByRole("button", { name: "Pause", exact: true }).click();
  await kick(page);
  await page.reload();
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(page.locator(".carry-card").filter({ hasText: "Three Miles" })).toBeVisible();
});

test("the passcode is changed: the one there is first, then a new one twice", async ({ page }) => {
  await settings(page, "Passcode");
  await page.getByRole("button", { name: /^Change it/ }).click();
  const dots = page.locator(".dots [data-on]");
  await expect(page.locator(".choosing[data-ready]")).toBeVisible();
  const enter = async (title: string, digits: string) => {
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(dots).toHaveCount(0);
    await page.keyboard.type(digits);
  };
  const asked: string[] = [];
  page.on("request", (r) => void (r.method() === "POST" && asked.push(r.url())));
  await enter("Your passcode now", "111111");
  await expect(page.getByText("Not that one.")).toBeVisible();
  await enter("Your passcode now", passcode);
  await enter("A new one", passcode);
  await enter("Once more", "222222");
  await expect(page.getByText("That was another one. From the start.")).toBeVisible();
  // Longer: one more digit each time, up to twelve.
  await expect(page.getByRole("heading", { name: "A new one" })).toBeVisible();
  const longer = page.getByRole("button", { name: /^Longer/ });
  for (let i = 0; i < 6; i++) await longer.click();
  await expect(page.locator(".dots i")).toHaveCount(12);
  await expect(longer).toBeDisabled();
  await enter("A new one", "123456789012");
  await enter("Once more", "123456789012");
  await expect(page.getByText("The passcode is changed.")).toBeVisible();
  expect(asked.filter((url) => url.endsWith("/auth/passcode/change"))).toHaveLength(1);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  // Back to the one of the other tests.
  await page.getByRole("button", { name: /^Change it/ }).click();
  await enter("Your passcode now", "123456789012");
  await enter("A new one", passcode);
  const changed = page.waitForResponse("**/auth/passcode/change");
  await enter("Once more", passcode);
  expect((await changed).ok()).toBe(true);
});

test("a token is shown once beside the address, and stopped only when that is sure", async ({
  page,
}) => {
  await settings(page, "API tokens");
  await page.getByLabel("What is the new one for?").fill("Morning script");
  await page.getByRole("button", { name: "Make a token" }).click();
  const made = page.getByRole("group", { name: "The new token" });
  await expect(made.locator("code").first()).toHaveText(new URL(page.url()).origin);
  const token = (await made.locator("code").nth(1).textContent()) ?? "";
  expect(token).toMatch(/^cr_[\w-]{40,}$/);
  const sync = () =>
    page.request.get("/api/v1/sync?after=0", { headers: { Authorization: `Bearer ${token}` } });
  expect((await sync()).status()).toBe(200);
  // Copied in a browser that does not let a page do so: the old way, and with that shut as well it says
  // so, and has it selected.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
    const { execCommand } = document;
    document.execCommand = (...all) => {
      return execCommand.apply(document, all) || true;
    };
  });
  await made.getByRole("button", { name: "Copy: Token" }).click();
  await expect(made.getByRole("button", { name: "Copied" })).toBeVisible();
  await page.evaluate(() => {
    document.execCommand = () => false;
  });
  await made.getByRole("button", { name: "Copy: Token" }).click();
  await expect(made.getByRole("status")).toHaveText("This browser does not let it be copied.");
  expect(await page.evaluate(() => String(getSelection()))).toBe(token);
  const row = page.locator(".row").filter({ hasText: "Morning script" });
  await expect(row).toContainText(`${token.slice(0, 7)}…`);
  await row.getByRole("button", { name: /^Stop it/ }).click();
  const asked = page.getByRole("alertdialog", { name: "Stop “Morning script”?" });
  await expect(asked).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(asked).toHaveCount(0);
  expect((await sync()).status()).toBe(200);
  await row.getByRole("button", { name: /^Stop it/ }).click();
  await asked.getByRole("button", { name: "Stop it" }).click();
  await expect(row).toHaveCount(0);
  await expect(made).toHaveCount(0);
  expect((await sync()).status()).toBe(401);
});

test("a passkey: added, opens it, and is taken away again", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "only Chromium has an invented one");
  const devtools = await context.newCDPSession(page);
  await devtools.send("WebAuthn.enable");
  await devtools.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  // A browser gives them to a name, and not to a number.
  const at = page.url().replace("127.0.0.1", "localhost");
  await page.goto(new URL("/signin", at).href);
  await expect(page.locator(".code[data-ready]")).toBeVisible();
  await expect(page.getByRole("button", { name: "Use a passkey" })).toHaveCount(0);
  await page.keyboard.type(passcode);
  await expect(page.locator(".card").first()).toBeVisible({ timeout: 30_000 });
  await settings(page, "Passcode");
  await page.getByRole("button", { name: "Add a passkey" }).click();
  const row = page.getByRole("list", { name: "Passkeys" }).locator(".row");
  await expect(row).toContainText("Added today, not used yet");

  // It opens the lock too, with no word from the server.
  await page.getByLabel("Ask for it when you come back after").selectOption("At once");
  await page.reload();
  const lock = page.getByRole("dialog", { name: "Locked" });
  await lock.getByRole("button", { name: "Use a passkey" }).click();
  await expect(lock).toHaveCount(0);

  await context.clearCookies();
  await page.goto(new URL("/signin", at).href);
  // A button to press, as on the lock: this page has none of the app's own styles.
  const other = page.getByRole("button", { name: "Use a passkey" });
  await expect(other).toHaveCSS("background-color", "rgb(251, 251, 253)");
  expect((await other.boundingBox())?.height).toBeGreaterThan(43);
  await other.click();
  await page.waitForURL(at);
  // This device has not seen the passcode, and the passkey opens its lock all the same.
  await lock.getByRole("button", { name: "Use a passkey" }).click();
  await expect(lock).toHaveCount(0);
  await settings(page, "Passcode");
  await expect(row).toContainText("used just now");
  await row.getByRole("button", { name: /^Remove/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove it" }).click();
  await expect(row).toHaveCount(0);
  await page.getByLabel("Ask for it when you come back after").selectOption("Never");
  await kick(page);
});

test("My list is taken as numbers, in their order", async ({ page }) => {
  await settings(page, "Sources");
  await page.getByLabel("Their numbers").fill("513, 550 and 99999");
  await page.getByRole("button", { name: "Put them on My list" }).click();
  await expect(page.getByText("2 on My list. Not in the archive: 99999")).toBeVisible();
  await tab(page, "Listen");
  await page
    .locator(".listen")
    .getByRole("button", { name: /^My list/ })
    .click();
  await expect(page.locator(".episode .number").first()).toHaveText("513");
});

test("two devices agree", async ({ page, browser }) => {
  const there = await (await browser.newContext()).newPage();
  await signIn(there);
  const title = await first(page);
  await expect(card(there, title)).toHaveCount(1);
  await card(page, title)
    .getByRole("button", { name: `Done with ${title}` })
    .click();
  await expect.poll(async () => (await holds(page)).waiting).toBe(0);
  await expect
    .poll(async () => {
      await kick(there);
      return card(there, title).count();
    })
    .toBe(0);
  // Where it can be seen, it happens in its place, with a light around it.
  const other = await first(there);
  await there.waitForTimeout(500);
  await page.evaluate((title) => {
    const { store, sync } = (window as unknown as { cascade: App }).cascade;
    const item = [...store.snapshot.items.values()].find((i) => i.title === title);
    void store.act({ kind: "place", item: item?.id as string, place: 0.4 });
    void sync.kick();
  }, other);
  await expect.poll(async () => (await holds(page)).waiting).toBe(0);
  await kick(there);
  await expect(card(there, other).locator(".glow")).toBeVisible();
  await expect(card(there, other).locator(".glow")).toHaveCount(0);
  await there.context().close();
});

test("signing out takes everything off the device", async ({ page }) => {
  await settings(page, "Devices");
  await expect(page.locator("div.row").filter({ hasText: "This one" })).toContainText("Here now");
  await page.getByRole("button", { name: "Sign out here" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/signin");
  expect(
    await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name)),
  ).not.toContain("cascade");
});

test("a new device shows its cards before their texts have come, and a story waits for its own", async ({
  browser,
}) => {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  let answer = false;
  await page.route(/\/api\/v1\/items\//, async (route) => {
    while (!answer) await new Promise((r) => setTimeout(r, 50));
    await route.continue().catch(() => {});
  });
  await signIn(page);
  expect((await holds(page)).texts).toBe(0);
  await card(page, await first(page))
    .locator(".card-open")
    .click();
  await expect(page.locator(".reader .bones-text").first()).toBeVisible();
  answer = true;
  await expect(page.locator(".reader .prose p").first()).toBeVisible();
  await context.close();
});
