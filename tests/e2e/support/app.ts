// A server that is as new, or set up; and a browser that is signed in to it.
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { type APIRequestContext, expect, type Page, test as base } from "@playwright/test";
import type { Snapshot } from "@cascade/local";
import pg from "pg";

const root = path.resolve(import.meta.dirname, "../../..");
export const DATA = path.join(root, "tests/.tmp/data");
export const passcode = "246810";
const env = Object.fromEntries(
  readFileSync(path.join(root, "dev/supabase/dev.env"), "utf8")
    .split("\n")
    .filter((l) => /^\w+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const at = (name: string, otherwise: string) => process.env[name] ?? env[name] ?? otherwise;
export const SUPABASE = {
  url: at("SUPABASE_URL", ""),
  anon: at("SUPABASE_ANON_KEY", ""),
  service: at("SUPABASE_SERVICE_ROLE_KEY", ""),
  database: at("DATABASE_URL", ""),
};
const INTERNET = `http://127.0.0.1:${process.env.INTERNET_PORT ?? 3190}`;

/** Takes a pretend site down, and up again. */
export const site = (host: string, up: boolean) =>
  fetch(`${INTERNET}/control?host=${host}&how=${up ? "well" : "down"}`);

/** As new: no configuration, no owner, nothing in the tables. */
export async function asNew(): Promise<void> {
  mkdirSync(DATA, { recursive: true });
  for (const name of readdirSync(DATA))
    if (name !== "scp" && name !== "art")
      rmSync(path.join(DATA, name), { recursive: true, force: true });
  const db = new pg.Client({ connectionString: SUPABASE.database });
  await db.connect();
  try {
    await db.query("delete from auth.users");
    if ((await db.query("select to_regclass('public.cr_catalogue') as t")).rows[0].t)
      await db.query("truncate public.cr_catalogue");
  } finally {
    await db.end();
  }
}

/** Sets the server up by its API, with everything switched on, and waits until there is something to deal. */
export async function setUp(
  request: APIRequestContext,
  feeds: string[] = ["https://slow.example"],
): Promise<void> {
  await asNew();
  const post = async (url: string, data: unknown, token?: string) => {
    const answer = await request.post(`/api/v1${url}`, {
      data,
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    });
    expect(answer.ok(), `${url}: ${await answer.text()}`).toBe(true);
    return answer.json();
  };
  await post("/setup/connect", {
    supabase_url: SUPABASE.url,
    anon_key: SUPABASE.anon,
    service_role_key: SUPABASE.service,
  });
  await post("/setup/migrate", {});
  await post("/setup/passcode", { passcode: passcode, confirm: passcode });
  const { access_token } = await post("/auth/passcode", {
    passcode: passcode,
    device: { name: "Setup", kind: "client" },
  });
  await post(
    "/setup/sources",
    { wiki: true, scp: true, tale: true, episodes: true, feeds },
    access_token,
  );
  await expect
    .poll(
      async () =>
        (await (
          await request.get("/api/v1/setup/library", {
            headers: { Authorization: `Bearer ${access_token}` },
          })
        ).json()) as { done: boolean; ready: number },
      { timeout: 90_000 },
    )
    .toMatchObject({ done: true });
}

export async function signIn(page: Page): Promise<void> {
  await page.goto("/signin");
  await expect(page.locator(".code[data-ready]")).toBeVisible();
  for (const digit of passcode)
    await page.locator(".keys").getByRole("button", { name: digit, exact: true }).click();
  await page.waitForURL("/");
  await expect(page.locator(".card").first()).toBeVisible({ timeout: 30_000 });
  await page.waitForFunction(
    () =>
      (window as unknown as { cascade: { view: { value: { first: unknown } } } }).cascade.view.value
        .first === null,
  );
  await expect(page.locator(".cascade")).toHaveCount(0);
  // The deal is over, and the texts are on their way.
  await page.waitForTimeout(600);
}

/** Once everything has come to rest. What is only beginning to move does so after two frames. */
export async function rest(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(() => drawn(null)))),
  );
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (a) => a.playState !== "running" || a.effect?.getComputedTiming().endTime === Infinity,
      ),
  );
}

/**
 * The app opens with no signal from now on: its service worker is at work and has the page. Whether
 * it also has the page that is open now says nothing: one that was loading just as the worker began
 * is left alone until the next time.
 */
export const opensOffline = (page: Page) =>
  page.waitForFunction(async () => {
    const at = await navigator.serviceWorker.getRegistration();
    return at?.active?.state === "activated" && !!(await caches.match("/"));
  });

