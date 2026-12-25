import type { Metadata } from "next";
import { Demo } from "@/components/demo";
import "@/components/demo.css";

export const dynamic = "force-static";
export const metadata: Metadata = { title: "Cascade, a demo", manifest: "/demo/demo.webmanifest" };
export default function Page() {
  return <Demo />;
}
