import { LATEST_SCHEMA_VERSION } from "@cascade/db";
import type { Traffic } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { requireConfig } from "@/lib/server/config";
import { api, json } from "@/lib/server/http";
import { adminClient } from "@/lib/server/supabase";
import { type JobName, watch } from "@/lib/server/watch";

export const dynamic = "force-dynamic";

/** Which devices are signed in, and whether each has heard of the last change. */
async function devices(): Promise<Traffic["devices"]> {
  const admin = adminClient();
  const owner = requireConfig().ownerUserId as string;
  const last = (table: "cr_states" | "cr_listens") =>
    admin
      .from(table)
      .select("updated_at")
      .eq("user_id", owner)
      .order("seq", { ascending: false })
      .limit(1);
  const [all, states, listens] = await Promise.all([
    admin
      .from("cr_devices")
      .select("last_seen_at, auth_session_id")
      .eq("user_id", owner)
      .is("revoked_at", null),
    last("cr_states"),
    last("cr_listens"),
  ]);
  if (!all.data) return null;
  const changed = Math.max(
    0,
    ...[states.data?.[0], listens.data?.[0]].map((r) => (r ? Date.parse(r.updated_at) : 0)),
  );
  return {
    signed_in: all.data.length,
    in_step: all.data.filter(
      (d) =>
        Math.max(Date.parse(d.last_seen_at), watch.synced.get(d.auth_session_id) ?? 0) >= changed,
    ).length,
  };
}
const KEPT = 15_000;
let known: { at: number; what: Promise<Traffic["devices"]> } | null = null;

export const GET = api(async (req) => {
  await authenticate(req);
  if (!known || Date.now() - known.at > KEPT)
    known = { at: Date.now(), what: devices().catch(() => null) };
  const { data, error } = await adminClient()
    .from("cr_schema_version")
    .select("version")
    .order("version", { ascending: false })
    .limit(1);
  const answers = !error || watch.recent.at(-1)?.ok === true;
  const { since, requests, failed, sent, received, recent, trouble } = watch;
  return json({
    now: Date.now(),
    since,
    supabase: { answers, requests, failed, sent, received, recent, trouble },
    jobs: (Object.keys(watch.jobs) as JobName[]).flatMap((name) => {
      const job = watch.jobs[name];
      return job ? [{ name, ...job }] : [];
    }),
    listening: globalThis.__cascadeLive?.listeners.size ?? 0,
    devices: await known.what,
    tables: { version: data?.[0]?.version ?? null, latest: LATEST_SCHEMA_VERSION },
  } satisfies Traffic);
});
