// What the iPhone app is set up with: the server's address and an API token, and nothing else.
import { type Changes, type Item, ROUTES } from "@cascade/shared/api";
import type { APIRequestContext } from "@playwright/test";
import { expect, PIN, setUp, test } from "./support/app.ts";

test.describe.configure({ mode: "serial" });
test.skip(
  ({ isMobile, browserName }) => isMobile || browserName !== "chromium",
  "the same in every browser: once is enough",
);

let token = "";
let id = "";
let owner: Record<string, string>;
let base = "";
const mine = () => ({ Authorization: `Bearer ${token}` });
test.beforeAll(async ({ request, baseURL }) => {
  test.setTimeout(150_000);
  base = baseURL as string;
  await setUp(request);
  const session = await (
    await request.post("/api/v1/auth/pin", {
      data: { pin: PIN, device: { name: "A browser", kind: "client" } },
    })
  ).json();
  owner = { Authorization: `Bearer ${session.access_token}` };
  ({ token, id } = await (
    await request.post("/api/v1/tokens", { headers: owner, data: { name: "iPhone" } })
  ).json());
});

/** A phone that listens: what it heard, and when. */
async function listen() {
  const stop = new AbortController();
  const response = await fetch(`${base}/api/v1/live`, {
    headers: { ...mine(), "Accept-Encoding": "gzip, br" },
    signal: stop.signal,
  });
  const heard: { event: string; seq: number; at: number }[] = [];
  const state = { over: false };
  const reader = response.body?.getReader();
  void (async () => {
    let text = "";
    for (;;) {
      const { done, value } = (await reader?.read().catch(() => null)) ?? { done: true };
      if (done) return void (state.over = true);
      text += new TextDecoder().decode(value);
      for (let end = text.indexOf("\n\n"); end >= 0; end = text.indexOf("\n\n")) {
        const [, event, data] = /^event: (\w+)\ndata: (.+)$/.exec(text.slice(0, end)) ?? [];
        text = text.slice(end + 2);
        if (event && data) heard.push({ event, ...JSON.parse(data), at: performance.now() });
      }
    }
  })();
  return { response, heard, state, stop: () => stop.abort() };
}
type Phone = Awaited<ReturnType<typeof listen>>;
const ready = (phone: Phone) =>
  expect.poll(() => phone.heard[0]?.event, { timeout: 15_000 }).toBe("ready");
const pull = async (request: APIRequestContext, after: number) => {
  let all: Changes = { seq: after, more: true };
  const items: Item[] = [];
  while (all.more) {
    all = await (
      await request.get(`/api/v1/sync?after=${all.seq}&limit=1000`, { headers: mine() })
    ).json();
    items.push(...(all.items ?? []));
  }
  return { seq: all.seq, items };
};
const say = (request: APIRequestContext, note: object) =>
  request.post("/api/v1/notes", {
    headers: mine(),
    data: {
      notes: [{ id: crypto.randomUUID(), at: new Date().toISOString(), ...note }],
    },
  });

test("one phone does something, and the other hears of it and has it within a second", async ({
  request,
}) => {
  await request.post("/api/v1/table/deal", { headers: mine(), data: { count: 4 } });
  const { seq, items } = await pull(request, 0);
  const story = items.find((i) => i.state === "table") as Item;
  const phone = await listen();
  expect(phone.response.status).toBe(200);
  expect(phone.response.headers.get("content-type")).toContain("text/event-stream");
  expect(phone.response.headers.get("cache-control")).toBe("no-cache, no-transform");
  expect(phone.response.headers.get("x-accel-buffering")).toBe("no");
  expect(phone.response.headers.get("content-encoding")).toBeNull();
  await ready(phone);
  expect(phone.heard[0]?.seq).toBeGreaterThanOrEqual(seq);

  const began = performance.now();
  await say(request, { kind: "keep", item: story.id, kept: true });
  // The server may be fetching something of its own meanwhile: the first word after ours.
  const word = () => phone.heard.find((h) => h.at > began);
  await expect.poll(word, { intervals: [20] }).toBeTruthy();
  const { event, seq: newest, at } = word() as Phone["heard"][0];
  expect(event).toBe("change");
  const news = await pull(request, phone.heard[0]?.seq as number);
  expect(performance.now() - began).toBeLessThan(1000);
  expect(at - began).toBeLessThan(500);
  expect(news.seq).toBeGreaterThanOrEqual(newest);
  expect(news.items).toContainEqual(expect.objectContaining({ id: story.id, kept: true }));
  phone.stop();
});

