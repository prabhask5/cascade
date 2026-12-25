import { manifest } from "@/lib/server/manifest";

export const dynamic = "force-static";
export const GET = () =>
  Response.json(manifest(true), { headers: { "Content-Type": "application/manifest+json" } });
