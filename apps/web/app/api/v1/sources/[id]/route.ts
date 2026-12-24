import { changeSourceRequestSchema } from "@cascade/shared/api";
import { z } from "zod";
import { authenticate } from "@/lib/server/auth";
import { changeSource, removeFeed } from "@/lib/server/feeds";
import { api, body, json } from "@/lib/server/http";
import { fill } from "@/lib/server/library";

export const PATCH = api<{ id: string }>(async (req, { id }) => {
  await authenticate(req);
  const change = await body(req, changeSourceRequestSchema);
  const source = await changeSource(z.uuid().parse(id), change);
  // One switched on for the first time has nothing in the catalogue yet.
  if (change.enabled && source.kind !== "feed") void fill();
  return json(source);
});

export const DELETE = api<{ id: string }>(async (req, { id }) => {
  await authenticate(req);
  await removeFeed(z.uuid().parse(id));
  return json({ ok: true as const });
});
