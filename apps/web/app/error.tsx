"use client";
import { Suspense, use } from "react";
import { again } from "@/lib/client/again";

/** The app itself has broken. What says so is fetched: it is hardly ever seen. */
let page: Promise<typeof import("@/components/trouble")> | undefined;
function Whole({ reset }: { reset: () => void }) {
  const { Broke } = use((page ??= again(() => import("@/components/trouble"))));
  return <Broke again={reset} />;
}
export default function Broken({ reset }: { reset: () => void }) {
  return (
    <Suspense>
      <Whole reset={reset} />
    </Suspense>
  );
}
