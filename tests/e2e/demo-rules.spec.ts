// What the demo may never do (ARCHITECTURE.md, "What the demo may not do"): it is the live app to the
// last pixel, all it has of its own floats and goes into one dot at the edge, and it stays in the light
// that whoever looks at it has.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { card, expect, search, settings, tab, test } from "./support/app.ts";

test.use({ serviceWorkers: "block" });
const sign = (page: Page) => page.getByRole("region", { name: "The demo" });
const bar = (page: Page) => page.getByRole("region", { name: "The journey" });
const dot = (page: Page) => page.locator(".demo-dot");
const isWide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 900;
/** An iPhone 18 Pro, in Safari. */
const PHONE = { width: 402, height: 812 };
test.beforeEach(async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize(PHONE);
});
/** As wide as the side of a page, and never more than 24. */
const RIM = { phone: 16, computer: 24 };
const rim = (page: Page) => RIM[isWide(page) ? "computer" : "phone"];

const ready = async (page: Page, at = "/demo") => {
  await page.goto(at);
  await expect(
    page.locator(".app .card, .code[data-ready], .setup h1").filter({ visible: true }).first(),
  ).toBeVisible();
};
const player = async (p: Page) => {
  await tab(p, "Listen");
  await p.locator(".episode-open").first().click();
};
const inSettings = [
  "Sources",
  "On this",
  "Looks",
  "Passcode",
  "Devices",
  "API tokens",
  "Connection",
  "Bring in",
  "About",
];
/** Every page there is, by how it is come to. */
const PAGES: Record<string, { at?: string; go?: (p: Page) => Promise<unknown> }> = {
  Browse: {},
  SCP: { go: (p) => p.getByRole("button", { name: "SCP", exact: true }).click() },
  "the menu": { go: (p) => card(p, "SCP-1772").locator(".card-open").click({ button: "right" }) },
  "a story": { go: (p) => card(p, "Blood Falls").locator(".card-open").click() },
  "an SCP page": { go: (p) => card(p, "SCP-1772").locator(".card-open").click() },
  "a tale": { go: (p) => card(p, "Introductory Antimemetics").locator(".card-open").click() },
  Listen: { go: (p) => tab(p, "Listen") },
  "the player": { go: player },
  Saved: { go: (p) => tab(p, "Saved") },
  Search: { go: (p) => search(p, "antimem") },
  Settings: { go: (p) => settings(p) },
  ...Object.fromEntries(
    inSettings.map((name) => [
      name,
      {
        go: async (p: Page) => {
          await settings(p);
          await p.locator(".panel .row").filter({ hasText: name }).first().click();
        },
      },
    ]),
  ),
  "another passcode": {
    go: async (p) => {
      await settings(p, "Passcode");
      await p
        .locator(".panel .row")
        .filter({ hasText: /^Change it/ })
        .click();
    },
  },
  "a question": {
    go: async (p) => {
      await settings(p, "Devices");
      await p.getByRole("button", { name: "Sign out everywhere" }).click();
    },
  },
  "signing in": { at: "/demo/signin" },
  "setting it up": { at: "/demo/setup" },
};
/** Goes there and lets it come to rest. */
async function goTo(page: Page, name: string): Promise<void> {
  const { at, go } = PAGES[name] as (typeof PAGES)[string];
  await ready(page, at);
  await go?.(page);
  // (The other tabs are made a while after the first one.)
  if (await page.locator(".app").count()) await expect(page.locator(".tab")).toHaveCount(3);
  await page.waitForTimeout(700);
}
/** As it is from the Home Screen, with a clock over it. No browser can be told so from outside: the page
 *  is, and its styles for it are switched on as they come. */
