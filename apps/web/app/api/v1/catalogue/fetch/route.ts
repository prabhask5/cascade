import { fetchEntryRequestSchema } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { api, ApiError, body, json } from "@/lib/server/http";
import { bodyOf, catalogueEntry, check, itemById, keep, make, remote } from "@/lib/server/items";
import { adminClient } from "@/lib/server/supabase";

export const POST = api(async (req) => {
  const caller = await authenticate(req);
  const { key, deal } = await body(req, fetchEntryRequestSchema);
  const entry = await catalogueEntry(key);
  if (!entry) throw new ApiError("not_found", "The catalogue has no such entry.");
  const id = await make(entry).then(keep).catch(remote);
  if (deal)
    check(
      await adminClient().rpc("cr_deal", { owner: caller.userId, items: [id] }),
      "put it on the table",
    );
  const found = await itemById(id);
  if (!found) throw new ApiError("internal_error", "It was fetched and then not found.");
  const text = await bodyOf(found);
  const { key: _, ...item } = found;
  return json({ item, body: text });
});
