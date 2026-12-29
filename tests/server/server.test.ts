// A Cascade that is in use, asked over the internet as any client asks it:
//
//   CASCADE_URL=https://… CASCADE_TOKEN=cr_… pnpm test:server
//
// It is somebody's, so nothing here is for good. It deals nothing, finishes nothing, adds no source
// and takes nothing away: undoing those would not bring back quite what was there. What it does
// change (a text size, one story's bookmark) it changes back, also when a test
// fails, and then compares everything with what was there before.
import { randomUUID } from "node:crypto";
import {
  type Export,
  exportSchema,
  type Item,
  ROUTES,
  type Settings,
  type Traffic,
} from "@cascade/shared/api";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const { CASCADE_URL = "", CASCADE_TOKEN = "" } = process.env;
const ask = (method: string, path: string, body?: unknown, token: string | null = CASCADE_TOKEN) =>
  fetch(new URL(path, CASCADE_URL), {
    method,
    redirect: "manual",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
/** Asks one of the described routes, and holds the answer to its description. */
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const plain = path.split("?")[0] as string;
  const mine = ROUTES.filter((r) => r.method === method);
  // One that is named whole comes before one with a part to fill in.
  const route =
    mine.find((r) => r.path === plain) ??
    mine.find((r) => new RegExp(`^${r.path.replace(/\{\w+\}/g, "[^/]+")}$`).test(plain));
  if (!route) throw new Error(`${method} ${plain} is not described.`);
  const answer = await ask(method, `/api/v1${path}`, body);
  const text = await answer.text();
  expect(answer.status, `${method} ${path}: ${text.slice(0, 300)}`).toBe(route.status ?? 200);
  if (!route.response) return text as T;
  const read = route.response.safeParse(JSON.parse(text));
  expect(read.error?.issues, `${method} ${path}`).toBeUndefined();
  return read.data as T;
}
const note = (what: object) => ({ id: randomUUID(), at: new Date().toISOString(), ...what });

let before: Export;
let settings: Settings;
let story: Item | undefined;
const taken = async () => exportSchema.parse(await call("GET", "/export"));
const state = (e: Export) => ({
  settings: e.settings,
  sources: e.sources,
  items: Object.fromEntries(e.items.map((i) => [i.key, [i.state, i.kept, i.place]])),
});

beforeAll(async () => {
  if (!CASCADE_URL || !CASCADE_TOKEN)
    throw new Error("CASCADE_URL and CASCADE_TOKEN say which server, and let this in.");
  before = await taken();
  settings = await call("GET", "/settings");
  story = (await call<{ items: Item[] }>("GET", "/table")).items.find(
    // One that is where it was once its bookmark is gone again.
    (i) => !i.kept && i.state === "table" && !i.place,
  );
});
afterAll(async () => {
  if (!settings) return;
  const now = await call<Settings>("GET", "/settings");
  if (now.text_size !== settings.text_size)
    await call("PATCH", "/settings", { text_size: settings.text_size });
  if (story && (await call<{ item: Item }>("GET", `/items/${story.id}`)).item.kept)
    await call("POST", "/notes", { notes: [note({ kind: "keep", item: story.id, kept: false })] });

  // New things come by themselves meanwhile: what was there is what counts.
  const was = state(before);
  const is = state(await taken());
  // Before anything was ever set, an export has none.
  expect(is.settings, "the settings are as they were").toEqual(was.settings ?? settings);
  expect(is.sources, "the sources are as they were").toEqual(was.sources);
  const other = Object.keys(was.items).filter(
    (key) => JSON.stringify(is.items[key]) !== JSON.stringify(was.items[key]),
  );
  expect(other, "every story is as it was").toEqual([]);
});

describe("the server", () => {
  it("is well, set up, and on the newest tables", async () => {
    expect(await call("GET", "/health")).toMatchObject({ status: "ok" });
    expect(await call("GET", "/instance")).toMatchObject({ configured: true, stage: "complete" });
    const now = await call<Traffic>("GET", "/connection");
    expect(now.supabase.answers).toBe(true);
    expect(now.tables.version).toBe(now.tables.latest);
  });
  it("answers every question as it describes it", async () => {
    for (const path of [
      "/catalogue/counts",
      "/catalogue/titles",
      "/catalogue?q=clock",
      "/catalogue?kind=scp&class=Keter&limit=5",
      "/episodes",
      "/episodes?list=mine",
      "/episodes?q=money",
      "/sources",
      "/sources/opml",
      "/devices",
      "/storage",
      "/openapi.json",
    ])
      await call("GET", path);
  });
  it("knows the library by its own names, and the whole archive", async () => {
    const { titles } = await call<{ titles: string[][] }>("GET", "/catalogue/titles");
    expect(titles.length).toBeGreaterThan(15_000);
    expect(
      titles.filter(([, title]) => /SCP Foundation$/.test(title as string)).length,
    ).toBeLessThan(5);
    const { episodes } = await call<{ episodes: { number: number }[] }>("GET", "/episodes");
    const known = new Set(episodes.map((e) => e.number));
    const last = Math.max(...known);
    const missing = Array.from({ length: last }, (_, i) => i + 1).filter((n) => !known.has(n));
    // A few numbers were never given out, or never put on its pages.
    expect(missing.length, `missing: ${missing.slice(0, 40).join(", ")}`).toBeLessThan(15);
  });
  it("tells everything there is, piece by piece, to a device that is new", async () => {
    let after = 0;
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const changes = await call<{ seq: number; more: boolean; items?: Item[] }>(
        "GET",
        `/sync?after=${after}&limit=1000`,
      );
      expect(changes.seq).toBeGreaterThanOrEqual(after);
      after = changes.seq;
      for (const item of changes.items ?? []) seen.add(item.id);
      if (!changes.more) break;
    }
    expect((await call<{ more: boolean }>("GET", `/sync?after=${after}`)).more).toBe(false);
    if (story) expect(seen).toContain(story.id);
  });
  it("gives the text of a story, clean, with its paper and its pictures", async (context) => {
    if (!story) return context.skip("there is nothing on the table");
    const { body } = await call<{ body: { html: string } }>("GET", `/items/${story.id}`);
    expect(body.html).toMatch(/<\w+/);
    expect(body.html).not.toMatch(/<script|<[^>]+\son\w+=|javascript:/i);
    await call("POST", "/items/bodies", { ids: [story.id] });
    await call("GET", `/items/${story.id}/next`);
    for (const size of ["card", "wide"]) {
      const paper = await ask("GET", `/api/v1/art/${story.art}/${size}.webp`, undefined, null);
      expect(paper.headers.get("content-type")).toBe("image/webp");
      expect((await paper.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    }
    const picture = /\/api\/v1\/pictures\/[\w.-]+/.exec(body.html)?.[0];
    if (picture) expect((await ask("GET", picture)).headers.get("content-type")).toMatch(/^image/);
  });
  it("gives an episode it holds in pieces", async (context) => {
    const { episodes } = await call<{ episodes: { number: number }[] }>("GET", "/storage");
    const held = episodes[0]?.number;
    if (!held) return context.skip("it holds none now");
    const piece = await fetch(new URL(`/api/v1/episodes/${held}/audio`, CASCADE_URL), {
      headers: { Authorization: `Bearer ${CASCADE_TOKEN}`, Range: "bytes=0-65535" },
    });
    expect(piece.status).toBe(206);
    expect((await piece.arrayBuffer()).byteLength).toBe(65536);
  });
});

describe("what is changed, and changed back", () => {
  it("keeps a setting", async () => {
    const other = settings.text_size === 20 ? 19 : 20;
    expect(await call("PATCH", "/settings", { text_size: other })).toMatchObject({
      text_size: other,
    });
    expect(await call("GET", "/settings")).toEqual({ ...settings, text_size: other });
    expect(await call("PATCH", "/settings", { text_size: settings.text_size })).toEqual(settings);
  });
  it("applies what a device did once, however often it is told", async (context) => {
    if (!story) return context.skip("there is nothing on the table");
    const { id } = story;
    const send = async (n: object) =>
      (await call<{ results: { status: string }[] }>("POST", "/notes", { notes: [n] })).results[0]
        ?.status;
    const now = async () => (await call<{ item: Item }>("GET", `/items/${id}`)).item;
    const keep = note({ kind: "keep", item: id, kept: true });
    expect(await send(keep)).toBe("applied");
    expect(await send(keep)).toBe("replayed");
    expect((await now()).kept).toBe(true);
    await send(note({ kind: "keep", item: id, kept: false }));
    expect(await now()).toMatchObject({ kept: false, state: story.state, place: story.place });
  });
});

describe("the live stream", () => {
  it("tells of a change within a second or so, whole and not held back on the way", async () => {
    const stop = new AbortController();
    const response = await fetch(new URL("/api/v1/live", CASCADE_URL), {
      headers: { Authorization: `Bearer ${CASCADE_TOKEN}`, "Accept-Encoding": "gzip, br" },
      signal: stop.signal,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("content-encoding")).toBeNull();
    const heard: { event: string; seq: number; at: number }[] = [];
    let text = "";
    const reader = response.body!.getReader();
    const began = performance.now();
    void (async () => {
      for (;;) {
        const got = await reader.read().catch(() => null);
        if (!got || got.done) return;
        text += new TextDecoder().decode(got.value);
        heard.splice(
          0,
          heard.length,
          ...[...text.matchAll(/event: (\w+)\ndata: (.+)\n\n/g)].map(([, event, data], i) => ({
            event: event as string,
            seq: (JSON.parse(data as string) as { seq: number }).seq,
            at: heard[i]?.at ?? performance.now(),
          })),
        );
      }
    })();
    try {
      await vi.waitFor(() => expect(heard[0]?.event).toBe("ready"), { timeout: 15_000 });
      console.info(`ready after ${Math.round(heard[0]!.at - began)} ms`);
      const took: number[] = [];
      for (const text_size of [settings.text_size === 20 ? 19 : 20, settings.text_size]) {
        const asked = performance.now();
        await call("PATCH", "/settings", { text_size });
        const word = await vi.waitFor(
          () => {
            const found = heard.find((h) => h.event === "change" && h.at > asked);
            if (!found) throw new Error("nothing was heard");
            return found;
          },
          { timeout: 10_000, interval: 10 },
        );
        took.push(Math.round(word.at - asked));
        // Past what comes with the same change by another way.
        await new Promise((r) => setTimeout(r, 1500));
      }
      console.info(`heard of a change ${took.join(" and ")} ms after it was sent`);
      expect(Math.max(...took)).toBeLessThan(3000);
      expect(text).toMatch(/^: here/);
      await vi.waitFor(() => expect(text).toContain(": beat"), { timeout: 25_000 });
    } finally {
      stop.abort();
    }
  });
});

describe("who is let in", () => {
  /** A path with something in its gaps that is not there. */
  const at = (path: string) =>
    `/api/v1${path.replace("{number}", "99999").replace(/\{\w+\}/g, randomUUID())}`;
  const body = (method: string) => (method === "POST" || method === "PATCH" ? {} : undefined);
  it("nobody gets at anything of the owner's without a token, or with a wrong one", async () => {
    // (Whoever is not signed in can sign out: there is nothing to it.)
    const closed = ROUTES.filter(
      (r) => /owner|cookie|session/.test(r.auth) && r.path !== "/auth/logout",
    );
    expect(closed.length).toBeGreaterThan(40);
    for (const { method, path } of closed) {
      const answer = await ask(method, at(path), body(method), null);
      expect(answer.status, `${method} ${path}`).toBe(401);
      const { error } = (await answer.json()) as { error: { code: string; message: string } };
      expect(error, `${method} ${path}`).toMatchObject({ code: "unauthorized" });
      expect(error.message, `${method} ${path}`).toMatch(/\w \w.*\.$/);
    }
    // Once: whoever tries many is kept out for a while.
    expect((await ask("GET", "/api/v1/export", undefined, "cr_no-such-token")).status).toBe(401);
  });
  it("a token gets at nothing that would let whoever found it get further", async () => {
    // (The one that signs everything out is not tried: that could not be taken back.)
    const further = ROUTES.filter(
      (r) => r.auth === "session" && !/logout-everywhere$/.test(r.path),
    );
    expect(further.length).toBeGreaterThan(8);
    for (const { method, path } of further)
      expect((await ask(method, at(path), body(method))).status, `${method} ${path}`).toBe(403);
  });
  it("setup is over: nobody can begin it again", async () => {
    for (const path of ["connect", "migrate"])
      expect((await ask("POST", `/api/v1/setup/${path}`, {}, null)).status, path).toBe(401);
  });
  it("what makes no sense is refused, in the envelope", async () => {
    const answer = await ask("PATCH", "/api/v1/settings", { text_size: 900 });
    expect(answer.status).toBe(400);
    expect(((await answer.json()) as { error: { code: string } }).error.code).toMatch(/^\w+$/);
    // Something that is no object at all, to everything that takes one.
    for (const { method, path } of ROUTES.filter((r) => r.auth === "owner" && r.request)) {
      const no = await ask(method, at(path), "nonsense");
      expect(no.status, `${method} ${path}`).toBe(400);
    }
    for (const path of ["/items/{id}", "/episodes/{number}", "/nothing-of-that-name"])
      expect((await ask("GET", at(path))).status, path).toBe(404);
  });
});

describe("the pages", () => {
  it("the demo and all it is made of are open to anyone", async () => {
    const page = await ask("GET", "/demo", undefined, null);
    expect(page.status).toBe(200);
    const html = await page.text();
    const files = [...html.matchAll(/(?:src|href)="(\/[^"]+\.\w+)"/g)].map((m) => m[1] as string);
    expect(files.length).toBeGreaterThan(5);
    for (const file of new Set(files)) {
      expect(file).toMatch(/^\/demo\//);
      expect((await ask("GET", file, undefined, null)).status, file).toBe(200);
    }
  });
  it("the app itself is behind its passcode, or behind a sign-in page in front of it", async () => {
    const answer = await ask("GET", "/", undefined, null);
    expect([302, 303, 307]).toContain(answer.status);
    const to = new URL(answer.headers.get("location") as string, CASCADE_URL);
    if (to.origin === new URL(CASCADE_URL).origin) expect(to.pathname).toBe("/signin");
  });
});
