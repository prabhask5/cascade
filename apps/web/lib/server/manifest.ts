import { tokens } from "@cascade/ui-tokens";
import type { MetadataRoute } from "next";

/** The app's, or the demo's: put on a home screen, each opens where it was put there from. */
export function manifest(demo: boolean): MetadataRoute.Manifest {
  const at = demo ? "/demo" : "/";
  return {
    name: demo ? "Cascade, a demo" : "Cascade Reader",
    short_name: demo ? "Cascade demo" : "Cascade",
    description: "Good things to read and hear, all on your phone before you go underground.",
    id: at,
    start_url: at,
    scope: at,
    display: "standalone",
    background_color: tokens.color.ground.day,
    theme_color: tokens.color.ground.day,
    icons: [
      { src: "/demo/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/demo/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/demo/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
