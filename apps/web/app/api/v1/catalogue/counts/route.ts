import { authenticate } from "@/lib/server/auth";
import { api, json } from "@/lib/server/http";
import { check } from "@/lib/server/items";
import { adminClient } from "@/lib/server/supabase";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await authenticate(req);
  return json({
    counts: check(await adminClient().rpc("cr_catalogue_counts"), "count the catalogue"),
  });
});
