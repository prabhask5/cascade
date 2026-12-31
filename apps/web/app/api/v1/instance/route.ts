import type { Instance } from "@cascade/shared/api";
import { api, json } from "@/lib/server/http";
import { setupState } from "@/lib/server/setup";
import { VERSION } from "@/lib/server/version";

export const dynamic = "force-dynamic";

/** The first thing a client asks, given only the address. Open to anyone, so it says nothing of the owner's. */
export const GET = api(() => {
  const state = setupState();
  const done = state.stage === "complete";
  return json({
    name: "Cascade",
    version: VERSION,
    api_version: 1,
    configured: done,
    stage: state.stage,
    passcode: done ? state.passcode : null,
    proof: ["passcode"],
    limits: { notes_per_request: 100, rows_per_pull: 2000, audio_piece_bytes: 4_194_304 },
  } satisfies Instance);
});
