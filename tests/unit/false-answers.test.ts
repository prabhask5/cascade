// What something else says in Supabase's place (a gateway that is starting, a proxy that has lost its way)
// is not the database's word: nothing is saved, empty, stopped or signed out by it. And where one of several
// steps failed, the same request sent again does the rest. The server's own routes, against a small
// Supabase that keeps its rows and gives such an answer on request.
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

process.env.CASCADE_DATA_DIR = mkdtempSync(join(tmpdir(), "cascade-false-"));
/** Quick: what is tried here is what the answers are taken for. The real one is tried in e2e/proof.spec.ts. */
vi.mock("@web/lib/server/passcode", async (original) => {
  const { createHash } = await import("node:crypto");
  const quick = (text: string) => `quick ${createHash("sha256").update(text).digest("hex")}`;
  return {
    ...(await original<object>()),
    hashPasscode: async (text: string) => quick(text),
    verifyPasscode: async (hash: string, text: string) => hash === quick(text),
  };
});

const PASSCODE = "246810";
const [OWNER, TOKEN, LAPTOP, SESSION, NOBODY] = [..."12345"].map(
  (n) => `${n.repeat(8)}-0000-4000-8000-000000000000`,
) as [string, string, string, string, string];

// ── a small Supabase ────────────────────────────────────────────────────────
type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
let sessions: Set<string>;
let password: string;
/** What is said in the place of an answer, by the method and the table or function that is asked for. */
let wrong: Record<string, Answer>;
type Answer = (typeof FALSE)[number];
const FALSE = ["broken", "empty", "lost", "none", "starting", "odd"] as const;
const SAID: Record<Answer, [number, string]> = {
  broken: [500, `{"message":"the database is away"}`],
  empty: [200, ""],
  lost: [404, ""],
  none: [404, "[]"],
  starting: [200, `{"status":"starting"}`],
  odd: [200, `[{"status":"starting"}]`],
};

