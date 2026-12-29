// The demo is the whole app on invented things, and needs no server behind it. The promise under test is
// absolute: nothing outside `/demo` is asked for, so that is the only path a sign-in page in front of the
// server has to let through. Its journeys are tested beside this (journeys.spec.ts, shown.spec.ts).
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { accessible, away, card, expect, search, settings, tab, test } from "./support/app.ts";

// What a page asks for through its service worker is not seen here; that one is tested at the end.
test.use({ serviceWorkers: "block" });
const sign = (page: Page) => page.getByRole("region", { name: "The demo" });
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
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(sign(page)).toBeVisible();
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
  Settings: (p) => settings(p),
  Sources: (p) => settings(p, "Sources"),
  Passcode: (p) => settings(p, "Passcode"),
  Connection: (p) => settings(p, "Connection"),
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

test("its sign and its list can be used by anyone, and the sign covers nothing", async ({
  page,
}) => {
  await accessible(page);
  // Whatever page is under it: what can be pressed there is free.
  const back = (go: () => Promise<unknown>) => async () => {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    await go();
  };
  for (const go of [
    () => Promise.resolve(),
    () => tab(page, "Saved"),
    () => tab(page, "Listen"),
    () => tab(page, "Browse"),
    () => settings(page),
    () => page.getByRole("button", { name: /^Passcode/ }).click(),
    back(() => page.keyboard.press("Escape")),
    () => card(page, "SCP-1772").locator(".card-open").click(),
    back(() => search(page, "antimem")),
    back(async () => {
      await tab(page, "Listen");
      await page.locator(".episode-open").first().click();
    }),
  ]) {
    await go();
    await page.waitForTimeout(900);
    const under = await sign(page).evaluate((el) => {
      const a = el.getBoundingClientRect();
      return [...document.querySelectorAll(".demo-stage :is(button, a, input)")]
        .filter((each) => {
          const b = each.getBoundingClientRect();
          return (
            b.width > 0 &&
            !each.closest("[inert]") &&
            each.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
            b.left < a.right &&
            b.right > a.left &&
            b.top < a.bottom &&
            b.bottom > a.top
          );
        })
        .map((each) => each.getAttribute("aria-label") ?? each.textContent);
    });
    expect(under).toEqual([]);
  }
  await page.getByRole("button", { name: "Journeys" }).click();
  await expect(page.getByRole("button", { name: "Play all" })).toBeVisible();
  await accessible(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Play all" })).toHaveCount(0);
});

test("every page of it is this one, and where a code is asked for the sign has it", async ({
  page,
}) => {
  await page.goto("/demo/signin");
  await expect(page.locator(".code[data-ready]")).toBeVisible();
  await expect(sign(page)).toContainText("Code: 123456");
  await page.keyboard.type("123456");
  await expect(page.locator(".card").first()).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL("/demo");
  await expect(sign(page)).toContainText("Demo");
});

test("setting it up ends in a new Cascade", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/demo/setup");
  // It takes what is typed: nothing of it goes anywhere.
  await page.getByLabel("Supabase address").fill("https://supabase.example.com");
  await page.getByLabel("Anon key").fill("eyJ.anon");
  await page.getByLabel("Service role key").fill("eyJ.service");
  await page.getByRole("button", { name: "Connect" }).click();
  for (const title of ["Choose a passcode", "Once more"]) {
    await expect(page.getByRole("heading", { name: title })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".choosing[data-ready]")).toBeVisible();
    await page.waitForTimeout(500);
    await page.keyboard.type("271828");
  }
  await page.getByRole("button", { name: "Not now" }).click();
  await page.getByRole("button", { name: "Fill my table" }).click();
  await expect(page.locator(".card").first()).toBeVisible({ timeout: 40_000 });
  await expect(page).toHaveURL("/demo");
});

