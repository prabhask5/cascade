import { notesRequestSchema } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { api, body, json } from "@/lib/server/http";
import { check } from "@/lib/server/items";
import { wordsFor } from "@/lib/server/rows";

export const POST = api(async (req) => {
  const caller = await authenticate(req);
  const { notes } = await body(req, notesRequestSchema);
  const results = wordsFor<{ status: string; message?: string }>(
    check(await caller.supabase.rpc("cr_apply_notes", { notes }), "apply the notes"),
    notes.length,
  );
  // The database says why in a few words. They are shown as they are, so they end as a sentence does.
  return json({
    results: results.map((each) =>
      each.message ? { ...each, message: each.message.replace(/[^.!?]$/, "$&.") } : each,
    ),
  });
});
