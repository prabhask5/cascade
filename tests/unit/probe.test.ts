// What setup says of a Supabase that is entered wrong: which field it is, and what to do.
import { afterEach, describe, expect, it, vi } from "vitest";
import { passes, probeSupabase } from "@web/lib/server/probe.ts";

const jwt = (role: string) =>
  `e30.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.x`;
const ANON = jwt("anon");
const SERVICE = jwt("service_role");
type Answers = Partial<Record<"health" | "rest" | "admin", [number, string] | Error>>;
const good: Answers = {
  health: [200, '{"name":"GoTrue","version":"2"}'],
  rest: [200, "{}"],
  admin: [404, '{"msg":"User not found"}'],
};
const supabase = (answers: Answers) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", (url: string) => {
    asked.push(url);
    const a =
      answers[url.includes("health") ? "health" : url.includes("/rest/") ? "rest" : "admin"];
    if (!a || a instanceof Error) return Promise.reject(a ?? new Error("refused"));
    return Promise.resolve(new Response(a[1], { status: a[0] }));
  });
  // No Realtime here.
  vi.stubGlobal(
    "WebSocket",
    class {
      onerror: (() => void) | null = null;
      constructor() {
        setTimeout(() => this.onerror?.());
      }
      close() {}
    },
  );
  return asked;
};
afterEach(() => vi.unstubAllGlobals());
const probe = async (url: string, anonKey = ANON, serviceRoleKey = SERVICE) => {
  const { checks, url: at } = await probeSupabase({ url, anonKey, serviceRoleKey });
  return { at, ok: passes(checks), of: Object.fromEntries(checks.map((c) => [c.id, c])) };
};

describe("trying a Supabase", () => {
  it("works without live changes, and says so", async () => {
    supabase(good);
    const { ok, of } = await probe("https://db.example.com");
    expect(ok).toBe(true);
    expect(of.live).toMatchObject({ ok: false });
  });

  it("understands an address that was pasted with more than it needs", async () => {
    supabase(good);
    const { at, of } = await probe("db.example.com/rest/v1/");
    expect(at).toBe("https://db.example.com");
    expect(of.url?.message).toContain("Found Supabase at https://db.example.com");
  });

  it.each<[string, string, string, string, Answers, string, RegExp]>([
    ["nothing", "", ANON, SERVICE, good, "url", /Enter the address/],
    ["no answer", "https://a.example", ANON, SERVICE, {}, "url", /Could not reach/],
    ["swapped keys", "https://a.example", SERVICE, ANON, good, "auth", /swapped/],
    ["the anon key twice", "https://a.example", ANON, ANON, good, "service", /SERVICE_ROLE_KEY/],
    [
      "the address of Studio",
      "https://a.example",
      ANON,
      SERVICE,
      { ...good, health: [404, "<html>"] },
      "auth",
      /not that of the Studio/,
    ],
    [
      "a key of another project",
      "https://a.example",
      ANON,
      SERVICE,
      { ...good, rest: [401, '{"message":"JWSError"}'] },
      "rest",
      /belong to this Supabase/,
    ],
    [
      "a service key that is not taken",
      "https://a.example",
      ANON,
      SERVICE,
      { ...good, admin: [401, ""] },
      "service",
      /SERVICE_ROLE_KEY, signed with/,
    ],
  ])("%s", async (_, url, anon, service, answers, id, says) => {
    supabase(answers);
    const { ok, of } = await probe(url, anon, service);
    expect(ok).toBe(false);
    expect(of[id]?.ok).toBe(false);
    expect(`${of[id]?.message} ${of[id]?.hint ?? ""}`).toMatch(says);
  });
});