async function fromHomeScreen(page: Page, clock = 62): Promise<void> {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const HOME = /\(display-mode:\s*standalone\)/;
    const asked = window.matchMedia.bind(window);
    window.matchMedia = (query) => asked(HOME.test(query) ? "all" : query);
    Object.defineProperty(navigator, "standalone", { value: true });
    const put = () => {
      for (const sheet of document.styleSheets)
        for (const rule of sheet.cssRules)
          if (rule instanceof CSSMediaRule && HOME.test(rule.media.mediaText))
            rule.media.mediaText = "all";
    };
    new MutationObserver(put).observe(document, { childList: true, subtree: true });
    addEventListener("load", put, true);
  });
  await page.setViewportSize({ width: 402, height: 874 });
  await insets(page, clock, 34);
}
/** What the phone takes at each end. */
const insets = (page: Page, top: number, bottom: number) =>
  page.addInitScript(
    ([top, bottom]) =>
      addEventListener("DOMContentLoaded", () => {
        const { style } = document.documentElement;
        style.setProperty("--inset-top", `${top}px`);
        style.setProperty("--inset-bottom", `${bottom}px`);
      }),
    [top, bottom] as const,
  );

// ── 1: it is the live app ──────────────────────────────────────────────────
/** Where everything of the app is, how large, in which letters, and what it says. */
const places = (page: Page) =>
  page.evaluate(() => {
    // A colour on its way is another one a moment later.
    for (const each of document.getAnimations()) if (each instanceof CSSTransition) each.finish();
    return [...document.querySelectorAll(".app, .app *, .setup, .setup *, .code, .code *")]
      .filter((el) => !el.closest(".demo-sign, .demo-list, .demo-dot"))
      .map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        const { fontSize, padding, margin, color, backgroundColor } = getComputedStyle(el);
        const text = [...el.childNodes].map((n) => (n instanceof Text ? n.data : "")).join("");
        return [
          `${el.tagName}.${el.getAttribute("class") ?? ""}`,
          [x, y, width, height].map((n) => n.toFixed(1)).join(" "),
          fontSize,
          padding,
          margin,
          color,
          backgroundColor,
          text,
        ].join(" | ");
      });
  });
/** Takes away whatever is there because it is the demo: elements, attributes and styles. */
const undemo = (page: Page) =>
  page.evaluate(() => {
    for (const el of document.querySelectorAll(
      ".demo-sign, .demo-dot, .demo-list, .demo-bar, .demo-hand, .demo-pane, .demo-card",
    ))
      el.remove();
    for (const el of document.querySelectorAll("*"))
      for (const { name } of [...el.attributes])
        if (name.startsWith("data-demo")) el.removeAttribute(name);
    for (const sheet of document.styleSheets)
      for (let i = sheet.cssRules.length - 1; i >= 0; i--)
        if ((sheet.cssRules[i] as CSSStyleRule).selectorText?.includes("demo")) sheet.deleteRule(i);
  });
for (const how of ["in a browser", "from the Home Screen"] as const)
  test(`every page is where it is without the demo, ${how}`, async ({ page, isMobile }) => {
    test.skip(how !== "in a browser" && !isMobile, "a phone's");
    test.setTimeout(240_000);
    if (how === "in a browser") await page.emulateMedia({ reducedMotion: "reduce" });
    else await fromHomeScreen(page);
    for (const name of Object.keys(PAGES)) {
      await goTo(page, name);
      const was = await places(page);
      expect(was.length, name).toBeGreaterThan(20);
      await undemo(page);
      expect(await places(page), name).toEqual(was);
    }
  });

