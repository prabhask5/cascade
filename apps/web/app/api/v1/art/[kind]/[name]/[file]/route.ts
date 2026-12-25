import { NextResponse } from "next/server";
import { art } from "@/lib/server/art";

/** `/api/v1/art/{kind}/{name}/{card|wide}.webp`. Open to anyone: it says nothing of the owner. */
export async function GET(
  _: Request,
  context: { params: Promise<{ kind: string; name: string; file: string }> },
) {
  const { kind, name, file } = await context.params;
  const under = art(kind, name, file.replace(/\.webp$/, ""));
  if (!under) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(await under), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
