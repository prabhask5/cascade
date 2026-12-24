import { NextResponse } from "next/server";
import { authenticateFile } from "@/lib/server/auth";
import { api, ApiError } from "@/lib/server/http";
import { remote } from "@/lib/server/items";
import { picture } from "@/lib/server/pictures";

export const dynamic = "force-dynamic";

export const GET = api<{ hash: string }>(async (req, { hash }) => {
  await authenticateFile(req);
  if (!/^[0-9a-f]{24}$/.test(hash)) throw new ApiError("not_found", "There is no such picture.");
  const data = await picture(hash).catch(remote);
  if (!data) throw new ApiError("not_found", "There is no such picture.");
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
});