const part = (what: object) => Buffer.from(JSON.stringify(what)).toString("base64url");
const jwt = (session_id: string) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${part({})}.${part({ sub: OWNER, exp, session_id })}.x`;
};
const sessionOf = (req: http.IncomingMessage) =>
  JSON.parse(Buffer.from(req.headers.authorization!.split(".")[1]!, "base64url").toString())
    .session_id as string;

/** Of a table's rows, those that are asked for. */
const matches = (row: Row, params: URLSearchParams) =>
  [...params].every(([column, filter]) => {
    const value = row[column] ?? null;
    if (filter === "is.null") return value === null;
    if (filter.startsWith("eq.")) return String(value) === filter.slice(3);
    if (filter.startsWith("in.(")) return filter.slice(4, -1).split(",").includes(String(value));
    return true;
  });

const server = http.createServer(async (req, res) => {
  let text = "";
  for await (const piece of req) text += piece;
  const url = new URL(req.url!, "http://supabase.test");
  const method = req.method!;
  const name = url.pathname.replace(/^\/(rest|auth)\/v1\//, "").replace(/\/[0-9a-f-]{36}$/, "");
  const say = (status: number, what?: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(what === undefined ? "" : typeof what === "string" ? what : JSON.stringify(what));
  };
  const how = wrong[`${method} ${name}`];
  if (how) return say(...SAID[how]);
  const over = () => say(403, { code: "session_not_found", message: "Session not found" });

  if (name === "token" && url.searchParams.get("grant_type") === "refresh_token") {
    const id = (JSON.parse(text) as { refresh_token: string }).refresh_token;
    if (!sessions.has(id))
      return say(400, { code: "refresh_token_not_found", message: "Invalid Refresh Token" });
    const user = { id: OWNER };
    return say(200, { access_token: jwt(id), refresh_token: id, expires_in: 3600, user });
  }
  if (name === "token") {
    const grant = JSON.parse(text) as { password?: string };
    if (grant.password !== password) return say(400, { code: "invalid_credentials" });
    const id = randomUUID();
    sessions.add(id);
    const user = { id: OWNER };
    return say(200, { access_token: jwt(id), refresh_token: id, expires_in: 3600, user });
  }
  if (name === "user") return sessions.has(sessionOf(req)) ? say(200, { id: OWNER }) : over();
  if (name === "logout") {
    if (!sessions.delete(sessionOf(req))) return over();
    if (url.searchParams.get("scope") === "global") sessions.clear();
    return say(204);
  }
  if (name === "admin/users") {
    if (!url.pathname.endsWith(OWNER))
      return say(404, { code: "user_not_found", message: "User not found" });
    // As the auth server does it: with a new password every session is over.
    password = (JSON.parse(text) as { password: string }).password;
    sessions.clear();
    return say(200, { id: OWNER });
  }
  if (url.pathname === "/pg/query") {
    const { query } = JSON.parse(text) as { query: string };
    const id = /auth\.sessions where id = '([^']+)'/.exec(query)?.[1];
    return say(200, id ? [{ gone: Number(sessions.delete(id)) }] : [{ ok: 1 }]);
  }
  if (name === "rpc/cr_apply_notes") {
    const { notes } = JSON.parse(text) as { notes: unknown[] };
    return say(
      200,
      notes.map(() => ({ status: "applied" })),
    );
  }
  if (name === "rpc/cr_pull") return say(200, { seq: 1, more: false });
  if (name.startsWith("rpc/")) return say(204);

  const table = (tables[name] ??= []);
  const mine = table.filter((row) => matches(row, url.searchParams));
  if (method === "POST") {
    const row = { id: randomUUID(), created_at: new Date().toISOString(), ...JSON.parse(text) };
    table.push(row);
    mine.splice(0, mine.length, row);
  }
  if (method === "PATCH") for (const row of mine) Object.assign(row, JSON.parse(text));
  if (method === "DELETE") tables[name] = table.filter((row) => !mine.includes(row));
  if (method !== "GET" && !req.headers.prefer?.includes("return=representation"))
    return say(method === "POST" ? 201 : 204);
  const range = { "content-range": mine.length ? `0-${mine.length - 1}/*` : "*/*" };
  const isOne = req.headers.accept?.includes("vnd.pgrst.object");
  if (isOne && mine.length !== 1) return say(406, { code: "PGRST116", message: "Not one row" });
  return say(method === "POST" ? 201 : 200, isOne ? mine[0] : mine, range);
});
await new Promise<void>((up) => server.listen(0, "127.0.0.1", up));
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

// ── the server ──────────────────────────────────────────────────────────────
const { updateStoredConfig, readStoredConfig } = await import("@web/lib/server/config");
const { hashPasscode } = await import("@web/lib/server/passcode");
const { resetRateLimits } = await import("@web/lib/server/rate-limit");
const { createPasscode } = await import("@web/lib/server/setup");
const { adminClient, tokenClient } = await import("@web/lib/server/supabase");
const tokens = await import("@web/app/api/v1/tokens/route");
const oneToken = await import("@web/app/api/v1/tokens/[id]/route");
const devices = await import("@web/app/api/v1/devices/route");
const device = await import("@web/app/api/v1/devices/[id]/route");
const leave = await import("@web/app/api/v1/auth/logout/route");
const leaveAll = await import("@web/app/api/v1/auth/logout-everywhere/route");
const exported = await import("@web/app/api/v1/export/route");
const settings = await import("@web/app/api/v1/settings/route");
const notes = await import("@web/app/api/v1/notes/route");
const sync = await import("@web/app/api/v1/sync/route");
const episode = await import("@web/app/api/v1/episodes/[number]/route");
const connection = await import("@web/app/api/v1/connection/route");
const feeds = await import("@web/lib/server/feeds");
const items = await import("@web/lib/server/items");
const { watch } = await import("@web/lib/server/watch");

const config = {
  supabaseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
  supabaseAnonKey: "anon",
  supabaseServiceRoleKey: "service",
  schemaVerified: true,
  ownerUserId: OWNER,
  ownerPassword: "the owner's",
  passcodeHash: await hashPasscode(PASSCODE),
  passcodeShape: { kind: "digits" as const, length: 6 },
  setupCompletedAt: new Date().toISOString(),
};
const hashOf = async (token: string) =>
  (await import("node:crypto")).createHash("sha256").update(token).digest("hex");
