import type { Metadata } from "next";
import { DemoSwitch } from "@/components/demo-switch";
import "@/components/demo.css";

export const dynamic = "force-static";
export const metadata: Metadata = {
  title: "Cascade, a demo",
  manifest: "/demo/demo.webmanifest",
  description: "Try Cascade with sample things. Nothing you do is saved.",
};
export default function Page() {
  return <DemoSwitch />;
}
