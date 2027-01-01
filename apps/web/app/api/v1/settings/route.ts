import { randomUUID } from "node:crypto";
import { type Settings, settingsSchema } from "@cascade/shared/api";
import { authenticate, type Caller } from "@/lib/server/auth";
import { api, ApiError, body, json } from "@/lib/server/http";
import { check } from "@/lib/server/items";
import { wordsFor } from "@/lib/server/rows";

export const dynamic = "force-dynamic";

const DEFAULTS: Settings = {
  theme: "system",
  text_size: 19,
  speed: 1,
  widths: { wiki: 34, scp: 22, tale: 20, feed: 24 },
  lock_after_s: null,
};
async function read(caller: Caller): Promise<Settings> {
  const { data, error } = await caller.supabase
    .from("cr_settings")
    .select("theme, text_size, speed, widths, lock_after_s")
    .maybeSingle();
  if (error) throw new ApiError("upstream_error", error.message);
  return (data as Settings | null) ?? DEFAULTS;
}

export const GET = api(async (req) => json(await read(await authenticate(req))));

export const PATCH = api(async (req) => {
  const caller = await authenticate(req);
  const changes = await body(req, settingsSchema.partial());
  const note = { id: randomUUID(), kind: "settings", at: new Date().toISOString(), changes };
  const [result] = wordsFor<{ status: string; message?: string }>(
    check(await caller.supabase.rpc("cr_apply_notes", { notes: [note] }), "save the settings"),
    1,
  );
  if (result?.status === "refused")
    throw new ApiError("bad_request", result.message ?? "Those settings were not accepted.");
  return json(await read(caller));
});