test("much at once is told in a few words, and nothing is told of nothing", async ({ request }) => {
  const phone = await listen();
  await ready(phone);
  await Promise.all(
    Array.from({ length: 30 }, (_, i) =>
      say(request, { kind: "listen", number: 109, second: i + 1, device: "iPhone" }),
    ),
  );
  const { seq } = await pull(request, 0);
  await expect.poll(() => phone.heard.at(-1)?.seq, { timeout: 5000 }).toBeGreaterThanOrEqual(seq);
  expect(phone.heard.length).toBeLessThan(20);
  // Asking changes nothing. More than once, for a server that is still fetching its first things.
  await expect(async () => {
    const before = phone.heard.length;
    for (const path of ["/table", "/sources", "/settings", "/storage"])
      await request.get(`/api/v1${path}`, { headers: mine() });
    await new Promise((r) => setTimeout(r, 3500));
    expect(phone.heard).toHaveLength(before);
  }).toPass({ timeout: 40_000 });
  phone.stop();
});

test("what Supabase does not tell of arrives as well", async ({ request }) => {
  const phone = await listen();
  await ready(phone);
  const was = phone.heard[0]?.seq as number;
  // An episode's own page is read now, and its parts are written down: Realtime has no word for it.
  await request.get("/api/v1/episodes/218", { headers: mine() });
  await expect.poll(() => phone.heard.at(-1)?.seq, { timeout: 8000 }).toBeGreaterThan(was);
  phone.stop();
});

test("a token opens everything the phone needs, and nothing that is only the owner's", async ({
  request,
}) => {
  const fill = (path: string) =>
    path
      .replace("{number}", "109")
      .replace("{hash}", "0".repeat(64))
      .replace("{id}", crypto.randomUUID());
  for (const { method, path, auth } of ROUTES) {
    if (auth === "open" || path === "/live" || (method === "DELETE" && path === "/storage"))
      continue;
    const answer = await request.fetch(`/api/v1${fill(path)}`, {
      method,
      headers: mine(),
      ...(method === "GET" ? {} : { data: {} }),
    });
    const at = `${method} ${path}`;
    // The PIN of setup is chosen once: after that nobody gets past it, whoever asks.
    if (path === "/setup/pin") expect(answer.ok(), at).toBe(false);
    else if (auth === "browser") expect(answer.status(), at).toBe(401);
    else if (auth === "session" || auth === "setup") expect(answer.status(), at).toBe(403);
    else expect([401, 403, 500], at).not.toContain(answer.status());
  }
  // Those that left are not counted any more: nothing is held for them.
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/v1/connection", { headers: mine() })).json()).listening,
    )
    .toBe(0);
  // The token still works: nothing above signed anybody out.
  expect((await request.get("/api/v1/sync", { headers: mine() })).ok()).toBe(true);
  expect((await request.get("/api/v1/tokens", { headers: owner })).ok()).toBe(true);
});

test("a token that is revoked ends the stream, and opens nothing more", async ({ request }) => {
  test.setTimeout(90_000);
  const phone = await listen();
  await ready(phone);
  expect((await request.delete(`/api/v1/tokens/${id}`, { headers: owner })).ok()).toBe(true);
  await expect.poll(() => phone.state.over, { timeout: 60_000 }).toBe(true);
  expect((await listen()).response.status).toBe(401);
});
