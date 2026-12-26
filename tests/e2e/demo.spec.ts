// The demo has every screen and every movement, and needs no server behind it. The promise under
// test is absolute: nothing outside `/demo` is asked for, so that is the only path a sign-in page in
// front of the server has to let through.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { accessible, away, card, cut, expect, tab, test, search } from "./support/app.ts";

// WebKit and Chromium ask through a service worker when there is one; the demo has none.
test.use({ serviceWorkers: "block" });
let outside: string[] = [];
test.beforeEach(async ({ page }) => {
  outside = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && !/^\/demo(\/|$)/.test(url.pathname))
      outside.push(`${request.method()} ${url.host}${url.pathname}`);
  });
  page.on("websocket", (socket) => outside.push(socket.url()));
  await page.goto("/demo");
  await expect(page.getByRole("heading", { name: "Try the demo" })).toBeVisible();
  await page.getByRole("switch", { name: "Demo mode" }).click();
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(page.locator(".demo-notice")).toBeVisible();
  await expect(page).toHaveURL("/demo");
});
test.afterEach(() => expect(outside, "asked for outside /demo").toEqual([]));

const SCREENS: Record<string, (p: Page) => Promise<unknown>> = {
  Browse: () => Promise.resolve(),
  SCP: (p) => p.getByRole("button", { name: "SCP", exact: true }).click(),
  "the menu": (p) => card(p, "SCP-1772").locator(".card-open").click({ button: "right" }),
  "a page": (p) => card(p, "SCP-1772").locator(".card-open").click(),
  "a tale": (p) => card(p, "Introductory Antimemetics").locator(".card-open").click(),
  Listen: (p) => tab(p, "Listen"),
  Saved: (p) => tab(p, "Saved"),
  Search: async (p) => {
    await search(p, "antimem");
  },
  Sources: (p) =>
    p
      .getByRole("button", { name: /^Sources/ })
      .filter({ visible: true })
      .first()
      .click(),
  "the player": async (p) => {
    await tab(p, "Listen");
    await p.locator(".episode-open").first().click();
  },
};
for (const theme of ["day", "night"] as const)
  test(`anyone can use every screen, by ${theme}`, async ({ page }) => {
    test.setTimeout(150_000);
    for (const [name, go] of Object.entries(SCREENS)) {
      await page.emulateMedia({
        colorScheme: theme === "day" ? "light" : "dark",
        reducedMotion: "reduce",
      });
      await page.goto("/demo");
      await expect(page.locator(".card").first()).toBeVisible();
      await go(page);
      await page.waitForTimeout(700);
      const { violations } = await new AxeBuilder({ page })
        .disableRules(["region", "landmark-one-main", "page-has-heading-one"])
        .analyze();
      expect(
        violations.map(
          (v) =>
            `${name}: ${v.id}: ${v.nodes
              .slice(0, 3)
              .map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`)
              .join(" | ")}`,
        ),
      ).toEqual([]);
    }
  });

test("its own notice, guide and list can be used by anyone", async ({ page }) => {
  await accessible(page);
  await page.getByRole("button", { name: "Every screen" }).click();
  await expect(page.getByRole("button", { name: "Just the app" })).toBeVisible();
  await accessible(page);
});

test("the guide is put aside, and the app is as it is without the demo", async ({ page }) => {
  const top = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--top"));
  const with_ = await top();
  await page.getByRole("button", { name: "Put this aside" }).click();
  await expect(page.locator(".demo-notice, .demo-guide")).toHaveCount(0);
  if ((page.viewportSize()?.width ?? 0) < 900) expect(await top()).not.toBe(with_);
  await page.getByRole("button", { name: "Demo", exact: true }).click();
  await expect(page.locator(".demo-notice")).toBeVisible();
});

test("nothing is kept: loaded again, it starts over", async ({ page }) => {
  await away(page, "Blood Falls");
  await expect(card(page, "Blood Falls")).toHaveCount(0);
  await page.reload();
  await expect(card(page, "Blood Falls")).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  expect(
    await page.evaluate(async () => (await indexedDB.databases?.())?.map((d) => d.name) ?? []),
  ).toEqual([]);
});

// Four parts, so that one that fails says where. One browser: what differs between them is tested
// above, on the screens themselves.
for (const part of [0, 1, 2, 3])
  test(`every scene plays to its end (${part + 1} of 4)`, async ({ page }, info) => {
    test.skip(info.project.name !== "chromium-iphone", "played once");
    test.setTimeout(400_000);
    await page.getByRole("button", { name: "Every screen" }).click();
    const scenes = page.locator(".demo-list section button");
    await expect(scenes.first()).toBeVisible();
    const names = await scenes.locator("strong").allTextContents();
    expect(names.length).toBeGreaterThan(100);
    const size = Math.ceil(names.length / 4);
    for (let i = part * size; i < Math.min(names.length, (part + 1) * size); i++) {
      if (!(await scenes.count())) await page.getByRole("button", { name: "Every screen" }).click();
      await scenes.nth(i).evaluate((el) => (el as HTMLElement).click());
      await expect(page.locator(".demo-notice")).toContainText(names[i] as string);
      await expect(page.locator("html"), names[i]).toHaveAttribute("data-scene", "over", {
        timeout: 20_000,
      });
      await expect.poll(() => cut(page), { message: names[i] }).toEqual([]);
    }
  });

test("everything plays by itself, until somebody touches the app", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  const notice = page.locator(".demo-notice");
  await page.getByRole("button", { name: "Every screen" }).click();
  await page
    .locator(".demo-list")
    .getByRole("button", { name: /Play everything/ })
    .click();
  await expect(notice).toContainText("The first time on a device");
  // By day, whatever the phone says: the nights come at the end, and by themselves.
  await expect(page.locator("html")).toHaveAttribute("data-theme", "day");
  // Nothing lies over the app meanwhile, and nobody is needed for the next one.
  await expect(page.locator(".demo-guide")).toHaveCount(0);
  await expect(notice).toContainText("Setup: hello", { timeout: 20_000 });

  // A touch, and it is whoever touched it who goes on.
  await page.mouse.click(30, 200);
  await expect(page.locator(".demo-guide")).toBeVisible();
  await page.waitForTimeout(5000);
  await expect(notice).toContainText("Setup: hello");

  // From there on again; over what is known; and stopped with its button.
  await page.getByRole("button", { name: "Play on from here" }).click();
  await notice.getByRole("button", { name: "The next one" }).click();
  await expect(notice).toContainText("Setup: the server does not answer");
  await notice.getByRole("button", { name: "Stop here" }).click();
  await expect(page.locator(".demo-guide")).toBeVisible();
  // Chosen by hand it has the phone's own colours again.
  await page.getByRole("button", { name: "The next one" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /./);
});

test("the show goes down a long page, and ends with the app", async ({ page }) => {
  await page.getByRole("button", { name: "Every screen" }).click();
  await page
    .locator(".demo-list section button")
    .filter({ hasText: /^Night: Sources/ })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  await page.getByRole("button", { name: "Play on from here" }).click();
  const seen = page.locator(".panel .page");
  await expect.poll(() => seen.evaluate((el) => el.scrollTop)).toBeGreaterThan(300);
  // On to the last one, and past it.
  const next = page
    .locator(".demo-notice[data-show]")
    .getByRole("button", { name: "The next one" });
  while (!(await page.locator(".demo-notice", { hasText: "Night: filling" }).count()))
    await next.click();
  await expect(page.locator(".demo-notice")).toContainText("Sample things", { timeout: 30_000 });
  await expect(page.locator(".card").first()).toBeVisible();
});

test("a download is removed where it is, and asked about first", async ({ page }) => {
  await tab(page, "Listen");
  const row = page.locator(".episode").filter({ hasText: "Three Miles" });
  await row.getByRole("button", { name: "Remove the download of Three Miles" }).click();
  await row.getByRole("button", { name: "Keep" }).click();
  await expect(row.getByRole("button", { name: "Play Three Miles" })).toBeVisible();
  await row.getByRole("button", { name: "Remove the download of Three Miles" }).click();
  await row.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(row.getByRole("button", { name: "Download Three Miles" })).toBeVisible();
  await expect(row).toContainText(/Not on this (phone|computer)/);
});

test("the player unfolds from what is playing, and choosing from the menu folds it", async ({
  page,
}) => {
  const wide = (page.viewportSize()?.width ?? 0) >= 900;
  await tab(page, "Listen");
  await page
    .locator(wide ? ".desk-name" : ".mini > button")
    .first()
    .click();
  const player = page.getByRole("dialog", { name: /^Playing/ });
  await expect(player.getByText("About it")).toBeVisible();
  // What was only there for the movement is gone.
  await expect(page.locator(".player-lift, .player-cover")).toHaveCount(0);
  await expect(player.locator("h1")).toBeVisible();
  await player.getByRole("button", { name: "Put on" }).click();
  await expect(player.getByText(/^Number 8 of 8/)).toBeVisible();
  await player.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(player.getByText(/^Not on this/)).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  if (wide) {
    await page.locator(".side").getByRole("button", { name: "Browse" }).click();
    await expect(player).toHaveCount(0);
    await expect(card(page, "The Emu War")).toBeVisible();
    // From what is open to Search: one touch, and Back leads to the tab.
    await card(page, "The Emu War").locator(".card-open").click();
    await page.locator(".side").getByRole("button", { name: "Search" }).click();
    await expect(page.locator(".reader")).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "Search" })).toBeVisible();
    // While something is leaving by Back, a touch on the menu does not leave the app as well.
    await page.locator(".panel .field").waitFor();
    await page.goBack();
    await card(page, "The Emu War").locator(".card-open").click();
    await expect(page.locator(".reader-copy")).toHaveCount(0);
    await page.goBack({ waitUntil: "commit" });
    await page.locator(".side").getByRole("button", { name: "Saved" }).click();
    await expect(page.locator(".reader")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Saved", exact: true })).toBeVisible();
  } else {
    await player.getByRole("button", { name: "Fold it down" }).click();
    await expect(player).toHaveCount(0);
  }
});

test("on a computer, the text has the whole sheet once the picture has gone by", async ({
  page,
}) => {
  test.skip((page.viewportSize()?.width ?? 0) < 900, "a phone has it so by itself");
  await card(page, "Blood Falls").locator(".card-open").click();
  const [picture, text] = [page.locator(".reader-picture"), page.locator(".reader-page")];
  // Until it is all there: it grows out of its card.
  await expect
    .poll(async () => (await picture.boundingBox())!.width - (await text.boundingBox())!.width)
    .toBe(0);
  await expect.poll(async () => (await picture.boundingBox())!.width).toBeGreaterThan(900);
  await expect(page.locator(".reader-copy")).toHaveCount(0);
  const [a, b] = [(await picture.boundingBox())!, (await text.boundingBox())!];
  expect(a.y).toBeLessThan(b.y);
  await page.locator(".reader-scroll").evaluate((el) => el.scrollTo(0, 1e5));
  expect((await picture.boundingBox())!.y).toBeLessThan(a.y);
});

test("Search and Sources are pages: a phone has the way back, a computer its menu", async ({
  page,
}) => {
  const wide = (page.viewportSize()?.width ?? 0) >= 900;
  await page
    .getByRole("button", { name: /^Search/ })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(wide ? 0 : 1);
  await expect(page.getByRole("button", { name: "Close", exact: true })).toHaveCount(0);
});

test("back closes one thing at a time", async ({ page }) => {
  await search(page, "antimem");
  await page.locator(".row-open").first().click();
  await expect(page.locator(".reader")).toBeVisible();
  await page.goBack();
  await expect(page.locator(".reader")).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Search" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Search" })).toHaveCount(0);
  await expect(page).toHaveURL("/demo");
});

test("the keyboard does everything a finger does", async ({ page, isMobile }) => {
  test.skip(isMobile, "there is none");
  await card(page, "The Emu War").locator(".card-open").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "The Emu War" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".reader")).toHaveCount(0);
  await card(page, "The Emu War").getByRole("button", { name: "Remove The Emu War" }).focus();
  await page.keyboard.press("Enter");
  await expect(card(page, "The Emu War")).toHaveCount(0);
});

test("changing one's mind halfway turns the movement round", async ({ page }) => {
  await page.evaluate(() => {
    (document.querySelector(".card-open") as HTMLElement).click();
    setTimeout(() => history.back(), 120);
  });
  await expect(page.locator(".reader")).toHaveCount(0);
  await expect(page.locator(".stage")).not.toHaveAttribute("inert");
  expect(await page.locator(".stage").evaluate((el) => getComputedStyle(el).transform)).toMatch(
    /none|matrix\(1, 0, 0, 1, 0, 0\)/,
  );
});

test("text size, speed and night are changed and shown at once", async ({ page }) => {
  await card(page, "Blood Falls").locator(".card-open").click();
  await page.getByRole("button", { name: "Text size" }).click();
  await page.getByRole("button", { name: "Larger" }).click();
  await expect(page.locator(".prose")).toHaveCSS("font-size", /2[14]px/);
  await page.goBack();
  await page
    .getByRole("button", { name: /^Sources/ })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Night" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
});