test("the app has no style and no condition for the demo", () => {
  const web = path.join(import.meta.dirname, "../../apps/web");
  const files = (["app", "components", "lib/client"] as const)
    .flatMap((at) =>
      readdirSync(path.join(web, at), { recursive: true, encoding: "utf8" }).map((name) =>
        path.join(at, name),
      ),
    )
    .filter((name) => /\.(css|tsx?)$/.test(name) && !name.includes("demo/"));
  expect(files.length).toBeGreaterThan(40);
  const code = (name: string) =>
    readFileSync(path.join(web, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const styles = files.filter((name) => name.endsWith(".css"));
  // (Letters and pictures of every page are served under /demo.)
  expect(styles.filter((name) => /demo/.test(code(name).replace(/url\([^)]*\)/g, "")))).toEqual([]);
  const parts = files.filter((name) => name.startsWith("components") && name.endsWith(".tsx"));
  expect(parts.filter((name) => /\bisDemo\b|\.demo\b/.test(code(name)))).toEqual([]);
  // What the demo has of its own is about nothing but itself.
  const own = code("components/demo/demo.css")
    .replace(/@media[^{]*\{/g, "")
    .replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  const selectors = [...own.matchAll(/([^{}]+)\{/g)].flatMap((each) =>
    (each[1] as string).split(/,(?![^(]*\))/).map((one) => one.trim()),
  );
  expect(selectors.length).toBeGreaterThan(30);
  expect(selectors.filter((each) => !each.startsWith(".demo-"))).toEqual([]);
  expect(selectors.filter((each) => /demo-(stage|root)/.test(each))).toEqual([]);
});

test("Settings has the way into the demo as the live app has it, and it opens the sign", async ({
  page,
}) => {
  await ready(page);
  await settings(page);
  const row = page.locator(".panel .row").filter({ hasText: "Demo mode" });
  await expect(row).toContainText("Invented things, to show somebody.");
  await expect(dot(page)).toBeVisible();
  await expect(sign(page)).toHaveCount(0);
  await row.getByRole("button", { name: "Open the demo" }).click();
  await expect(sign(page)).toBeVisible();
  await expect(page).toHaveURL("/demo");
  await expect(row).toBeVisible();
});

// ── 2: one dot ─────────────────────────────────────────────────────────────
/** What can be read or pressed where the dot is. */
const under = (page: Page) =>
  page.evaluate(() => {
    const at = (document.querySelector(".demo-dot") as Element).getBoundingClientRect();
    const own = (el: Element) => el.closest(".demo-dot, .demo-sign") !== null;
    const top = (x: number, y: number) =>
      document.elementsFromPoint(x, y).find((el) => !own(el)) ?? document.body;
    const found = new Set<string>();
    for (let x = at.left + 1; x < at.right; x += 3)
      for (let y = at.top + 1; y < at.bottom; y += 6) {
        const pressed = top(x, y).closest("button, a, input, textarea, select, [role=slider]");
        if (pressed) found.add(`${pressed.className}: ${pressed.textContent.slice(0, 30)}`);
      }
    const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (all.nextNode()) {
      const text = all.currentNode as Text;
      const el = text.parentElement as Element;
      if (!text.data.trim() || own(el)) continue;
      range.selectNodeContents(text);
      for (const box of range.getClientRects()) {
        const [l, r] = [Math.max(box.left, at.left), Math.min(box.right, at.right)];
        const [t, b] = [Math.max(box.top, at.top), Math.min(box.bottom, at.bottom)];
        if (r - l < 0.5 || b - t < 0.5) continue;
        const seen = top((l + r) / 2, (t + b) / 2);
        if (el.contains(seen) || seen.contains(el)) found.add(`"${text.data.slice(0, 40)}"`);
      }
    }
    return [...found];
  });
test("nothing to read or to press is under the dot, on any page, wherever it is scrolled", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page);
  await page.keyboard.press("Escape");
  await expect(dot(page)).toBeVisible();
  for (const name of Object.keys(PAGES)) {
    if (name === "signing in" || name === "another passcode") continue;
    await goTo(page, name);
    for (let i = 0; i < 12; i++) {
      expect(await under(page), `${name}, ${i}`).toEqual([]);
      const isOn = await page.evaluate(() => {
        const [x, y] = [innerWidth * 0.6, innerHeight * 0.5];
        for (let el = document.elementFromPoint(x, y); el; el = el.parentElement)
          if (/auto|scroll/.test(getComputedStyle(el).overflowY) && el.clientHeight > 200) {
            const was = el.scrollTop;
            el.scrollTop += 170;
            return el.scrollTop > was;
          }
        return false;
      });
      if (!isOn) break;
      await page.waitForTimeout(120);
    }
  }
});

test("nor on a shorter phone, where the rows at the head come down to it", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "a phone's");
  for (const [width, height] of [
    [393, 659],
    [375, 667],
    [375, 553],
  ] as const) {
    await page.setViewportSize({ width, height });
    await goTo(page, "SCP");
    if ((await dot(page).count()) === 0) await page.keyboard.press("k");
    await expect(dot(page)).toBeVisible();
    await page.waitForTimeout(400);
    expect(await under(page), `${width} by ${height}`).toEqual([]);
  }
});