test("an episode that is not here plays as soon as some of it is", async ({ page }) => {
  await tab(page, "Listen");
  await page
    .locator(".episode")
    .filter({ hasText: "The Giant Pool of Money" })
    .locator(".episode-open")
    .click();
  const player = page.getByRole("dialog", { name: /^Playing/ });
  await player.getByRole("button", { name: "Play", exact: true }).last().click();
  await expect(page.locator(".message")).toContainText("It plays as soon as it comes.");
  await expect(player.getByRole("button", { name: "Pause", exact: true })).toBeVisible({
    timeout: 20_000,
  });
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

test("Search is a page: a phone has the way back, a computer its menu", async ({ page }) => {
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

test("a notice does not lie over the small player", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 900, "a computer has its bar elsewhere");
  await tab(page, "Listen");
  await page.evaluate(() =>
    (window as unknown as { cascade: { say: (text: string) => void } }).cascade.say("Kept"),
  );
  const [toast, mini] = [page.locator(".message"), page.locator(".mini")];
  await expect
    .poll(async () => {
      const [a, b] = [(await toast.boundingBox())!, (await mini.boundingBox())!];
      return a.y + a.height <= b.y;
    })
    .toBe(true);
});

test("a page comes up as a sheet with a cut edge, and nothing of it is left at the top", async ({
  page,
  isMobile,
}) => {
  await page.getByRole("button", { name: "Search", exact: true }).first().click();
  const sheet = page.getByRole("dialog", { name: "Search" });
  const edge = sheet.locator("> .edge");
  if (!isMobile) return expect(edge).toBeHidden();
  // Asked until it has come to rest: on a slow machine the last points take a while.
  const end = async () => {
    const box = await edge.boundingBox();
    return box ? box.y + box.height : Infinity;
  };
  await expect.poll(end).toBeLessThanOrEqual(1.5);
  // The page covers what the edge's shadow would leave on it.
  const over = await sheet
    .locator("> .page")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(over).not.toBe("rgba(0, 0, 0, 0)");
});

test("what does not arrive is asked for again, and the app goes on meanwhile", async ({
  browser,
  page,
}) => {
  // The same demo in a window that nothing was fetched for yet, on a line that drops things.
  const fresh = await browser.newContext({
    storageState: await page.context().storageState(),
    serviceWorkers: "block",
  });
  const poor = await fresh.newPage();
  const asked = new Map<string, number>();
  let first = "";
  await poor.route(/\/_next\/static\/chunks\/.*\.js|\/art\//, (route) => {
    const url = route.request().url();
    const n = (asked.get(url) ?? 0) + 1;
    asked.set(url, n);
    if (first.includes(url.split("/").pop() as string)) return route.continue();
    return n <= (url.includes("/art/") ? 1 : 5) ? route.abort() : route.continue();
  });
  await poor.route("**/demo", async (route) => {
    const answer = await route.fetch();
    first = await answer.text();
    await route.fulfill({ response: answer, body: first });
  });
  await poor.goto("/demo");
  const card = poor.locator(".card").first();
  await expect(card).toBeVisible();
  await poor.getByRole("button", { name: "Search", exact: true }).first().click();
  await expect(poor.getByRole("dialog", { name: "Search" })).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() => card.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth), {
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
  expect([...asked.values()].some((n) => n > 5)).toBe(true);
  await fresh.close();
});

test("the next part of a tale opens where this one was, over the whole page", async ({ page }) => {
  await card(page, "Introductory Antimemetics").locator(".card-open").click();
  const reader = page.locator(".reader");
  await expect(reader.locator(".another")).toBeVisible();
  await page.waitForTimeout(900);
  const whole = await reader.boundingBox();
  await reader.locator(".another").click();
  await expect(reader.locator("h1")).toHaveText(/^Unforgettable/);
  await expect.poll(() => reader.boundingBox()).toEqual(whole);
  await expect(reader.locator(".prose p").first()).toBeVisible({ timeout: 15_000 });
  await page.goBack();
  await expect(reader).toHaveCount(0);
});

test("a menu over the player reaches the end of the page", async ({ page, isMobile }) => {
  test.skip(!isMobile, "On a computer it stands by itself");
  await tab(page, "Listen");
  await page.locator(".episode-open").first().click();
  await page
    .locator(".player")
    .getByRole("button", { name: /stop|sleep/i })
    .click();
  await page.waitForTimeout(700);
  // Safari takes the colour of the strip under the page from what is there.
  const last = await page.evaluate(() => {
    const at = [...document.querySelectorAll(".foot")].filter((el) => el.checkVisibility());
    return at.map((el) => el.closest(".over") !== null);
  });
  expect(last).toEqual([true]);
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

test("text size and night are changed and shown at once", async ({ page }) => {
  await card(page, "Blood Falls").locator(".card-open").click();
  await page.getByRole("button", { name: "Text size" }).click();
  await page.getByRole("button", { name: "Larger" }).click();
  await expect(page.locator(".prose")).toHaveCSS("font-size", /2[14]px/);
  await page.goBack();
  await expect(page.locator(".reader")).toHaveCount(0);
  await settings(page);
  await page.getByRole("switch", { name: "Night" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
});

test.describe("With no signal", () => {
  test.use({ serviceWorkers: "allow" });
  test("the demo opens from its own worker, which leaves the app's alone", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName === "webkit", "Playwright's WebKit loads nothing offline");
    const worker = () =>
      page.evaluate(async () => {
        const at = await navigator.serviceWorker.getRegistration("/demo");
        return at?.active?.state === "activated" && new URL(at.scope).pathname;
      });
    await expect.poll(worker, { timeout: 30_000 }).toBe("/demo");
    // A page of the app has nothing to do with it.
    expect(
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
    ).toBe(1);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator(".card").first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Journeys" }).click();
    await page.locator(".demo-list ol button").first().click();
    await expect(page.getByRole("region", { name: "The journey" })).toContainText(
      "Cascade keeps everything",
      { timeout: 30_000 },
    );
    await context.setOffline(false);
  });
});
