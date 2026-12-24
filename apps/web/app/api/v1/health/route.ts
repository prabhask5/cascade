import { getConfig } from "@/lib/server/config";
import { json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** For Docker's health check and an uptime monitor watching for the word `ok`. */
export function GET() {
  // An instance that has not been set up is well. One whose saved configuration cannot be read
  // is not: it needs the `APP_SECRET` it was saved with.
  let config: "ok" | "failing" = "ok";
  try {
    getConfig();
  } catch {
    config = "failing";
  }
  return json({ status: config === "ok" ? "ok" : "degraded", checks: { config } });
}
