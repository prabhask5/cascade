// Cut paper on demand: made once from a name, then kept beside the pictures. The same name
// always gives the same paper.
import { cutPaper, type ArtKind } from "@cascade/paper/art";
import { existsSync, mkdirSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { dataPath } from "./paths";

const KINDS = new Set(["wiki", "scp", "tale", "group", "feed", "episode"]);
const SIZES: Record<string, [number, number]> = { card: [480, 420], wide: [900, 700] };

async function make(kind: ArtKind, name: string, size: string): Promise<Buffer> {
  const dir = dataPath("art");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${kind}-${name}-${size}.webp`);
  if (existsSync(file)) return readFile(file);
  const [width, height] = SIZES[size] as [number, number];
  const paper = cutPaper(kind, name, width, height);
  const data = await sharp(paper.data, { raw: { width, height, channels: 3 } }).webp({ quality: 80 }).toBuffer();
  await writeFile(`${file}.${process.pid}`, data);
  await rename(`${file}.${process.pid}`, file);
  return data;
}

const making = new Map<string, Promise<Buffer>>();
/** The picture, or null when there is no such one. */
export function art(kind: string, name: string, size: string): Promise<Buffer> | null {
  if (!KINDS.has(kind) || !/^[a-z0-9]{1,8}$/.test(name) || !(size in SIZES)) return null;
  const key = `${kind}/${name}/${size}`;
  const under = making.get(key) ?? make(kind as ArtKind, name, size).finally(() => making.delete(key));
  making.set(key, under);
  return under;
}

let line: Promise<unknown> = Promise.resolve();
/** Has an item's paper made before anyone asks for it, one after another and out of the way. */
export function artAhead(of: string): void {
  const [kind = "", name = ""] = of.split("/");
  for (const size of Object.keys(SIZES))
    line = line
      .then(() => art(kind, name, size))
      .then(() => new Promise((resolve) => setTimeout(resolve, 60)))
      .catch((error) => console.warn("[art]", error instanceof Error ? error.message : error));
}
