import type { Metadata } from "next";
import { Demo } from "@/components/demo";

export const dynamic = "force-static";
export const metadata: Metadata = { title: "Cascade, a demo" };
export default function Page() {
  return <Demo />;
}
