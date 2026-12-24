import { authenticate } from "@/lib/server/auth";
import { exportAll } from "@/lib/server/archive";
import { api } from "@/lib/server/http";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const caller = await authenticate(req);
  return NextResponse.json(await exportAll(caller.userId), {
    headers: {
      "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="cascade-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
});
