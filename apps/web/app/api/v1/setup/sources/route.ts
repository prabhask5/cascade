import { setupSourcesRequestSchema } from "@cascade/shared/api";
import { authenticateOwner } from "@/lib/server/auth";
import { addFeed, addOpml, checkFeeds, seedSources } from "@/lib/server/feeds";
import { api, body, json } from "@/lib/server/http";
import { expect, fill, libraryState } from "@/lib/server/library";

export const POST = api(async (req) => {
  await authenticateOwner(req);
  const chosen = await body(req, setupSourcesRequestSchema, 6_000_000);
  await seedSources(chosen);
  expect([
    ...(chosen.wiki ? (["wiki"] as const) : []),
    ...(chosen.scp ? (["scp"] as const) : []),
    ...(chosen.tale ? (["tale"] as const) : []),
    ...(chosen.episodes ? (["episodes"] as const) : []),
  ]);
  // Beside the answer, not before it: the page shows how far it is.
  void fill();
  void (async () => {
    for (const address of chosen.feeds)
      await addFeed(address).catch((error) =>
        console.warn(`[setup] ${address}:`, error instanceof Error ? error.message : error),
      );
    if (chosen.opml)
      await addOpml(chosen.opml).catch((error) =>
        console.warn("[setup] OPML:", error instanceof Error ? error.message : error),
      );
    await checkFeeds();
  })();
  return json(await libraryState());
});
