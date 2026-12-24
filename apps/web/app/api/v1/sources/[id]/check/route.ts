import { z } from "zod";
import { authenticate } from "@/lib/server/auth";
import { checkFeed } from "@/lib/server/feeds";
import { api, json } from "@/lib/server/http";

export const POST = api<{ id: string }>(async (req, { id }) => {
  await authenticate(req);
  return json(await checkFeed(z.uuid().parse(id)));
});