/** (Firefox counts in sixtieths of a pixel.) */
const box = (page: Page, selector: string) =>
  page.locator(selector).evaluate((el) => {
    const { x, y, width, height, top, right, bottom, left } = el.getBoundingClientRect();
    const all = { x, y, width, height, top, right, bottom, left };
    for (const side of Object.keys(all) as (keyof typeof all)[])
      all[side] = Math.round(all[side] * 100) / 100;
    return all;
  });
const middle = (page: Page) =>
  page.evaluate(() => document.documentElement.getBoundingClientRect().height * 0.42);
test("the sign comes out of the dot, goes back at the first touch, and stays a dot", async ({
  page,
}) => {
  await ready(page);
  await expect(sign(page)).toBeVisible();
  for (const name of ["Journeys", "Exit", "Collapse"])
    await expect(sign(page).getByRole("button", { name, exact: true })).toBeVisible();
  await page.waitForTimeout(400);
  const across = page.viewportSize()?.width ?? 0;
  const open = await box(page, ".demo-sign");
  expect(open.height).toBe(44);
  expect(open.right).toBe(across - 8);
  expect(open.top + 22).toBeCloseTo(await middle(page), 0);
  // The touch does what it was meant to.
  await card(page, "Blood Falls").locator(".card-open").click();
  await expect(page.getByRole("dialog", { name: "Blood Falls" })).toBeVisible();
  await expect(sign(page)).toHaveCount(0);
  const [area, seen] = [await box(page, ".demo-dot"), await box(page, ".demo-dot i")];
  expect([area.width, area.height, area.right]).toEqual([rim(page), 72, across]);
  expect([seen.width, seen.height, seen.right]).toEqual([rim(page) - 4, rim(page) - 4, across - 2]);
  expect(area.top + 36).toBeCloseTo(await middle(page), 0);
  expect(seen.top + seen.height / 2).toBeCloseTo(await middle(page), 0);
  // On every page of this tab, also when it is loaded again.
  await page.goBack();
  await tab(page, "Saved");
  await expect(dot(page)).toBeVisible();
  await expect(sign(page)).toHaveCount(0);
  await page.reload();
  await expect(card(page, "Blood Falls")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(dot(page)).toBeVisible();
  await expect(sign(page)).toHaveCount(0);
  // The dot opens it, on the page there is.
  for (const away of [
    () => sign(page).getByRole("button", { name: "Collapse" }).click(),
    () => page.keyboard.press("Escape"),
    () => page.keyboard.press("k"),
  ]) {
    await dot(page).click();
    await expect(sign(page)).toBeVisible();
    await page.waitForTimeout(400);
    await away();
    await expect(sign(page)).toHaveCount(0);
    await expect(dot(page)).toBeVisible();
    // Safari would draw a frame around it. (With the keyboard it has it: demo.spec.ts.)
    await expect(dot(page)).not.toBeFocused();
  }
});

test("with less motion it changes at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page);
  await page.keyboard.press("k");
  await expect(dot(page)).toBeVisible();
  const moving = await page.evaluate(async () => {
    (document.querySelector(".demo-dot") as HTMLElement).click();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const at = document.querySelector(".demo-sign") as Element;
    return [at.getAnimations({ subtree: true }).length, at.getBoundingClientRect().height];
  });
  expect(moving).toEqual([0, 44]);
});

