import { held, letGo } from "@/lib/server/audio";
import { authenticate } from "@/lib/server/auth";
import { api, json } from "@/lib/server/http";
import { picturesBytes } from "@/lib/server/pictures";
import { libraryBytes } from "@/lib/server/sources/scp";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await authenticate(req);
  return json({ episodes: held(), pictures_bytes: picturesBytes(), library_bytes: libraryBytes() });
});

export const DELETE = api(async (req) => {
  await authenticate(req);
  letGo(true);
  return json({ ok: true as const });
});
