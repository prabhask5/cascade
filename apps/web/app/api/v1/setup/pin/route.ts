import { createPinRequestSchema } from "@cascade/shared/api";
import { clearSessionCookies } from "@/lib/server/auth";
import { api, body, json, limit } from "@/lib/server/http";
import { createPin } from "@/lib/server/setup";

export const POST = api(async (req) => {
  limit(req, "setup", 40);
  const { pin, confirm } = await body(req, createPinRequestSchema);
  await createPin(pin, confirm);
  // A session from before a reset is over; its cookie would only lead the browser astray.
  return clearSessionCookies(json({ ok: true as const }));
});
