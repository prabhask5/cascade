import { episodesQuerySchema, type Episode, type Listen } from "@cascade/shared/api";
import { authenticate } from "@/lib/server/auth";
import { listEpisodes } from "@/lib/server/episodes";
import { api, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const caller = await authenticate(req);
  const query = episodesQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const episodes: (Episode & { listen: Listen | null })[] = await listEpisodes(
    caller.supabase,
    query,
  );
  return json({ episodes });
});
