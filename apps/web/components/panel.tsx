import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import type { Layer } from "@/lib/client/app";
import { close, onLeave } from "@/lib/client/go";
import { EASE, move, ms, over } from "@/lib/motion";
import { Edge, Icon, Round } from "./paper";
import { isWide } from "./table";

/** A page that slides over the tabs, and away again: a sheet, with the cut edge of one. */
export function Panel({
  layer,
  name,
  children,
}: {
  layer: Layer;
  name: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    move(
      ref.current,
      isWide()
        ? [
            { opacity: 0, transform: "translateY(16px)" },
            { opacity: 1, transform: "none" },
          ]
        : [{ transform: "translateY(106%)" }, { transform: "none" }],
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
              : [{ transform: "none" }, { transform: "translateY(106%)" }],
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
  return (
    <div className="panel" ref={ref} role="dialog" aria-modal="true" aria-label={name}>
      <Edge seed={7} height={26} fill="var(--ground)" />
      {children}
    </div>
  );
}

/** Its name, and on a phone the way back: it is a page, not something that was opened over one. */
export const PanelHead = ({ title, children }: { title: string; children?: ReactNode }) => (
  <header className="head">
    <Round label="Back" className="head-back" onClick={close}>
      <Icon name="back" size={24} width={2.1} />
    </Round>
    <h1>{title}</h1>
    {children}
  </header>
);
