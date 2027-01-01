import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { CONFIG_VARIABLES, renderConfigurationDoc } from "@cascade/shared/configuration";
import { openApiDocument, ROUTES } from "@cascade/shared/api";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const api = path.join(root, "apps/web/app/api/v1");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("the description of the API", () => {
  it("has every route there is, and no other", () => {
    const there = readdirSync(api, { recursive: true })
      .map(String)
      .filter((f) => f.endsWith("route.ts"))
      .flatMap((file) => {
        const at = `/${path.dirname(file).split(path.sep).join("/")}`.replace(/\[(\w+)\]/g, "{$1}");
        return [
          ...readFileSync(path.join(api, file), "utf8").matchAll(
            /export (?:const|function|async function) (GET|POST|PUT|PATCH|DELETE)\b/g,
          ),
        ].map((m) => `${m[1]} ${at}`);
      });
    expect(there.sort()).toEqual(ROUTES.map((r) => `${r.method} ${r.path}`).sort());
  });
  it("is a whole OpenAPI document, with a name of its own for each call", () => {
    const doc = openApiDocument("1.2.3") as {
      openapi: string;
      paths: Record<string, Record<string, { operationId: string; responses: object }>>;
    };
    expect(doc.openapi).toBe("3.1.0");
    const calls = Object.values(doc.paths).flatMap((p) => Object.values(p));
    expect(calls).toHaveLength(ROUTES.length);
    expect(new Set(calls.map((c) => c.operationId)).size).toBe(calls.length);
    expect(() => JSON.stringify(doc)).not.toThrow();
  });
  it("lets nobody but the owner at anything of the owner's", () => {
    const open = ROUTES.filter((r) => r.auth === "open").map((r) => `${r.method} ${r.path}`);
    expect(open.sort()).toEqual([
      "GET /art/{kind}/{name}/{file}",
      "GET /health",
      "GET /instance",
      "GET /openapi.json",
      "GET /setup/state",
      "POST /auth/passcode",
      "POST /auth/passkey",
      "POST /auth/passkey/options",
      "POST /auth/refresh",
    ]);
  });
});

describe("the configuration", () => {
  it("is described as it is", () =>
    expect(read("docs/configuration.md")).toBe(renderConfigurationDoc()));
  it("can be given in every way there is to run it", () => {
    for (const { name } of CONFIG_VARIABLES) {
      expect(read(".env.example")).toMatch(new RegExp(`^${name}=`, "m"));
      expect(read("docker-compose.yml")).toContain(`${name}: \${${name}:-}`);
    }
  });
  it("lists every variable the server reads", () => {
    const names = new Set(CONFIG_VARIABLES.map((v) => v.name));
    const files = readdirSync(path.join(root, "apps/web"), { recursive: true })
      .map(String)
      .filter((f) => /\.(ts|tsx)$/.test(f) && !/node_modules|\.next/.test(f));
    const found = new Set(
      files.flatMap((f) =>
        [...read(`apps/web/${f}`).matchAll(/process\.env\.([A-Z_]+)/g)].map((m) => m[1] as string),
      ),
    );
    // Next's own, what the build writes in, and the hooks only the tests use.
    for (const known of [
      "NODE_ENV",
      "NEXT_RUNTIME",
      "CASCADE_BUILD",
      "CASCADE_VERSION",
      "CASCADE_TEST_INTERNET",
      "CASCADE_NO_JOBS",
    ])
      found.delete(known);
    expect([...found].filter((n) => !names.has(n))).toEqual([]);
  });
});

describe("what a token does with the passcode", () => {
  it("is described as it is sent, and as it is answered", () => {
    type Described = {
      "x-proof"?: string;
      security?: object[];
      requestBody?: { content: Record<string, { schema: { allOf?: { required?: string[] }[] } }> };
      responses: Record<string, unknown>;
    };
    const { paths } = openApiDocument("1.0.0") as unknown as {
      paths: Record<string, Record<string, Described>>;
    };
    const proven = ROUTES.filter((route) => route.proof);
    expect(proven.length).toBeGreaterThan(7);
    for (const { method, path } of proven) {
      const said = paths[path]![method.toLowerCase()]!;
      const what = `${method} ${path}`;
      expect(said["x-proof"], what).toBe("passcode");
      expect(said.security, what).toContainEqual({ bearer: [] });
      expect(JSON.stringify(said.requestBody), what).toContain("as it was typed");
      expect(Object.keys(said.responses), what).toEqual(
        expect.arrayContaining(["403", "429", "default"]),
      );
    }
    // The passcode there is comes as the proof: a token leaves it out.
    const change = paths["/auth/passcode/change"]!.post!.requestBody!.content["application/json"]!;
    expect(change.schema.allOf![0]!.required).toEqual(["passcode", "confirm"]);
  });
});
