// The server, as the demo has it: in the page. Setup, signing in, the lock and Connection ask it
// what they would ask the real one, and it can be told to be unwell. While it stands in, no
// request for data leaves the browser.
import { VERSION } from "@/lib/version";
import type { Begin } from "./demo";
import type {
  Connection,
  ConnectResponse,
  LibraryState,
  MigrateResponse,
  Passkey,
  SetupState,
} from "@cascade/shared/api";

export const DEMO_PASSCODE = "123456";
const TABLES = 9;
type Checks = ConnectResponse["checks"];

/** What it is like at the moment. A scene of the guide changes it before it begins. */
export const world = {
  /** Whether it answers at all; and if it does, whether it is the server as it should be. */
  answers: "well" as "well" | "badly" | "no",
  passcode: DEMO_PASSCODE,
  wrong: 0,
  closedUntil: 0,
  setup: {} as Partial<SetupState>,
  migrate: "well" as "well" | "fails" | "by hand" | "never",
  live: true,
  passkeys: [] as Passkey[],
  connection: {} as Partial<Connection>,
  /** What Connection sees: all well, or a moment ago it was not. */
  traffic: "well" as "well" | "slow" | "no answer",
  /** Its past is made up when it is first looked at. */
  seen: false,
  /** How the first filling of the library goes. */
  library: "well" as "well" | "one fails" | "stays",
  began: 0,
  /** How the app begins that setup, or signing in, leads to. */
  arrives: {} as Begin,
  /** So many times as fast: a journey that is gone through only to get somewhere. */
  hurry: 1,
};
const asNew = { ...world };
export const reset = (): void =>
  void Object.assign(world, asNew, { setup: {}, connection: {}, arrives: {} });

const setupState = (): SetupState => ({
  stage: "complete",
  unreadable: false,
  from_env: { supabase_url: false, anon_key: false, service_role_key: false, database_url: false },
  has_database_url: false,
  supabase_url: null,
  secret_from: "env",
  passcode: { length: world.passcode.length } as SetupState["passcode"],
  passcode_version: 1,
  passkeys: world.passkeys.map(({ id }) => id),
  passcode_reset: false,
  reset_passcode_env: false,
  ...world.setup,
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms / world.hurry));
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const refuse = (code: string, message: string, status: number, seconds?: number) =>
  json({ error: { code, message, ...(seconds ? { retry_after_seconds: seconds } : {}) } }, status);

