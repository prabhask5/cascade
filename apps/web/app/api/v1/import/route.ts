import { exportSchema } from "@cascade/shared/api";
import { importAll } from "@/lib/server/archive";
import { authenticate } from "@/lib/server/auth";
import { api, body, json } from "@/lib/server/http";

export const POST = api(async (req) => {
  const caller = await authenticate(req);
  return json(await importAll(caller.userId, await body(req, exportSchema, 60_000_000)));
});
