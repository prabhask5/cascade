import { authenticateOwner } from "@/lib/server/auth";
import { api, json } from "@/lib/server/http";
import { libraryState } from "@/lib/server/library";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await authenticateOwner(req);
  return json(await libraryState());
});