test("where a passcode is asked for the sign has it, at the top, until it was typed", async ({
  page,
}) => {
  await ready(page, "/demo/signin");
  await expect(sign(page)).toContainText("Code: 123456");
  await expect(sign(page).getByRole("button", { name: "Collapse" })).toHaveCount(0);
  await page.waitForTimeout(500);
  expect((await box(page, ".demo-sign")).bottom).toBeLessThan(130);
  await page.keyboard.type("123");
  await expect(sign(page)).toContainText("Code: 123456");
  await page.keyboard.type("456");
  await expect(page.locator(".card").first()).toBeVisible({ timeout: 30_000 });
  await expect(dot(page)).toBeVisible();
  await expect(sign(page)).toHaveCount(0);
  // Before another one is chosen it asks for the one there is, and only for that has the sign it.
  await settings(page, "Passcode");
  await page
    .locator(".panel .row")
    .filter({ hasText: /^Change it/ })
    .click();
  await expect(page.locator(".choosing[data-ready]")).toBeVisible();
  await expect(sign(page)).toContainText("Code: 123456");
  await page.waitForTimeout(500);
  await page.keyboard.type("123456");
  await expect(page.locator('.choosing[data-ask="fresh"]')).toBeVisible();
  await expect(sign(page)).toHaveCount(0);
});

test("the list floats over the page it was opened on, has its own way out, and leaves the dot", async ({
  page,
}) => {
  await ready(page);
  await sign(page).getByRole("button", { name: "Journeys" }).click();
  const list = page.getByRole("dialog", { name: "Journeys" });
  await expect(list).toBeVisible();
  await expect(sign(page)).toHaveCount(0);
  await page.waitForTimeout(600);
  // The page it was opened on is in sight: over it on a phone, and all round it on a computer.
  const at = await list.evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);
  const { width, height } = page.viewportSize()!;
  expect(at.top).toBeGreaterThan(isWide(page) ? 20 : 60);
  if (isWide(page)) {
    expect(at.width).toBeLessThan(600);
    expect(Math.abs(at.left + at.right - width)).toBeLessThan(2);
    expect(at.bottom).toBeLessThan(height - 20);
  } else expect([at.left, at.right]).toEqual([0, width]);
  await expect(page.locator(".tab[data-on] .card").first()).toBeVisible();
  // Beside it is the way back, and it presses nothing of the page under it.
  await page.mouse.click(width / 2, 12);
  await expect(list).toHaveCount(0);
  await expect(page.locator(".panel, .reader")).toHaveCount(0);
  await dot(page).click();
  await sign(page).getByRole("button", { name: "Journeys" }).click();
  await list.getByRole("button", { name: "Close" }).click();
  await expect(list).toHaveCount(0);
  await expect(dot(page)).toBeVisible();
  await expect(sign(page)).toHaveCount(0);
});

test("the bar of a journey folds into the same dot, and stays so from one to the next", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await ready(page);
  await page.keyboard.press("k");
  await expect(dot(page)).toBeVisible();
  const seen = await box(page, ".demo-dot i");
  const area = await box(page, ".demo-dot");
  await dot(page).click();
  await sign(page).getByRole("button", { name: "Journeys" }).click();
  await page.locator(".demo-list ol button").nth(2).click();
  await expect(bar(page)).toContainText("The card grows", { timeout: 30_000 });
  await bar(page).getByRole("button", { name: "Collapse" }).click();
  const now = () => box(page, ".demo-bar rect");
  await expect.poll(async () => (await now()).width).toBe(seen.width);
  const folded = await now();
  for (const side of ["x", "y", "height"] as const)
    expect(folded[side], side).toBeCloseTo(seen[side], 0);
  const press = await box(page, ".demo-bar .ring");
  expect([press.x, press.y, press.width, press.height].map(Math.round)).toEqual(
    [area.x, area.y, area.width, area.height].map(Math.round),
  );
  // The next one begins with it folded.
  await bar(page).getByRole("button", { name: "Open the bar" }).click();
  await expect.poll(async () => (await now()).width).toBeGreaterThan(300);
  await bar(page).getByRole("button", { name: "Collapse" }).click();
  await expect.poll(async () => (await now()).width).toBe(seen.width);
  await page.locator(".demo-pane").click({ position: { x: 200, y: 420 } });
  await bar(page).getByRole("button", { name: "Open the bar" }).click();
  await bar(page).getByRole("button", { name: "Stop the journey" }).click();
  await expect(dot(page)).toBeVisible();
  await expect(sign(page)).toHaveCount(0);
});

