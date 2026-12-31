import { decodeJwt } from "./supabase";
import { normalizeSupabaseUrl } from "./url";

export interface Check {
  /** `live`: whether changes are told as they happen. Cascade works without it, and says so. */
  id: "url" | "auth" | "rest" | "service" | "postgres" | "live";
  label: string;
  ok: boolean;
  message: string;
  /** What to do about it. */
  hint?: string;
}
/** Everything Cascade cannot do without. */
export const passes = (checks: Check[]) => checks.every((check) => check.ok || check.id === "live");

type Answer = { status: number; body: string } | { error: string };
export async function get(url: string, key: string): Promise<Answer> {
  try {
    const res = await fetch(url, {
      headers: key ? { apikey: key, Authorization: `Bearer ${key}` } : {},
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    return { status: res.status, body: (await res.text()).slice(0, 2000) };
  } catch (err) {
    const e = err as Error & { cause?: { code?: string } };
    return { error: e.name === "TimeoutError" ? "timed out" : (e.cause?.code ?? e.message) };
  }
}

export function roleOf(key: string): string | null {
  if (key.startsWith("sb_publishable_")) return "anon";
  if (key.startsWith("sb_secret_")) return "service_role";
  const role = decodeJwt(key)?.role;
  return typeof role === "string" ? role : null;
}

/** True when a 401 or 403 is about the key itself, and not about what the key may read. */
function keyRejected({ status, body }: { status: number; body: string }): boolean {
  if (status !== 401 && status !== 403) return false;
  return (
    /JWSError|JWT|PGRST30\d|invalid api key|no api key|invalid authentication|unauthorized/i.test(
      body,
    ) || body.trim() === ""
  );
}

/**
 * Checks a Supabase connection the way setup reports it: one plain result per check, and what
 * to do about each that fails.
 */
export async function probeSupabase(input: {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}): Promise<{ url: string | null; checks: Check[] }> {
  const checks: Check[] = [];
  const say = (id: Check["id"], label: string, ok: boolean, message: string, hint?: string) =>
    void checks.push({ id, label, ok, message, ...(hint ? { hint } : {}) });
  const url = normalizeSupabaseUrl(input.url);
  if (!url) {
    say(
      "url",
      "Address",
      false,
      input.url.trim() ? "That is not an address." : "Enter the address of your Supabase.",
      "It looks like https://supabase.example.com.",
    );
    return { url, checks };
  }
  const health = await get(`${url}/auth/v1/health`, input.anonKey);
  if ("error" in health) {
    say(
      "url",
      "Address",
      false,
      `Could not reach ${url} (${health.error}).`,
      "Check the address, and that this server can reach it. If Supabase runs on the same machine, use its public address and not localhost.",
    );
    return { url, checks };
  }
  const entered = input.url.trim().replace(/\/+$/, "");
  say(
    "url",
    "Address",
    true,
    url === entered ? `Reached ${url}.` : `Found Supabase at ${url} (you entered ${entered}).`,
  );

  const anonRole = roleOf(input.anonKey);
  const isAuth = health.status === 200 && /gotrue|"version"|"name"/i.test(health.body);
  if (!input.anonKey) say("auth", "Publishable key", false, "Enter the publishable key.");
  else if (anonRole === "service_role")
    say(
      "auth",
      "Publishable key",
      false,
      "That is a secret key, not the publishable key.",
      "The two may be swapped. The publishable key is the one called anon before.",
    );
  else if (isAuth)
    say("auth", "Publishable key", true, "The auth service answers to the publishable key.");
  else if (health.status === 401 || health.status === 403)
    say(
      "auth",
      "Publishable key",
      false,
      `Supabase did not accept the publishable key (HTTP ${health.status}).`,
      "Copy it again from your Supabase settings (ANON_KEY in a self-hosted .env).",
    );
  else
    say(
      "auth",
      "Publishable key",
      false,
      `${url}/auth/v1/health answered HTTP ${health.status}, which is not a Supabase.`,
      "Use the address of its API (the gateway, often port 8000), not that of the Studio dashboard.",
    );

  if (input.anonKey && anonRole !== "service_role") {
    const rest = await get(`${url}/rest/v1/`, input.anonKey);
    // Some hide the root of the API from anon: anything but an error about the key will do.
    if ("error" in rest)
      say("rest", "Database API", false, `The database API did not answer (${rest.error}).`);
    else if (rest.status < 500 && !keyRejected(rest) && rest.status !== 404)
      say("rest", "Database API", true, "The database API answers.");
    else if (rest.status === 401 || rest.status === 403)
      say(
        "rest",
        "Database API",
        false,
        `The database API did not accept the publishable key (HTTP ${rest.status}).`,
        "The key must belong to this Supabase, and be copied in full.",
      );
    else
      say(
        "rest",
        "Database API",
        false,
        `The database API answered HTTP ${rest.status}.`,
        "PostgREST may be down, or the address is of something other than Supabase’s API.",
      );
  }

  const serviceRole = roleOf(input.serviceRoleKey);
  if (!input.serviceRoleKey) say("service", "Secret key", false, "Enter the secret key.");
  else if (serviceRole === "anon")
    say(
      "service",
      "Secret key",
      false,
      "That is a publishable key, not the secret key.",
      "Use the secret key (SERVICE_ROLE_KEY in a self-hosted .env). It is kept on this server alone, encrypted.",
    );
  else {
    // Asking for a user that cannot exist: 404 proves the key may, and lists nobody.
    const admin = await get(
      `${url}/auth/v1/admin/users/00000000-0000-0000-0000-000000000000`,
      input.serviceRoleKey,
    );
    if ("error" in admin)
      say("service", "Secret key", false, `The admin API did not answer (${admin.error}).`);
    else if (admin.status === 404 || admin.status === 200)
      say("service", "Secret key", true, "The secret key works.");
    else
      say(
        "service",
        "Secret key",
        false,
        `Supabase did not accept the secret key (HTTP ${admin.status}).`,
        "Copy it again. In a self-hosted .env it is SERVICE_ROLE_KEY, signed with that Supabase’s own JWT secret.",
      );
  }
  if (!passes(checks)) return { url, checks };
  const live = await answersLive(url, input.anonKey);
  say(
    "live",
    "Live updates",
    live,
    live
      ? "Changes are told as they happen."
      : "Your Supabase does not tell of changes as they happen. Cascade asks every thirty seconds instead.",
  );
  return { url, checks };
}

/** Whether Supabase Realtime lets a channel be joined. */
function answersLive(url: string, anonKey: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new WebSocket(
      `${url.replace(/^http/, "ws")}/realtime/v1/websocket?apikey=${encodeURIComponent(anonKey)}&vsn=1.0.0`,
    );
    const done = (answered: boolean) => {
      clearTimeout(timer);
      socket.close();
      resolve(answered);
    };
    const timer = setTimeout(() => done(false), 5000);
    socket.onopen = () =>
      socket.send(
        JSON.stringify({
          topic: "realtime:cascade-setup",
          event: "phx_join",
          payload: {},
          ref: "1",
        }),
      );
    socket.onmessage = (message) => {
      const { event, payload } = JSON.parse(String(message.data)) as {
        event?: string;
        payload?: { status?: string };
      };
      if (event === "phx_reply") done(payload?.status === "ok");
    };
    socket.onerror = () => done(false);
  });
}
