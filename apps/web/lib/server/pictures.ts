// Pictures in texts, through this server: no site learns who reads what, and the browser keeps
// them for reading with no signal. Made no wider than a phone or a column needs.
import { existsSync, mkdirSync, readdirSync, statSync, utimesSync } from "node:fs";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { pictureUrl } from "./items";
import { get } from "./net";
import { dataPath } from "./paths";

const MOST = 600e6;
const WIDE = 1200;
const folder = () => {
  const dir = dataPath("pictures");
  mkdirSync(dir, { recursive: true });
  return dir;
};

const coming = new Map<string, Promise<Buffer | null>>();

async function fetchPicture(hash: string): Promise<Buffer | null> {
  const url = await pictureUrl(hash);
  if (!url) return null;
  const answer = await get(url, {
    most: 25e6,
    timeout: 25_000,
    pause: 100,
    headers: { accept: "image/*" },
  });
  const small = await sharp(answer.body, { animated: true, limitInputPixels: 60e6 })
    .rotate()
    .resize({ width: WIDE, withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer();
  const file = path.join(folder(), hash);
  await writeFile(`${file}.new`, small);
  await rename(`${file}.new`, file);
  return small;
}

/** A picture by its name here, or null when no text has it. */
export async function picture(hash: string): Promise<Buffer | null> {
  const file = path.join(folder(), hash);
  if (existsSync(file)) {
    utimesSync(file, new Date(), new Date());
    return readFile(file);
  }
  const under = coming.get(hash) ?? fetchPicture(hash).finally(() => coming.delete(hash));
  coming.set(hash, under);
  return under;
}

const all = () =>
  readdirSync(folder()).map((name) => {
    const stat = statSync(path.join(folder(), name));
    return { name, size: stat.size, at: stat.mtimeMs };
  });
export const picturesBytes = (): number => all().reduce((sum, p) => sum + p.size, 0);
/** Lets go of the longest unused when there are too many. */
export async function tidyPictures(): Promise<void> {
  let total = picturesBytes();
  for (const p of all().sort((a, b) => a.at - b.at)) {
    if (total <= MOST) return;
    await rm(path.join(folder(), p.name), { force: true });
    total -= p.size;
  }
}
