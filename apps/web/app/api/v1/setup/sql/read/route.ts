import { fullMigrationSql } from "@cascade/db";
import { NextResponse } from "next/server";
import { guardSetup } from "@/lib/server/auth";
import { api } from "@/lib/server/http";

/** `GET /setup/sql` for an API token, whose proof has to be in a body. */
export const POST = api(async (req) => {
  await guardSetup(req, { proof: true });
  return new NextResponse(fullMigrationSql(), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
});
