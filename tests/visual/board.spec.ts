// Every screen beside the picture of it on the board the app was drawn on. The pictures in
// ./board are the board's own, drawn by the same browser; a change to the look is a change to
// the board first.
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { SCREENS } from "./screens.mjs";

/** A point is another one when a colour of it is this far off (of 255): less is the smoothing of letters. */
const OFF = 32;
/** The most that may differ, of all the points that are compared. */
const MOST = 0.015;

async function difference(
  page: Page,
  name: string,
  shot: Buffer,
  without: readonly (readonly number[])[],
): Promise<number> {
  const board = readFileSync(path.join(import.meta.dirname, "board", `${name}.png`)).toString(
    "base64",
  );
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
      if (one.width !== two.width || one.height !== two.height) return 1;
      let differ = 0;
      let all = 0;
      for (let y = 0; y < one.height; y++)
        for (let x = 0; x < one.width; x++) {
          if (
            holes.some(
              ([hx = 0, hy = 0, w = 0, h = 0]) => x >= hx && x < hx + w && y >= hy && y < hy + h,
            )
          )
            continue;
          all++;
          const i = (y * one.width + x) * 4;
          if (
            [0, 1, 2].some((c) => Math.abs((one.data[i + c] ?? 0) - (two.data[i + c] ?? 0)) > off)
          )
            differ++;
        }
      return differ / all;
    },
    [board, shot.toString("base64"), OFF, without.map((w) => [...w])] as const,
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
    await page.goto(screen.path ?? "/demo");
    await page
      .locator(screen.ready ?? ".card")
      .first()
      .waitFor();
    await page.waitForTimeout(1200);
    await screen.go?.(page);
    await page.waitForTimeout(900);
    const shot = await page.screenshot({ caret: "hide" });
    await info.attach(screen.name, { body: shot, contentType: "image/png" });
    // A page of its own to compare in: this one's policy lets nothing in from outside.
    const bench = await browser.newPage();
    const differs = await difference(bench, screen.name, shot, screen.without ?? []);
    await bench.close();
    console.info(`${screen.name}: ${(differs * 100).toFixed(2)}% differs`);
    expect(differs).toBeLessThan(MOST);
  });
