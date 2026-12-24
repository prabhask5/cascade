import { ensureActs } from "@/lib/server/audio";
import { authenticate } from "@/lib/server/auth";
import { episodeNumber, oneEpisode } from "@/lib/server/episodes";
import { api, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = api<{ number: string }>(async (req, params) => {
  const caller = await authenticate(req);
  const number = episodeNumber(params.number);
  await ensureActs(number);
  return json(await oneEpisode(caller.supabase, number));
});
