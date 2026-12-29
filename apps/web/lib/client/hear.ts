// Hears of changes on other devices as they happen: that there is one, and never what.
import { listen } from "@cascade/local/realtime";
import { currentSession } from "./api";
import { log, watch } from "./watch";

export const hear = (changed: () => void): (() => void) =>
  listen(
    async () => {
      const s = await currentSession();
      return {
        url: s.supabase_url,
        anonKey: s.anon_key,
        token: s.access_token,
        expiresAt: s.expires_at,
      };
    },
    changed,
    {
      on: (on) => (watch.live = { ...watch.live, on }),
      heard: (table, { state, kept, device }) => {
        const at = Date.now();
        watch.live = { on: true, heard: watch.live.heard + 1, last: at };
        const path = `${table} ${kept && state === "later" ? "saved" : (state ?? "")} ${device ?? ""}`;
        log({ at, method: "LIVE", path, status: null, ms: 0 });
      },
    },
  );
