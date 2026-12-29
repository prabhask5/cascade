// Every screen beside its page on the board the app was drawn on. ./board holds the board's own
// pages, drawn here by the same browser on the same machine, so that what differs is the app and
// not how letters are smoothed; a change to the look is a change to the board first.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { SCREENS } from "./screens.mjs";

/**
 * A point is another one when it is this far off (of 255) in a colour, and so is every point
 * beside it: a letter that begins half a point further is the same letter.
 */
const OFF = 32;
/** The most that may differ, of all the points that are compared. */
const MOST = 0.01;

const PUBLIC = path.join(import.meta.dirname, "../../apps/web/public");
const TYPES = { html: "text/html", css: "text/css", webp: "image/webp", woff2: "font/woff2" };

/** Every letter and picture is there, however slow the machine is. */
const settled = (page: Page) =>
  page.evaluate(async () => {
    const letters = ["400 16px Caprasimo", "400 16px Newsreader", "500 16px Inter"];
    await Promise.all(letters.map((l) => document.fonts.load(l)));
    await document.fonts.ready;
    const seen = [...document.images].filter((i) => i.getBoundingClientRect().top < innerHeight);
    await Promise.all(seen.map((i) => i.decode().catch(() => {})));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

/** The board's page of this screen, as this browser draws it. */
async function drawn(page: Page, name: string): Promise<Buffer> {
  await page.route("http://board.test/**", (route) => {
    const { pathname } = new URL(route.request().url());
    const file = [
      path.join(import.meta.dirname, pathname.slice(1)),
      path.join(PUBLIC, "demo", pathname.slice(1)),
    ].find(existsSync);
    const type = TYPES[path.extname(pathname).slice(1) as keyof typeof TYPES];
    return file
      ? route.fulfill({ body: readFileSync(file), contentType: type })
      : route.fulfill({ status: 404 });
  });
  await page.goto(`http://board.test/board/${name}.html`);
  await settled(page);
  return page.screenshot({ caret: "hide" });
}

async function difference(
  page: Page,
  ref: Buffer,
  shot: Buffer,
  without: readonly (readonly number[])[],
): Promise<{ part: number; where: string }> {
  return page.evaluate(
    async ([a, b, off, holes]) => {
      const pixels = async (data: string) => {
        const image = await createImageBitmap(
          await (await fetch(`data:image/png;base64,${data}`)).blob(),
        );
        const canvas = new OffscreenCanvas(image.width, image.height);
        const pen = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D;
        pen.drawImage(image, 0, 0);
        return pen.getImageData(0, 0, image.width, image.height);
      };
      const [one, two] = [await pixels(a), await pixels(b)];
      if (one.width !== two.width || one.height !== two.height)
        return { part: 1, where: `${two.width} by ${two.height}` };
      const near = (x: number, y: number) => {
        const i = (y * one.width + x) * 4;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const j = ((y + dy) * one.width + x + dx) * 4;
            if (
              [0, 1, 2].every(
                (c) => Math.abs((one.data[i + c] ?? 0) - (two.data[j + c] ?? 0)) <= off,
              )
            )
              return true;
          }
        return false;
      };
      let differ = 0;
      let all = 0;
      const rows = new Map<number, number>();
      for (let y = 0; y < one.height; y++)
        for (let x = 0; x < one.width; x++) {
          if (
            holes.some(
              ([hx = 0, hy = 0, w = 0, h = 0]) => x >= hx && x < hx + w && y >= hy && y < hy + h,
            )
          )
            continue;
          all++;
          if (near(x, y)) continue;
          differ++;
          rows.set(y - (y % 20), (rows.get(y - (y % 20)) ?? 0) + 1);
        }
      const where = [...rows].filter(([, n]) => n > 40).map(([y, n]) => `${y}: ${n}`);
      return { part: differ / all, where: where.join(", ") };
    },
    [ref.toString("base64"), shot.toString("base64"), OFF, without.map((w) => [...w])] as const,
  );
}

for (const screen of SCREENS)
  test(`${screen.name}${screen.width ? " on a desktop" : ""} is as it is on the board`, async ({
    page,
    browser,
  }, info) => {
    await page.emulateMedia({ colorScheme: screen.night ? "dark" : "light" });
    // What an iPhone takes at each end.
    if (!screen.width)
      await page.addInitScript(() =>
        addEventListener("DOMContentLoaded", () => {
          const style = document.createElement("style");
          style.textContent = ":root{--inset-top:47px;--inset-bottom:34px}";
          document.head.append(style);
        }),
      );
    await screen.before?.(page);
    if (screen.path?.startsWith("/demo") ?? true)
      await page
        .context()
        .addCookies([{ name: "cr-demo", value: "1", url: info.project.use.baseURL as string }]);
    // The demo without its notice and its guide.
    await page.goto(screen.path ?? "/demo?plain");
    await page
      .locator(screen.ready ?? ".card")
      .first()
      .waitFor();
    await page.waitForTimeout(1200);
    await screen.go?.(page);
    await page.waitForTimeout(900);
    await settled(page);
    const shot = await page.screenshot({ caret: "hide" });
    await info.attach(screen.name, { body: shot, contentType: "image/png" });
    // A page of its own to compare in: this one's policy lets nothing in from outside.
    const bench = await browser.newPage({
      viewport: page.viewportSize(),
      deviceScaleFactor: 1,
      isMobile: false,
    });
    const board = await drawn(bench, screen.name);
    await info.attach(`${screen.name}, the board`, { body: board, contentType: "image/png" });
    await bench.goto("about:blank");
    const { part: differs, where } = await difference(bench, board, shot, screen.without ?? []);
    await bench.close();
    console.info(`${screen.name}: ${(differs * 100).toFixed(2)}% differs`);
    expect(differs, `points that differ, by height: ${where}`).toBeLessThan(MOST);
  });
