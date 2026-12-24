import { changePinRequestSchema } from "@cascade/shared/api";
import { authenticate, changePin } from "@/lib/server/auth";
import { api, body, json } from "@/lib/server/http";

export const POST = api(async (req) => {
  await authenticate(req);
  const { current, pin, confirm } = await body(req, changePinRequestSchema);
  await changePin(req, current, pin, confirm);
  return json({ ok: true as const });
});
