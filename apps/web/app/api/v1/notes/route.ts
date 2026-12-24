import { notesRequestSchema } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { api, body, json } from "@/lib/server/http";
import { check } from "@/lib/server/items";

export const POST = api(async (req) => {
  const caller = await authenticate(req);
  const { notes } = await body(req, notesRequestSchema);
  return json({
    results: check(await caller.supabase.rpc("cr_apply_notes", { notes }), "apply the notes"),
  });
});
