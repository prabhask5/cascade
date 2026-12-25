import { syncQuerySchema } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { api, json } from "@/lib/server/http";
import { check } from "@/lib/server/items";
import { synced } from "@/lib/server/watch";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const caller = await authenticate(req);
  const { after, limit } = syncQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const page = check(
    await caller.supabase.rpc("cr_pull", { since: after, lim: limit }),
    "read what changed",
  );
  synced(caller.sessionId);
  void caller.supabase.rpc("cr_device_seen").then(() => {});
  return json(page);
});
