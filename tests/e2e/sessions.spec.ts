// Who stays signed in: the server is started again and again on the same files, which forgets the
// access tokens, so that every question after a start asks the auth server for a new session.
import { type ChildProcess, spawn } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { type APIRequestContext, request as playwrightRequest } from "@playwright/test";
import { PORT } from "../playwright.config.ts";
import { asNew, DATA, expect, passcode, SUPABASE, test } from "./support/app.ts";

test.skip(
  ({ isMobile, browserName }) => isMobile || browserName !== "chromium",
  "the same in every browser: once is enough",
);

const again = PORT + 2;
let server: ChildProcess | undefined;
let restarted: APIRequestContext;

async function start(env: Record<string, string> = {}): Promise<void> {
  server = spawn(
    process.execPath,
    [path.join(import.meta.dirname, "support/serve-standalone.mjs"), String(again)],
    { env: { ...process.env, CASCADE_DATA_DIR: DATA, ...env }, stdio: "ignore" },
  );
  await expect
    .poll(async () => (await restarted.get("/api/v1/health").catch(() => null))?.status() ?? 0, {
      timeout: 60_000,
    })
    .toBe(200);
}
async function stop(): Promise<void> {
  if (!server) return;
  const gone = new Promise((resolve) => server?.once("exit", resolve));
  server.kill("SIGTERM");
  await gone;
  server = undefined;
}
/** What the server says to a browser with this cookie. */
const session = (cookie: string) =>
  restarted.get("/api/v1/auth/session", { headers: { Cookie: `cr-auth=${cookie}` } });

const signIn = async (request: APIRequestContext, kind: "web" | "client") => {
  const answer = await request.post("/api/v1/auth/passcode", {
    data: { passcode: passcode, device: { name: "A browser", kind } },
  });
  expect(answer.ok(), await answer.text()).toBe(true);
  return answer;
};
const keyOf = async (request: APIRequestContext) =>
  (await request.storageState()).cookies.find((each) => each.name === "cr-auth")?.value as string;

test.beforeAll(async ({ request }) => {
  await asNew();
  for (const [step, data] of [
    [
      "connect",
      { supabase_url: SUPABASE.url, anon_key: SUPABASE.anon, service_role_key: SUPABASE.service },
    ],
    ["migrate", {}],
    ["passcode", { passcode: passcode, confirm: passcode }],
  ] as const)
    expect((await request.post(`/api/v1/setup/${step}`, { data })).ok(), step).toBe(true);
  restarted = await playwrightRequest.newContext({ baseURL: `http://127.0.0.1:${again}` });
});
test.afterEach(stop);
test.afterAll(() => restarted.dispose());

test("a browser that heard nothing for as long as it was signed in is still signed in", async ({
  request,
}) => {
  await signIn(request, "web");
  const key = await keyOf(request);
  for (let i = 0; i < 4; i++) {
    await start();
    expect((await session(key)).status(), `the ${i + 1}. time`).toBe(200);
    await stop();
  }
});

test("a cookie from before the server kept the sessions is taken, and goes on being taken", async ({
  request,
}) => {
  const { refresh_token } = await (await signIn(request, "client")).json();
  for (let i = 0; i < 3; i++) {
    await start();
    expect((await session(refresh_token)).status()).toBe(200);
    await stop();
  }
});

test("a Supabase that cannot answer signs nobody out; signing out does, for good", async ({
  request,
}) => {
  // A server that is unwell is asked a few times before it is given up on.
  test.slow();
  await signIn(request, "web");
  const key = await keyOf(request);
  const { access_token } = (await (await request.get("/api/v1/auth/session")).json()) as {
    access_token: string;
  };
  let says: [number, string] = [200, ""];
  const gateway = createServer((_, res) => {
    res.writeHead(says[0], { "Content-Type": "application/json" });
    res.end(says[1]);
  });
  await new Promise<void>((ready) => gateway.listen(0, "127.0.0.1", ready));
  try {
    await start({ SUPABASE_URL: `http://127.0.0.1:${(gateway.address() as AddressInfo).port}` });
    for (says of [
      [
        429,
        '{"code":429,"error_code":"over_request_rate_limit","msg":"Request rate limit reached"}',
      ],
      [404, '{"message":"no Route matched with those values"}'],
      [503, "<html>"],
    ] as [number, string][]) {
      const answer = await session(key);
      expect(answer.status(), says[1]).toBe(503);
      expect(answer.headers()["set-cookie"]).toBeUndefined();
      // Nor is a token that was given out before called a wrong one.
      const pulled = await restarted.get("/api/v1/sync?after=0", {
        headers: { Authorization: `Bearer ${access_token}` },
      });
      expect(pulled.status(), says[1]).toBe(503);
    }
    await stop();
    await start();
    expect((await session(key)).status()).toBe(200);
    await stop();
  } finally {
    gateway.close();
  }
  const out = await request.post("/api/v1/auth/logout", {
    headers: { Origin: `http://127.0.0.1:${PORT}` },
  });
  expect(out.ok()).toBe(true);
  await start();
  expect((await session(key)).status()).toBe(401);
});

test("RESET_PASSCODE: only a new passcode is asked for, and it is said that RESET_PASSCODE must go", async ({
  page,
}) => {
  await start({ RESET_PASSCODE: "true" });
  const at = `http://127.0.0.1:${again}`;
  await page.goto(at);
  await expect(page.getByRole("heading", { name: "Choose a new passcode" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);
  for (const heading of ["Choose a new passcode", "Enter it again"]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await page.keyboard.type(passcode);
    await page.keyboard.press("Enter");
  }
  await expect(page.getByText("Take RESET_PASSCODE away")).toBeVisible();
  // Not "What do you like?" again: that was answered long ago.
  await page.reload();
  await expect(page.getByText("Take RESET_PASSCODE away")).toBeVisible();
  await page.getByRole("button", { name: "Open Cascade" }).click();
  await expect(page).toHaveURL(`${at}/`);
});
