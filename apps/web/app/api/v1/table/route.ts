import type { Item } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { api, json } from "@/lib/server/http";
import { check, ready } from "@/lib/server/items";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const caller = await authenticate(req);
  const rows = check(
    await caller.supabase
      .from("cr_states")
      .select(
        "state, kept, place, dealt, at, finished_at, cr_items!inner(id, source_id, kind, title, label, author, class, blurb, minutes, url, credit, art, published_at)",
      )
      .in("state", ["table", "open"])
      .order("dealt", { ascending: false })
      .limit(1000),
    "read the table",
  );
  const items = rows.map(
    ({ cr_items, ...state }) => ({ ...(cr_items as unknown as object), ...state }) as Item,
  );
  return json({ items, ready: (await ready()).length });
});
