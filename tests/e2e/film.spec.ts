// The opening film is drawn by the graphics chip, and by a canvas's own means where there is none. The two
// are the same film.
import { expect, test } from "@playwright/test";

test("the film is the same whatever draws it", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only here a chip can be pretended in a test.");
  test.slow();
  await page.goto("/demo/signin");
  await expect(page.locator(".opening")).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate(() => {
    document.body.replaceChildren();
    document.body.style.background = "#7a8a5c";
  });
  /** One moment of it, over a page of one colour. */
  const still = async (ms: number, by: "light" | "paint", night: boolean) => {
    await page.evaluate(
      ([ms, by, night]) =>
        new Promise<void>((drawn, not) => {
          document.querySelector("canvas")?.remove();
          const canvas = document.createElement("canvas");
          canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%";
          document.body.append(canvas);
          const worker = new Worker("/demo/workers/opening.js");
          worker.onerror = () => not(new Error("no film"));
          worker.onmessage = () => setTimeout(drawn, 250);
          const given = canvas.transferControlToOffscreen();
          const [width, height] = [innerWidth, innerHeight];
          worker.postMessage({ canvas: given, width, height, dense: 1, night, only: { ms, by } }, [
            given,
          ]);
        }),
      [ms, by, night] as const,
    );
    return (await page.screenshot({ scale: "css" })).toString("base64");
  };
  for (const [ms, night] of [
    [400, false],
    [1000, true],
    [1700, false],
    [2200, true],
    [2450, false],
  ] as const) {
    const [light, paint] = [await still(ms, "light", night), await still(ms, "paint", night)];
    const off = await page.evaluate(
      async (pictures) => {
        const [a, b] = await Promise.all(
          pictures.map(async (picture) => {
            const bytes = Uint8Array.from(atob(picture), (c) => c.charCodeAt(0));
            const image = await createImageBitmap(new Blob([bytes]));
            const pen = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
            pen.drawImage(image, 0, 0);
            return pen.getImageData(0, 0, image.width, image.height).data;
          }),
        );
        let off = 0;
        let film = 0;
        for (let i = 0; i < a!.length; i += 4) {
          if (Math.abs(a![i]! - 0x7a) + Math.abs(a![i + 2]! - 0x5c) > 8) film++;
          if ([0, 1, 2].some((c) => Math.abs(a![i + c]! - b![i + c]!) > 24)) off++;
        }
        return { off: (off / a!.length) * 4, film: (film / a!.length) * 4 };
      },
      [light, paint],
    );
    // There is a film at all, and next to no point of it is another.
    expect(off.film, `${ms} ms`).toBeGreaterThan(0.3);
    expect(off.off, `${ms} ms`).toBeLessThan(0.002);
  }
});
