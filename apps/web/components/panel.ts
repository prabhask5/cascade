import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import type { Layer } from "@/lib/client/app";
import { onLeave } from "@/lib/client/go";
import { EASE, move, ms, over } from "@/lib/motion";
import { isWide } from "./table";

/** A page that slides over the tabs, and away again. */
export function usePanel(layer: Layer): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    move(
      ref.current,
      isWide()
        ? [
            { opacity: 0, transform: "translateY(16px)" },
            { opacity: 1, transform: "none" },
          ]
        : [{ transform: "translateY(100%)" }, { transform: "none" }],
      { duration: ms("settle"), easing: EASE.calm },
    );
  }, []);
  useEffect(
    () =>
      onLeave(layer, () =>
        over(
          move(
            ref.current,
            isWide()
              ? [{ opacity: 1 }, { opacity: 0 }]
              : [{ transform: "none" }, { transform: "translateY(105%)" }],
            {
              duration: isWide() ? 160 : 320,
              easing: EASE.inOut,
              fill: "forwards",
              calm: [{ opacity: 1 }, { opacity: 0 }],
            },
          ),
        ),
      ),
    [layer],
  );
  return ref;
}
