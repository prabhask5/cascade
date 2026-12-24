import { NextResponse } from "next/server";
import { art } from "@/lib/server/art";

/** `/art/{kind}/{name}/{card|wide}.webp`. Open to anyone: it says nothing of the owner. */
export async function GET(_: Request, context: { params: Promise<{ name: string[] }> }) {
  const [kind = "", name = "", file = ""] = (await context.params).name;
  const under = art(kind, name, file.replace(/\.webp$/, ""));
  if (!under) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(await under), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