test("from the Home Screen nothing of it is at the clock, or in the first 34 pixels", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "a phone's");
  await fromHomeScreen(page);
  for (const inset of [62, 0]) {
    await insets(page, inset, 0);
    const least = Math.max(34, inset);
    await ready(page, "/demo/signin");
    await expect(sign(page)).toBeVisible();
    expect((await box(page, ".demo-sign")).top).toBeGreaterThanOrEqual(least);
    await ready(page);
    await sign(page).getByRole("button", { name: "Journeys" }).click();
    const close = page.getByRole("dialog", { name: "Journeys" }).getByRole("button", {
      name: "Close",
    });
    await page.waitForTimeout(500);
    expect((await close.boundingBox())?.y).toBeGreaterThanOrEqual(least);
    await page.locator(".demo-list ol button").nth(2).click();
    await expect(bar(page)).toBeVisible();
    expect((await box(page, ".demo-bar .face")).top).toBeGreaterThanOrEqual(least);
    await page.evaluate(() => sessionStorage.clear());
  }
});

// ── 3: the light stays ─────────────────────────────────────────────────────
interface Seen {
  light: string[];
  dark: string[];
  frames: number;
}
/** Looks at the page's own colour on every frame, from the first one on. */
function watchLight(): void {
  const seen: Seen = { light: [], dark: [], frames: 0 };
  Object.assign(window, { seenLight: seen });
  const own = ".demo-sign, .demo-dot, .demo-bar, .demo-hand, .demo-pane";
  const looked = window.requestAnimationFrame.bind(window);
  const look = () => {
    looked(look);
    if (!document.body) return;
    seen.frames++;
    for (const part of [0.3, 0.5, 0.7]) {
      let colour = "";
      let from = "";
      for (const el of document.elementsFromPoint(4, innerHeight * part)) {
        if (el.closest(own)) continue;
        const { backgroundColor, opacity } = getComputedStyle(el);
        if (/^rgba\(.*, 0\)$|transparent/.test(backgroundColor) || Number(opacity) < 0.5) continue;
        [colour, from] = [backgroundColor, `${el.tagName}.${el.getAttribute("class") ?? ""}`];
        break;
      }
      // (Colours come as rgb(), or as color(srgb) from 0 to 1.)
      const [r = 0, g = 0, b = 0] = (colour.match(/[\d.]+/g) ?? []).map(Number);
      const bright = (r * 0.3 + g * 0.6 + b * 0.1) / (colour.startsWith("color(") ? 1 : 255);
      if (!colour) continue;
      (bright > 0.55 ? seen.light : seen.dark).push(`${from} ${colour}`);
    }
  };
  looked(look);
}
const light = (page: Page) =>
  page.evaluate(() => {
    const { light, dark, frames } = (window as unknown as { seenLight: Seen }).seenLight;
    return { light: [...new Set(light)], dark: [...new Set(dark)].length, frames };
  });
const startOf = async (page: Page, journey: number, quick = 1) => {
  await page.evaluate((by) => sessionStorage.setItem("cr-demo-quick", String(by)), quick);
  if ((await sign(page).count()) === 0) await dot(page).click();
  await sign(page).getByRole("button", { name: "Journeys" }).click();
  await page
    .locator(".demo-list ol button")
    .nth(journey - 1)
    .click();
};
for (const why of ["the device is dark", "night was chosen in the app"] as const)
  test(`${why}: no light frame, from the page's first one through a journey`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.addInitScript(watchLight);
    if (why === "the device is dark") await page.emulateMedia({ colorScheme: "dark" });
    else {
      await page.emulateMedia({ colorScheme: "light" });
      await page.addInitScript(() => localStorage.setItem("cr-theme", '"night"'));
    }
    await ready(page);
    await page.waitForTimeout(500);
    await startOf(page, 3);
    await expect(bar(page)).toContainText("Closed at once", { timeout: 60_000 });
    const seen = await light(page);
    expect(seen.light).toEqual([]);
    expect(seen.frames).toBeGreaterThan(100);
    expect(seen.dark).toBeGreaterThan(0);
  });

