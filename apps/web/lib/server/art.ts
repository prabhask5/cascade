// Cut paper on demand: made once from a name, then kept beside the pictures. The same name
// always gives the same paper.
import { type ArtKind, cutPaperGently } from "@cascade/paper/art";
import { existsSync, mkdirSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { dataPath } from "./paths";

const KINDS = new Set(["wiki", "scp", "tale", "group", "feed", "episode"]);
/** One picture in two sizes: the reader grows out of the card it was, and they are the same paper. */
const WIDE = [900, 700] as const;
const SIZES: Record<string, number> = { card: 540, wide: WIDE[0] };

async function make(kind: ArtKind, name: string, size: string): Promise<Buffer> {
  const dir = dataPath("art");
  mkdirSync(dir, { recursive: true });
  const fileOf = (of: string) => path.join(dir, `${kind}-${name}-${of}.webp`);
  if (existsSync(fileOf(size))) return readFile(fileOf(size));
  const [width, height] = WIDE;
  const paper = await cutPaperGently(kind, name, width, height);
  const made: Record<string, Buffer> = {};
  for (const [of, wide] of Object.entries(SIZES)) {
    const data = await sharp(paper.data, { raw: { width, height, channels: 3 } })
      .resize(wide)
      .webp({ quality: 80 })
      .toBuffer();
    await writeFile(`${fileOf(of)}.${process.pid}`, data);
    await rename(`${fileOf(of)}.${process.pid}`, fileOf(of));
    made[of] = data;
  }
  return made[size] as Buffer;
}

const making = new Map<string, Promise<Buffer>>();
/** The picture, or null when there is no such one. */
export function art(kind: string, name: string, size: string): Promise<Buffer> | null {
  if (!KINDS.has(kind) || !/^[a-z0-9]{1,8}$/.test(name) || !(size in SIZES)) return null;
  // Both sizes are made at once: whoever asks for the second meanwhile waits for the first.
  const key = `${kind}/${name}`;
  const before = making.get(key);
  const mine = (before ? before.catch(() => {}) : Promise.resolve()).then(() =>
    make(kind as ArtKind, name, size),
  );
  making.set(key, mine);
  void mine.catch(() => {}).finally(() => making.get(key) === mine && making.delete(key));
  return mine;
}

let line: Promise<unknown> = Promise.resolve();
/** Has an item's paper made before anyone asks for it, one after another and out of the way. */
export function artAhead(of: string): void {
  const [kind = "", name = ""] = of.split("/");
  line = line
    .then(() => art(kind, name, "card"))
    .then(() => new Promise((resolve) => setTimeout(resolve, 400)))
    .catch((error) => console.warn("[art]", error instanceof Error ? error.message : error));
}
