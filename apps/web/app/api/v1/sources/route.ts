import { addSourceRequestSchema } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { addFeed, checkFeed, listSources } from "@/lib/server/feeds";
import { api, body, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await authenticate(req);
  return json({ sources: await listSources() });
});

export const POST = api(async (req) => {
  await authenticate(req);
  const { address } = await body(req, addSourceRequestSchema);
  const { source } = await addFeed(address);
  // Its posts are fetched beside the answer.
  void checkFeed(source.id).catch(() => {});
  return json(source, { status: 201 });
});
