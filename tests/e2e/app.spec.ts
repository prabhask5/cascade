import type { Item } from "@cascade/shared/api";
import type { Page } from "@playwright/test";
import {
  card,
  expect,
  holds,
  kick,
  passcode,
  rest,
  setUp,
  signIn,
  site,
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
  await page
    .getByRole("button", { name: /^Sources/ })
    .first()
    .click();
  await page.getByRole("button", { name: /What goes over it/ }).click();
  const watched = page.getByRole("dialog", { name: "Connection" });
  await expect(watched.locator(".strait strong").nth(1)).toHaveText(/^\d+\sms$/);
  await expect(watched.locator(".tiles")).toContainText("Reachable");
  await expect(watched.locator(".tiles")).toContainText(/\d in step/);
  await expect(watched.locator(".tiles")).toContainText("Clocks agree");
  await expect(watched.locator(".log li").first()).toBeVisible();
  // What is done on this device goes over. Where changes are told live, it is told back.
  const live = (await watched.locator(".tiles").innerText()).includes("Connected");
  const save = () =>
    page.evaluate(() => {
      const { store, sync } = (window as unknown as { cascade: App }).cascade;
      const item = [...store.snapshot.items.values()].find((i) => i.state === "table");
      void store.act({ kind: "keep", item: item?.id as string, kept: true });
      void sync.kick();
    });
  await save();
  await expect(watched.locator(".log")).toContainText("1 thing you did");
  // Realtime looks for new tables once a minute: on a Supabase that is as new as this one it says
  // that it listens, and tells nothing yet. A device pulls twice a minute, whatever it is told.
  if (live)
    await expect(async () => {
      const told = watched.locator(".log").getByText("A story was saved");
      if (await told.count()) return;
      await save();
      await expect(told.first()).toBeVisible({ timeout: 4000 });
    }).toPass({ timeout: 80_000 });
  await watched
    .getByRole("button", { name: "The server to Supabase" })
    .or(watched.getByRole("button", { name: "To Supabase" }))
    .first()
    .click();
  await expect(watched.locator(".bars")).toHaveAttribute("aria-label", /The last [1-9]/);
  await watched.getByRole("button", { name: "Test the connection" }).click();
  await expect(watched.locator(".lines li").first()).toBeVisible({ timeout: 20_000 });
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
  await page
    .getByRole("button", { name: /^Sources/ })
    .first()
    .click();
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

test("the passcode is changed from a keyboard, and a field keeps what is typed in it", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: /^Sources/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Change the passcode" }).click();
  const dots = page.locator(".dots [data-on]");
  await expect(page.locator(".passcode[data-ready]")).toBeVisible();
  // A number typed in another field is not a passcode.
  await page.getByLabel("Episode numbers").pressSequentially("550");
  await expect(dots).toHaveCount(0);
  await page.getByLabel("Episode numbers").blur();
  const enter = async (asks: string, passcode: string) => {
    await expect(page.locator(".passcode-says")).toContainText(asks);
    await page.keyboard.type(passcode);
    await expect(dots).toHaveCount(passcode.length);
    await page.keyboard.press("Enter");
  };
  // A wrong one is asked for again, and counts once: twice, and the fifth would come too soon.
  let tries = 0;
  page.on("request", (r) => void (r.url().endsWith("/auth/passcode/change") && tries++));
  await enter("Your passcode now", "111111");
  await enter("The new one, 6", passcode);
  await enter("The new one again", passcode);
  await enter("That passcode didn’t work", passcode);
  expect(tries).toBe(1);
  await enter("The new one, 6", passcode);
  await enter("The new one again", "222222");
  await enter("Those didn’t match", passcode);
  await enter("The new one again", passcode);
  await expect(page.getByText("The passcode is changed.")).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
});

test("My list is taken as numbers, in their order", async ({ page }) => {
  await page
    .getByRole("button", { name: /^Sources/ })
    .first()
    .click();
  await page.getByLabel("Episode numbers").fill("513, 550 and 99999");
  await page
    .locator("form")
    .filter({ has: page.getByLabel("Episode numbers") })
    .getByRole("button", { name: "Add" })
    .click();
  await expect(page.getByText("2 on My list. Not in the archive: 99999")).toBeVisible();
  // Back, as a browser does it: on a computer the page has no button for it.
  await page.goBack();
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
  await there.context().close();
});

test("signing out takes everything off the device", async ({ page }) => {
  await page
    .getByRole("button", { name: /^Sources/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Sign out", exact: true }).last().click();
  await page.getByRole("button", { name: /Sign out\? What is kept here goes/ }).click();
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