/** What can be pressed or filled in, and is cut through by the edge of what it lies in. */
export const cut = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const found: string[] = [];
    for (const el of document.querySelectorAll("button, a, input, textarea")) {
      const a = el.getBoundingClientRect();
      if (!a.width || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        continue;
      for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(box);
        // Past the edge of what scrolls is only further down.
        if (/auto|scroll/.test(overflowX + overflowY)) break;
        if (overflowY === "visible") continue;
        const b = box.getBoundingClientRect();
        // The window itself: what is moving in or out goes past it.
        if (b.width >= innerWidth && b.height >= innerHeight) break;
        const [x, y] = [Math.min(a.right, b.right), Math.min(a.bottom, b.bottom)];
        const seen = x > Math.max(a.left, b.left) && y > Math.max(a.top, b.top);
        if (seen && (a.bottom > b.bottom + 1 || a.right > b.right + 1 || a.top < b.top - 1))
          found.push(
            `${el.getAttribute("aria-label") ?? el.textContent?.trim()} in .${box.className}`,
          );
      }
    }
    return found;
  });

/** Everyone can use what is on the screen, once it has come to rest: half faded in, nothing has contrast. */
export async function accessible(page: Page): Promise<void> {
  await rest(page);
  // The page is not zoomed, on purpose (upright.spec.ts).
  const seen = await new AxeBuilder({ page }).disableRules(["meta-viewport"]).analyze();
  expect(seen.violations).toEqual([]);
}

/** What the app holds on this device. */
export const holds = (page: Page) =>
  page.evaluate(() => {
    const { items, texts, waiting, listens, settings, episodes } = (
      window as unknown as { cascade: { store: { snapshot: Snapshot } } }
    ).cascade.store.snapshot;
    return {
      table: [...items.values()]
        .filter((i) => i.state === "table")
        .sort((a, b) => b.dealt - a.dealt)
        .map((i) => i.title),
      items: [...items.values()].map(({ id, title, state, place, kept }) => ({
        id,
        title,
        state,
        place,
        kept,
      })),
      texts: texts.size,
      waiting,
      listens: [...listens.values()],
      settings,
      episodes: episodes.size,
    };
  });
export const kick = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { cascade: { sync: { kick: () => Promise<boolean> } } }
    ).cascade.sync.kick(),
  );

export const tab = (page: Page, name: "Browse" | "Listen" | "Saved") =>
  page
    .locator(".bar button, .side button")
    .filter({ hasText: name, visible: true })
    .first()
    .click();
export const card = (page: Page, title: string) =>
  page.locator(".tab[data-on] .card").filter({
    has: page.locator(".card-title", {
      hasText: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
    }),
  });
/** Off the table: with a finger it is the check, with a mouse the cross that comes up. */
export async function away(page: Page, title: string): Promise<void> {
  const phone = (page.viewportSize()?.width ?? 0) < 900;
  if (!phone) await card(page, title).hover();
  await card(page, title)
    .getByRole("button", { name: `${phone ? "Done with" : "Remove"} ${title}`, exact: true })
    .click();
}

/** Errors that a page says out loud fail the test it was in. */
export const test = base.extend<{ quiet: void }>({
  quiet: [
    async ({ page }, use) => {
      // It has been opened before: the film is not waited for in every test (opening.spec.ts has it).
      await page.addInitScript(() => sessionStorage.setItem("cr-opened", "1"));
      const said: string[] = [];
      page.on("pageerror", (error) => said.push(error.message));
      await use();
      expect(said, "the page threw").toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Settings, and one of the pages behind it. */
export async function settings(page: Page, name?: string | RegExp): Promise<void> {
  await page
    .locator(".side button, .head-buttons button")
    .filter({ visible: true })
    .and(page.getByRole("button", { name: "Settings" }))
    .first()
    .click();
  if (name)
    await page
      .getByRole("dialog", { name: "Settings" })
      .locator(".row")
      .filter({
        has: page.locator("strong", {
          hasText: typeof name === "string" ? new RegExp(`^${name}$`) : name,
        }),
      })
      .click();
}

/** Search, opened with its key and asked. The keys work once the parts behind the first page are here. */
export async function search(page: Page, words: string): Promise<void> {
  const field = page.getByRole("searchbox", { name: "Search everything" });
  await expect(async () => {
    await page.keyboard.press("/");
    await expect(field).toBeVisible({ timeout: 1000 });
  }).toPass();
  await field.fill(words);
}
