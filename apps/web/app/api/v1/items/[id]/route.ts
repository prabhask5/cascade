import { z } from "zod";
import { authenticate } from "@/lib/server/auth";
import { api, ApiError, json } from "@/lib/server/http";
import { bodyOf, itemById } from "@/lib/server/items";

export const dynamic = "force-dynamic";

export const GET = api<{ id: string }>(async (req, { id }) => {
  await authenticate(req);
  const found = await itemById(z.uuid().parse(id));
  if (!found) throw new ApiError("not_found", "There is no such item.");
  const text = await bodyOf(found);
  const { key: _, ...item } = found;
  return json({ item, body: text });
});
