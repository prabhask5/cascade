import { LATEST_SCHEMA_VERSION } from "@cascade/db";
import type { Connection } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { requireConfig, resetPasscodeRequested } from "@/lib/server/config";
import { api, json } from "@/lib/server/http";
import { appSecret } from "@/lib/server/secret";
import { readSchemaVersion } from "@/lib/server/setup";
import { VERSION } from "@/lib/server/version";

export const dynamic = "force-dynamic";

/** Where everything is kept, and whether the tables are the newest. Never the keys. */
export const GET = api(async (req) => {
  await authenticate(req);
  const c = requireConfig();
  let schema: number | null = null;
  let reachable = true;
  try {
    schema = await readSchemaVersion();
  } catch {
    reachable = false;
  }
  return json({
    supabase_url: c.supabaseUrl,
    reachable,
    schema_version: schema,
    latest_version: LATEST_SCHEMA_VERSION,
    has_database_url: Boolean(c.databaseUrl),
    secret_from: appSecret().source,
    reset_passcode_env: resetPasscodeRequested(),
    version: VERSION,
  } satisfies Connection);
});