// Behind a stylesheet and in the body it came one frame late on a slow device.
test("what decides on day or night is in the head of every page", async ({ request }) => {
  for (const at of ["/demo", "/demo/signin", "/demo/setup"]) {
    const [head = ""] = (await (await request.get(at)).text()).split("</head>");
    expect(head, at).toContain('localStorage.getItem("cr-theme")');
  }
});

test("a journey that opens page after page stays dark, and one about the light comes back to it", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.addInitScript(watchLight);
  const over = (journey: number) =>
    expect
      .poll(() => page.evaluate((i) => sessionStorage.getItem(`cr-demo-over-${i}`), journey - 1), {
        timeout: 200_000,
      })
      .not.toBeNull();
  await ready(page);
  await startOf(page, 13, 0.1);
  await over(13);
  expect((await light(page)).light).toEqual([]);
  await page.reload();
  await ready(page);
  await startOf(page, 8, 0.1);
  await over(8);
  await bar(page).getByRole("button", { name: "Stop the journey" }).click();
  await page.waitForTimeout(700);
  expect((await light(page)).light.length).toBeGreaterThan(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", "day");
});

test("after a journey by night it is as light as before", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ colorScheme: "light" });
  await ready(page);
  await startOf(page, 14);
  await expect(bar(page)).toContainText("The table at night", { timeout: 30_000 });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  await bar(page).getByRole("button", { name: "Stop the journey" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", "night");
  // What the viewer changes in the demo is theirs, also through a journey and when it is loaded again.
  await settings(page);
  await page.getByRole("switch", { name: "Night" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  await startOf(page, 3);
  await expect(bar(page)).toContainText("The card grows", { timeout: 30_000 });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  await page.reload();
  await expect(page.locator(".card").first()).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  // And nothing of the app's own is changed by it.
  expect(await page.evaluate(() => localStorage.getItem("cr-theme"))).toBeNull();
});

// ── from the Home Screen, the app and the demo ─────────────────────────────
// iOS begins such a page below the clock, and since 27 lays a blur over its first 34 px.
test("from the Home Screen nothing of the app is in the strip that iOS blurs", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "a phone's");
  test.slow();
  await fromHomeScreen(page, 0);
  /** What there is to read or press that is cut by that strip. */
  const blurred = () =>
    page.evaluate(() =>
      [
        ...document.querySelectorAll(
          ".app :is(button, a, input, h1, h2, svg), .code button, .setup h1",
        ),
      ]
        .filter((el) => {
          const { top, bottom, left, width, height } = el.getBoundingClientRect();
          const seen = document.elementFromPoint(left + width / 2, Math.max(1, top + height / 2));
          return top < 34 && bottom > 0 && seen && (el.contains(seen) || seen.contains(el));
        })
        .map((el) => `${el.tagName} ${el.getAttribute("class")} ${el.textContent?.slice(0, 20)}`),
    );
  for (const name of Object.keys(PAGES)) {
    await goTo(page, name);
    expect(await blurred(), name).toEqual([]);
  }
  // And the rows of Browse, which stay while the cards go by below them.
  await goTo(page, "Browse");
  await page
    .locator(".tab[data-here] .page, .page")
    .first()
    .evaluate((el) => {
      const goes = (at: Element | null): Element =>
        !at || at.scrollHeight > at.clientHeight + 4
          ? (at ?? document.body)
          : goes(at.parentElement);
      goes(el).scrollTop = 500;
    });
  const chip = page.getByRole("button", { name: "All", exact: true });
  await expect.poll(async () => Math.round((await chip.boundingBox())?.y ?? 0)).toBeLessThan(60);
  expect((await chip.boundingBox())?.y).toBeGreaterThanOrEqual(34);
});