type Asked = Record<string, string | undefined>;
/** Any address and any keys will do, unless they say that they are wrong. */
function connect(body: Asked): Checks {
  const checks: Checks = [];
  const say = (
    id: Checks[number]["id"],
    label: string,
    ok: boolean,
    message: string,
    hint?: string,
  ) => void checks.push({ id, label, ok, message, ...(hint ? { hint } : {}) });
  const url = (body.supabase_url ?? "https://supabase.example.com").trim();
  if (!/^(https?:\/\/)?[\w-]+(\.[\w-]+)+/.test(url)) {
    say(
      "url",
      "Address",
      false,
      "That is not an address.",
      "It looks like https://supabase.example.com.",
    );
    return checks;
  }
  if (/wrong|localhost|127\./.test(url)) {
    say(
      "url",
      "Address",
      false,
      `Could not reach ${url} (ECONNREFUSED).`,
      "Check the address, and that this server can reach it.",
    );
    return checks;
  }
  const at = `https://${url.replace(/^https?:\/\//, "").replace(/\/(rest|auth)\/v1.*$|\/+$/g, "")}`;
  say(
    "url",
    "Address",
    true,
    at === url ? `Reached ${at}.` : `Found Supabase at ${at} (you entered ${url}).`,
  );
  const anon = body.anon_key ?? "saved";
  if (/service/.test(anon))
    say(
      "auth",
      "Anon key",
      false,
      "That is a service role key, not the anon key.",
      "The two look alike, and may be swapped. The anon key is the public one.",
    );
  else if (/wrong/.test(anon) || !anon)
    say(
      "auth",
      "Anon key",
      false,
      "Supabase did not accept the anon key (HTTP 401).",
      "Copy it again from your Supabase settings (ANON_KEY in a self-hosted .env).",
    );
  else {
    say("auth", "Anon key", true, "The auth service answers to the anon key.");
    say("rest", "Database API", true, "The database API answers.");
  }
  const service = body.service_role_key ?? "saved";
  if (/wrong/.test(service) || !service)
    say(
      "service",
      "Service role key",
      false,
      "Supabase did not accept the service role key (HTTP 401).",
      "Copy SERVICE_ROLE_KEY again. It must be signed with this Supabase’s own JWT secret.",
    );
  else say("service", "Service role key", true, "The service role key works.");
  if (body.database_url && !/^postgres(ql)?:\/\//.test(body.database_url))
    say(
      "postgres",
      "Postgres connection",
      false,
      "It begins with postgres:// or postgresql://.",
      "It looks like postgresql://postgres:password@host:5432/postgres.",
    );
  else if (body.database_url) say("postgres", "Postgres connection", true, "Postgres answers.");
  if (checks.every((c) => c.ok))
    say(
      "live",
      "Live updates",
      world.live,
      world.live
        ? "Changes are told as they happen."
        : "Your Supabase does not tell of changes as they happen. Cascade asks by itself instead.",
    );
  return checks;
}

function migrated(): MigrateResponse {
  const ok = world.migrate === "well";
  if (ok) world.setup = { ...world.setup, stage: "passcode" };
  return {
    ok,
    method: world.migrate === "by hand" ? "manual" : "pg-meta",
    applied: ok ? Array.from({ length: TABLES }, (_, i) => i + 1) : [],
    schema_version: ok ? TABLES : world.migrate === "by hand" ? 0 : 1,
    latest_version: TABLES,
    message: ok
      ? `The database is ready (schema version ${TABLES}).`
      : world.migrate === "by hand"
        ? "Cascade’s tables were not found. Run the SQL in your Supabase SQL editor, then check again."
        : "Migration 2 (sync) failed: permission denied for schema public",
    state: setupState(),
  };
}
/** Each step on a line of its own, as it happens. */
function migrating(): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: unknown) =>
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        const steps = Array.from({ length: TABLES }, (_, i) => ({ version: i + 1, name: "" }));
        send({ type: "plan", steps });
        for (const { version } of world.migrate === "by hand" ? [] : steps) {
          send({ type: "step", version, status: "running" });
          await wait(900);
          if (world.migrate === "never") await wait(1e8);
          if (world.migrate === "fails" && version === 2) break;
          send({ type: "step", version, status: "done" });
        }
        send({ type: "result", ...migrated() });
        controller.close();
      },
    }),
    { headers: { "Content-Type": "application/x-ndjson" } },
  );
}

function library(): LibraryState {
  const t = world.library === "stays" ? 3 : ((Date.now() - world.began) / 1000) * world.hurry;
  const whole = {
    wiki: [52679, 7],
    scp: [9990, 3.5],
    tale: [6858, 5],
    episodes: [904, 6],
  } as const;
  const steps = (Object.keys(whole) as (keyof typeof whole)[]).map((id) => {
    const [count, seconds] = whole[id];
    const part = Math.min(1, t / seconds);
    const failed = world.library === "one fails" && id === "episodes" && t > 3;
    return {
      id,
      state: failed ? ("failed" as const) : part === 1 ? ("done" as const) : ("working" as const),
      count: failed ? 0 : Math.round(count * part),
      message: null,
    };
  });
  const ready = Math.min(24, Math.floor(Math.max(0, t - 3) * 4));
  return { steps, ready, done: ready >= 24 };
}

