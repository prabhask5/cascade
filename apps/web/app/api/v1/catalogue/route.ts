import { folded } from "@cascade/shared";
import { catalogueQuerySchema } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { api, json } from "@/lib/server/http";
import { check } from "@/lib/server/items";
import { adminClient } from "@/lib/server/supabase";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const caller = await authenticate(req);
  const q = catalogueQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const entries = check(
    await adminClient().rpc("cr_search", {
      owner: caller.userId,
      q: q.q ? folded(q.q) : null,
      of_kind: q.kind ?? null,
      of_class: q.class ?? null,
      after_title: q.after_title ?? null,
      after_key: q.after_key ?? null,
      lim: q.limit,
    }),
    "search",
  );
  return json({ entries });
});
