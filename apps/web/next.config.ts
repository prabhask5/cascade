import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
  reactStrictMode: true,
  devIndicators: false,
  // Agent context for this repository is the root CLAUDE.md; `next dev` must not write its own file.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Loaded from node_modules, not bundled: it looks for an optional native companion.
  serverExternalPackages: ["pg", "sharp", "linkedom", "sanitize-html"],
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
