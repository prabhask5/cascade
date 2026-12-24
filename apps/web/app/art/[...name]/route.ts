import { cutPaper, type ArtKind } from "@cascade/paper/art";
import { existsSync, mkdirSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { dataPath } from "@/lib/server/paths";

const KINDS = new Set(["wiki", "scp", "tale", "group", "feed", "episode"]);
const SIZES: Record<string, [number, number]> = { card: [480, 420], wide: [900, 700] };

/** Made once, then kept beside the pictures: the same name always gives the same paper. */
const making = new Map<string, Promise<Buffer>>();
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

/** `/art/{kind}/{name}/{card|wide}.webp`. Open to anyone: it says nothing of the owner. */
export async function GET(_: Request, context: { params: Promise<{ name: string[] }> }) {
  const [kind = "", name = "", file = ""] = (await context.params).name;
  const size = file.replace(/\.webp$/, "");
  if (!KINDS.has(kind) || !/^[a-z0-9]{1,8}$/.test(name) || !(size in SIZES)) return new NextResponse(null, { status: 404 });
  const key = `${kind}/${name}/${size}`;
  const under = making.get(key) ?? make(kind as ArtKind, name, size).finally(() => making.delete(key));
  making.set(key, under);
  return new NextResponse(new Uint8Array(await under), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