const tokenHash = await hashOf("cr_good");

let from = 0;
/** `as`: an API token with the passcode beside it, or the session of a laptop: sent along, or behind its browser's cookie. */
async function ask(
  route: unknown,
  { as = "token", method = "POST", id = TOKEN, body = {} as object } = {},
) {
  const isRead = method === "GET";
  const sent = as === "token" ? { ...body, proof: { passcode: PASSCODE } } : body;
  const req = Object.assign(
    new Request("http://app.test/api/v1/x", {
      method,
      headers: {
        ...(as === "cookie"
          ? {}
          : { authorization: `Bearer ${as === "token" ? "cr_good" : jwt(SESSION)}` }),
        "x-forwarded-for": `10.1.${Math.floor(++from / 250)}.${from % 250}`,
      },
      ...(isRead ? {} : { body: JSON.stringify(sent) }),
    }),
    {
      nextUrl: new URL("http://app.test/api/v1/x"),
      cookies: {
        has: () => as === "cookie",
        get: () => (as === "cookie" ? { value: SESSION } : undefined),
      },
    },
  );
  const res = await (route as (...all: unknown[]) => Promise<Response>)(req, {
    params: Promise.resolve({ id, number: id }),
  });
  const said = await res.text();
  const json = said ? JSON.parse(said) : null;
  return { status: res.status, code: json?.error?.code as string | undefined, json };
}
const AWAY = { status: 503, code: "upstream_error" };

const rowOf = (table: string, id: string) => tables[table]!.find((row) => row.id === id);
const isListed = (id: string) => {
  const row = rowOf("cr_devices", id);
  return row !== undefined && !row.revoked_at;
};
function begin() {
  const now = new Date().toISOString();
  const token = { id: TOKEN, user_id: OWNER, token_hash: tokenHash, revoked_at: null };
  const times = { last_seen_at: now, created_at: now, revoked_at: null };
  const laptop = { id: LAPTOP, user_id: OWNER, name: "Laptop", kind: "web", ...times };
  tables = {
    cr_api_tokens: [
      { ...token, name: "iPhone", hint: "cr_good", last_used_at: now, created_at: now },
    ],
    cr_devices: [{ ...laptop, auth_session_id: SESSION }],
    cr_settings: [{ user_id: OWNER, text_size: 19 }],
    cr_episodes: [{ number: 1, title: "A lost umbrella" }],
    cr_listens: [],
  };
  sessions = new Set([SESSION]);
  password = config.ownerPassword;
  wrong = {};
  updateStoredConfig(config);
  resetRateLimits();
}

/**
 * Whichever step fails, and however: nobody is told that it is done. Then the same once more, with
 * everything well.
 */
async function finishes(
  steps: string[],
  act: () => Promise<{ status: number; code?: string }>,
  isDone: () => boolean,
  again = act,
) {
  for (const step of steps)
    for (const how of FALSE) {
      // (supabase-js asks for half a minute whether that is over.)
      if (step === "POST token" && how === "broken") continue;
      begin();
      expect(isDone()).toBe(false);
      wrong = { [step]: how };
      const { status, code } = await act();
      expect({ status, code }, `${step} ${how}`).toEqual(AWAY);
      wrong = {};
      expect((await again()).status, `${step} ${how}, again`).toBe(200);
      expect(isDone(), `${step} ${how}, again`).toBe(true);
    }
}

