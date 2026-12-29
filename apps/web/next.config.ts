import { randomUUID } from "node:crypto";
import path from "node:path";
import type { NextConfig } from "next";
import pkg from "./package.json" with { type: "json" };

// One name for one build, the same in every process that takes part in it.
const build = (process.env.CASCADE_BUILD ??= randomUUID());

const nextConfig: NextConfig = {
  generateBuildId: () => build,
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  transpilePackages: [
    "@cascade/shared",
    "@cascade/paper",
    "@cascade/db",
    "@cascade/local",
    "@cascade/ui-tokens",
  ],
  poweredByHeader: false,
  env: { CASCADE_VERSION: pkg.version, CASCADE_BUILD: build },
  reactStrictMode: true,
  devIndicators: false,
  // Agent context for this repository is the root CLAUDE.md; `next dev` must not write its own file.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Loaded from node_modules, not bundled: it looks for an optional native companion.
  serverExternalPackages: ["pg", "sharp", "linkedom", "sanitize-html"],
  // What a browser needs before anyone has signed in is all under `/demo`: with a sign-in page of
  // the owner's proxy in front, `/demo` and `/api` are the only paths to let through.
  assetPrefix: "/demo",
  // While the demo is on in a browser, these are the app in it (proxy.ts says who may open what).
  async rewrites() {
    return {
      beforeFiles: ["/demo", "/demo/signin", "/demo/setup"].map((source) => ({
        source,
        has: [{ type: "cookie" as const, key: "cr-demo" }],
        destination: "/demo/app",
      })),
      afterFiles: [],
      fallback: [],
    };
  },
  // On every answer, files included. The Content-Security-Policy names the owner's Supabase,
  // which is only known when the server runs, so the proxy adds it (proxy.ts).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          {
            key: "Permissions-Policy",
            value: "geolocation=(), camera=(), microphone=(), payment=(), usb=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
