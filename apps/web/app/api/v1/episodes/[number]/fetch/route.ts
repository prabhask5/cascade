import { audioState, fetchAudio } from "@/lib/server/audio";
import { authenticate } from "@/lib/server/auth";
import { episodeNumber } from "@/lib/server/episodes";
import { api, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = api<{ number: string }>(async (req, params) => {
  await authenticate(req);
  return json(audioState(episodeNumber(params.number)));
});

export const POST = api<{ number: string }>(async (req, params) => {
  await authenticate(req);
  return json(await fetchAudio(episodeNumber(params.number)));
});