async function answer(
  method: string,
  path: string,
  body: Asked,
  lines: boolean,
): Promise<Response> {
  await wait(path === "/setup/connect" ? 500 : path.endsWith("/connection") ? 80 : 160);
  if (method === "DELETE" && path.startsWith("/auth/passkeys/")) {
    world.passkeys = world.passkeys.filter((each) => !path.endsWith(each.id));
    return json({ ok: true });
  }
  if (path === "/health") return world.answers === "well" ? json({ status: "ok" }) : json({}, 502);
  if (world.answers === "badly") return refuse("upstream_error", "Could not reach Supabase.", 503);
  switch (path) {
    case "/instance":
      return json({
        name: "Cascade",
        version: VERSION,
        passcode: { length: world.passcode.length },
      });
    case "/setup/state":
      return json(setupState());
    case "/setup/connect": {
      const checks = connect(body);
      const ok = checks.every((c) => c.ok || c.id === "live");
      if (ok)
        world.setup = {
          ...world.setup,
          stage: "database",
          unreadable: false,
          supabase_url:
            checks[0]?.message
              .split(" ")
              .find((w) => w.startsWith("http"))
              ?.replace(/\.$/, "") ?? null,
        };
      return json({ ok, checks, state: setupState() });
    }
    case "/setup/migrate":
      if (lines) return migrating();
      await wait(1800);
      return json(migrated());
    case "/setup/check": {
      const { field = "", supabase_url: at = "", anon_key: anon, service_role_key: key } = body;
      const value = (body[field] ?? "").trim();
      const is = (message = "") => json({ ok: !message, message });
      if (field === "supabase_url")
        return is(
          !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+/.test(value)
            ? "That is not an address. It looks like https://database.example.com."
            : /wrong/.test(value)
              ? "Nothing answers there (ECONNREFUSED)."
              : "",
        );
      if (field === "service_role_key" && value === anon?.trim())
        return is("That is the anon key again. The service role key is the other one.");
      if (field === "anon_key" && value === key?.trim())
        return is("That is the service role key again. The anon key is the other one.");
      if (/wrong/.test(value))
        return is("It was refused. Copy it again from your Supabase settings.");
      return at ? is() : json({ ok: null, message: "" });
    }
    case "/connection/test":
      return json({ ok: true, checks: connect({}) });
    case "/auth/passkey/options":
    case "/auth/passkeys/options":
      return json({ challenge: "ZGVtbw", user: { id: "ZGVtbw" } });
    case "/auth/passkeys": {
      if (method === "GET") return json({ passkeys: world.passkeys });
      const made = {
        id: `demo-${world.passkeys.length + 1}`,
        name: body.name ?? "This device",
        host: location.hostname,
        created_at: new Date().toISOString(),
        last_used_at: null,
      };
      world.passkeys = [...world.passkeys, made];
      return json(made, 201);
    }
    case "/setup/sql":
      return new Response(
        "-- Cascade: full database setup.\n-- Paste into your Supabase Studio SQL editor and run. Safe to run more than once.\nbegin;\ncreate table if not exists public.cr_schema_version (…);\n…\ncommit;",
        { headers: { "Content-Type": "text/plain" } },
      );
    case "/setup/passcode":
      world.passcode = body.passcode ?? "";
      world.setup = { ...world.setup, stage: "complete", passcode_reset: false };
      return json({ ok: true });
    case "/setup/sources":
      world.began = Date.now();
      return json(library());
    case "/setup/library":
      return json(library());
    case "/setup/connection":
      return json({
        supabase_url: "https://supabase.example.com",
        reachable: true,
        schema_version: TABLES,
        latest_version: TABLES,
        has_database_url: true,
        secret_from: "file",
        reset_passcode_env: false,
        version: VERSION,
        ...world.connection,
      } satisfies Connection);
    case "/connection":
      return json((await import("./demo-traffic")).traffic(world.traffic));
    case "/auth/passcode":
    case "/auth/passcode/change": {
      const passcode = body.current ?? body.passcode;
      const left = Math.ceil((world.closedUntil - Date.now()) / 1000);
      if (left > 0)
        return refuse("locked", `Too many attempts. Try again in ${left} seconds.`, 423, left);
      if (passcode !== world.passcode) {
        if (++world.wrong < 5) return refuse("unauthorized", "Not that one.", 401);
        world.closedUntil = Date.now() + 30_000;
        return refuse("locked", "Too many attempts. Try again in 30 seconds.", 423, 30);
      }
      world.wrong = 0;
      if (path.endsWith("change")) world.passcode = body.passcode ?? "";
      return json({ ok: true });
    }
    case "/auth/session":
      return json({
        access_token: "demo",
        expires_at: 9e9,
        user_id: "demo",
        device_id: null,
        supabase_url: "",
        anon_key: "",
      });
  }
  return method === "GET"
    ? refuse("not_found", "There is no more in the demo.", 404)
    : json({ ok: true });
}

/** What a phone does when it is asked to look at a face: it takes a moment, and says yes. */
const face = {
  get: async () => {
    await wait(900);
    return credential(world.passkeys[0]?.id ?? "demo-1");
  },
  create: async () => {
    await wait(1100);
    return credential(`demo-${world.passkeys.length + 1}`);
  },
};
const credential = (id: string) => ({
  id,
  type: "public-key",
  response: {},
  getClientExtensionResults: () => ({}),
});

/** Stands in for the server from now on, for as long as this page is open. */
export function standIn(): void {
  Object.defineProperty(navigator, "credentials", { value: face, configurable: true });
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/"))
      return real(input, init);
    if (world.answers === "no") {
      await wait(200);
      throw new TypeError("Failed to fetch");
    }
    return answer(
      init?.method ?? "GET",
      url.pathname.replace("/api/v1", "") + url.search,
      typeof init?.body === "string" ? (JSON.parse(init.body) as Asked) : {},
      new Headers(init?.headers).get("Accept") === "application/x-ndjson",
    );
  };
}
