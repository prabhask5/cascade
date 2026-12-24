import type { Series } from "@cascade/shared/api";
import { z } from "zod";
import { authenticate } from "@/lib/server/auth";
import { api, ApiError, json } from "@/lib/server/http";
import { itemById } from "@/lib/server/items";
import { adminClient } from "@/lib/server/supabase";

export const dynamic = "force-dynamic";

export const GET = api<{ id: string }>(async (req, { id }) => {
  const caller = await authenticate(req);
  const found = await itemById(z.uuid().parse(id));
  if (!found) throw new ApiError("not_found", "There is no such item.");
  const { data, error } = await adminClient().rpc("cr_next", {
    owner: caller.userId,
    of_key: found.key,
  });
  if (error) throw new ApiError("upstream_error", error.message);
  return json<Series>((data as Series | null) ?? { series: null, next: null });
});
