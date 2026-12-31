// The server, as the demo has it: in the page. Everything the app asks for is answered here, from what
// world.ts keeps, and it can be told to be unwell. While it stands in, no request for data leaves the
// browser.
import type {
  AudioState,
  CatalogueEntry,
  Connection,
  ConnectResponse,
  Item,
  LibraryState,
  MigrateResponse,
  Note,
  Session,
  SetupState,
  Source,
} from "@cascade/shared/api";
import { deviceName } from "@/lib/client/device";
import { VERSION } from "@/lib/version";
import { COUNTS, entry, itemOf, LIBRARY, type Sample, SAMPLES, source } from "./app";
import { bytesOf } from "./files";
import { changes, episodes, id, items, keep, sources, take, textOf, without, world } from "./world";

const TABLES = 9;
type Checks = ConnectResponse["checks"];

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

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const text = (words: string) =>
  new Response(words, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
const refuse = (code: string, message: string, status: number, seconds?: number) =>
  json({ error: { code, message, ...(seconds ? { retry_after_seconds: seconds } : {}) } }, status);

type Asked = Record<string, string | undefined> & {
  notes?: Note[];
  ids?: string[];
  numbers?: number[];
  count?: number;
  below?: boolean;
};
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
      "Publishable key",
      false,
      "That is a secret key, not the publishable key.",
      "The two may be swapped. The publishable key is the one called anon before.",
    );
  else if (/wrong/.test(anon) || !anon)
    say(
      "auth",
      "Publishable key",
      false,
      "Supabase did not accept the publishable key (HTTP 401).",
      "Copy it again from your Supabase settings (ANON_KEY in a self-hosted .env).",
    );
  else {
    say("auth", "Publishable key", true, "The auth service answers to the publishable key.");
    say("rest", "Database API", true, "The database API answers.");
  }
  const service = body.service_role_key ?? "saved";
  if (/wrong/.test(service) || !service)
    say(
      "service",
      "Secret key",
      false,
      "Supabase did not accept the secret key (HTTP 401).",
      "Copy it again. In a self-hosted .env it is SERVICE_ROLE_KEY, signed with that Supabase’s own JWT secret.",
    );
  else say("service", "Secret key", true, "The secret key works.");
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
/** Asked for from Settings: only what the tables lack. */
function updated(): MigrateResponse {
  const { schema_version: has = TABLES } = world.connection;
  const made = migrated();
  if (made.ok) delete world.connection.schema_version;
  return { ...made, applied: made.applied.filter((each) => each > (has ?? 0)) };
}
/** Each step on a line of its own, as it happens. */
function migrating(): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: unknown) =>
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        // Those that are there already are not made once more.
        const has = world.migrate === "well" && (world.pasted || world.setup.stage === "passcode");
        const steps = Array.from({ length: has ? 0 : TABLES }, (_, i) => ({
          version: i + 1,
          name: "",
        }));
        send({ type: "plan", steps });
        for (const { version } of world.migrate === "by hand" ? [] : steps) {
          send({ type: "step", version, status: "running" });
          await wait(900);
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
  const t = (performance.now() - world.began) / 1000;
  const whole = {
    wiki: [52679, 7],
    scp: [9990, 3.5],
    tale: [6858, 5],
    episodes: [904, 6],
  } as const;
  const all = (Object.keys(whole) as (keyof typeof whole)[]).filter(
    (id) => !world.not.includes(id),
  );
  const steps = all.map((id) => {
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

/** More stories than there were, and what the library has. */
let made = 0;
const more = () => import("./more");
async function deal(count: number, below: boolean): Promise<Response> {
  await wait(1100);
  if (world.deals === "nothing") return json({ dealt: 0, ready: 0 });
  const { MORE } = await more();
  const seen = new Set(items().map(({ title }) => title));
  const fresh = MORE.filter(([kind, title]) => !seen.has(title) && !world.not.includes(kind));
  const dealt = fresh.slice(0, Math.min(count, 4));
  for (const each of dealt) {
    const n = SAMPLES.length + 20 + made++;
    // The newest lies on top, and what is put under the table under all of it.
    keep.item({
      ...itemOf(each, n),
      dealt: below ? -n : 1000 + n,
      at: new Date().toISOString(),
    });
  }
  return json({ dealt: dealt.length, ready: 40 });
}
/** What an entry of the library is on the table, or off it, by now. */
const stands = (each: CatalogueEntry): CatalogueEntry => {
  const item = items().find((i) => i.id === each.item_id || i.title === each.title);
  return item
    ? { ...each, item_id: item.id, state: item.state, finished_at: item.finished_at, at: item.at }
    : each;
};
async function fetched(key: string): Promise<Response> {
  const { FETCHED } = await more();
  const { title, class: cls } = LIBRARY.find((e) => e.key === key) ?? {};
  await wait(2400);
  const item = keep.item({
    ...itemOf(SAMPLES[key.includes("scp-") ? 6 : 2] as Sample, 300 + made++),
    ...(title && { title }),
    ...(cls && { class: cls, label: `SCP page, ${cls}` }),
    at: new Date().toISOString(),
    ...FETCHED[key],
  });
  return json({ item, body: { id: item.id, html: textOf(item.id) ?? "", words: 100 } });
}
async function library_(asked: URLSearchParams): Promise<Response> {
  const q = asked.get("q")?.toLowerCase() ?? "";
  // The library knows what a page is about, not only its name.
  const about = (e: CatalogueEntry) =>
    `${e.title} ${["SCP-055", "SCP-3125", "We Need to Talk About Fifty-Five"].includes(e.title) ? "antimemetics" : ""}`.toLowerCase();
  if (q) await wait(world.searching);
  const found = asked.get("after_key")
    ? []
    : LIBRARY.map(stands).filter(
        (e) =>
          (q
            ? about(e).includes(q)
            : e.kind === asked.get("kind") && !e.state && (e.minutes || e.kind === "group")) &&
          (!asked.get("class") || e.class === asked.get("class")),
      );
  return json({ entries: found });
}
/** How far the server is with an episode: it gets it from the show's site first. */
const getting = new Map<number, number>();
function audio(number: number, begins: boolean): AudioState {
  if (begins && !getting.has(number)) getting.set(number, performance.now());
  const since = getting.get(number);
  const size = bytesOf(number);
  if (since === undefined)
    return { state: "none", size: null, have: 0, message: null } as AudioState;
  if (world.sound === "not there")
    return {
      state: "failed",
      size: null,
      have: 0,
      message: "The show’s site did not give it.",
    } as AudioState;
  const part = Math.min(1, (performance.now() - since) / 3000);
  return {
    state: part === 1 ? "ready" : "coming",
    size,
    have: Math.round(size * part),
    message: null,
  } as AudioState;
}
let tokens: {
  id: string;
  name: string;
  hint: string;
  created_at: string;
  last_used_at: string | null;
}[] = [];
let devices: Record<string, unknown>[] = [];
const now = () => new Date().toISOString();
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
/** As it is at the beginning of a visit. */
export function reset(): void {
  getting.clear();
  held = [904, 550];
  made = 0;
  tokens = [];
  devices = [
    {
      id: id(1),
      name: deviceName(),
      kind: "pwa",
      last_seen_at: now(),
      created_at: ago(90_000),
      current: true,
    },
    {
      id: id(2),
      name: "iPad",
      kind: "pwa",
      last_seen_at: ago(190),
      created_at: ago(70_000),
      current: false,
    },
    {
      id: id(3),
      name: "Windows, Firefox",
      kind: "web",
      last_seen_at: ago(4200),
      created_at: ago(60_000),
      current: false,
    },
  ];
}

/** What is about the owner's things: only for who is signed in. */
async function things(
  method: string,
  path: string,
  body: Asked,
  asked: URLSearchParams,
): Promise<Response | undefined> {
  if (path === "/sync") return json(changes(Number(asked.get("after") ?? 0)));
  if (path === "/notes") return json({ results: (body.notes ?? []).map(take) });
  if (path === "/items/bodies") {
    const ids = (body.ids ?? []).filter(
      (each) => textOf(each) !== undefined && !world.bare.includes(each),
    );
    return json({
      bodies: ids.map((each) => ({ id: each, html: textOf(each), words: 100 })),
      missing: [],
    });
  }
  if (path === "/table/deal") return deal(body.count ?? 20, body.below ?? false);
  if (path.endsWith("/next")) {
    const first = path.includes(id(3));
    return json({
      series: first ? "Antimemetics Division" : null,
      next: first
        ? stands(
            entry("scp:unforgettable", "tale", "Unforgettable, That’s What You Are", {
              author: "qntm",
              minutes: 12,
            }),
          )
        : null,
    });
  }
  if (path.startsWith("/items/")) {
    await wait(2400);
    if (world.text === "never")
      return refuse("upstream_error", "Wikipedia did not answer in time.", 503);
    const mine = path.slice(7);
    world.bare = world.bare.filter((each) => each !== mine);
    return json({ body: { id: mine, html: textOf(mine) ?? "", words: 100 } });
  }
  if (path === "/catalogue/counts") return json({ counts: COUNTS });
  if (path === "/catalogue/titles")
    return json({
      version: "demo",
      titles: LIBRARY.map(({ key, kind, title }) => [key, kind, title]),
    });
  if (path === "/catalogue/fetch") return fetched(body.key ?? "");
  if (path === "/catalogue") return library_(asked);
  if (path === "/episodes/list") {
    const known = (body.numbers ?? []).filter((n) => episodes().some((e) => e.number === n));
    for (const [i, number] of known.entries())
      take({ kind: "list", number, on: true, order: 100 + i, id: crypto.randomUUID(), at: now() });
    return json({ added: known.length, unknown: body.numbers?.filter((n) => !known.includes(n)) });
  }
  const [, number, fetch] = /^\/episodes\/(\d+)(\/fetch)?$/.exec(path) ?? [];
  if (number && fetch) return json(audio(Number(number), method === "POST"));
  if (number) return json(episodes().find((e) => e.number === Number(number)));
  if (path === "/sources/opml")
    return method === "GET"
      ? text('<?xml version="1.0"?><opml version="2.0"><body/></opml>')
      : json({ added: 2, already: 1, failed: ["https://gone.example/feed"] });
  if (path === "/sources") {
    await wait(900);
    const address = body.address ?? "";
    const name = address.replace(/^https?:\/\/(www\.)?|\/.*$/g, "");
    if (!/\w\.\w/.test(name) || /nothing/.test(name))
      return refuse("bad_request", `There is no feed at ${name}.`, 400);
    return json(
      keep.source({
        ...source(9, "feed", name, "Checked just now"),
        id: id(940 + ++made),
        address: `https://${name}/feed.xml`,
      }),
      201,
    );
  }
  const [, one, checks] = /^\/sources\/([^/]+)(\/check)?$/.exec(path) ?? [];
  const mine = sources().find((each) => each.id === one);
  if (mine) {
    if (checks) await wait(1300);
    const change: Partial<Source> = checks
      ? { last_error: null, subtitle: "Checked just now" }
      : method === "DELETE"
        ? { removed: true }
        : (body as object);
    return json(keep.source({ ...mine, ...change }));
  }
  if (path === "/devices") return json({ devices });
  if (path.startsWith("/devices/")) {
    devices = devices.filter((each) => !path.endsWith(String(each.id)));
    return json({ ok: true });
  }
  if (path === "/tokens" && method === "GET") return json({ tokens });
  if (path === "/tokens") {
    await wait(500);
    const [name, hint] = [body.name ?? "", "cr_4f1c"];
    tokens = [
      ...tokens,
      { id: id(700 + ++made), name, hint, created_at: now(), last_used_at: null },
    ];
    return json({ token: [hint, "9a72e6b0", "5d38c1f2", "7a90be64", "d8135a2e"].join("") }, 201);
  }
  if (path.startsWith("/tokens/")) {
    tokens = tokens.filter((each) => !path.endsWith(each.id));
    return json({ ok: true });
  }
  if (path === "/storage")
    return json(
      method === "GET"
        ? {
            episodes: held.map((each) => ({ number: each, bytes: bytesOf(each) })),
            pictures_bytes: 4e6,
            library_bytes: 9e7,
          }
        : ((held = []), { ok: true }),
    );
  if (path === "/export")
    return json({ app: "Cascade", exported_at: now(), items: items() satisfies Item[] });
  if (path === "/import") return json({ items: 214, listens: 31, sources: 4 });
}
let held = [904, 550];

async function answer(
  method: string,
  address: string,
  body: Asked,
  lines: boolean,
): Promise<Response> {
  const [path = "", search = ""] = address.split("?");
  await wait(path === "/setup/connect" ? 500 : path.endsWith("/connection") ? 80 : world.slow);
  if (method === "DELETE" && path.startsWith("/auth/passkeys/")) {
    world.passkeys = world.passkeys.filter((each) => !path.endsWith(each.id));
    return json({ ok: true });
  }
  if (path === "/health") return world.answers === "well" ? json({ status: "ok" }) : json({}, 502);
  // What stands in front of the server says that it is not there.
  if (world.answers === "gone")
    return new Response("Bad gateway", { status: 502, headers: { "Content-Type": "text/html" } });
  if (world.answers === "badly") return refuse("upstream_error", "Could not reach Supabase.", 503);
  const found = await things(method, path, body, new URLSearchParams(search));
  if (found) return found;
  switch (path) {
    case "/instance":
      return json({
        name: "Cascade",
        version: world.newer ?? VERSION,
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
      return json(updated());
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
        return is("That is the publishable key again. The secret key is the other one.");
      if (field === "anon_key" && value === key?.trim())
        return is("That is the secret key again. The publishable key is the other one.");
      if (/wrong/.test(value))
        return is("It was refused. Copy it again from your Supabase settings.");
      return at ? is() : json({ ok: null, message: "" });
    }
    case "/connection/test":
      return json({ ok: true, checks: connect({}) });
    case "/auth/passkey/options":
    case "/auth/passkeys/options":
      return json({ challenge: "ZGVtbw", user: { id: "ZGVtbw" } });
    case "/auth/passkey":
      world.signedIn = true;
      return json({ ok: true });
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
      return text(
        "-- Cascade: full database setup.\n-- Paste into your Supabase Studio SQL editor and run. Safe to run more than once.\nbegin;\ncreate table if not exists public.cr_schema_version (…);\n…\ncommit;",
      );
    case "/setup/passcode":
      world.passcode = body.passcode ?? "";
      world.setup = { ...world.setup, stage: "complete", passcode_reset: false };
      return json({ ok: true });
    case "/setup/sources":
      world.began = performance.now();
      without(
        ["wiki", "scp", "tale", "episodes"].filter(
          (id) => (body as Record<string, unknown>)[id] === false,
        ),
      );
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
      return json((await import("./traffic")).traffic(world.traffic));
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
      else world.signedIn = true;
      return json({ ok: true });
    }
    case "/auth/logout":
    case "/auth/logout-everywhere":
      world.signedIn = false;
      return json({ ok: true });
    case "/auth/session":
      return world.signedIn
        ? json({
            access_token: "demo",
            expires_at: 9e9,
            user_id: "demo",
            device_id: null,
            supabase_url: "",
            anon_key: "",
          } satisfies Session)
        : refuse("unauthorized", "The session has ended.", 401);
  }
  return method === "GET"
    ? refuse("not_found", "There is no more in the demo.", 404)
    : json({ ok: true });
}

/** What a phone does when it is asked to look at a face: it takes a moment, and says yes. */
const face = {
  get: async () => {
    await wait(900);
    if (world.face === "no") throw new DOMException("Closed again.", "NotAllowedError");
    return credential(world.passkeys[0]?.id ?? "demo-1");
  },
  create: async () => {
    await wait(1100);
    if (world.face === "no") throw new DOMException("Closed again.", "NotAllowedError");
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
