import { NextResponse } from "next/server";
import { authenticateFile } from "@/lib/server/auth";
import { api } from "@/lib/server/http";
import { joinLive } from "@/lib/server/live";

export const dynamic = "force-dynamic";

/** "Something changed", as it happens. Not compressed and not held back by anything on the way. */
export const GET = api(async (req) => {
  await authenticateFile(req);
  return new NextResponse(await joinLive(req), {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
});
