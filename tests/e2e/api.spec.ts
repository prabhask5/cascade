// The API as another program meets it: the iPhone app, a Shortcut, a script.
import type { Changes, ClientSession, Item } from "@cascade/shared/api";
import { expect, passcode, setUp, test } from "./support/app.ts";

test.skip(
  ({ isMobile, browserName }) => isMobile || browserName !== "chromium",
  "the same in every browser: once is enough",
);
let session: ClientSession;
test.beforeAll(async ({ request }) => {
  test.setTimeout(150_000);
  await setUp(request);
  session = await (
    await request.post("/api/v1/auth/passcode", {
      data: { passcode: passcode, device: { name: "iPhone app", kind: "client" } },
    })
  ).json();
});
const auth = () => ({ Authorization: `Bearer ${session.access_token}` });

test("finds the server, and signs in once more with a token that is used once", async ({
  request,
}) => {
  const instance = await (await request.get("/api/v1/instance")).json();
  expect(instance).toMatchObject({
    name: "Cascade",
    api_version: 1,
    configured: true,
    passcode: { kind: "digits", length: 6 },
  });
  const next = (await (
    await request.post("/api/v1/auth/refresh", { data: { refresh_token: session.refresh_token } })
  ).json()) as ClientSession;
  expect(next.access_token).toBeTruthy();
  session = next;
});

test("lets nobody in without one", async ({ request }) => {
  for (const path of [
    "/table",
    "/sync",
    "/catalogue",
    "/episodes",
    "/sources",
    "/export",
    "/devices",
    "/tokens",
    "/storage",
    "/episodes/550/audio",
  ]) {
    const answer = await request.get(`/api/v1${path}`);
    expect(answer.status(), path).toBe(401);
    expect((await answer.json()).error.code).toBe("unauthorized");
  }
  expect((await request.get("/api/v1/health")).ok()).toBe(true);
});

test("deals, tells what changed, and takes notes exactly once", async ({ request }) => {
  const dealt = await (
    await request.post("/api/v1/table/deal", { headers: auth(), data: { count: 10 } })
  ).json();
  expect(dealt.dealt).toBe(10);
  const all = (await (
    await request.get("/api/v1/sync?after=0", { headers: auth() })
  ).json()) as Changes;
  const item = all.items?.find((i) => i.state === "table") as Item;
  const { body } = await (
    await request.get(`/api/v1/items/${item.id}`, { headers: auth() })
  ).json();
  expect(body.html).toContain("<p>");
  const note = {
    id: crypto.randomUUID(),
    kind: "done",
    at: new Date().toISOString(),
    item: item.id,
  };
  const say = async () =>
    (
      await (
        await request.post("/api/v1/notes", { headers: auth(), data: { notes: [note] } })
      ).json()
    ).results[0].status;
  expect([await say(), await say()]).toEqual(["applied", "replayed"]);
  const changed = (await (
    await request.get(`/api/v1/sync?after=${all.seq}`, { headers: auth() })
  ).json()) as Changes;
  expect(changed.items?.map((i) => i.state)).toEqual(["finished"]);
});

test("gives an episode's sound in pieces", async ({ request }) => {
  await request.post("/api/v1/episodes/109/fetch", { headers: auth() });
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/v1/episodes/109/fetch", { headers: auth() })).json()).state,
      { timeout: 30_000 },
    )
    .toBe("ready");
  const piece = await request.get("/api/v1/episodes/109/audio", {
    headers: { ...auth(), Range: "bytes=1000-1999" },
  });
  expect(piece.status()).toBe(206);
  expect((await piece.body()).length).toBe(1000);
  expect(piece.headers()["content-range"]).toMatch(/^bytes 1000-1999\/\d+$/);
});

test("an API token opens it until it is revoked, and everything can be taken out and brought back", async ({
  request,
}) => {
  const made = await (
    await request.post("/api/v1/tokens", { headers: auth(), data: { name: "Script" } })
  ).json();
  const mine = { Authorization: `Bearer ${made.token}` };
  const { items } = (await (
    await request.get("/api/v1/sync?after=0", { headers: mine })
  ).json()) as Changes;
  const read = items?.find((i) => i.state === "table") as Item;
  const note = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    kind: "done",
    item: read.id,
  };
  await request.post("/api/v1/notes", { headers: mine, data: { notes: [note] } });
  const everything = await (await request.get("/api/v1/export", { headers: mine })).json();
  expect(everything.items.some((i: Item) => i.state === "finished")).toBe(true);
  expect((await request.post("/api/v1/import", { headers: mine, data: everything })).ok()).toBe(
    true,
  );
  expect(await (await request.get("/api/v1/sources/opml", { headers: mine })).text()).toContain(
    "slow.example",
  );
  await request.delete(`/api/v1/tokens/${made.id}`, { headers: auth() });
  expect((await request.get("/api/v1/table", { headers: mine })).status()).toBe(401);
});

test("a wrong passcode locks the door for a while, and a page of another site cannot act", async ({
  request,
}) => {
  const other = await request.post("/api/v1/auth/logout-everywhere", {
    headers: { Origin: "https://evil.example" },
  });
  expect(other.status()).toBe(403);
  let status = 0;
  let after = 0;
  for (let i = 0; i < 7 && status !== 423; i++) {
    const answer = await request.post("/api/v1/auth/passcode", {
      data: { passcode: "000000", device: { name: "x", kind: "client" } },
    });
    status = answer.status();
    after = (await answer.json()).error.retry_after_seconds ?? 0;
  }
  expect(status).toBe(423);
  expect(after).toBeGreaterThan(0);
  // Whoever is in already stays in.
  expect((await request.get("/api/v1/table", { headers: auth() })).ok()).toBe(true);
});
