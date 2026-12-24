import { bodiesRequestSchema } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { api, body, json } from "@/lib/server/http";
import { bodies } from "@/lib/server/items";

export const POST = api(async (req) => {
  await authenticate(req);
  const { ids } = await body(req, bodiesRequestSchema);
  const found = await bodies(ids);
  const have = new Set(found.map((b) => b.id));
  return json({ bodies: found, missing: ids.filter((id) => !have.has(id)) });
});
