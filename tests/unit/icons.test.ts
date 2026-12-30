// The files of the icon, which are made by apps/web/scripts/make-icons.mjs from its two drawings.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { manifest } from "@web/lib/server/manifest";

const web = path.join(import.meta.dirname, "../../apps/web");
const at = (src: string) => path.join(web, "public", src);
const corners = async (file: string) => {
  const { data, info } = await sharp(at(file))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const [w, h] = [info.width, info.height];
  return [0, w - 1, (h - 1) * w, h * w - 1].map((i) => [...data.subarray(i * 4, i * 4 + 4)]);
};
const BLACK = [0, 0, 0, 255];

describe("the icon", () => {
  it("is the boat on plain black on the Home Screen, with nothing to see through", async () => {
    const { width, height, hasAlpha } = await sharp(at("/demo/icons/boat-180.png")).metadata();
    expect([width, height, hasAlpha]).toEqual([180, 180, false]);
    expect(await corners("/demo/icons/boat-180.png")).toEqual([BLACK, BLACK, BLACK, BLACK]);
  });

  it.each(["day", "night"])("has nothing behind it in the tab, by %s", async (name) => {
    for (const [, , , alpha] of await corners(`/demo/icons/boat-tab-${name}.png`))
      expect(alpha).toBe(0);
  });

  it.each([false, true])(
    "has the files and sizes that the manifest says (demo: %s)",
    async (is) => {
      const { icons = [] } = manifest(is);
      expect(icons.map(({ sizes, purpose }) => `${purpose} ${sizes}`)).toEqual([
        "any 192x192",
        "any 512x512",
        "maskable 512x512",
      ]);
      for (const { src, sizes } of icons) {
        expect(existsSync(at(src)), src).toBe(true);
        const { width, height, hasAlpha } = await sharp(at(src)).metadata();
        expect(`${width}x${height}`).toBe(sizes);
        expect(hasAlpha).toBe(false);
        expect(await corners(src)).toEqual([BLACK, BLACK, BLACK, BLACK]);
      }
    },
  );

  it("is safe in a circle, where a launcher cuts one", async () => {
    const { data, info } = await sharp(at("/demo/icons/boat-maskable-512.png"))
      .raw()
      .toBuffer({ resolveWithObject: true });
    let far = 0;
    for (let y = 0; y < 512; y++)
      for (let x = 0; x < 512; x++) {
        const i = (y * 512 + x) * info.channels;
        if ((data[i] as number) + (data[i + 1] as number) + (data[i + 2] as number) > 90)
          far = Math.max(far, Math.hypot(x - 255.5, y - 255.5));
      }
    expect(far).toBeLessThan(512 * 0.4);
  });

  it("has two drawings that differ in their colours alone, and no file that nothing uses", () => {
    const [day, night] = ["day", "night"].map((name) =>
      readFileSync(path.join(web, "assets", `icon-${name}.svg`), "utf8").replace(
        /#[0-9a-f]{6}/gi,
        "#",
      ),
    );
    expect(day).toBe(night);
    expect(readdirSync(at("/demo/icons")).toSorted()).toEqual([
      "boat-180.png",
      "boat-192.png",
      "boat-512.png",
      "boat-maskable-512.png",
      "boat-tab-day.png",
      "boat-tab-night.png",
    ]);
  });
});