// (Each step fails in six ways, and is done again.)
describe("an answer that is not Supabase's", { timeout: 30_000 }, () => {
  beforeEach(() => {
    begin();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("saves and reads nothing", async () => {
    const note = { kind: "settings", at: new Date().toISOString(), changes: { text_size: 25 } };
    const read = { as: "session", method: "GET" };
    for (const how of FALSE) {
      wrong = { "POST rpc/cr_apply_notes": how, "POST rpc/cr_pull": how };
      for (const [what, route, asked] of [
        ["settings", settings.PATCH, { ...read, method: "PATCH", body: { text_size: 25 } }],
        ["notes", notes.POST, { as: "session", body: { notes: [{ id: LAPTOP, ...note }] } }],
        ["sync", sync.GET, read],
      ] as const)
        expect(await ask(route, asked), `${what} ${how}`).toMatchObject(AWAY);
      if (how !== "odd") {
        wrong = { "GET cr_episodes": how };
        expect(await ask(episode.GET, { ...read, id: "1" }), how).toMatchObject(AWAY);
        wrong = { "GET cr_settings": how };
        expect(await ask(settings.GET, read), how).toMatchObject(AWAY);
        expect(await ask(exported.GET, read), how).toMatchObject(AWAY);
      }
      // What is not there any more is a 404, and so not this.
      if (how !== "odd")
        for (const [what, look] of Object.entries({
          cr_sources: () => feeds.removeFeed(LAPTOP),
          "cr_sources ": () => feeds.checkFeed(LAPTOP),
          cr_catalogue: () => items.catalogueEntry("wiki/1"),
          cr_bodies: () => items.pictureUrl("1"),
        })) {
          wrong = { [`GET ${what.trim()}`]: how };
          await expect(look(), `${what} ${how}`).rejects.toMatchObject({ code: "upstream_error" });
        }
      wrong = { "GET cr_devices": how };
      expect(await ask(devices.GET, read), how).toMatchObject(AWAY);
      wrong = { "POST cr_api_tokens": how };
      const made = { as: "session", body: { name: "Watch" } };
      expect(await ask(tokens.POST, made), how).toMatchObject(AWAY);
      // Nor does it say that a session is over.
      wrong = { "GET user": how };
      expect(await ask(devices.GET, read), how).toMatchObject(AWAY);
    }
  });

  it("is counted as the failure it is, whichever client asked", async () => {
    const clients = { server: adminClient(config), owner: tokenClient(jwt(SESSION), config) };
    for (const [who, client] of Object.entries(clients))
      for (const how of ["broken", "none", "lost", "empty", "starting"] as const) {
        const before = { ...watch };
        wrong = { "GET cr_episodes": how };
        const { error } = await client.from("cr_episodes").select("number");
        expect(error, `${who} ${how}`).not.toBeNull();
        expect(watch.requests - before.requests, `${who} ${how}`).toBe(1);
        expect(watch.failed - before.failed, `${who} ${how}`).toBe(1);
        expect(watch.trouble, `${who} ${how}`).toMatchObject({ over: null });
        wrong = {};
        expect((await client.from("cr_episodes").select("number")).data).toHaveLength(1);
        expect(watch.failed - before.failed, `${who} ${how}`).toBe(1);
        expect(watch.trouble?.over, `${who} ${how}`).not.toBeNull();
      }
    const failed = watch.failed;
    wrong = { "POST token": "starting" };
    expect((await ask(leave.POST, { as: "cookie" })).status).toBe(AWAY.status);
    expect(watch.failed - failed).toBe(1);
    wrong = {};
    // What Settings, Connection reads.
    const read = { as: "session", method: "GET" };
    expect((await ask(connection.GET, read)).json.supabase.answers).toBe(true);
    const names = ["cr_devices", "cr_states", "cr_listens", "cr_schema_version"];
    for (const how of ["broken", "none"] as const) {
      wrong = Object.fromEntries(names.map((name) => [`GET ${name}`, how]));
      const { json } = await ask(connection.GET, read);
      expect(json.supabase, how).toMatchObject({ answers: false, trouble: { over: null } });
    }
  });

  it("is a failure also where no rows are asked for", async () => {
    for (const how of FALSE) {
      if (how === "starting" || how === "odd") continue;
      wrong = { "DELETE cr_devices": how, "POST rpc/cr_any": how };
      for (const db of [adminClient(config), tokenClient(jwt(SESSION), config)]) {
        expect((await db.from("cr_devices").delete().eq("id", LAPTOP)).error, how).not.toBeNull();
        expect((await db.rpc("cr_any")).error, how).not.toBeNull();
      }
    }
    wrong = {};
    const db = adminClient(config);
    expect((await db.from("cr_devices").delete().eq("id", LAPTOP)).error).toBeNull();
    expect((await db.rpc("cr_any")).error).toBeNull();
  });

  it("is told from the database's own word that there is nothing", async () => {
    tables.cr_episodes = [];
    const db = tokenClient(jwt(SESSION), config);
    const none = await db.from("cr_episodes").select("number");
    expect(none).toMatchObject({ data: [], error: null, status: 200 });
    const one = { as: "session", method: "GET", id: "1" };
    expect((await ask(episode.GET, one)).status).toBe(404);
    // Setup makes a new owner only where the auth server says in its words that the old one is gone.
    const { error } = await adminClient(config).auth.admin.updateUserById(NOBODY, {});
    expect(error).toMatchObject({ status: 404, message: "User not found" });
  });

  it("stops no token, and the next try does", async () => {
    const isDone = () => Boolean(rowOf("cr_api_tokens", TOKEN)!.revoked_at);
    const stop = () => ask(oneToken.DELETE, { as: "session", method: "DELETE" });
    await finishes(["PATCH cr_api_tokens"], stop, isDone);
    // The app that signs itself out.
    await finishes(["GET cr_api_tokens", "PATCH cr_api_tokens"], () => ask(leave.POST), isDone);
  });

  it("signs no device out, and the next try does", async () => {
    const isDone = () => !sessions.has(SESSION) && !isListed(LAPTOP);
    const steps = ["PATCH cr_devices", "POST logout"];
    const sent = () => ask(leave.POST, { as: "session" });
    await finishes(["GET user", ...steps], sent, isDone);
    await finishes(["POST token", ...steps], () => ask(leave.POST, { as: "cookie" }), isDone);
    const takeOff = () => ask(device.DELETE, { method: "DELETE", id: LAPTOP });
    await finishes(["GET cr_devices", "PATCH cr_devices"], takeOff, isDone);
    // The session is ended by SQL, and nothing said is not "it is over".
    for (const how of ["empty", "odd"] as const) {
      begin();
      wrong = { "POST /pg/query": how };
      expect(await takeOff(), how).toMatchObject(AWAY);
      expect(isListed(LAPTOP), how).toBe(true);
    }
  });

  it("signs nobody out everywhere, and the next try does", async () => {
    const isDone = () => !sessions.has(SESSION) && !isListed(LAPTOP);
    const steps = ["PATCH cr_devices", "PUT admin/users"];
    const sent = () => ask(leaveAll.POST, { as: "session" });
    await finishes(["GET user", ...steps], sent, isDone);
    await finishes([...steps, "POST logout"], () => ask(leaveAll.POST), isDone);
    // A token goes on, and the server still has the password there is.
    expect(rowOf("cr_api_tokens", TOKEN)!.revoked_at).toBeNull();
    expect(readStoredConfig()!.ownerPassword).toBe(password);
  });

  it("makes no owner who could not sign in", async () => {
    for (const how of FALSE)
      for (const [step, ownerUserId] of [
        ["PUT admin/users", OWNER],
        ["POST admin/users", null],
      ] as const) {
        begin();
        updateStoredConfig({ setupCompletedAt: null, passcodeHash: null, ownerUserId });
        wrong = { [step]: how };
        const made = createPasscode(PASSCODE, PASSCODE);
        await expect(made, `${step} ${how}`).rejects.toMatchObject({ code: "upstream_error" });
        expect(readStoredConfig()!.passcodeHash).toBeNull();
      }
  });

  it("sets no new passcode, and the next try does", async () => {
    const choose = async () => {
      // As the server finds it when it starts with RESET_PASSCODE.
      updateStoredConfig({ passcodeHash: null });
      return createPasscode(PASSCODE, PASSCODE).then(
        () => ({ status: 200 }),
        ({ code }: { code: string }) => ({ status: AWAY.status, code }),
      );
    };
    const isDone = () =>
      readStoredConfig()!.passcodeHash !== null && !isListed(LAPTOP) && sessions.size === 0;
    const steps = ["PATCH cr_devices", "PUT admin/users", "POST token", "POST logout"];
    await finishes(steps, choose, isDone);
  });
});
