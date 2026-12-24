// The demo has every screen and every movement, and needs no server behind it.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { card, expect, tab, test } from "./support/app.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/demo");
  await expect(page.locator(".card").first()).toBeVisible();
});

const SCREENS: Record<string, (p: Page) => Promise<unknown>> = {
  Browse: () => Promise.resolve(),
  SCP: (p) => p.getByRole("button", { name: "SCP", exact: true }).click(),
  "the menu": (p) => card(p, "SCP-1772").locator(".card-open").click({ button: "right" }),
  "a page": (p) => card(p, "SCP-1772").locator(".card-open").click(),
  "a tale": (p) => card(p, "Introductory Antimemetics").locator(".card-open").click(),
  Listen: (p) => tab(p, "Listen"),
  Saved: (p) => tab(p, "Saved"),
  Search: async (p) => {
    await p.keyboard.press("/");
    await p.getByRole("searchbox", { name: "Search everything" }).fill("antimem");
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

test("back closes one thing at a time", async ({ page }) => {
  await page.keyboard.press("/");
  await page.getByRole("searchbox", { name: "Search everything" }).fill("antimem");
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
  await expect(page.locator(".prose")).toHaveCSS("font-size", /2[12]px/);
  await page.goBack();
  await page
    .getByRole("button", { name: /^Sources/ })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Night" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
});
