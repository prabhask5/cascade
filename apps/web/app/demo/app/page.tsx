import type { Metadata } from "next";
import { Demo } from "@/components/demo/demo";

export const dynamic = "force-static";
export const metadata: Metadata = {
  title: "Cascade demo",
  description: "Try Cascade with invented stories. Nothing you do is kept.",
  manifest: "/demo/demo.webmanifest",
  other: { "mobile-web-app-capable": "yes", "apple-mobile-web-app-title": "Cascade demo" },
};
export default function Page() {
  return <Demo />;
}
