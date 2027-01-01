import { syncQuerySchema } from "@cascade/shared/api";
import { authenticate, type Caller } from "@/lib/server/auth";
import { api, json } from "@/lib/server/http";
import { check } from "@/lib/server/items";
import { pageOf } from "@/lib/server/rows";
import { synced } from "@/lib/server/watch";

export const dynamic = "force-dynamic";

/** Stories that were ever dealt, and episodes: what a device that has nothing yet is brought. */
async function countAll(supabase: Caller["supabase"]): Promise<number> {
  const counts = await Promise.all(
    ["cr_states", "cr_episodes"].map((table) =>
      supabase.from(table).select("*", { count: "exact", head: true }),
    ),
  );
  return counts.reduce((sum, { count }) => sum + (count ?? 0), 0);
}

export const GET = api(async (req) => {
  const caller = await authenticate(req);
  const { after, limit } = syncQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const page = pageOf<{ more: boolean; total?: number }>(
    check(await caller.supabase.rpc("cr_pull", { since: after, lim: limit }), "read what changed"),
  );
  if (after === 0) page.total = await countAll(caller.supabase);
  synced(caller.sessionId);
  void caller.supabase.rpc("cr_device_seen").then(() => {});
  return json(page);
});
