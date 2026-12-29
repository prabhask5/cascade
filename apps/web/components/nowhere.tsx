"use client";
import { Suspense } from "react";
import { late } from "@/lib/client/again";

// (Fetched when it is needed: this belongs to every page there is.)
const Shell = late(() => import("./shell"), "Shell");
export const Nowhere = () => (
  <Suspense>
    <Shell lost />
  </Suspense>
);
