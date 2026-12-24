import { tokens } from "@cascade/ui-tokens";
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Cascade Reader",
    short_name: "Cascade",
    description: "Good things to read and hear, all on your phone before you go underground.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: tokens.color.ground.day,
    theme_color: tokens.color.ground.day,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
