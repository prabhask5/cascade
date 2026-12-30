// Makes every file of the icon from its two drawings, assets/icon-day.svg and assets/icon-night.svg: the
// paper boat with nothing behind it. Run by hand when a drawing changes (`pnpm --filter @cascade/web icons`);
// what it makes is in public/demo/icons. A browser keeps these files, so a new drawing gets a new name there.
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";

const at = (...names) => resolve(import.meta.dirname, "..", ...names);
const out = at("public/demo/icons");
mkdirSync(out, { recursive: true });
const drawing = Object.fromEntries(
  ["day", "night"].map((name) => [name, readFileSync(at("assets", `icon-${name}.svg`))]),
);
/** A drawing is a square of 512, with room around what is drawn. */
const drawn = (name, size) =>
  sharp(drawing[name], { density: (72 * size) / 512 })
    .resize(size, size)
    .png()
    .toBuffer();

/** On plain black, which iOS puts behind what is transparent anyway. `share`: how much of it the drawing has. */
async function onBlack(file, size, share) {
  const inner = Math.round(size * share);
  // (Drawn larger and made smaller, or thin edges break.)
  const mark = await sharp(await drawn("night", inner * 4))
    .resize(inner, inner)
    .png()
    .toBuffer();
  const before = Math.round((size - inner) / 2);
  await sharp({ create: { width: size, height: size, channels: 3, background: "#000000" } })
    .composite([{ input: mark, left: before, top: before }])
    .removeAlpha()
    .png()
    .toFile(resolve(out, file));
}

/** Transparent, and as large as a tab lets it be: cut to the mark, made square again, with a little room. */
async function forTab(file, name, size) {
  const large = 2048;
  const { data } = await sharp(await drawn(name, large))
    .raw()
    .toBuffer({ resolveWithObject: true });
  let [left, top, right, foot] = [large, large, 0, 0];
  for (let y = 0; y < large; y++)
    for (let x = 0; x < large; x++)
      // (Its shadow is not what one sees of it.)
      if (data[(y * large + x) * 4 + 3] > 96) {
        [left, right] = [Math.min(left, x), Math.max(right, x)];
        [top, foot] = [Math.min(top, y), Math.max(foot, y)];
      }
  const [wide, tall] = [right - left + 1, foot - top + 1];
  const side = Math.round(Math.max(wide, tall) / 0.92);
  const mark = await sharp(await drawn(name, large))
    .extract({ left, top, width: wide, height: tall })
    .png()
    .toBuffer();
  const square = await sharp({
    create: { width: side, height: side, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([
      { input: mark, left: Math.round((side - wide) / 2), top: Math.round((side - tall) / 2) },
    ])
    .png()
    .toBuffer();
  await sharp(square).resize(size, size).png().toFile(resolve(out, file));
}

await Promise.all([
  onBlack("boat-180.png", 180, 0.84),
  onBlack("boat-192.png", 192, 0.84),
  onBlack("boat-512.png", 512, 0.84),
  onBlack("boat-maskable-512.png", 512, 0.66),
  forTab("boat-tab-day.png", "day", 64),
  forTab("boat-tab-night.png", "night", 64),
]);
