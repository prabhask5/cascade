import { listRequestSchema } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { putOnList } from "@/lib/server/episodes";
import { api, body, json } from "@/lib/server/http";

export const POST = api(async (req) => {
  const caller = await authenticate(req);
  const { numbers, replace } = await body(req, listRequestSchema);
  return json(await putOnList(caller.userId, numbers, replace));
});
