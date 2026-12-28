// What a build keeps for the next one (turbo.json). A build that is taken from there makes nothing
// by itself: a folder that is not named is missing from it, and the workers with it.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

it("keeps everything the build puts into public/", () => {
  const made = read(".gitignore")
    .split("\n")
    .filter((line) => line.startsWith("apps/web/public/"))
    .map((line) => line.replace("apps/web/", ""));
  expect(made).toContain("public/sw.js");
  const kept = (JSON.parse(read("turbo.json")).tasks.build.outputs as string[]).map((path) =>
    path.replace(/\/\*\*$/, ""),
  );
  expect(kept).toEqual(expect.arrayContaining(made));
});
