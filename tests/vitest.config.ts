import path from "node:path";
import { defineConfig } from "vitest/config";

// Projects are discovered by glob: a test file added under tests/unit, tests/db or tests/live
// runs with no further configuration. Run one with `--project` (root package.json).
export default defineConfig({
  root: import.meta.dirname,
  resolve: {
    alias: {
      "@web": path.resolve(import.meta.dirname, "../apps/web"),
      "@/": `${path.resolve(import.meta.dirname, "../apps/web")}/`,
    },
  },
  test: {
    // A stray `.only` must fail the run instead of silently skipping every other test.
    allowOnly: false,
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["unit/**/*.test.ts"], environment: "node" },
      },
      {
        // The real sites, asked politely: does each still look as Cascade knows it?
        extends: true,
        test: {
          name: "live",
          include: ["live/**/*.test.ts"],
          environment: "node",
          testTimeout: 300_000,
          fileParallelism: false,
        },
      },
      {
        // A server that is in use, asked over the internet: see the head of the test.
        extends: true,
        test: {
          name: "server",
          include: ["server/**/*.test.ts"],
          environment: "node",
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
      {
        extends: true,
        test: {
          name: "db",
          include: ["db/**/*.test.ts"],
          globalSetup: [path.join(import.meta.dirname, "db/support/global-setup.ts")],
          // The suites share one database.
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
