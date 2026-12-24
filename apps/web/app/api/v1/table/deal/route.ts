import { dealRequestSchema } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { api, body, json } from "@/lib/server/http";
import { deal } from "@/lib/server/items";
import { refillSoon } from "@/lib/server/library";

export const POST = api(async (req) => {
  await authenticate(req);
  const { count, kind, below } = await body(req, dealRequestSchema);
  const result = await deal(count, kind, below);
  // What was taken from the reserve is replaced for next time.
  void refillSoon();
  return json(result);
});
