// Settings and the pages behind it: each lies over the one it was opened from.
import { type ComponentType, Suspense } from "react";
import { late } from "@/lib/client/again";
import type { SetLayer } from "@/lib/client/app";
import { useView } from "@/lib/client/go";
import { Keeps } from "../keeps";
import { Here } from "./here";
import { Settings } from "./list";
import { About, Devices, Files, Looks, NewPasscode, NotTaken, PasscodePage, Tokens } from "./pages";
import { Sources } from "./sources";

const PAGES: Record<SetLayer, ComponentType> = {
  settings: Settings,
  sources: Sources,
  here: Here,
  looks: Looks,
  passcode: PasscodePage,
  "new-passcode": NewPasscode,
  devices: Devices,
  tokens: Tokens,
  connection: late(() => import("./connection"), "Connection"),
  files: Files,
  about: About,
  refused: NotTaken,
};

export function SetLayers() {
  const layers = useView((v) => v.layers);
  const top = layers.findLast((l) => l in PAGES || l === "search");
  return layers.map((layer) => {
    const Page = PAGES[layer as SetLayer] as ComponentType | undefined;
    return (
      Page && (
        <div key={layer} inert={layer !== top}>
          <Keeps layer={layer}>
            <Suspense>
              <Page />
            </Suspense>
          </Keeps>
        </div>
      )
    );
  });
}
